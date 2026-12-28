//! Marks every case-insensitive occurrence of a query in a line with ANSI colour.

const ON: &str = "\x1b[1;30;43m"; // bold black on yellow
const OFF: &str = "\x1b[0m";

/// One lowercase char per input char, so indexes line up with the original.
fn fold(c: char) -> char {
    let mut lower = c.to_lowercase();
    match (lower.next(), lower.next()) {
        (Some(l), None) => l,
        _ => c,
    }
}

/// Returns `line` with each match of `query` wrapped in colour codes.
pub fn highlight(line: &str, query: &str) -> String {
    let needle: Vec<char> = query.chars().map(fold).collect();
    if needle.is_empty() {
        return line.to_string();
    }
    let chars: Vec<char> = line.chars().collect();
    let folded: Vec<char> = chars.iter().copied().map(fold).collect();

    let mut out = String::with_capacity(line.len() + 16);
    let mut i = 0;
    while i < chars.len() {
        if folded[i..].starts_with(&needle) {
            out.push_str(ON);
            out.extend(&chars[i..i + needle.len()]);
            out.push_str(OFF);
            i += needle.len();
        } else {
            out.push(chars[i]);
            i += 1;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn marks_all_matches_case_insensitively_and_keeps_original_case() {
        assert_eq!(highlight("Hello hello", "HEL"), format!("{ON}Hel{OFF}lo {ON}hel{OFF}lo"));
    }

    #[test]
    fn leaves_other_lines_alone() {
        assert_eq!(highlight("nothing here", "xyz"), "nothing here");
        assert_eq!(highlight("abc", ""), "abc");
    }

    #[test]
    fn handles_non_ascii() {
        assert_eq!(highlight("Crème brûlée", "BRÛ"), format!("Crème {ON}brû{OFF}lée"));
    }
}
