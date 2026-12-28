import { useMemo, useState } from 'react'
import * as Tooltip from '@radix-ui/react-tooltip'
import { DateRangePicker } from '../ui/DateRangePicker'
import { useAppStore } from '../../store/useAppStore'
import { cn } from '../../lib/utils'
import {
  activeDays, activityPeriods, addDays, boardProgress, collectActivity, daysBetween,
  readActivityLog, TASK_STATES, type ActivityPeriod, type TaskState,
} from '../../lib/userActivity'
import { t } from '../../i18n'
import { formatDate, formatNumber } from '../../i18n/format'

/** "Dec 5", "Dec 1 – Dec 7", with years once the dates don't share the current one. */
function span(start: Date, end: Date) {
  const thisYear = new Date().getFullYear()
  const year = start.getFullYear() === thisYear && end.getFullYear() === thisYear ? undefined : 'numeric'
  const day = (d: Date) => formatDate(d, { month: 'short', day: 'numeric', year })
  return start.getTime() === end.getTime() ? day(start) : `${day(start)} – ${day(end)}`
}

/** Every block on the page: a title, its legend opposite, then the content. */
function Card({ title, aside, testId, children }: {
  title: string
  aside?: React.ReactNode
  testId?: string
  children: React.ReactNode
}) {
  return (
    <section data-testid={testId} className="rounded-xl border border-border p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-foreground">{title}</h3>
        {aside && <div className="flex gap-3 text-[11px] text-muted-foreground">{aside}</div>}
      </div>
      {children}
    </section>
  )
}

/** The popup over a mark on any chart. Radix keeps it on screen and opens it on focus too. */
function Tip({ content, children }: { content: React.ReactNode; children: React.ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content sideOffset={6} collisionPadding={8} className="pointer-events-none z-50 max-w-64 rounded-lg border border-border bg-background px-3 py-2 text-xs shadow-lg">
          {content}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** The line marking the hovered or focused column of a chart; its parent is a `group`. */
const CURSOR = 'pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-foreground/30 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'

/** A heading with the notes and boards counts under it. */
function Counts({ title, notes, tasks }: { title: string; notes: number; tasks: number }) {
  return (
    <div className="min-w-28">
      <p className="mb-1 font-medium text-foreground">{title}</p>
      {[
        { swatch: 'bg-accent/75', label: t('insights.notes'), value: notes },
        { swatch: 'bg-accent/30', label: t('insights.boards'), value: tasks },
      ].map((row) => (
        <p key={row.label} className="flex items-center justify-between gap-4 text-muted-foreground">
          <Key swatch={row.swatch} label={row.label} />
          <span className="tabular-nums text-foreground">{formatNumber(row.value)}</span>
        </p>
      ))}
    </div>
  )
}

function Key({ swatch, label }: { swatch: string; label: string }) {
  return <span className="flex items-center gap-1.5"><span className={cn('h-2.5 w-2.5 rounded-[2px]', swatch)} />{label}</span>
}

// ── Figures ──────────────────────────────────────────────────────────────────

/** The range's totals, each with its change from the same length of time before it. */
function Figures({ period, before }: { period: ActivityPeriod; before?: ActivityPeriod }) {
  const figures = [
    { id: 'notes', label: t('insights.notesWorked'), of: (w: ActivityPeriod) => w.notes },
    { id: 'tasks', label: t('insights.tasksFinished'), of: (w: ActivityPeriod) => w.completed },
    { id: 'days', label: t('insights.activeDays'), of: (w: ActivityPeriod) => activeDays(w.events) },
  ]
  return (
    <Card testId="activity-summary" title={span(period.start, period.end)}>
      <dl className="grid grid-cols-3 divide-x divide-border rtl:divide-x-reverse">
        {figures.map(({ id, label, of }) => {
          const change = before ? of(period) - of(before) : 0
          return (
            <div key={id} data-testid={`activity-${id}`} className="px-4 first:ps-0 last:pe-0">
              <dd className="text-2xl font-semibold tracking-tight text-foreground">{formatNumber(of(period))}</dd>
              <dt className="mt-0.5 text-xs text-muted-foreground">{label}</dt>
              {before && (
                <dd className="mt-0.5 text-[11px] text-tertiary">
                  {change === 0
                    ? t('insights.sameAsBefore')
                    : t('insights.change', { change: formatNumber(change, { signDisplay: 'always' }) })}
                </dd>
              )}
            </div>
          )
        })}
      </dl>
    </Card>
  )
}

// ── Ink stroke ───────────────────────────────────────────────────────────────

const WIDTH = 1000
const MIDDLE = 50
const REACH = 46

/** Height of a period's point, in percent of the stroke. Notes go up (1), tasks down (-1). */
const level = (value: number, peak: number, direction: 1 | -1) => MIDDLE - direction * (0.8 + (value / peak) * REACH)

/** A smooth filled shape from the middle line; flat tangents mean it never overshoots a value. */
function stroke(values: number[], peak: number, direction: 1 | -1) {
  const step = WIDTH / values.length
  const points = values.map((v, i) => [(i + 0.5) * step, level(v, peak, direction)])
  let path = `M 0 ${MIDDLE} L 0 ${points[0][1]} L ${points[0][0]} ${points[0][1]}`
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1]
    const [x1, y1] = points[i]
    const mid = (x0 + x1) / 2
    path += ` C ${mid} ${y0} ${mid} ${y1} ${x1} ${y1}`
  }
  return `${path} L ${WIDTH} ${points[points.length - 1][1]} L ${WIDTH} ${MIDDLE} Z`
}

