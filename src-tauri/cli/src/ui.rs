//! Human-friendly rendering of tool output. The tools answer in plain prose
//! meant for AI clients; here we re-lay it out with colour, alignment and
//! grouping. Only used when a person is reading a terminal: piped output and
//! `--json` stay plain. Anything we can't parse falls back to the original text.

use unicode_width::UnicodeWidthStr;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Kind {
    Vault,
    Ls,
    Search,
    Cat { raw: bool },
    Boards,
    BoardTasks,
    TaskShow,
    CalLs,
    /// Create / update / move / delete confirmations.
    Done,
    Plain,
}

/// ANSI styling that can be switched off (tests, NO_COLOR, pipes).
#[derive(Clone, Copy)]
pub struct Paint(pub bool);

impl Paint {
    fn wrap(&self, code: &str, s: &str) -> String {
        if self.0 { format!("\x1b[{code}m{s}\x1b[0m") } else { s.to_string() }
    }
    pub fn bold(&self, s: &str) -> String { self.wrap("1", s) }
    pub fn dim(&self, s: &str) -> String { self.wrap("2", s) }
    pub fn red(&self, s: &str) -> String { self.wrap("31", s) }
    pub fn green(&self, s: &str) -> String { self.wrap("32", s) }
    pub fn yellow(&self, s: &str) -> String { self.wrap("33", s) }
    pub fn blue(&self, s: &str) -> String { self.wrap("34", s) }
    pub fn cyan(&self, s: &str) -> String { self.wrap("36", s) }
    pub fn bold_cyan(&self, s: &str) -> String { self.wrap("1;36", s) }
}

/// True when colour is appropriate: a terminal on stdout and NO_COLOR unset.
pub fn colour_enabled() -> bool {
    use std::io::IsTerminal;
    std::io::stdout().is_terminal() && std::env::var_os("NO_COLOR").map_or(true, |v| v.is_empty())
}

pub fn error_line(p: Paint, msg: &str) -> String {
    format!("{} {msg}", p.red(&p.bold("error:")))
}

fn count(n: &str, one: &str, many: &str) -> String {
    format!("{n} {}", if n == "1" { one } else { many })
}

fn pad(s: &str, width: usize) -> String {
    let w = UnicodeWidthStr::width(s);
    format!("{s}{}", " ".repeat(width.saturating_sub(w)))
}

fn rel(text: &str, vault: &str) -> String {
    let prefix = format!("{}/", vault.trim_end_matches('/'));
    text.replace(&prefix, "")
}

pub fn render(kind: Kind, text: &str, vault: &std::path::Path, p: Paint) -> String {
    let vault_s = vault.to_string_lossy();
    let text = rel(text, &vault_s);
    let out = match kind {
        Kind::Vault => vault_info(&text, p),
        Kind::Ls => ls(&text, p),
        Kind::Search => search(&text, p),
        Kind::Cat { raw } => cat(&text, p, raw),
        Kind::Boards => boards(&text, p),
        Kind::BoardTasks => board_tasks(&text, p),
        Kind::TaskShow => task_show(&text, p),
        Kind::CalLs => cal_ls(&text, p),
        Kind::Done => done(&text, p),
        Kind::Plain => None,
    };
    out.unwrap_or(text)
}

fn vault_info(text: &str, p: Paint) -> Option<String> {
    let field = |k: &str| text.lines().find_map(|l| l.strip_prefix(k)).map(str::trim);
    let (name, path, notes) = (field("Name:")?, field("Path:")?, field("Notes:")?);
    Some(format!("{}\n{}\n{}", p.bold(name), p.dim(path), notes.replace(" .md file(s)", " notes")))
}

fn term_width() -> usize {
    termimad::crossterm::terminal::size().ok().map(|(w, _)| w as usize).filter(|w| *w >= 30).unwrap_or(80)
}

/// Shortens to `max` display columns, ending in "…" when cut.
fn clip(s: &str, max: usize) -> String {
    if UnicodeWidthStr::width(s) <= max {
        return s.to_string();
    }
    let mut out = String::new();
    for c in s.chars() {
        if UnicodeWidthStr::width(out.as_str()) + 1 >= max { break; }
        out.push(c);
    }
    out.push('…');
    out
}

/// "plan-1797412879999" → ("plan", "-1797412879999"): generated timestamp suffixes are noise.
fn split_stamp(name: &str) -> (&str, &str) {
    match name.rfind('-') {
        Some(i) if name.len() - i > 9 && name[i + 1..].bytes().all(|b| b.is_ascii_digit()) => name.split_at(i),
        _ => (name, ""),
    }
}

