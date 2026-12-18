# Capture and review workflows

Always `get_vault_info` first. Search for an existing note before creating one.

## Meeting notes

Folder `meetings/`, file `YYYY-MM-DD Topic.md` (use the real date; ask if you do not know it).

```
# Topic, YYYY-MM-DD

**Attendees:** names
**Goal:** one line

## Decisions
- ...

## Action items
- [ ] Owner: task (due date if given)

## Notes
...

## Open questions
- ...
```

Only include what the user told you or what is in the material they gave you. Leave out empty sections. Never invent attendees, decisions or due dates.

## Daily note

File `journal/YYYY-MM-DD.md`. If it exists, `read_note` and add to it. Do not create a second one.

Sections: **Today** (tasks as `- [ ]`), **Notes**, **Done**. Keep it short.

## Weekly review

1. `list_notes` and `read_note` the notes changed this week (ask the user for the date range if unclear; frontmatter dates are not shown by `read_note`, so use titles, folders and what the user says).
2. If boards are in use: `list_boards`, then `list_board_tasks` for the relevant board.
3. Write one note, `reviews/YYYY-Www.md`, with: **What got done**, **What is still open**, **Decisions**, **Next week**. Link the notes you drew from with `[[ ]]`.
4. Offer, do not do, any follow-up (archiving, new tasks).

## Notes to board tasks

1. `read_note` and pull out the action items. Show the user the list.
2. `list_boards` and ask which board and column if there is more than one reasonable choice.
3. After a yes, `create_board_task` for each item, one call each. Use the item text as the `title`, put the note's name in `description` so it can be traced back, and set `due_date` (YYYY-MM-DD) and `assignee` only when the note states them.
4. Report the tasks created. Do not edit the source note's checkboxes unless asked.

## Notes to calendar events

1. Extract only items with a real date or time. Do not guess dates from words like "soon".
2. Show the proposed events, wait for a yes, then `create_calendar_event` for each (`title` and `date` as YYYY-MM-DD are required; add `start_time`/`end_time` as 24-hour HH:MM only when given, otherwise it is an all-day event).
3. Check `list_calendar_events` first when the user mentions a day that may already be busy.

## Quick capture

When the user dictates something to remember: pick one note (`inbox.md` is a good default, created if missing), append it as a dated bullet, and keep their wording. Read the note first and send back the full body.
