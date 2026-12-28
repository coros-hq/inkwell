//! inkwell MCP Server (Rust)
//!
//! Protocol: JSON-RPC 2.0 over stdio, newline-delimited.
//! Claude Desktop spawns this binary and talks to it via stdin/stdout.
//! We log diagnostics to stderr only — stdout is reserved for the protocol.
//!
//! Flow:
//!   Claude → stdin  → we parse JSON-RPC → run handler → write response → stdout → Claude
//!
//! Tools exposed:
//!   list_notes      — list all .md files in the vault
//!   read_note       — read a specific note's content
//!   create_note     — create a new .md note
//!   update_note     — overwrite an existing note
//!   move_note       — move or rename a note within the vault (never overwrites)
//!   search_notes    — find notes containing a query string
//!   list/create/update/delete_calendar_event — the app-wide calendar (see calendar.rs)
//!
//! Vault path resolution (in priority order):
//!   1. ~/.inkwell/active-vault  — written by the app on every vault open (always current)
//!   2. INKWELL_VAULT_PATH env var — static fallback from Claude Desktop config
//!
//! Note format: each .md file has YAML frontmatter (id, created, updated, pinned, tags).
//! The MCP server strips frontmatter before returning content to Claude, and preserves
//! existing frontmatter when updating notes.
mod activity;
mod boards;
mod calendar;
pub mod http;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};

// ── Frontmatter helpers ───────────────────────────────────────────────────────

/// Strip YAML frontmatter from a .md file's raw content.
/// Returns just the body (content after the closing ---).
fn strip_frontmatter(raw: &str) -> &str {
    if !raw.starts_with("---") {
        return raw;
    }
    // Find the closing ---
    if let Some(end) = raw[3..].find("\n---") {
        let after = &raw[3 + end + 4..]; // skip "\n---"
        after.trim_start_matches('\n')
    } else {
        raw
    }
}

/// Extract the frontmatter block (the --- ... --- section) from raw content.
/// Returns None if there is no valid frontmatter.
fn extract_frontmatter(raw: &str) -> Option<&str> {
    if !raw.starts_with("---") { return None; }
    let end = raw[3..].find("\n---")?;
    Some(&raw[..3 + end + 4]) // includes both --- delimiters
}

/// Rebuild a file: keep existing frontmatter but replace the body.
/// If there's no existing frontmatter, write body as-is.
fn rebuild_with_body(existing_raw: &str, new_body: &str) -> String {
    if let Some(fm) = extract_frontmatter(existing_raw) {
        format!("{}\n\n{}", fm, new_body)
    } else {
        new_body.to_string()
    }
}

// ── JSON-RPC types ────────────────────────────────────────────────────────────

/// An incoming request from Claude.
#[derive(Debug, Deserialize)]
struct Request {
    #[allow(dead_code)]
    jsonrpc: String,
    /// Requests have an id; notifications don't (we ignore notifications).
    id: Option<Value>,
    method: String,
    params: Option<Value>,
}

/// Every response we send back.
#[derive(Debug, Serialize)]
struct Response {
    jsonrpc: &'static str,
    id: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    result: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<RpcError>,
}

#[derive(Debug, Serialize)]
struct RpcError {
    code: i32,
    message: String,
}

impl Response {
    fn ok(id: Value, result: Value) -> Self {
        Self { jsonrpc: "2.0", id, result: Some(result), error: None }
    }
    fn err(id: Value, code: i32, message: impl Into<String>) -> Self {
        Self {
            jsonrpc: "2.0",
            id,
            result: None,
            error: Some(RpcError { code, message: message.into() }),
        }
    }
}

// ── Tool result helpers ───────────────────────────────────────────────────────

/// Wraps a string in the MCP content format Claude expects.
fn text_content(text: impl Into<String>) -> Value {
    json!({ "content": [{ "type": "text", "text": text.into() }] })
}

fn error_content(text: impl Into<String>) -> Value {
    json!({ "content": [{ "type": "text", "text": text.into() }], "isError": true })
}

// ── Tool definitions ──────────────────────────────────────────────────────────

