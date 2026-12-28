mod editor;
mod highlight;
mod interactive;
mod ui;

use clap::{Parser, Subcommand};
use serde_json::{json, Value};
use std::io::{IsTerminal, Read};
use std::path::PathBuf;
use std::process::ExitCode;

fn help_styles() -> clap::builder::Styles {
    use clap::builder::styling::{AnsiColor, Effects, Styles};
    Styles::styled()
        .header(AnsiColor::Cyan.on_default().effects(Effects::BOLD))
        .usage(AnsiColor::Cyan.on_default().effects(Effects::BOLD))
        .literal(AnsiColor::Green.on_default().effects(Effects::BOLD))
        .placeholder(AnsiColor::Yellow.on_default())
        .error(AnsiColor::Red.on_default().effects(Effects::BOLD))
}

/// Read and write notes in an inkwell vault from the terminal.
#[derive(Parser)]
#[command(name = "inkwell", version, styles = help_styles())]
struct Cli {
    /// Vault folder to use instead of the one open in the app
    #[arg(long, global = true, value_name = "DIR")]
    vault: Option<PathBuf>,

    /// Print only the tool's output (no colour, no prompts); errors go to stderr
    #[arg(long, global = true)]
    json: bool,

    #[command(subcommand)]
    command: Cmd,
}

#[derive(Subcommand)]
enum Cmd {
    /// Show the active vault
    Vault,
    /// List notes
    Ls {
        /// Only list notes in this subfolder
        folder: Option<String>,
    },
    /// Print a note
    Cat {
        path: String,
        /// Print the markdown source instead of a rendered view
        #[arg(long)]
        raw: bool,
    },
    /// Create a note. Without a path, asks for a name. Body from --body or piped stdin, else empty
    New {
        path: Option<String>,
        #[arg(long)]
        body: Option<String>,
    },
    /// Replace a note's body (body from --body, else piped stdin, else your editor)
    Write {
        path: String,
        #[arg(long)]
        body: Option<String>,
    },
    /// Move or rename a note (never overwrites)
    Mv { from: String, to: String },
    /// Search note contents (case-insensitive). Without a query, opens a live search prompt
    Search { query: Option<String> },
    /// Add text to the end of a note (body from --body, else piped stdin)
    Append {
        path: String,
        #[arg(long)]
        body: Option<String>,
    },
    /// Move a note to the vault's trash (restorable from the app's Trash view)
    Rm {
        path: String,
        /// Don't ask for confirmation
        #[arg(short, long)]
        yes: bool,
    },
    /// Print a shell completion script (bash, zsh, fish, elvish, powershell)
    Completions { shell: clap_complete::Shell },
    /// List kanban boards, or the tasks on one board
    Boards {
        /// Board name or id; omit to list all boards
        board: Option<String>,
        /// Only this column
        #[arg(long)]
        column: Option<String>,
    },
    /// Create, rename or delete boards
    #[command(subcommand)]
    Board(BoardCmd),
    /// Work with board tasks
    #[command(subcommand)]
    Task(TaskCmd),
    /// Work with the calendar
    #[command(subcommand)]
    Cal(CalCmd),
}

#[derive(Subcommand)]
enum BoardCmd {
    /// Create a board (default columns: To Do / In Progress / In Review / Done)
    New {
        name: String,
        /// Custom column names, in order
        #[arg(long, value_delimiter = ',')]
        columns: Vec<String>,
    },
    Rename { board: String, name: String },
    /// Permanently delete a board and its tasks
    Rm { board: String },
}

#[derive(Subcommand)]
enum TaskCmd {
    /// Show one task in full
    Show { id: String },
    /// Create a task
    New {
        board: String,
        title: String,
        #[arg(long)]
        column: Option<String>,
        #[arg(long)]
        priority: Option<String>,
        #[arg(long)]
        due: Option<String>,
    },
    /// Move a task to another column
    Move { id: String, column: String },
    /// Comment on a task
    Comment { id: String, text: String },
    /// Permanently delete a task
    Rm { id: String },
}