fn ls(text: &str, p: Paint) -> Option<String> {
    let mut lines = text.lines();
    let head = lines.next()?;
    let total = head.strip_suffix(" notes found:")?;
    // Group by folder, keeping the tool's order. Root notes come first.
    let mut groups: Vec<(String, Vec<String>)> = Vec::new();
    for l in lines.filter(|l| !l.trim().is_empty()) {
        let (dir, file) = l.rsplit_once('/').unwrap_or(("", l));
        let name = file.strip_suffix(".md").unwrap_or(file).to_string();
        match groups.iter_mut().find(|(d, _)| d == dir) {
            Some((_, v)) => v.push(name),
            None => groups.push((dir.to_string(), vec![name])),
        }
    }
    groups.sort_by_key(|(d, _)| !d.is_empty());
    let room = term_width().saturating_sub(4);
    let mut out = vec![p.dim(&count(total, "note", "notes"))];
    for (dir, names) in &groups {
        out.push(String::new());
        if !dir.is_empty() {
            out.push(format!("{} {}", p.bold_cyan(&clip(dir, room)), p.dim(&names.len().to_string())));
        }
        for n in names {
            let (stem, stamp) = split_stamp(n);
            // Too long: shorten the readable part and keep the stamp, which tells similar notes apart.
            let stamp_w = UnicodeWidthStr::width(stamp);
            out.push(if stamp_w < room / 2 {
                format!("  {}{}", clip(stem, room - stamp_w), p.dim(stamp))
            } else {
                format!("  {}", clip(n, room))
            });
        }
    }
    Some(out.join("\n"))
}

fn search(text: &str, p: Paint) -> Option<String> {
    let mut lines = text.lines();
    let head = lines.next()?;
    let rest = head.strip_prefix("Found '")?;
    let (query, tail) = rest.split_once("' in ")?;
    let n = tail.strip_suffix(" note(s):")?;
    let mut out = vec![format!("{} {}", p.dim(&format!("{} match", count(n, "note", "notes"))), p.bold(&format!("\"{query}\""))), String::new()];
    for l in lines {
        if let Some(path) = l.strip_prefix("📄 ") {
            if out.len() > 2 { out.push(String::new()); }
            out.push(p.bold_cyan(path));
        } else if let Some((num, body)) = l.trim_start().strip_prefix('L').and_then(|r| r.split_once(": ")) {
            let body = if p.0 { crate::highlight::highlight(body, query) } else { body.to_string() };
            out.push(format!("  {} {}", p.dim(&format!("{num:>4} │")), body));
        } else if !l.trim().is_empty() {
            out.push(l.to_string());
        }
    }
    Some(out.join("\n"))
}

fn cat(text: &str, p: Paint, raw: bool) -> Option<String> {
    // read_note answers "# <path>\n\n<body>".
    let (head, body) = text.split_once("\n\n")?;
    let path = head.strip_prefix("# ")?;
    if raw || !p.0 {
        return Some(body.to_string());
    }
    let skin = termimad::MadSkin::default();
    let width = termimad::crossterm::terminal::size().map(|(w, _)| w as usize).unwrap_or(100).min(100);
    let rendered = skin.text(body, Some(width)).to_string();
    Some(format!("{}\n{}\n{}", p.dim(&format!("── {path} ──")), rendered.trim_end(), p.dim(&"─".repeat(UnicodeWidthStr::width(path) + 6))))
}

fn priority(p: Paint, level: &str) -> String {
    match level {
        "high" | "urgent" => p.red("▲ high"),
        "medium" => p.yellow("● med "),
        "low" => p.blue("▽ low "),
        other => p.dim(other),
    }
}

/// "btask-… | [To Do] Title | high priority | due 2026-12-31" → (id, column, title, priority, due)
fn parse_task(line: &str) -> Option<(String, String, String, String, Option<String>)> {
    let mut parts = line.trim().split(" | ");
    let id = parts.next()?.to_string();
    let titled = parts.next()?;
    let (col, title) = titled.strip_prefix('[')?.split_once("] ")?;
    let prio = parts.next()?.strip_suffix(" priority")?.to_string();
    let due = parts.next().and_then(|d| d.strip_prefix("due ")).map(str::to_string);
    Some((id, col.to_string(), title.to_string(), prio, due))
}

fn task_row(p: Paint, line: &str) -> Option<String> {
    let (id, _col, title, prio, due) = parse_task(line)?;
    let due = due.map(|d| format!("  {}", p.cyan(&format!("due {d}")))).unwrap_or_default();
    Some(format!("  {}  {}{}  {}", priority(p, &prio), title, due, p.dim(&id)))
}