/// Returns the full tools/list payload — what Claude sees when it asks
/// "what can this server do?"
fn tools_list() -> Value {
    let mut list = tools_list_notes();
    list["tools"].as_array_mut().unwrap().extend(calendar::tools());
    list["tools"].as_array_mut().unwrap().extend(boards::tools());
    // Lets the app group a request's calls in its sidebar (see activity.rs).
    for tool in list["tools"].as_array_mut().unwrap() {
        if tool["name"] != "get_vault_info" {
            tool["inputSchema"]["properties"]["request"] = json!({
                "type": "string",
                "description": "One short line summarising what the user asked for, in their language. Shown to the user in inkwell. Use the same text on every call made for the same request."
            });
        }
    }
    list
}

fn tools_list_notes() -> Value {
    json!({
        "tools": [
            {
                "name": "get_vault_info",
                "description": "ALWAYS call this first before any other tool. Returns the currently active vault name and absolute path so you can confirm to the user exactly where notes will be read from or written to. Never assume which vault is active — always verify.",
                "inputSchema": {
                    "type": "object",
                    "properties": {}
                }
            },
            {
                "name": "list_notes",
                "description": "List all notes in the currently active inkwell vault. Call get_vault_info first so you know which vault you are listing. Returns note names and relative paths.",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "folder": {
                            "type": "string",
                            "description": "Optional subfolder to list. Leave empty to list all notes."
                        }
                    }
                }
            },
            {
                "name": "read_note",
                "description": "Read the full content of a note from the active vault. Call get_vault_info first to confirm the vault, then tell the user which vault you are reading from.",
                "inputSchema": {
                    "type": "object",
                    "required": ["path"],
                    "properties": {
                        "path": {
                            "type": "string",
                            "description": "Relative path to the note inside the vault, e.g. 'ideas/feature-ideas.md'"
                        }
                    }
                }
            },
            {
                "name": "create_note",
                "description": "Create a new note. Path rules: (1) If the user gave an absolute path (starts with '/'), use it exactly as given — do NOT join it to the vault root. (2) If the user gave a relative path or no path, join it to the active vault from get_vault_info. Always call get_vault_info first when no explicit absolute path was given, and confirm the destination with the user before writing.",
                "inputSchema": {
                    "type": "object",
                    "required": ["path", "content"],
                    "properties": {
                        "path": {
                            "type": "string",
                            "description": "Absolute path (e.g. '/Users/me/Desktop/vault/note.md') OR relative path within the active vault (e.g. 'ideas/note.md'). Absolute paths are used as-is; relative paths are joined to the vault root."
                        },
                        "content": {
                            "type": "string",
                            "description": "Markdown content for the note"
                        }
                    }
                }
            },
            {
                "name": "update_note",
                "description": "Overwrite an existing note. Same path rules as create_note: absolute paths are used as-is, relative paths are joined to the active vault. Call get_vault_info first when path is relative.",
                "inputSchema": {
                    "type": "object",
                    "required": ["path", "content"],
                    "properties": {
                        "path": {
                            "type": "string",
                            "description": "Absolute or relative path to the note to update"
                        },
                        "content": {
                            "type": "string",
                            "description": "New markdown content"
                        }
                    }
                }
            },
            {
                "name": "move_note",
                "description": "Move or rename a note inside the active vault. The note keeps its id and content; only its path changes. Both paths must be inside the vault (relative to the vault root, or absolute and under it) and end in .md. Fails if the destination already exists, so it never overwrites. Missing folders are created. Links written as [[Note name]] are NOT rewritten, so tell the user if other notes may link to the old name. Confirm with the user before moving several notes.",
                "inputSchema": {
                    "type": "object",
                    "required": ["from", "to"],
                    "properties": {
                        "from": { "type": "string", "description": "Current path of the note, e.g. 'notes.md'" },
                        "to": { "type": "string", "description": "New path, e.g. 'projects/Hiring pipeline.md'" }
                    }
                }
            },
            {
                "name": "search_notes",
                "description": "Search for notes containing a query string in the active vault. Returns matching file names and the lines that matched.",
                "inputSchema": {
                    "type": "object",
                    "required": ["query"],
                    "properties": {
                        "query": {
                            "type": "string",
                            "description": "Text to search for (case-insensitive)"
                        }
                    }
                }
            }
        ]
    })
}