#[derive(Subcommand)]
enum CalCmd {
    /// List events, optionally within a date range (YYYY-MM-DD)
    Ls {
        #[arg(long)]
        from: Option<String>,
        #[arg(long)]
        to: Option<String>,
    },
    /// Add an event
    Add {
        title: String,
        date: String,
        #[arg(long)]
        start: Option<String>,
        #[arg(long)]
        end: Option<String>,
        #[arg(long)]
        notes: Option<String>,
    },
    /// Tick an event off
    Done { id: String },
    /// Permanently delete an event
    Rm { id: String },
}

/// Drops keys whose value is null so optional flags aren't sent as empty fields.
fn compact(v: Value) -> Value {
    match v {
        Value::Object(m) => Value::Object(m.into_iter().filter(|(_, v)| !v.is_null()).collect()),
        other => other,
    }
}

fn body_or_stdin(body: Option<String>) -> Result<String, String> {
    if let Some(b) = body {
        return Ok(b);
    }
    if std::io::stdin().is_terminal() {
        return Err("no body: pass --body or pipe text on stdin".into());
    }
    let mut s = String::new();
    std::io::stdin().read_to_string(&mut s).map_err(|e| e.to_string())?;
    Ok(s)
}

/// Body for a new note: --body, else piped stdin, else an empty note.
fn body_or_empty(body: Option<String>) -> Result<String, String> {
    if body.is_none() && std::io::stdin().is_terminal() {
        return Ok(String::new());
    }
    body_or_stdin(body)
}

/// Turns what the user typed at the "Note name" prompt into a vault-relative path.
fn note_path_from_name(name: &str) -> Result<String, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("no name given, nothing created".into());
    }
    if name.starts_with('/') || name.starts_with('\\') || name.split(['/', '\\']).any(|part| part == "..") {
        return Err("the name must stay inside the vault (no leading / and no ..)".into());
    }
    Ok(if name.to_lowercase().ends_with(".md") { name.to_string() } else { format!("{name}.md") })
}

fn prompt_note_name(vault: &std::path::Path) -> Result<String, String> {
    use std::io::Write;
    let vault_name = vault.file_name().and_then(|n| n.to_str()).unwrap_or("vault");
    eprint!("New note in \"{vault_name}\". Name: ");
    let _ = std::io::stderr().flush();
    let mut name = String::new();
    std::io::stdin().read_line(&mut name).map_err(|e| e.to_string())?;
    note_path_from_name(&name)
}

fn plan(cmd: Cmd, vault: &std::path::Path) -> Result<(&'static str, Value), String> {
    Ok(match cmd {
        Cmd::Append { path, body } => {
            let add = body_or_stdin(body)?;
            let current = inkwell_mcp::call_tool("read_note", &json!({ "path": path }), vault);
            let (text, is_err) = inkwell_mcp::result_text(&current);
            if is_err {
                return Err(text);
            }
            // read_note answers "# <full path>\n\n<body>".
            let old = text.split_once("\n\n").map_or("", |(_, b)| b);
            let sep = if old.is_empty() || old.ends_with('\n') { "" } else { "\n" };
            ("update_note", json!({ "path": path, "content": format!("{old}{sep}{add}") }))
        }
        Cmd::Rm { .. } | Cmd::Completions { .. } => unreachable!("handled in main"),
        Cmd::Boards { board: None, .. } => ("list_boards", json!({})),
        Cmd::Boards { board: Some(b), column } => ("list_board_tasks", compact(json!({ "board": b, "column": column }))),
        Cmd::Board(BoardCmd::New { name, columns }) => (
            "create_board",
            if columns.is_empty() { json!({ "name": name }) } else { json!({ "name": name, "columns": columns }) },
        ),
        Cmd::Board(BoardCmd::Rename { board, name }) => ("rename_board", json!({ "board": board, "name": name })),
        Cmd::Board(BoardCmd::Rm { board }) => ("delete_board", json!({ "board": board })),
        Cmd::Task(TaskCmd::Show { id }) => ("read_board_task", json!({ "id": id })),
        Cmd::Task(TaskCmd::New { board, title, column, priority, due }) => (
            "create_board_task",
            compact(json!({ "board": board, "title": title, "column": column, "priority": priority, "due_date": due })),
        ),
        Cmd::Task(TaskCmd::Move { id, column }) => ("update_board_task", json!({ "id": id, "column": column })),
        Cmd::Task(TaskCmd::Comment { id, text }) => ("comment_on_board_task", json!({ "id": id, "content": text })),
        Cmd::Task(TaskCmd::Rm { id }) => ("delete_board_task", json!({ "id": id })),
        Cmd::Cal(CalCmd::Ls { from, to }) => ("list_calendar_events", compact(json!({ "from": from, "to": to }))),
        Cmd::Cal(CalCmd::Add { title, date, start, end, notes }) => (
            "create_calendar_event",
            compact(json!({ "title": title, "date": date, "start_time": start, "end_time": end, "notes": notes })),
        ),
        Cmd::Cal(CalCmd::Done { id }) => ("update_calendar_event", json!({ "id": id, "done": true })),
        Cmd::Cal(CalCmd::Rm { id }) => ("delete_calendar_event", json!({ "id": id })),
        Cmd::Vault => ("get_vault_info", json!({})),
        Cmd::Ls { folder } => ("list_notes", json!({ "folder": folder.unwrap_or_default() })),
        Cmd::Cat { path, .. } => ("read_note", json!({ "path": path })),
        Cmd::New { path, body } => (
            "create_note",
            json!({ "path": path.ok_or("new needs a path")?, "content": body_or_empty(body)? }),
        ),
        Cmd::Write { path, body } => ("update_note", json!({ "path": path, "content": body_or_stdin(body)? })),
        Cmd::Mv { from, to } => ("move_note", json!({ "from": from, "to": to })),
        Cmd::Search { query } => {
            ("search_notes", json!({ "query": query.ok_or("search needs a query")? }))
        }
    })
}

