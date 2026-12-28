/**
 * What the person did with notes and board tasks, for Settings → Activity.
 *
 * Changes made in the app are logged per vault in localStorage, so the history stays
 * on this device and never travels with the vault. Vault files only remember creation
 * dates, a note's last edit and comment times, so anything older than the log is
 * filled in from those.
 */
import type { Board, BoardColumn, BoardTask, Note } from '../types'

export type ActivityKind = 'note' | 'task'
export type ActivityAction = 'created' | 'edited' | 'completed' | 'moved' | 'updated' | 'commented' | 'deleted'

/** One thing done to one item on one day; repeats that day update `at`. */
export interface ActivityEvent {
  at: number
  kind: ActivityKind
  action: ActivityAction
  id: string
  title: string
}

const KEY_PREFIX = 'inkwell-activity:'
const KEEP_DAYS = 400
/** `updateNote` runs on every keystroke; don't rewrite the log that often. */
const REWRITE_AFTER_MS = 60_000

/** Local calendar day, YYYY-MM-DD. */
export function dayKey(at: number | Date): string {
  const d = new Date(at)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const eventKey = (e: ActivityEvent) => `${dayKey(e.at)}|${e.kind}|${e.action}|${e.id}`

let cache: { key: string; raw: string; events: ActivityEvent[] } | null = null

export function readActivityLog(vaultPath: string): ActivityEvent[] {
  try {
    const key = KEY_PREFIX + vaultPath
    const raw = localStorage.getItem(key) ?? '[]'
    if (cache?.key !== key || cache.raw !== raw) {
      const parsed: unknown = JSON.parse(raw)
      cache = { key, raw, events: Array.isArray(parsed) ? parsed : [] }
    }
    return cache.events
  } catch { return [] }
}

function writeLog(vaultPath: string, events: ActivityEvent[]) {
  try {
    const key = KEY_PREFIX + vaultPath
    const raw = JSON.stringify(events)
    localStorage.setItem(key, raw)
    cache = { key, raw, events }
  } catch (e) {
    console.warn('[inkwell] could not save the activity log:', e)
  }
}

export function recordActivity(
  vaultPath: string | null,
  event: Omit<ActivityEvent, 'at'>,
  at = Date.now(),
) {
  if (!vaultPath) return
  const next = { ...event, at }
  const events = readActivityLog(vaultPath)
  const key = eventKey(next)
  const previous = events.find((e) => eventKey(e) === key)
  if (previous && at - previous.at < REWRITE_AFTER_MS) return
  const oldest = at - KEEP_DAYS * 86_400_000
  writeLog(vaultPath, [...events.filter((e) => e !== previous && e.at >= oldest), next])
}

/** Takes back today's "completed" when a task is dragged out of Done again. */
export function forgetCompletion(vaultPath: string | null, taskId: string, at = Date.now()) {
  if (!vaultPath) return
  const key = eventKey({ at, kind: 'task', action: 'completed', id: taskId, title: '' })
  const events = readActivityLog(vaultPath)
  const rest = events.filter((e) => eventKey(e) !== key)
  if (rest.length !== events.length) writeLog(vaultPath, rest)
}

/** The log plus what the notes and tasks themselves remember, without double counting. */
export function collectActivity(log: ActivityEvent[], notes: Note[], tasks: BoardTask[]): ActivityEvent[] {
  const all = new Map<string, ActivityEvent>()
  const add = (at: number | Date | string, kind: ActivityKind, action: ActivityAction, id: string, title: string) => {
    const event = { at: new Date(at).getTime(), kind, action, id, title }
    if (!Number.isNaN(event.at)) all.set(eventKey(event), event)
  }

  for (const n of notes) {
    // External files aren't part of the vault; undated ones only have the load time.
    if (n.external || n.undated) continue
    add(n.createdAt, 'note', 'created', n.id, n.title)
    if (dayKey(n.updatedAt) !== dayKey(n.createdAt)) add(n.updatedAt, 'note', 'edited', n.id, n.title)
  }
  for (const task of tasks) {
    add(task.createdAt, 'task', 'created', task.id, task.title)
    for (const c of task.comments ?? []) {
      if (c.author === 'You') add(c.createdAt, 'task', 'commented', task.id, task.title)
    }
  }

  // Logged events win; an item that still exists shows its current title.
  const titles = new Map([...all.values()].map((e) => [e.id, e.title]))
  for (const e of log) all.set(eventKey(e), { ...e, title: titles.get(e.id) ?? e.title })

  return [...all.values()].sort((a, b) => b.at - a.at)
}

export interface ActivityPeriod {
  start: Date
  end: Date
  /** Distinct notes worked on. */
  notes: number
  /** Distinct board tasks worked on. */
  tasks: number
  completed: number
  events: ActivityEvent[]
}

export const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)

/** Calendar days from `from` to `to`, counting both. */
export const daysBetween = (from: Date, to: Date) =>
  Math.round((addDays(to, 0).getTime() - addDays(from, 0).getTime()) / 86_400_000) + 1

/**
 * `from` to `to` in stretches of `size` days, oldest first. They are cut backwards from
 * `to`, so only the oldest can be shorter.
 */
export function activityPeriods(events: ActivityEvent[], from: Date, to: Date, size: number): ActivityPeriod[] {
  const days = daysBetween(from, to)
  const count = Math.ceil(days / size)
  return Array.from({ length: count }, (_, i) => {
    const end = addDays(to, (i - count + 1) * size)
    const start = addDays(end, -Math.min(size, days - (count - 1 - i) * size) + 1)
    const [first, last] = [dayKey(start), dayKey(end)]
    const own = events.filter((e) => dayKey(e.at) >= first && dayKey(e.at) <= last)
    const items = (match: (e: ActivityEvent) => boolean) => new Set(own.filter(match).map((e) => e.id)).size
    return {
      start,
      end,
      notes: items((e) => e.kind === 'note'),
      tasks: items((e) => e.kind === 'task'),
      completed: items((e) => e.action === 'completed'),
      events: own,
    }
  })
}

/** Days with anything on them. */
export const activeDays = (events: ActivityEvent[]) => new Set(events.map((e) => dayKey(e.at))).size

export const TASK_STATES = ['done', 'doing', 'todo'] as const
export type TaskState = (typeof TASK_STATES)[number]

/**
 * Each board's tasks, finished ones first, leaving out empty boards. A task is done in a
 * green column, not started in the board's first column and in progress anywhere else.
 */
export function boardProgress(boards: Board[], columns: BoardColumn[], tasks: BoardTask[]) {
  const color = new Map(columns.map((c) => [c.id, c.color]))
  return boards.flatMap(({ id, name, columnIds }) => {
    const own = tasks
      .filter((t) => t.boardId === id)
      .map((t) => {
        const state: TaskState = color.get(t.columnId) === 'green' ? 'done' : t.columnId === columnIds[0] ? 'todo' : 'doing'
        return { id: t.id, title: t.title, state }
      })
      .sort((a, b) => TASK_STATES.indexOf(a.state) - TASK_STATES.indexOf(b.state))
    return own.length ? [{ id, name, tasks: own, done: own.filter((t) => t.state === 'done').length }] : []
  })
}