// ── Path resolution ───────────────────────────────────────────────────────────

/// Resolve a note path:
///   - Absolute path (starts with '/') → used as-is, ignores vault root.
///   - Relative path → joined to the vault root.
///
/// This lets users say "create a note at /Users/me/Desktop/note.md" and have
/// it land exactly there, while bare names like "ideas/note.md" still go into
/// the active vault.
fn resolve_note_path(vault: &Path, path: &str) -> PathBuf {
    let p = Path::new(path);
    if p.is_absolute() {
        p.to_path_buf()
    } else {
        vault.join(path)
    }
}

// ── Tool handlers ─────────────────────────────────────────────────────────────

fn handle_get_vault_info(vault: &Path) -> Value {
    let vault_name = vault
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("unknown");
    let vault_path = vault.to_string_lossy();

    // Count notes so Claude has a quick sense of vault size
    let mut notes: Vec<String> = Vec::new();
    collect_md_files(vault, vault, &mut notes);

    text_content(format!(
        "Active vault\n\
         Name: {vault_name}\n\
         Path: {vault_path}\n\
         Notes: {} .md file(s)\n\n\
         All operations (create, read, update, list, search) will use this vault.",
        notes.len()
    ))
}

fn handle_list_notes(vault: &Path, args: &Value) -> Value {
    let subfolder = args.get("folder").and_then(|v| v.as_str()).unwrap_or("");
    let root = if subfolder.is_empty() {
        vault.to_path_buf()
    } else {
        vault.join(subfolder)
    };

    let mut notes: Vec<String> = Vec::new();
    collect_md_files(&root, vault, &mut notes);

    if notes.is_empty() {
        return text_content("No notes found in vault.");
    }
    notes.sort();
    text_content(format!("{} notes found:\n\n{}", notes.len(), notes.join("\n")))
}

/// Recursively collect .md files relative to vault root.
fn collect_md_files(dir: &Path, vault: &Path, acc: &mut Vec<String>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        // Skip hidden files/dirs (e.g. .git, .DS_Store)
        if path.file_name()
            .and_then(|n| n.to_str())
            .map(|n| n.starts_with('.'))
            .unwrap_or(false)
        {
            continue;
        }
        if path.is_dir() {
            collect_md_files(&path, vault, acc);
        } else if path.extension().and_then(|e| e.to_str()) == Some("md") {
            if let Ok(rel) = path.strip_prefix(vault) {
                acc.push(rel.to_string_lossy().into_owned());
            }
        }
    }
}

fn handle_read_note(vault: &Path, args: &Value) -> Value {
    let Some(rel_path) = args.get("path").and_then(|v| v.as_str()) else {
        return error_content("Missing required argument: path");
    };
    let full_path = resolve_note_path(vault, rel_path);
    match fs::read_to_string(&full_path) {
        Ok(raw) => {
            let body = strip_frontmatter(&raw);
            text_content(format!("# {}\n\n{body}", full_path.display()))
        }
        Err(e) => error_content(format!("Could not read '{}': {e}", full_path.display())),
    }
}

fn handle_create_note(vault: &Path, args: &Value) -> Value {
    let (Some(note_path), Some(content)) = (
        args.get("path").and_then(|v| v.as_str()),
        args.get("content").and_then(|v| v.as_str()),
    ) else {
        return error_content("Missing required arguments: path, content");
    };

    let full_path = resolve_note_path(vault, note_path);

    // Don't overwrite existing notes
    if full_path.exists() {
        return error_content(format!(
            "'{}' already exists. Use update_note to overwrite.",
            full_path.display()
        ));
    }

    // Create parent directories if needed
    if let Some(parent) = full_path.parent() {
        if let Err(e) = fs::create_dir_all(parent) {
            return error_content(format!("Could not create directories: {e}"));
        }
    }

    // Generate a timestamp-based ID and ISO timestamp for frontmatter
    let now_secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let note_id = unique_note_id();
    let ts = format_timestamp(now_secs);

    let file_content = format!(
        "---\nid: {note_id}\ncreated: {ts}\nupdated: {ts}\npinned: false\ntags: []\n---\n\n{content}"
    );

    match fs::write(&full_path, &file_content) {
        Ok(_) => text_content(format!("Created note at: {}", full_path.display())),
        Err(e) => error_content(format!("Could not write '{}': {e}", full_path.display())),
    }
}