fn main() -> ExitCode {
    let cli = Cli::parse();
    // Completions need no vault.
    if let Cmd::Completions { shell } = &cli.command {
        use clap::CommandFactory;
        clap_complete::generate(*shell, &mut Cli::command(), "inkwell", &mut std::io::stdout());
        return ExitCode::SUCCESS;
    }
    let vault = match cli.vault.map(Ok).unwrap_or_else(inkwell_mcp::active_vault) {
        Ok(v) if v.is_dir() => v,
        Ok(v) => return fail(&format!("not a folder: {}", v.display())),
        Err(e) => return fail(&e),
    };
    let mut command = cli.command;
    if let Cmd::Rm { path, yes } = &command {
        if !*yes && !(std::io::stdin().is_terminal() && confirm_no_default(&format!("Move \"{path}\" to trash? [y/N] "))) {
            return fail("not removed (pass --yes to skip the prompt)");
        }
        return match inkwell_mcp::trash_note(&vault, path) {
            Ok(full) => {
                if !cli.json {
                    let rel = full.strip_prefix(&vault).unwrap_or(&full).display().to_string();
                    let p = ui::Paint(ui::colour_enabled());
                    println!("{} Moved {} to trash {}", p.green("✓"), p.bold(&rel), p.dim("(restore from the app's Trash view)"));
                }
                ExitCode::SUCCESS
            }
            Err(e) => fail(&e),
        };
    }
    if let Cmd::Search { query: query @ None } = &mut command {
        if !std::io::stdin().is_terminal() || !std::io::stdout().is_terminal() {
            return fail("search needs a query when not run in a terminal");
        }
        match interactive::search(&vault) {
            Ok(Some(q)) => *query = Some(q),
            Ok(None) => return ExitCode::SUCCESS, // cancelled
            Err(e) => return fail(&e.to_string()),
        }
    }
    if let Cmd::New { path: path @ None, .. } = &mut command {
        if !std::io::stdin().is_terminal() {
            return fail("new needs a path when not run in a terminal");
        }
        match prompt_note_name(&vault) {
            Ok(p) => *path = Some(p),
            Err(e) => return fail(&e),
        }
    }
    if let Cmd::Write { path, body: body @ None } = &mut command {
        if std::io::stdin().is_terminal() {
            match edit_note(&vault, path) {
                Ok(Some(text)) => *body = Some(text),
                Ok(None) => return ExitCode::SUCCESS,
                Err(e) => return fail(&e),
            }
        }
    }
    let kind = kind_of(&command);
    let (tool, args) = match plan(command, &vault) {
        Ok(p) => p,
        Err(e) => return fail(&e),
    };
    let result = inkwell_mcp::call_tool(tool, &args, &vault);
    let (text, is_err) = inkwell_mcp::result_text(&result);
    let paint = ui::Paint(ui::colour_enabled());
    if cli.json {
        // Machine-readable: the tool's own text on stdout, errors on stderr with a failing exit code.
        if is_err { eprintln!("{text}"); } else { println!("{text}"); }
    } else if is_err {
        eprintln!("{}", ui::error_line(ui::Paint(std::io::stderr().is_terminal()), &text));
    } else if paint.0 {
        // A person is reading a terminal: tidy layout and colour. Piped output stays plain.
        println!("{}", ui::render(kind, &text, &vault, paint));
    } else {
        println!("{text}");
    }
    if is_err { ExitCode::FAILURE } else { ExitCode::SUCCESS }
}

