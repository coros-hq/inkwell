# Writing notes in inkwell

## Shape of a good note

- **One idea per note.** Link to related notes instead of building a giant document.
- **Title = file name.** Use a specific, searchable name: `Q3 launch plan.md`, not `notes.md` or `Untitled 4.md`. Put it in a folder that says where it lives (`projects/`, `meetings/`).
- Start the body with a `# Title` heading, then a one or two line summary, then sections with `##`.
- Short paragraphs, bullets for lists, `- [ ]` for tasks, bold for the few things that must not be missed.
- Put decisions and open questions in their own sections so they are easy to find later.
- No emojis, no em dashes or `--`, and no decorative flourishes. Plain, specific sentences read as written by a person.
- Do not pad. If the user's note is already clear, leave it alone.

## Inkwell syntax

All of these render in inkwell's preview. Elsewhere they show as plain code blocks, so use them where they help and not by default.

### Links to other notes

- `[[Target]]`, `[[Target|alias]]`, `[[Target#Heading]]`: resolved by file name (or vault-relative path), case-insensitive, falling back to the note title. Use this when writing.
- `[@Title](note://note-id)`: an id-based reference inkwell inserts from the `@` picker. Only use it if you have read the target's `id`; otherwise use `[[ ]]`.
- Check the target exists (`list_notes` or `search_notes`) before linking. Do not invent links.

### Table (database style)

A fenced `table` block holding JSON. Column types: `text`, `number`, `select`, `checkbox`, `date`, `url`. Select cells store the option **id**.

````
```table
{
  "title": "Reading list",
  "columns": [
    { "id": "c1", "name": "Title", "type": "text" },
    { "id": "c2", "name": "Status", "type": "select",
      "options": [{ "id": "o1", "label": "Reading", "color": "blue" }] }
  ],
  "rows": [
    { "id": "r1", "cells": { "c1": "Dune", "c2": "o1" } }
  ]
}
```
````

For a simple grid with no types, a plain Markdown table is fine and survives in any editor.

### Chart

Fenced `chart` block, Chart.js-shaped JSON. Types: `bar`, `line`, `area`, `pie`, `donut`.

````
```chart
{ "type": "bar", "labels": ["Mon", "Tue"], "datasets": [{ "label": "Sales", "data": [10, 20] }] }
```
````

Only chart numbers the user gave you or that you computed from their notes. Say where the numbers came from.

### Tabs

Fenced `tabs` block. Each tab's `content` is markdown inside a JSON string, so newlines are `\n` and quotes are escaped. `active` is the index of the open tab.

````
```tabs
{ "active": 0, "tabs": [ { "id": "a1", "title": "Overview", "content": "# Hi\n\nText" }, { "id": "b2", "title": "Notes", "content": "" } ] }
```
````

Keep the JSON on one line. Give each tab a unique short `id`. If you need to edit an existing tabs block, read it, change only the field you need, and keep the other tabs byte for byte.

## Editing an existing note

1. `read_note`.
2. Make the smallest change that does what was asked.
3. `update_note` with the full body, unchanged parts identical, including any `chart`, `table` and `tabs` blocks.
4. Report what changed.

Never re-type a JSON block from memory. Copy it from what you read.