/// Notes created in a burst (e.g. a whole folder at once) land in the same second,
/// so the id combines nanoseconds with a process-wide counter to stay unique.
fn unique_note_id() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let seq = COUNTER.fetch_add(1, Ordering::Relaxed);
    format!("note-{nanos:x}-{:x}-{seq:x}", std::process::id())
}

/// Format a Unix timestamp as a minimal ISO 8601 string (UTC).
/// Avoids the chrono crate dependency.
fn format_timestamp(secs: u64) -> String {
    // Days from epoch to target, then decompose
    let days = secs / 86400;
    let time_of_day = secs % 86400;
    let h = time_of_day / 3600;
    let m = (time_of_day % 3600) / 60;
    let s = time_of_day % 60;

    // Gregorian calendar decomposition from days since 1970-01-01
    let z = days as i64 + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let mo = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if mo <= 2 { y + 1 } else { y };

    format!("{y:04}-{mo:02}-{d:02}T{h:02}:{m:02}:{s:02}Z")
}

fn handle_update_note(vault: &Path, args: &Value) -> Value {
    let (Some(note_path), Some(new_body)) = (
        args.get("path").and_then(|v| v.as_str()),
        args.get("content").and_then(|v| v.as_str()),
    ) else {
        return error_content("Missing required arguments: path, content");
    };

    let full_path = resolve_note_path(vault, note_path);

    if !full_path.exists() {
        return error_content(format!(
            "'{}' does not exist. Use create_note to create it.",
            full_path.display()
        ));
    }

    // Read the existing file to preserve frontmatter
    let existing_raw = fs::read_to_string(&full_path).unwrap_or_default();
    let file_content = rebuild_with_body(&existing_raw, new_body);

    match fs::write(&full_path, &file_content) {
        Ok(_) => text_content(format!("Updated note at: {}", full_path.display())),
        Err(e) => error_content(format!("Could not write '{}': {e}", full_path.display())),
    }
}

/// Resolve a path that must stay inside the vault: no `..`, and absolute paths
/// must already be under the vault root. Moves delete the source, so unlike
/// create/update they never reach outside the vault.
fn resolve_in_vault(vault: &Path, path: &str) -> Result<PathBuf, String> {
    let p = Path::new(path);
    if p.components().any(|c| matches!(c, std::path::Component::ParentDir)) {
        return Err(format!("'{path}' must not contain '..'"));
    }
    let full = resolve_note_path(vault, path);
    if !full.starts_with(vault) {
        return Err(format!("'{path}' is outside the active vault"));
    }
    if full.extension().and_then(|e| e.to_str()) != Some("md") {
        return Err(format!("'{path}' must end in .md"));
    }
    Ok(full)
}

fn handle_move_note(vault: &Path, args: &Value) -> Value {
    let (Some(from), Some(to)) = (
        args.get("from").and_then(|v| v.as_str()),
        args.get("to").and_then(|v| v.as_str()),
    ) else {
        return error_content("Missing required arguments: from, to");
    };
    let (src, dst) = match (resolve_in_vault(vault, from), resolve_in_vault(vault, to)) {
        (Ok(a), Ok(b)) => (a, b),
        (Err(e), _) | (_, Err(e)) => return error_content(e),
    };
    if !src.is_file() {
        return error_content(format!("'{}' does not exist or is not a note.", src.display()));
    }
    if src == dst {
        return error_content("'from' and 'to' are the same path.");
    }
    if dst.exists() {
        return error_content(format!("'{}' already exists. Pick another name; move_note never overwrites.", dst.display()));
    }
    if let Some(parent) = dst.parent() {
        if let Err(e) = fs::create_dir_all(parent) {
            return error_content(format!("Could not create directories: {e}"));
        }
    }
    match fs::rename(&src, &dst) {
        Ok(_) => text_content(format!(
            "Moved note:\n  from: {}\n  to:   {}\nLinks written as [[Note name]] were not rewritten.",
            src.display(),
            dst.display()
        )),
        Err(e) => error_content(format!("Could not move '{}': {e}", src.display())),
    }
}