/// Opens the note's current body in the editor. Returns the new body, or None
/// when there is nothing to save (unchanged, or the user backed out).
fn edit_note(vault: &std::path::Path, path: &str) -> Result<Option<String>, String> {
    let current = inkwell_mcp::call_tool("read_note", &json!({ "path": path }), vault);
    let (text, is_err) = inkwell_mcp::result_text(&current);
    if is_err {
        return Err(text);
    }
    // read_note answers "# <full path>\n\n<body>".
    let body = text.split_once("\n\n").map_or("", |(_, b)| b);
    let name = std::path::Path::new(path).file_name().and_then(|n| n.to_str()).unwrap_or("note");
    match editor::edit(body, name)? {
        editor::Outcome::Saved(t) => {
            eprintln!("{}", change_summary(body, &t));
            if confirm("Save these changes? [Y/n] ") { Ok(Some(t)) } else { Err("cancelled, note left as it was".into()) }
        }
        editor::Outcome::Unchanged => {
            eprintln!("No changes, note left as it was.");
            Ok(None)
        }
        editor::Outcome::Aborted => Err("editor exited with an error, note left as it was".into()),
    }
}

/// "Body: 12 → 15 lines, 140 → 190 words"
fn change_summary(old: &str, new: &str) -> String {
    let (ol, nl) = (old.lines().count(), new.lines().count());
    let (ow, nw) = (old.split_whitespace().count(), new.split_whitespace().count());
    format!("Body: {ol} → {nl} lines, {ow} → {nw} words")
}

/// Enter or "y" means yes; anything starting with "n" means no. Reads one line.
fn confirm(prompt: &str) -> bool {
    use std::io::Write;
    eprint!("{prompt}");
    let _ = std::io::stderr().flush();
    let mut answer = String::new();
    if std::io::stdin().read_line(&mut answer).is_err() {
        return false;
    }
    is_yes(&answer)
}

/// Only an explicit "y" or "yes" means yes (for destructive actions).
fn confirm_no_default(prompt: &str) -> bool {
    use std::io::Write;
    eprint!("{prompt}");
    let _ = std::io::stderr().flush();
    let mut answer = String::new();
    std::io::stdin().read_line(&mut answer).is_ok() && matches!(answer.trim().to_lowercase().as_str(), "y" | "yes")
}

fn is_yes(answer: &str) -> bool {
    !answer.trim().to_lowercase().starts_with('n')
}

fn kind_of(cmd: &Cmd) -> ui::Kind {
    use ui::Kind;
    match cmd {
        Cmd::Vault => Kind::Vault,
        Cmd::Ls { .. } => Kind::Ls,
        Cmd::Search { .. } => Kind::Search,
        Cmd::Cat { raw, .. } => Kind::Cat { raw: *raw },
        Cmd::Boards { board: None, .. } => Kind::Boards,
        Cmd::Boards { .. } => Kind::BoardTasks,
        Cmd::Task(TaskCmd::Show { .. }) => Kind::TaskShow,
        Cmd::Cal(CalCmd::Ls { .. }) => Kind::CalLs,
        Cmd::Write { .. } | Cmd::Append { .. } | Cmd::Mv { .. } | Cmd::New { .. } | Cmd::Board(_) | Cmd::Task(_) | Cmd::Cal(_) => Kind::Done,
        _ => Kind::Plain,
    }
}