fn boards(text: &str, p: Paint) -> Option<String> {
    let mut lines = text.lines();
    let n = lines.next()?.strip_suffix(" board(s):")?;
    let mut out = vec![p.dim(&count(n, "board", "boards")), String::new()];
    for l in lines.filter(|l| !l.trim().is_empty()) {
        let mut parts = l.splitn(3, " | ");
        let (id, name, cols) = (parts.next()?, parts.next()?, parts.next()?.strip_prefix("columns: ")?);
        let cols: Vec<String> = cols
            .split("), ")
            .map(|c| {
                let c = c.trim_end_matches(')');
                match c.rsplit_once(" (") {
                    Some((n, k)) => format!("{n} {}", p.bold(k)),
                    None => c.to_string(),
                }
            })
            .collect();
        out.push(format!("  {}  {}", p.bold(name), p.dim(id)));
        out.push(format!("    {}", cols.join(&p.dim("  ·  "))));
    }
    Some(out.join("\n"))
}

fn board_tasks(text: &str, p: Paint) -> Option<String> {
    let mut lines = text.lines();
    let title = lines.next()?.strip_prefix("Board: ")?;
    let mut out = vec![p.bold(title)];
    for l in lines {
        if let Some(h) = l.strip_prefix("## ") {
            out.push(String::new());
            let (name, count) = h.rsplit_once(" (").unwrap_or((h, ""));
            let colour = match name {
                n if n.eq_ignore_ascii_case("done") => p.green(&p.bold(name)),
                n if n.eq_ignore_ascii_case("in progress") => p.yellow(&p.bold(name)),
                _ => p.bold_cyan(name),
            };
            out.push(format!("{colour} {}", p.dim(count.trim_end_matches(')'))));
        } else if l.trim() == "(empty)" {
            out.push(p.dim("  —"));
        } else if !l.trim().is_empty() {
            out.push(task_row(p, l).unwrap_or_else(|| l.to_string()));
        }
    }
    Some(out.join("\n"))
}

fn task_show(text: &str, p: Paint) -> Option<String> {
    let mut lines = text.lines();
    let (id, col, title, prio, due) = parse_task(lines.next()?)?;
    let due = due.map(|d| format!("  {}", p.cyan(&format!("due {d}")))).unwrap_or_default();
    let mut out = vec![p.bold(&title), format!("{}  {}{}  {}", p.dim(&col), priority(p, &prio), due, p.dim(&id))];
    for l in lines {
        out.push(if let Some(b) = l.strip_prefix("Board: ") {
            p.dim(&format!("on {b}"))
        } else if l == "Description:" {
            p.bold("Description")
        } else if let Some(t) = l.strip_prefix("- [x] ") {
            format!("  {} {}", p.green("☑"), p.dim(t))
        } else if let Some(t) = l.strip_prefix("- [ ] ") {
            format!("  ☐ {t}")
        } else {
            l.to_string()
        });
    }
    Some(out.join("\n"))
}

fn cal_ls(text: &str, p: Paint) -> Option<String> {
    let mut lines = text.lines();
    let n = lines.next()?.strip_suffix(" event(s):")?;
    let mut out = vec![p.dim(&count(n, "event", "events"))];
    let mut day = String::new();
    for l in lines.filter(|l| !l.trim().is_empty()) {
        if let Some(note) = l.trim_start().strip_prefix("notes: ") {
            out.push(format!("             {}", p.dim(note)));
            continue;
        }
        let mut parts = l.splitn(3, " | ");
        let (id, when, title) = (parts.next()?, parts.next()?, parts.next()?);
        let (date, rest) = when.split_once(' ').unwrap_or((when, ""));
        let (time, span) = match rest.strip_prefix("→ ") {
            Some(r) => match r.split_once(' ') {
                Some((end, t)) => (t.to_string(), format!(" → {end}")),
                None => (String::new(), format!(" → {r}")),
            },
            None => (rest.to_string(), String::new()),
        };
        if date != day {
            out.push(String::new());
            out.push(p.bold_cyan(&format!("{date}{span}")));
            day = date.to_string();
        }
        let time = if time.contains("all day") || time.is_empty() { "all day".to_string() } else { time };
        let (title, done) = match title.strip_suffix(" [done]") {
            Some(t) => (p.dim(&format!("{t} ✓")), true),
            None => (title.to_string(), false),
        };
        let _ = done;
        out.push(format!("  {}  {}  {}", p.dim(&pad(&time, 11)), title, p.dim(id)));
    }
    Some(out.join("\n"))
}

