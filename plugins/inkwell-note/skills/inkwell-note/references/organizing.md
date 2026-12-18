# Organizing a vault

**Folders say where things live. Tags say what they are about.** Tags are applied to folders in the inkwell app (Tags section of the sidebar), not to individual notes, and no tool sets them. Five to ten meaningful tags beat fifty vague ones.

`move_note` can move and rename notes inside the vault. You cannot delete notes or set tags; the user does those in the app. Your job is to **audit and propose first**, then apply only what the user approves.

## Audit procedure

1. `get_vault_info`, then `list_notes`. For a large vault, work one folder at a time with the `folder` argument.
2. Look for:
   - **Loose notes** at the vault root that belong in a folder.
   - **Vague titles** (`Untitled`, `notes`, `New note 3`).
   - **Likely duplicates**: similar titles, or `search_notes` hits for the same phrase in several files. `read_note` both before calling them duplicates.
   - **Oversized notes** covering several unrelated ideas.
   - **Folders** that are near-empty, or that mix topics.
   - **Orphans**: notes nothing links to, when the vault clearly uses `[[links]]`.
3. Keep reads proportionate. Skim titles first and read only the notes you need to judge.

## Present the plan

Give the user a short, grouped list, for example:

- **Move:** `Q3 plan.md` → `projects/`
- **Rename:** `notes.md` → `Hiring pipeline.md`
- **Merge:** `Standup 12-03.md` and `Standup 12-03 (2).md`
- **Split:** `Everything about launch.md` into three notes
- **Suggested tags:** `#client` on `clients/`, `#archive` on `old/`

Mark which items you can do yourself (move, rename, merge, split, add links) and which the user must do in the app (delete, tag).

Wait for approval before doing anything.

## Doing the approved work

- **Move or rename:** `search_notes` for the old note name first. If other notes link to it with `[[Old name]]`, list them and offer to update those links (read, change only the link, write back) before or right after the move. Move one folder's worth at a time.
- **Merge:** create or extend the target note, copy content across, then tell the user which source note to delete. Never claim you deleted it.
- **Split:** `create_note` for each new note first, then `update_note` the original to leave a short summary with `[[links]]` to the new notes.
- **Add links:** read both notes, add `[[Target]]` where the relationship is real, and keep everything else unchanged.
- Do one logical change at a time and confirm what changed after each.

## Do not

- Restructure the whole vault in one pass.
- Delete content because it looks stale. Ask.
- Create index or "map of content" notes the user did not ask for.