fn fail(msg: &str) -> ExitCode {
    eprintln!("{}", ui::error_line(ui::Paint(std::io::stderr().is_terminal()), msg));
    ExitCode::FAILURE
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(vault: &std::path::Path, tool: &str, args: Value) -> (String, bool) {
        inkwell_mcp::result_text(&inkwell_mcp::call_tool(tool, &args, vault))
    }

    #[test]
    fn note_round_trip() {
        let vault = std::env::temp_dir().join(format!("inkwell-cli-{}", std::process::id()));
        std::fs::create_dir_all(&vault).unwrap();

        let (_, e) = run(&vault, "create_note", json!({ "path": "a.md", "content": "hello world" }));
        assert!(!e);
        assert!(run(&vault, "read_note", json!({ "path": "a.md" })).0.contains("hello world"));
        assert!(!run(&vault, "update_note", json!({ "path": "a.md", "content": "changed text" })).1);
        assert!(run(&vault, "search_notes", json!({ "query": "CHANGED" })).0.contains("a.md"));
        assert!(!run(&vault, "move_note", json!({ "from": "a.md", "to": "dir/b.md" })).1);
        assert!(run(&vault, "list_notes", json!({})).0.contains("dir/b.md"));
        assert!(run(&vault, "read_note", json!({ "path": "a.md" })).1, "old path is gone");
        let _ = std::fs::remove_dir_all(&vault);
    }

    #[test]
    fn confirm_defaults_to_yes_and_summary_counts() {
        assert!(is_yes("\n") && is_yes("y\n") && is_yes("Yes"));
        assert!(!is_yes("n\n") && !is_yes("No"));
        assert_eq!(change_summary("a b\nc", "a b\nc d\ne"), "Body: 2 → 3 lines, 3 → 5 words");
    }

    #[test]
    fn typed_names_become_safe_vault_paths() {
        assert_eq!(note_path_from_name("  Ideas ").unwrap(), "Ideas.md");
        assert_eq!(note_path_from_name("work/plan.MD").unwrap(), "work/plan.MD");
        assert!(note_path_from_name("   ").is_err());
        assert!(note_path_from_name("../x").is_err());
        assert!(note_path_from_name("a/../../x").is_err());
        assert!(note_path_from_name("/etc/x").is_err());
    }

    #[test]
    fn plan_maps_commands_to_tools() {
        let (t, a) = plan(Cmd::Mv { from: "x.md".into(), to: "y.md".into() }, std::path::Path::new(".")).unwrap();
        assert_eq!((t, a["from"].as_str(), a["to"].as_str()), ("move_note", Some("x.md"), Some("y.md")));
        let (t, _) = plan(Cmd::New { path: Some("n.md".into()), body: Some("b".into()) }, std::path::Path::new(".")).unwrap();
        assert_eq!(t, "create_note");
    }

    #[test]
    fn board_task_and_calendar_commands_map_to_tools() {
        let here = std::path::Path::new(".");
        let (t, a) = plan(Cmd::Task(TaskCmd::New {
            board: "Work".into(), title: "T".into(), column: None, priority: Some("high".into()), due: None,
        }), here).unwrap();
        assert_eq!(t, "create_board_task");
        assert_eq!(a["priority"], "high");
        assert!(a.get("column").is_none() && a.get("due_date").is_none(), "unset flags are not sent");
        let (t, a) = plan(Cmd::Cal(CalCmd::Done { id: "e1".into() }), here).unwrap();
        assert_eq!((t, a["done"].as_bool()), ("update_calendar_event", Some(true)));
        let (t, _) = plan(Cmd::Boards { board: None, column: None }, here).unwrap();
        assert_eq!(t, "list_boards");
    }

    #[test]
    fn append_adds_a_newline_between_old_and_new_text() {
        let vault = std::env::temp_dir().join(format!("inkwell-cli-append-{}", std::process::id()));
        std::fs::create_dir_all(&vault).unwrap();
        std::fs::write(vault.join("n.md"), "one").unwrap();
        let (t, a) = plan(Cmd::Append { path: "n.md".into(), body: Some("two".into()) }, &vault).unwrap();
        assert_eq!((t, a["content"].as_str()), ("update_note", Some("one\ntwo")));
        let _ = std::fs::remove_dir_all(&vault);
    }
}