fn done(text: &str, p: Paint) -> Option<String> {
    let tick = p.green("✓");
    if let Some(rest) = text.strip_prefix("Moved note:") {
        let get = |k: &str| rest.lines().find_map(|l| l.trim().strip_prefix(k)).map(str::trim);
        let (from, to) = (get("from:")?, get("to:")?);
        return Some(format!("{tick} Moved {} → {}\n{}", p.bold(from), p.bold(to), p.dim("Links written as [[Note name]] are not rewritten.")));
    }
    let mut lines = text.lines();
    let first = lines.next()?;
    let line = if let Some(path) = first.strip_prefix("Created note at: ") {
        format!("{tick} Created {}", p.bold(path))
    } else if let Some(path) = first.strip_prefix("Updated note at: ") {
        format!("{tick} Updated {}", p.bold(path))
    } else if let Some((verb, rest)) = first.split_once(": ").filter(|(v, _)| matches!(*v, "Created" | "Updated" | "Deleted")) {
        // "btask-… | [To Do] Title | …" or "cal-… | date | title"
        let pretty = task_row(p, rest).map(|r| r.trim_start().to_string()).unwrap_or_else(|| {
            let mut f = rest.split(" | ");
            match (f.next(), f.next(), f.next()) {
                (Some(id), Some(when), Some(title)) => format!("{}  {}  {}", p.bold(title), when, p.dim(id)),
                _ => rest.to_string(),
            }
        });
        format!("{tick} {verb} {pretty}")
    } else if first.starts_with("Created ") || first.starts_with("Renamed ") || first.starts_with("Deleted ") {
        format!("{tick} {first}")
    } else {
        return None;
    };
    let tail: Vec<&str> = lines.filter(|l| !l.trim().is_empty()).collect();
    Some(if tail.is_empty() { line } else { format!("{line}\n{}", p.dim(&tail.join("\n"))) })
}

#[cfg(test)]
mod tests {
    use super::*;
    const OFF: Paint = Paint(false);
    fn r(kind: Kind, text: &str) -> String { render(kind, text, std::path::Path::new("/v"), OFF) }

    #[test]
    fn ls_groups_dirs() {
        assert_eq!(r(Kind::Ls, "3 notes found:\n\nd/b.md\na.md\nd/c-1797264691835.md"), "3 notes\n\n  a\n\nd 2\n  b\n  c-1797264691835");
        let long = format!("d/{}.md", "x".repeat(200));
        assert!(r(Kind::Ls, &format!("1 notes found:\n\n{long}")).lines().all(|l| UnicodeWidthStr::width(l) <= 80));
    }

    #[test]
    fn search_reformats_matches() {
        let out = r(Kind::Search, "Found 'hi' in 1 note(s):\n\n📄 a.md\n  L2: hi there");
        assert_eq!(out, "1 note match \"hi\"\n\na.md\n     2 │ hi there");
    }

    #[test]
    fn cat_strips_header_and_vault_prefix() {
        assert_eq!(r(Kind::Cat { raw: false }, "# /v/a.md\n\nbody"), "body");
    }

    #[test]
    fn board_tasks_and_task_rows() {
        let t = "Board: Work\n\n## To Do (1)\n  btask-1 | [To Do] Ship | high priority | due 2026-12-31\n\n## Done (0)\n  (empty)";
        assert_eq!(r(Kind::BoardTasks, t), "Work\n\nTo Do 1\n  ▲ high  Ship  due 2026-12-31  btask-1\n\nDone 0\n  —");
    }

    #[test]
    fn calendar_groups_by_day() {
        let t = "2 event(s):\n\ncal-1 | 2026-12-25 12:00 | Lunch\ncal-2 | 2026-12-25 (all day) | Holiday [done]";
        let out = r(Kind::CalLs, t);
        assert!(out.contains("2026-12-25\n  12:00") && out.matches("2026-12-25").count() == 1, "{out}");
        assert!(out.contains("all day") && out.contains("Holiday ✓"));
    }

    #[test]
    fn confirmations_are_short() {
        assert_eq!(r(Kind::Done, "Created note at: /v/a.md"), "✓ Created a.md");
        assert!(r(Kind::Done, "Moved note:\n  from: /v/a.md\n  to:   /v/c.md\nLinks x").starts_with("✓ Moved a.md → c.md"));
        assert!(r(Kind::Done, "Created: btask-1 | [To Do] Docs | medium priority").contains("Docs"));
    }

    #[test]
    fn unknown_text_passes_through() {
        assert_eq!(r(Kind::Ls, "weird"), "weird");
        assert_eq!(r(Kind::Boards, "No boards in this vault."), "No boards in this vault.");
    }
}