fn handle_search_notes(vault: &Path, args: &Value) -> Value {
    let Some(query) = args.get("query").and_then(|v| v.as_str()) else {
        return error_content("Missing required argument: query");
    };
    let query_lower = query.to_lowercase();

    let mut all_notes: Vec<String> = Vec::new();
    collect_md_files(vault, vault, &mut all_notes);

    let mut results: Vec<String> = Vec::new();

    for rel_path in &all_notes {
        let full_path = vault.join(rel_path);
        let Ok(content) = fs::read_to_string(&full_path) else { continue };

        // Strip frontmatter before searching so YAML fields don't pollute results
        let body = strip_frontmatter(&content);
        let matching_lines: Vec<String> = body
            .lines()
            .enumerate()
            .filter(|(_, line)| line.to_lowercase().contains(&query_lower))
            .map(|(i, line)| format!("  L{}: {}", i + 1, line.trim()))
            .take(3) // show at most 3 matching lines per file
            .collect();

        if !matching_lines.is_empty() {
            results.push(format!("📄 {}\n{}", rel_path, matching_lines.join("\n")));
        }
    }

    if results.is_empty() {
        return text_content(format!("No notes found containing '{query}'."));
    }

    text_content(format!(
        "Found '{}' in {} note(s):\n\n{}",
        query,
        results.len(),
        results.join("\n\n")
    ))
}

// ── Vault resolution ──────────────────────────────────────────────────────────

/// Return the currently active vault path.
///
/// Priority:
///   1. ~/.inkwell/active-vault (written by the app on every vault open)
///   2. INKWELL_VAULT_PATH env var (static fallback)
macro_rules! log {
    ($v:expr, $($arg:tt)*) => { if $v { eprintln!($($arg)*); } };
}

fn resolve_vault(fallback: Option<&PathBuf>) -> Result<PathBuf, String> {
    resolve_vault_inner(fallback, true)
}

fn resolve_vault_inner(fallback: Option<&PathBuf>, verbose: bool) -> Result<PathBuf, String> {
    // Try the app's config folder first: `<portable data>/config`, else `~/.inkwell`.
    let config_dir = std::env::var_os("INKWELL_DATA_DIR")
        .filter(|d| !d.is_empty())
        .map(|d| PathBuf::from(d).join("config"))
        .or_else(|| {
            std::env::var_os("HOME")
                .or_else(|| std::env::var_os("USERPROFILE"))
                .map(|h| PathBuf::from(h).join(".inkwell"))
        });
    if let Some(dir) = config_dir {
        let state_file = dir.join("active-vault");
        if let Ok(contents) = fs::read_to_string(&state_file) {
            let p = PathBuf::from(contents.trim());
            if p.exists() {
                log!(verbose, "[inkwell-mcp] vault from active-vault file: {}", p.display());
                return Ok(p);
            } else {
                log!(verbose, "[inkwell-mcp] active-vault file points to missing path: {}", p.display());
            }
        }
    }

    // Fall back to the static env var / startup path
    if let Some(p) = fallback {
        if p.exists() {
            log!(verbose, "[inkwell-mcp] vault from env var: {}", p.display());
            return Ok(p.clone());
        }
    }

    Err("No valid vault path found. Open a vault in Inkwell first.".to_string())
}

// ── Public API (used by inkwell-cli) ──────────────────────────────────────────

