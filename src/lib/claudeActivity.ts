/**
 * The tool calls Claude Desktop made through inkwell's MCP server, which logs them
 * to `mcp-activity.jsonl` (see src-tauri/mcp-server/src/activity.rs). The chat
 * itself never reaches inkwell; `request` is Claude's own summary and may be empty.
 */
import { calendarDir } from './dataRoot'
import { isFileChange } from './fsWatchEvents'
import { t } from '../i18n'

const FILE = 'mcp-activity.jsonl'
/** Calls with the same summary stay together this long; unsummarised ones much less. */
const SAME_REQUEST_MS = 30 * 60_000
const NEARBY_MS = 2 * 60_000

export interface Activity {
  at: number
  tool: string
  request: string
  label: string
  kind: 'note' | 'task' | 'board' | 'event' | null
  target: string
  vault: string
  ok: boolean
}

export interface ActivityGroup {
  request: string
  /** Time of the latest call. */
  at: number
  items: Activity[]
}

export function parseActivity(text: string): Activity[] {
  return text.split('\n').flatMap((line) => {
    try {
      const a = JSON.parse(line) as Activity
      return typeof a?.tool === 'string' && typeof a.at === 'number' ? [a] : []
    } catch { return [] }
  })
}

/** Newest group first; the calls inside a group stay in the order they ran. */
export function groupActivity(entries: Activity[]): ActivityGroup[] {
  const groups: ActivityGroup[] = []
  for (const a of [...entries].sort((x, y) => x.at - y.at)) {
    const last = groups[groups.length - 1]
    const gap = last ? a.at - last.at : Infinity
    const joins = last && (a.request && last.request
      ? a.request === last.request && gap < SAME_REQUEST_MS
      : gap < NEARBY_MS)
    if (joins) {
      last.items.push(a)
      last.at = a.at
      last.request ||= a.request
    } else {
      groups.push({ request: a.request, at: a.at, items: [a] })
    }
  }
  return groups.reverse()
}

const VERBS: Record<string, [done: string, failed: string]> = {
  read_note: ['Read', 'read'],
  create_note: ['Created', 'create'],
  update_note: ['Updated', 'update'],
  move_note: ['Moved', 'move'],
  search_notes: ['Searched', 'search'],
  list_notes: ['Listed notes', 'list notes'],
  list_calendar_events: ['Checked the calendar', 'check the calendar'],
  create_calendar_event: ['Added event', 'add event'],
  update_calendar_event: ['Changed event', 'change event'],
  delete_calendar_event: ['Deleted event', 'delete event'],
  list_boards: ['Listed boards', 'list boards'],
  list_board_tasks: ['Checked board', 'check board'],
  create_board: ['Created board', 'create board'],
  rename_board: ['Renamed board', 'rename board'],
  delete_board: ['Deleted board', 'delete board'],
  create_board_task: ['Added task', 'add task'],
  read_board_task: ['Read task', 'read task'],
  update_board_task: ['Updated task', 'update task'],
  comment_on_board_task: ['Commented on', 'comment on'],
  delete_board_task: ['Deleted task', 'delete task'],
}

export function describeActivity(a: Activity): string {
  const [done, failed] = VERBS[a.tool] ?? [a.tool, a.tool]
  return a.ok ? done : t('claudeActivity.couldnt', { failed })
}

async function activityDir(): Promise<string> {
  const { mkdir, exists } = await import('@tauri-apps/plugin-fs')
  const dir = await calendarDir()
  if (!await exists(dir)) await mkdir(dir, { recursive: true })
  return dir
}

export async function readActivity(): Promise<Activity[]> {
  try {
    const { exists, readTextFile } = await import('@tauri-apps/plugin-fs')
    const path = `${await activityDir()}/${FILE}`
    return await exists(path) ? parseActivity(await readTextFile(path)) : []
  } catch { return [] }
}

export async function clearActivity(): Promise<void> {
  const { writeTextFile } = await import('@tauri-apps/plugin-fs')
  await writeTextFile(`${await activityDir()}/${FILE}`, '')
}

/** Calls `onChange` when the log changes. Returns a function that stops watching. */
export async function watchActivity(onChange: () => void): Promise<() => void> {
  try {
    const { watch } = await import('@tauri-apps/plugin-fs')
    return await watch(
      await activityDir(),
      (event) => {
        if (isFileChange(event) && event.paths.some((p) => p.endsWith(FILE))) onChange()
      },
      { delayMs: 300 },
    )
  } catch (e) {
    console.warn('[inkwell] Claude activity watcher failed to start:', e)
    return () => {}
  }
}
