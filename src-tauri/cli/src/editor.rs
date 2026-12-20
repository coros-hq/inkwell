//! Edit text in the user's editor, like `git commit` does. Defaults to nano,
//! which prints its own shortcut bar, so nobody needs to know any keys.

use std::fs;
use std::process::Command;

pub enum Outcome {
    /// The editor exited cleanly and the text changed.
    Saved(String),
    /// The editor exited cleanly but nothing changed.
    Unchanged,
    /// The editor exited with an error (in vim, `:cq`): the user backed out.
    Aborted,
}

/// `$VISUAL`, then `$EDITOR`, then nano, then vi (always present on unix).
fn editor_command() -> String {
    ["VISUAL", "EDITOR"]
        .iter()
        .find_map(|k| std::env::var(k).ok().filter(|v| !v.trim().is_empty()))
        .unwrap_or_else(|| if on_path("nano") { "nano".into() } else { "vi".into() })
}

fn on_path(program: &str) -> bool {
    std::env::var_os("PATH")
        .map(|paths| std::env::split_paths(&paths).any(|dir| dir.join(program).is_file()))
        .unwrap_or(false)
}

/// Opens `initial` in the editor. `name` becomes the temp file's name so the
/// editor can show it; it ends in `.md` for markdown highlighting.
pub fn edit(initial: &str, name: &str) -> Result<Outcome, String> {
    edit_with(&editor_command(), initial, name)
}

pub fn edit_with(command: &str, initial: &str, name: &str) -> Result<Outcome, String> {
    let mut words = command.split_whitespace();
    let program = words.next().ok_or("no editor configured")?;

    let dir = std::env::temp_dir().join(format!("inkwell-edit-{}", std::process::id()));
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(format!("{}.md", name.trim_end_matches(".md").replace('/', "-")));
    fs::write(&file, initial).map_err(|e| e.to_string())?;

    let status = Command::new(program).args(words).arg(&file).status();
    let edited = fs::read_to_string(&file);
    let _ = fs::remove_dir_all(&dir);

    let status = status.map_err(|e| format!("could not start '{program}': {e}"))?;
    if !status.success() {
        return Ok(Outcome::Aborted);
    }
    let edited = edited.map_err(|e| e.to_string())?;
    // Editors add a trailing newline; that alone isn't a change.
    Ok(if edited.trim_end() == initial.trim_end() { Outcome::Unchanged } else { Outcome::Saved(edited) })
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    fn fake_editor(body: &str) -> String {
        let dir = std::env::temp_dir().join(format!("inkwell-fake-editor-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let script = dir.join(format!("ed-{}.sh", body.len()));
        fs::write(&script, format!("#!/bin/sh\n{body}\n")).unwrap();
        fs::set_permissions(&script, fs::Permissions::from_mode(0o755)).unwrap();
        script.to_string_lossy().into_owned()
    }

    #[test]
    fn saved_unchanged_and_aborted() {
        let append = fake_editor("printf 'more' >> \"$1\"");
        match edit_with(&append, "start\n", "a.md").unwrap() {
            Outcome::Saved(t) => assert_eq!(t, "start\nmore"),
            _ => panic!("expected Saved"),
        }
        let noop = fake_editor("exit 0");
        assert!(matches!(edit_with(&noop, "same\n", "a.md").unwrap(), Outcome::Unchanged));
        let quit = fake_editor("printf 'x' >> \"$1\"; exit 1");
        assert!(matches!(edit_with(&quit, "same", "a.md").unwrap(), Outcome::Aborted));
        assert!(edit_with("definitely-not-an-editor-xyz", "", "a.md").is_err());
    }
}
