import { Resizable } from './SectionBits'
import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'
import { cn } from '../../lib/utils'
import {
  clearActivity, describeActivity, groupActivity, readActivity, watchActivity, type Activity,
} from '../../lib/claudeActivity'
import { t as tr } from '../../i18n'
import { formatRelative, formatShortDuration } from '../../i18n/format'

const SHOWN_GROUPS = 5
const SHOWN_ITEMS = 6
/**
 * Claude counts as working for this long after a call. Only tool calls reach
 * inkwell, so the pauses in which Claude is thinking have to be bridged.
 */
const BUSY_MS = 20_000
const COLLAPSED_KEY = 'inkwell-claude-activity-collapsed'

function ClaudeMark({ busy }: { busy: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="#D97757" aria-hidden="true" className={cn('w-3.5 h-3.5 shrink-0', busy && 'motion-safe:animate-claude-working')}>
      <path d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z" />
    </svg>
  )
}

function ago(at: number, now: number): string {
  const min = Math.floor((now - at) / 60_000)
  if (min < 1) return formatRelative(0, 'second')
  if (min < 60) return formatShortDuration(min, 'minute')
  if (min < 24 * 60) return formatShortDuration(Math.floor(min / 60), 'hour')
  return formatShortDuration(Math.floor(min / (24 * 60)), 'day')
}

const samePath = (a: string, b: string) => a.replace(/\\/g, '/') === b.replace(/\\/g, '/')

/** What clicking a call opens, or null when there's nothing left to open. */
function opener(a: Activity): (() => void) | null {
  const s = useAppStore.getState()
  if (!a.ok || a.tool.startsWith('delete_')) return null
  if (a.kind === 'note') {
    const note = s.notes.find((n) => samePath(n.path, a.target))
    return note ? () => { s.setActiveView('notes'); s.selectNote(note.id) } : null
  }
  if (a.kind === 'task') {
    const task = s.boardTasks.find((t) => t.id === a.target)
    return task ? () => { s.setActiveBoardId(task.boardId); s.setActiveView('board'); s.setActiveBoardTaskId(task.id) } : null
  }
  if (a.kind === 'board') {
    const board = s.boards.find((b) => b.name === a.label)
    return board ? () => { s.setActiveBoardId(board.id); s.setActiveView('board') } : null
  }
  if (a.kind === 'event' && s.calendarEnabled && s.calendarEvents.some((e) => e.id === a.target)) {
    return () => s.openCalendarEvent(a.target)
  }
  return null
}

export function ClaudeActivity() {
  const [entries, setEntries] = useState<Activity[]>([])
  const [now, setNow] = useState(Date.now)
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === 'true')
  /** Groups the user opened or closed; the newest one is open by default. */
  const [toggled, setToggled] = useState<Record<number, boolean>>({})

  useEffect(() => {
    let stopped = false
    let unwatch = () => {}
    const reload = () => readActivity().then((list) => {
      if (stopped) return
      setEntries(list)
      setNow(Date.now())
    })
    reload()
    watchActivity(reload).then((stop) => { if (stopped) stop(); else unwatch = stop })
    // Catches anything a watcher missed.
    window.addEventListener('focus', reload)
    return () => { stopped = true; unwatch(); window.removeEventListener('focus', reload) }
  }, [])

  const groups = useMemo(() => groupActivity(entries).slice(0, SHOWN_GROUPS), [entries])
  const latest = groups[0]?.at ?? 0
  const busy = now - latest < BUSY_MS

  // Keeps the ages current, and stops the animation on time.
  useEffect(() => {
    const id = setTimeout(() => setNow(Date.now()), busy ? Math.max(BUSY_MS - (now - latest), 1000) : 30_000)
    return () => clearTimeout(id)
  }, [busy, now, latest])

  if (groups.length === 0) return null

  return (
    <div className="shrink-0 flex flex-col min-h-0 -mx-1 px-1" data-testid="claude-activity">
      <div className="flex items-center justify-between px-2 mb-1">
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={() => { localStorage.setItem(COLLAPSED_KEY, String(!collapsed)); setCollapsed(!collapsed) }}
          className="flex items-center gap-1.5 text-[12px] font-semibold text-tertiary hover:text-foreground"
        >
          <ClaudeMark busy={busy} />
          Claude
        </button>
        {!collapsed && (
          <button
            type="button"
            onClick={() => clearActivity().then(() => setEntries([]))}
            className="text-[11px] text-tertiary hover:text-foreground"
          >
            {tr('layout.clear')}
          </button>
        )}
      </div>

      {!collapsed && (
        <Resizable id="claude" label={tr('layout.claudeActivity')} maxVh={24} className="space-y-0.5">
        <ul className="space-y-0.5">
          {groups.map((group, i) => {
            const first = group.items[0]
            const open = toggled[first.at] ?? i === 0
            const Chevron = open ? ChevronDown : ChevronRight
            return (
              <li key={first.at}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setToggled({ ...toggled, [first.at]: !open })}
                  title={group.request || undefined}
                  className="w-full flex items-center gap-1 px-1 py-1 rounded-md text-start text-[13px] text-foreground hover:bg-surface"
                >
                  <Chevron size={12} className="shrink-0 text-tertiary" />
                  <span className="truncate flex-1">
                    {group.request || `${describeActivity(first)} ${first.label}`}
                  </span>
                  {busy && i === 0
                    ? <span className="shrink-0 text-[11px] text-[#D97757] motion-safe:animate-pulse">{tr('layout.working')}</span>
                    : <span className="shrink-0 text-[11px] text-tertiary">{ago(group.at, now)}</span>}
                </button>
                {open && (
                  <ul className="ms-[9px] border-s border-border ps-2">
                    {group.items.slice(-SHOWN_ITEMS).map((a, j) => {
                      const go = opener(a)
                      return (
                        <li key={j}>
                          <button
                            type="button"
                            disabled={!go}
                            onClick={() => go?.()}
                            title={a.label || undefined}
                            className={cn(
                              'w-full truncate text-start text-[12px] px-1 py-0.5 rounded text-tertiary',
                              go && 'hover:bg-surface hover:text-foreground',
                            )}
                          >
                            {describeActivity(a)} <span className={cn(go && 'text-foreground')}>{a.label}</span>
                          </button>
                        </li>
                      )
                    })}
                    {group.items.length > SHOWN_ITEMS && (
                      <li className="px-1 text-[11px] text-tertiary">{tr('layout.earlier', { count: group.items.length - SHOWN_ITEMS })}</li>
                    )}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
        </Resizable>
      )}
    </div>
  )
}