/// Run any tool (notes, boards, calendar) against `vault`. Returns the MCP
/// result object; use `result_text` to unpack it. Shared by the server and the CLI.
pub fn call_tool(name: &str, args: &Value, vault: &Path) -> Value {
    if let Some(result) = calendar::call(name, args) {
        return result;
    }
    if let Some(result) = boards::call(name, args, vault) {
        return result;
    }
    match name {
        "get_vault_info" => handle_get_vault_info(vault),
        "list_notes"     => handle_list_notes(vault, args),
        "read_note"      => handle_read_note(vault, args),
        "create_note"    => handle_create_note(vault, args),
        "update_note"    => handle_update_note(vault, args),
        "move_note"      => handle_move_note(vault, args),
        "search_notes"   => handle_search_notes(vault, args),
        unknown => error_content(format!("Unknown tool: {unknown}")),
    }
}

/// Move a note to `<vault>/.inkwell/trash/`, the same layout the app uses, so it
/// can be restored from the app's Trash view. Deliberately not an MCP tool:
/// only the CLI (a person typing) can delete notes. Returns the note's full path.
pub fn trash_note(vault: &Path, path: &str) -> Result<PathBuf, String> {
    let src = resolve_in_vault(vault, path)?;
    if !src.is_file() {
        return Err(format!("'{}' does not exist or is not a note.", src.display()));
    }
    let trash = vault.join(".inkwell").join("trash");
    fs::create_dir_all(&trash).map_err(|e| format!("Could not create trash folder: {e}"))?;
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|e| e.to_string())?;
    let iso = iso_utc(now.as_secs(), now.subsec_millis());
    let base = src.file_name().and_then(|n| n.to_str()).unwrap_or("note").to_string();
    let stamp = iso.replace([':', '.'], "-");
    let mut dest = trash.join(format!("{stamp}__{base}"));
    let mut i = 1;
    while dest.exists() {
        dest = trash.join(format!("{stamp}-{i}__{base}"));
        i += 1;
    }
    fs::rename(&src, &dest).map_err(|e| format!("Could not move '{}' to trash: {e}", src.display()))?;
    let rel = src.strip_prefix(vault).ok().and_then(|r| r.to_str()).map(str::to_string);
    let info = json!({ "kind": "note", "originalRelPath": rel, "deletedAt": iso });
    let sidecar = format!("{}.trashinfo.json", dest.display());
    // Without the sidecar the note is still in trash and restorable to the vault root.
    let _ = fs::write(sidecar, info.to_string());
    Ok(src)
}

/// `2026-12-20T14:03:09.123Z` from unix seconds (civil-from-days, no date crate).
fn iso_utc(secs: u64, millis: u32) -> String {
    let (days, rem) = ((secs / 86_400) as i64, secs % 86_400);
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}.{millis:03}Z", rem / 3600, rem % 3600 / 60, rem % 60)
}

/// The vault the app last opened (or `INKWELL_VAULT_PATH`). Silent, unlike the server.
pub fn active_vault() -> Result<PathBuf, String> {
    resolve_vault_inner(fallback_vault().as_ref(), false)
}

/// Unpack an MCP tool result into (text, is_error).
pub fn result_text(result: &Value) -> (String, bool) {
    let text = result["content"]
        .as_array()
        .map(|parts| parts.iter().filter_map(|p| p["text"].as_str()).collect::<Vec<_>>().join("\n"))
        .unwrap_or_default();
    (text, result["isError"] == true)
}

// ── Server instructions ───────────────────────────────────────────────────────

