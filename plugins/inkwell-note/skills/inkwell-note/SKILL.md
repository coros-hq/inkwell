---
name: inkwell-note
description: Use when working with notes in an inkwell vault through the inkwell MCP server (or any MCP client connected to inkwell). Covers writing well-structured notes with inkwell's chart, table, tabs and link syntax, organizing or auditing a vault, capture and review workflows (meeting notes, daily or weekly review, notes to board tasks and calendar events), and the safety rules for reading and overwriting notes. Trigger on requests to write, clean up, summarize, link, organize, or review notes.
---

# inkwell-note

Inkwell stores notes as plain `.md` files in a vault folder. The MCP server gives you notes, boards and calendar tools. This skill says how to use them without losing the user's work.

## Safety rules (always)

1. **Call `get_vault_info` first** and tell the user which vault you are working in. Never assume.
2. **Read before you overwrite.** `update_note` replaces the whole body. Call `read_note`, change only what the user asked for, and send back the full body with everything else intact.
3. **Never write frontmatter yourself.** `create_note` adds `id`, `created`, `updated`, `pinned`, `tags`; `update_note` keeps it. Pass only the markdown body.
4. **Confirm before bulk or destructive work.** More than 3 notes, or any rewrite that removes content: show the plan, wait for a yes.
5. **Moving:** `move_note` moves or renames a note inside the vault and never overwrites. It does not rewrite `[[links]]`, so search for the old name first and tell the user what may break. **You cannot delete notes**: say so and give the user the steps to do it in the app.
6. **Paths:** an absolute path is used as given. A relative path (`ideas/foo.md`) lands in the active vault. `create_note` refuses to overwrite an existing file.
7. Pass the optional `request` argument on every call: one short line of what the user asked, the same text for every call in that request. Inkwell shows it in its activity sidebar.

## What to do

| The user wants | Read |
|---|---|
| A new note, a rewrite, a clearer or better-structured note, a chart, table, tabs or links | [references/writing.md](references/writing.md) |
| Tidy, audit, deduplicate or restructure the vault | [references/organizing.md](references/organizing.md) |
| Meeting notes, a daily or weekly review, notes turned into tasks or events | [references/workflows.md](references/workflows.md) |

Read only the file that matches the request.

## Defaults

- Match the user's language and tone. Do not translate their notes.
- Write notes the way a person would type them: no emojis, no em dashes or double hyphens (`--`) used as dashes, and no filler openers or closers. Use a comma, colon, period or parentheses instead. Plain `-` list bullets and `---` table rows are fine. Applies to titles, headings and body text, including edits to existing notes.
- Keep their wording when editing. Fix structure, not voice, unless they ask for a rewrite.
- Before creating a note, `search_notes` for an existing one on the same topic. Prefer extending it.
- After writing, say what you created or changed, with the path.
