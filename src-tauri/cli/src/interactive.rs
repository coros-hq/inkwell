//! Live search prompt: type a query, results refresh once typing pauses.

use crossterm::{
    cursor::{Hide, MoveTo, Show},
    event::{poll, read, Event, KeyCode, KeyEventKind, KeyModifiers},
    execute, queue,
    style::Print,
    terminal::{self, Clear, ClearType},
};
use crate::highlight::highlight;
use serde_json::json;
use std::io::{self, Write};
use std::path::Path;
use std::time::Duration;

/// How long typing must pause before the search runs.
const DEBOUNCE: Duration = Duration::from_millis(250);

/// Restores the terminal even if we exit through an error or panic.
struct RawGuard;

impl RawGuard {
    fn enter() -> io::Result<Self> {
        terminal::enable_raw_mode()?;
        Ok(RawGuard)
    }
}

impl Drop for RawGuard {
    fn drop(&mut self) {
        let _ = execute!(io::stdout(), Show);
        let _ = terminal::disable_raw_mode();
    }
}

/// Runs the prompt. Returns the final query, or None if the user cancelled.
pub fn search(vault: &Path) -> io::Result<Option<String>> {
    let _guard = RawGuard::enter()?;
    let mut out = io::stdout();
    let mut query = String::new();
    let mut body = hint("Type to search. Enter to finish, Esc to cancel.");
    let mut dirty = false;
    render(&mut out, &query, &body)?;

    loop {
        if poll(DEBOUNCE)? {
            if let Event::Key(key) = read()? {
                if key.kind == KeyEventKind::Release {
                    continue;
                }
                let ctrl = key.modifiers.contains(KeyModifiers::CONTROL);
                match key.code {
                    KeyCode::Esc => return finish(&mut out, None),
                    KeyCode::Char('c') | KeyCode::Char('d') if ctrl => return finish(&mut out, None),
                    KeyCode::Enter => {
                        let q = query.trim().to_string();
                        return finish(&mut out, (!q.is_empty()).then_some(q));
                    }
                    KeyCode::Char('u') if ctrl => query.clear(),
                    KeyCode::Backspace => {
                        query.pop();
                    }
                    KeyCode::Char(c) if !ctrl => query.push(c),
                    _ => continue,
                }
                dirty = true;
                render(&mut out, &query, &body)?; // echo keystrokes now, search later
            }
        } else if dirty {
            // Typing paused long enough: run the search once.
            dirty = false;
            body = if query.trim().is_empty() {
                hint("Type to search. Enter to finish, Esc to cancel.")
            } else {
                run_search(vault, query.trim())
            };
            render(&mut out, &query, &body)?;
        }
    }
}

fn hint(msg: &str) -> Vec<String> {
    vec![msg.to_string()]
}

fn run_search(vault: &Path, query: &str) -> Vec<String> {
    let result = inkwell_mcp::call_tool("search_notes", &json!({ "query": query }), vault);
    let (text, is_err) = inkwell_mcp::result_text(&result);
    let prefix = if is_err { "error: " } else { "" };
    format!("{prefix}{text}").lines().map(str::to_string).collect()
}

fn render(out: &mut impl Write, query: &str, body: &[String]) -> io::Result<()> {
    let (cols, rows) = terminal::size().unwrap_or((80, 24));
    queue!(out, Hide, MoveTo(0, 0), Clear(ClearType::All), Print(format!("search> {query}")))?;
    let room = rows.saturating_sub(3) as usize;
    for (i, line) in body.iter().take(room).enumerate() {
        // Clip first, then colour, so escape codes don't count towards the width.
        let clipped: String = line.chars().take(cols as usize).collect();
        queue!(out, MoveTo(0, i as u16 + 2), Print(highlight(&clipped, query.trim())))?;
    }
    if body.len() > room {
        queue!(out, MoveTo(0, rows.saturating_sub(1)), Print(format!("… {} more lines", body.len() - room)))?;
    }
    // Park the cursor after the typed text.
    let x = ("search> ".len() + query.chars().count()).min((cols as usize).saturating_sub(1)) as u16;
    queue!(out, MoveTo(x, 0), Show)?;
    out.flush()
}

fn finish(out: &mut impl Write, query: Option<String>) -> io::Result<Option<String>> {
    queue!(out, MoveTo(0, 0), Clear(ClearType::All), Show)?;
    out.flush()?;
    Ok(query)
}