/// Sent in `initialize` so any MCP client gets the basics without installing the
/// inkwell-note skill (plugins/inkwell-note/skills/inkwell-note). Keep it short: every client pays for
/// it on every session.
const INSTRUCTIONS: &str = "\
inkwell notes: plain .md files in a vault folder.
- Call get_vault_info first and tell the user which vault you are using.
- update_note replaces the whole body. read_note first, change only what was asked, send back everything else unchanged.
- Never write frontmatter (id, created, updated, pinned, tags); the server manages it. Send only the markdown body.
- move_note moves or renames within the vault and never overwrites. You cannot delete notes; tell the user to do that in the app. [[links]] to a moved note are not rewritten.
- Confirm with the user before bulk edits (more than 3 notes) or any rewrite that removes content.
- Search before creating, to avoid duplicate notes.
- Write plain text: no emojis, and no em dashes or \"--\" as dashes.
- Link notes with [[Note name]] or [[Note name|alias]]. Only link notes that exist.
- Rich blocks are fenced code blocks holding JSON: ```chart (type bar|line|area|pie|donut, labels, datasets), ```table (columns, rows), ```tabs (active, tabs[{id,title,content}]). Copy existing blocks exactly; do not retype them.
- Pass the optional `request` argument on tool calls: one short line of what the user asked.";

// ── Request dispatcher ────────────────────────────────────────────────────────

fn handle(request: Request, fallback_vault: Option<&PathBuf>) -> Option<Response> {
    let id = request.id.clone().unwrap_or(Value::Null);
    let params = request.params.unwrap_or(json!({}));

    match request.method.as_str() {
        // ── MCP lifecycle ────────────────────────────────────────────────────
        "initialize" => Some(Response::ok(
            id,
            json!({
                "protocolVersion": "2024-11-05",
                "serverInfo": { "name": "inkwell-mcp", "version": "0.1.0" },
                "capabilities": { "tools": {} },
                "instructions": INSTRUCTIONS
            }),
        )),

        // Claude sends this after initialize — no response needed
        "notifications/initialized" => None,

        // ── Tool discovery ───────────────────────────────────────────────────
        "tools/list" => Some(Response::ok(id, tools_list())),

        // ── Tool execution ───────────────────────────────────────────────────
        "tools/call" => {
            let tool_name = params.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let args = params.get("arguments").cloned().unwrap_or(json!({}));

            // The calendar is app-wide, so these tools don't need a vault.
            if let Some(result) = calendar::call(tool_name, &args) {
                return Some(Response::ok(id, result));
            }

            // Resolve vault on every call so switching vaults in the app is
            // immediately reflected without restarting the MCP server.
            let vault = match resolve_vault(fallback_vault) {
                Ok(p) => p,
                Err(e) => return Some(Response::ok(id, error_content(e))),
            };

            Some(Response::ok(id, call_tool(tool_name, &args, &vault)))
        }

        // Ignore any other notifications (no id = notification, not a request)
        _ if request.id.is_none() => None,

        // Unknown method
        other => Some(Response::err(id, -32601, format!("Method not found: {other}"))),
    }
}

// ── Entry point ───────────────────────────────────────────────────────────────

/// Optional static fallback — used only when ~/.inkwell/active-vault doesn't exist.
/// If neither is set the server still starts; it will return a clear error on
/// tool calls until the user opens a vault in the app.
fn fallback_vault() -> Option<PathBuf> {
    std::env::var("INKWELL_VAULT_PATH")
        .ok()
        .map(PathBuf::from)
        .filter(|p| p.exists())
}

/// Handle one decoded JSON-RPC message (any transport). Returns None for notifications.
/// Serialised by a lock so concurrent HTTP clients can't interleave note writes.
pub fn handle_message(msg: Value) -> Option<Value> {
    static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let request: Request = match serde_json::from_value(msg) {
        Ok(r) => r,
        Err(e) => {
            return Some(json!({
                "jsonrpc": "2.0", "id": Value::Null,
                "error": { "code": -32600, "message": format!("Invalid request: {e}") }
            }));
        }
    };
    handle(request, fallback_vault().as_ref()).and_then(|r| serde_json::to_value(r).ok())
}

/// Run the stdio server until stdin closes. Called by the standalone
/// `inkwell-mcp` binary and by the app itself when launched with `--mcp`.
pub fn run() {
    let fallback_vault = fallback_vault();

    eprintln!(
        "[inkwell-mcp] started — fallback vault: {}",
        fallback_vault.as_deref().map(|p| p.display().to_string()).unwrap_or_else(|| "(none)".into())
    );

    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut stdout = stdout.lock();

    // Read one JSON-RPC message per line from stdin
    for line in stdin.lock().lines() {
        let line = match line {
            Ok(l) if !l.trim().is_empty() => l,
            _ => continue,
        };

        // Parse the request
        let request: Request = match serde_json::from_str(&line) {
            Ok(r) => r,
            Err(e) => {
                eprintln!("[inkwell-mcp] parse error: {e} — line: {line}");
                continue;
            }
        };

        eprintln!("[inkwell-mcp] ← {}", request.method);

        // Note what a tool call is about before it runs, for the sidebar log.
        let call = (request.method == "tools/call")
            .then(|| {
                let params = request.params.as_ref()?;
                let name = params.get("name")?.as_str()?;
                let vault = resolve_vault(fallback_vault.as_ref()).ok();
                activity::describe(name, params.get("arguments").unwrap_or(&Value::Null), vault.as_deref())
            })
            .flatten();

        // Dispatch and optionally respond
        if let Some(response) = handle(request, fallback_vault.as_ref()) {
            if let (Some(call), Some(result)) = (call, response.result.as_ref()) {
                activity::record(call, result);
            }
            let json = serde_json::to_string(&response).unwrap();
            eprintln!("[inkwell-mcp] → response sent");
            writeln!(stdout, "{json}").unwrap();
            stdout.flush().unwrap();
        }
    }

    eprintln!("[inkwell-mcp] stdin closed, shutting down");
}

#[cfg(test)]
mod tests {
    #[test]
    fn trash_moves_note_with_sidecar_and_formats_time() {
        assert_eq!(super::iso_utc(0, 0), "1970-01-01T00:00:00.000Z");
        assert_eq!(super::iso_utc(1_782_000_000, 7), "2026-06-21T00:00:00.007Z");
        let v = std::env::temp_dir().join(format!("inkwell-trash-{}", std::process::id()));
        std::fs::create_dir_all(v.join("d")).unwrap();
        std::fs::write(v.join("d/a.md"), "x").unwrap();
        super::trash_note(&v, "d/a.md").unwrap();
        assert!(!v.join("d/a.md").exists());
        let names: Vec<String> = std::fs::read_dir(v.join(".inkwell/trash")).unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned()).collect();
        assert!(names.iter().any(|n| n.ends_with("__a.md")));
        assert!(names.iter().any(|n| n.ends_with("__a.md.trashinfo.json")));
        assert!(super::trash_note(&v, "d/a.md").is_err());
        assert!(super::trash_note(&v, "../x.md").is_err());
        let _ = std::fs::remove_dir_all(&v);
    }

    use super::*;

    #[test]
    fn move_note_moves_renames_and_refuses_unsafe_paths() {
        let vault = std::env::temp_dir().join(format!("inkwell-move-{}", std::process::id()));
        fs::create_dir_all(&vault).unwrap();
        fs::write(vault.join("a.md"), "---\nid: x\n---\n\nhi").unwrap();
        fs::write(vault.join("b.md"), "other").unwrap();
        let call = |from: &str, to: &str| handle_move_note(&vault, &json!({ "from": from, "to": to }));
        let is_err = |v: &Value| v["isError"] == true;

        assert!(is_err(&call("a.md", "b.md")), "must not overwrite");
        assert!(is_err(&call("a.md", "../out.md")), "no ..");
        assert!(is_err(&call("a.md", "/tmp/out.md")), "no outside vault");
        assert!(is_err(&call("a.md", "a.txt")), "must end in .md");
        assert!(is_err(&call("missing.md", "c.md")));
        assert_eq!(fs::read_to_string(vault.join("b.md")).unwrap(), "other");

        assert!(!is_err(&call("a.md", "projects/Renamed.md")));
        assert!(!vault.join("a.md").exists());
        assert_eq!(fs::read_to_string(vault.join("projects/Renamed.md")).unwrap(), "---\nid: x\n---\n\nhi");
        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn initialize_returns_instructions() {
        let resp = handle_message(json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize" })).unwrap();
        let text = resp["result"]["instructions"].as_str().expect("instructions missing");
        assert!(text.contains("get_vault_info"));
        assert!(text.contains("```chart"));
        assert!(text.len() < 2000, "instructions should stay short");
    }
}
