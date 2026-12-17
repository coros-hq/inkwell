//! A local log of the tool calls made over stdio (Claude Desktop), shown in the
//! app's sidebar. One JSON object per line in `mcp-activity.jsonl`, next to
//! `calendar.json`. Claude Desktop can run several server processes, so lines are
//! appended rather than the file being rewritten on every call.
//!
//! The server never sees the chat itself. The `request` argument is Claude's own
//! one-line summary of what was asked, and it may be missing.

use crate::{boards, calendar, resolve_note_path};
use serde_json::{json, Value};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const FILE: &str = "mcp-activity.jsonl";
const MAX_BYTES: u64 = 200 * 1024;
const KEPT_LINES: usize = 200;
const MAX_TEXT: usize = 160;

/// What a call is about, worked out before it runs (a delete removes the title).
pub struct Call {
    tool: String,
    request: String,
    label: String,
    kind: Option<&'static str>,
    target: String,
    vault: String,
}

fn clip(s: &str) -> String {
    let one_line = s.split_whitespace().collect::<Vec<_>>().join(" ");
    one_line.chars().take(MAX_TEXT).collect()
}

/// Describe a `tools/call`. Returns None for calls that aren't worth showing.
pub fn describe(tool: &str, args: &Value, vault: Option<&Path>) -> Option<Call> {
    if tool == "get_vault_info" {
        return None;
    }
    let arg = |k: &str| args.get(k).and_then(|v| v.as_str()).unwrap_or("");
    let mut label = String::new();
    let mut kind = None;
    let mut target = String::new();

    match tool {
        "read_note" | "create_note" | "update_note" => {
            let path = arg("path");
            label = Path::new(path).file_stem().and_then(|s| s.to_str()).unwrap_or(path).to_string();
            if let Some(vault) = vault {
                kind = Some("note");
                target = resolve_note_path(vault, path).to_string_lossy().into_owned();
            }
        }
        "move_note" => {
            let to = arg("to");
            label = Path::new(to).file_stem().and_then(|s| s.to_str()).unwrap_or(to).to_string();
            if let Some(vault) = vault {
                kind = Some("note");
                target = resolve_note_path(vault, to).to_string_lossy().into_owned();
            }
        }
        "search_notes" => label = arg("query").to_string(),
        "list_notes" => label = arg("folder").to_string(),
        "create_calendar_event" | "update_calendar_event" | "delete_calendar_event" => {
            kind = Some("event");
            target = arg("id").to_string();
            label = calendar::title_of(&target).unwrap_or_else(|| arg("title").to_string());
        }
        "create_board" | "rename_board" => {
            kind = Some("board");
            label = arg("name").to_string();
        }
        "delete_board" | "list_board_tasks" => {
            kind = Some("board");
            label = vault.and_then(|v| boards::title_of(v, arg("board"))).unwrap_or_else(|| arg("board").to_string());
        }
        "create_board_task" => {
            kind = Some("task");
            label = arg("title").to_string();
        }
        "read_board_task" | "update_board_task" | "comment_on_board_task" | "delete_board_task" => {
            kind = Some("task");
            target = arg("id").to_string();
            label = vault.and_then(|v| boards::title_of(v, &target)).unwrap_or_default();
        }
        "list_boards" | "list_calendar_events" => {}
        _ => return None,
    }

    Some(Call {
        tool: tool.to_string(),
        request: clip(arg("request")),
        label: clip(&label),
        kind,
        target,
        vault: vault.map(|v| v.to_string_lossy().into_owned()).unwrap_or_default(),
    })
}

/// The id of something a create call just made, read from the tool's reply.
fn new_target(tool: &str, reply: &str) -> Option<String> {
    let prefix = match tool {
        "create_board_task" => "btask",
        "create_calendar_event" => "cal",
        _ => return None,
    };
    reply
        .split(|c: char| !(c.is_ascii_alphanumeric() || c == '-' || c == '_'))
        .find(|w| w.starts_with(prefix))
        .map(str::to_string)
}

fn log_path() -> Option<PathBuf> {
    calendar::calendar_path().ok().map(|p| p.with_file_name(FILE))
}

/// Append the finished call. Failures are reported on stderr and never affect the tool.
pub fn record(mut call: Call, result: &Value) {
    let ok = result.get("isError").and_then(|v| v.as_bool()) != Some(true);
    if let Some(reply) = result.pointer("/content/0/text").and_then(|v| v.as_str()) {
        if ok {
            if let Some(id) = new_target(&call.tool, reply) {
                call.target = id;
            }
        }
    }
    let at = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64;
    let line = json!({
        "at": at,
        "tool": call.tool,
        "request": call.request,
        "label": call.label,
        "kind": call.kind,
        "target": call.target,
        "vault": call.vault,
        "ok": ok,
    });
    if let Some(path) = log_path() {
        if let Err(e) = append(&path, &line.to_string()) {
            eprintln!("[inkwell-mcp] could not log activity: {e}");
        }
    }
}

fn append(path: &Path, line: &str) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    if fs::metadata(path).map_or(false, |m| m.len() > MAX_BYTES) {
        let text = fs::read_to_string(path)?;
        let lines: Vec<&str> = text.lines().collect();
        let tail = lines[lines.len().saturating_sub(KEPT_LINES)..].join("\n");
        let tmp = path.with_extension(format!("{}.tmp", std::process::id()));
        fs::write(&tmp, tail + "\n")?;
        fs::rename(&tmp, path)?;
    }
    // One write call per line, so lines from two processes don't interleave.
    fs::OpenOptions::new().create(true).append(true).open(path)?.write_all(format!("{line}\n").as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn logs_calls_with_targets_and_skips_noise() {
        let dir = std::env::temp_dir().join(format!("inkwell-activity-{}", std::process::id()));
        std::env::set_var("INKWELL_DATA_DIR", &dir);
        let vault = dir.join("vault");

        assert!(describe("get_vault_info", &json!({}), Some(&vault)).is_none());

        let call = describe("create_note", &json!({ "path": "ideas/Plan.md", "request": "Draft\na plan" }), Some(&vault)).unwrap();
        record(call, &json!({ "content": [{ "text": "Created" }] }));
        let call = describe("create_board_task", &json!({ "title": "Ship it" }), Some(&vault)).unwrap();
        record(call, &json!({ "content": [{ "text": "Created: btask-1a2 | Ship it" }] }));
        let call = describe("read_note", &json!({ "path": "gone.md" }), Some(&vault)).unwrap();
        record(call, &json!({ "content": [{ "text": "no" }], "isError": true }));

        let lines: Vec<Value> = fs::read_to_string(log_path().unwrap())
            .unwrap()
            .lines()
            .map(|l| serde_json::from_str(l).unwrap())
            .collect();
        assert_eq!(lines.len(), 3);
        assert_eq!(lines[0]["label"], "Plan");
        assert_eq!(lines[0]["request"], "Draft a plan");
        assert_eq!(lines[0]["target"], vault.join("ideas/Plan.md").to_string_lossy().as_ref());
        assert_eq!(lines[1]["target"], "btask-1a2");
        assert_eq!(lines[2]["ok"], false);

        std::env::remove_var("INKWELL_DATA_DIR");
        let _ = fs::remove_dir_all(&dir);
    }
}