function InkStroke({ periods, tick }: { periods: ActivityPeriod[]; tick: Intl.DateTimeFormatOptions }) {
  const peak = Math.max(1, ...periods.flatMap((w) => [w.notes, w.tasks]))
  /** About six dates along the bottom, the last one under today's end. */
  const every = Math.ceil(periods.length / 6)
  return (
    <div>
      <div className="relative h-24">
        <svg viewBox={`0 0 ${WIDTH} 100`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full text-accent rtl:-scale-x-100" aria-hidden>
          <path d={stroke(periods.map((w) => w.notes), peak, 1)} fill="currentColor" fillOpacity={0.75} />
          <path d={stroke(periods.map((w) => w.tasks), peak, -1)} fill="currentColor" fillOpacity={0.3} />
        </svg>
        <div className="absolute inset-0 flex">
          {periods.map((w) => {
            const label = t('insights.weekLabel', { when: span(w.start, w.end), notes: w.notes, tasks: w.tasks })
            return (
              <Tip key={w.start.getTime()} content={<Counts title={span(w.start, w.end)} notes={w.notes} tasks={w.tasks} />}>
                <button type="button" aria-label={label} className="group relative flex-1 cursor-default">
                  <span className={CURSOR} />
                  {[level(w.notes, peak, 1), level(w.tasks, peak, -1)].map((top, side) => (
                    <span
                      key={side}
                      className="pointer-events-none absolute left-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-accent opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                      style={{ top: `${top}%` }}
                    />
                  ))}
                </button>
              </Tip>
            )
          })}
        </div>
      </div>
      <div className="mt-1 flex text-[10px] text-tertiary">
        {periods.map((w, i) => (
          <span key={w.start.getTime()} className="flex w-0 flex-1 justify-center whitespace-nowrap">
            {(periods.length - 1 - i) % every === Math.floor(every / 2) ? formatDate(w.end, tick) : ''}
          </span>
        ))}
      </div>
    </div>
  )
}

// ── Boards ───────────────────────────────────────────────────────────────────

const SQUARE: Record<TaskState, { color: string; label: string }> = {
  done: { color: 'bg-accent', get label() { return t('insights.state.done') } },
  doing: { color: 'bg-accent/40', get label() { return t('insights.state.doing') } },
  todo: { color: 'bg-border', get label() { return t('insights.state.todo') } },
}
/** One square per task, so a board's size shows as well as how far along it is. */
function Boards({ boards, onOpen }: { boards: ReturnType<typeof boardProgress>; onOpen: (id: string) => void }) {
  return (
    <Card
      testId="activity-boards"
      title={t('insights.boards')}
      aside={TASK_STATES.map((state) => <Key key={state} swatch={SQUARE[state].color} label={SQUARE[state].label} />)}
    >
      <ul className="-mx-2 -mb-2 divide-y divide-border">
        {boards.map((b) => (
          <li key={b.id}>
            <button onClick={() => onOpen(b.id)} className="group block w-full px-2 py-2.5 text-start text-xs">
              <span className="flex items-baseline justify-between gap-3">
                <span dir="auto" className="min-w-0 truncate font-medium text-foreground group-hover:underline">{b.name}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{t('insights.doneOf', { done: b.done, total: b.tasks.length })}</span>
              </span>
              <span className="mt-2 flex flex-wrap gap-[3px]">
                {b.tasks.map((task) => (
                  <Tip
                    key={task.id}
                    content={<>
                      <p dir="auto" className="font-medium text-foreground">{task.title}</p>
                      <p className="mt-1 text-muted-foreground"><Key swatch={SQUARE[task.state].color} label={SQUARE[task.state].label} /></p>
                    </>}
                  >
                    <span className={cn('h-2.5 w-2.5 rounded-[2px] hover:ring-2 hover:ring-foreground/60', SQUARE[task.state].color)} />
                  </Tip>
                ))}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  )
}

// ── Section ──────────────────────────────────────────────────────────────────

export function ActivitySection() {
  const { vaultPath, notes, boards, boardColumns, boardTasks } = useAppStore()

  const events = useMemo(
    () => collectActivity(vaultPath ? readActivityLog(vaultPath) : [], notes, boardTasks),
    [vaultPath, notes, boardTasks],
  )
  // The last 7 days, today included.
  const [[from, to], setRange] = useState<[Date, Date]>(() => [addDays(new Date(), -6), addDays(new Date(), 0)])
  const days = daysBetween(from, to)
  // Daily points for short ranges, then weekly, then however long keeps about a year's worth.
  const size = days <= 45 ? 1 : Math.max(7, Math.ceil(days / 53))
  const periods = activityPeriods(events, from, to, size)
  const period = activityPeriods(events, from, to, days)[0]
  // The log keeps about a year, so there is nothing fair to compare a long range with.
  const before = days <= 182 ? activityPeriods(events, addDays(from, -days), addDays(from, -1), days)[0] : undefined
  const progress = boardProgress(boards, boardColumns, boardTasks)

  const openBoard = (boardId: string) => {
    const s = useAppStore.getState()
    s.setSettingsOpen(false)
    s.setActiveBoardId(boardId)
    s.setActiveView('board')
    s.setActiveBoardTaskId(null)
  }

  return (
    <Tooltip.Provider delayDuration={0} disableHoverableContent>
    <div className="space-y-3" data-testid="activity-dashboard">
      <DateRangePicker from={from} to={to} onChange={(a, b) => setRange([a, b])} />

      <Figures period={period} before={before} />

      <Card
        title={t('insights.overTime')}
        aside={<><Key swatch="bg-accent/75" label={t('insights.notes')} /><Key swatch="bg-accent/30" label={t('insights.boards')} /></>}
      >
        <InkStroke
          periods={periods}
          tick={size === 1 ? { month: 'short', day: 'numeric' } : days <= 366 ? { month: 'short' } : { month: 'short', year: '2-digit' }}
        />
      </Card>

      {progress.length > 0 && <Boards boards={progress} onOpen={openBoard} />}

      <p className="px-1 pt-1 text-[11px] text-tertiary">{t('insights.about')}</p>
    </div>
    </Tooltip.Provider>
  )
}
