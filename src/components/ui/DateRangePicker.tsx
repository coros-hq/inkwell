import { useEffect, useRef, useState } from 'react'
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '../../lib/utils'
import { t } from '../../i18n'
import { formatDate } from '../../i18n/format'

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()

interface MonthProps {
  month: Date
  from: Date
  to: Date
  onPick: (day: Date) => void
  onHover: (day: Date) => void
}

/** One month, Monday first, with the days from `from` to `to` shaded as one band. */
function Month({ month, from, to, onPick, onHover }: MonthProps) {
  const year = month.getFullYear()
  const index = month.getMonth()
  const lead = (month.getDay() + 6) % 7
  const length = new Date(year, index + 1, 0).getDate()
  const today = new Date()

  return (
    <div className="w-56">
      <p className="flex h-7 items-center justify-center text-sm font-semibold text-foreground">
        {formatDate(month, { month: 'long', year: 'numeric' })}
      </p>
      <div className="mt-2 grid grid-cols-7 text-center text-[11px] font-medium text-tertiary">
        {/* 1 January 2024 was a Monday. */}
        {Array.from({ length: 7 }, (_, i) => <span key={i} className="py-1">{formatDate(new Date(2024, 0, i + 1), { weekday: 'short' })}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-y-1">
        {Array.from({ length: lead }, (_, i) => <span key={`lead-${i}`} />)}
        {Array.from({ length }, (_, i) => {
          const day = new Date(year, index, i + 1)
          const end = sameDay(day, from) || sameDay(day, to)
          const inside = day >= from && day <= to
          const column = (lead + i) % 7
          return (
            // The band is on the cell so it runs unbroken behind neighbouring days.
            <span
              key={i}
              className={cn(
                inside && !sameDay(from, to) && 'bg-active',
                (column === 0 || sameDay(day, from) || i === 0) && 'rounded-s-md',
                (column === 6 || sameDay(day, to) || i === length - 1) && 'rounded-e-md',
              )}
            >
              <button
                type="button"
                aria-label={formatDate(day, { dateStyle: 'long' })}
                aria-pressed={inside}
                onClick={() => onPick(day)}
                onPointerEnter={() => onHover(day)}
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-md text-xs transition-colors',
                  end ? 'bg-accent font-semibold text-accent-foreground' : 'text-foreground hover:bg-surface',
                  !end && sameDay(day, today) && 'border border-accent/60',
                )}
              >
                {formatDate(day, { day: 'numeric' })}
              </button>
            </span>
          )
        })}
      </div>
    </div>
  )
}

/** A button showing the range, opening two months. The first click picks one end, the second the other. */
export function DateRangePicker({ from, to, onChange }: { from: Date; to: Date; onChange: (from: Date, to: Date) => void }) {
  const [open, setOpen] = useState(false)
  /** The first end while the second is still to be picked. */
  const [start, setStart] = useState<Date | null>(null)
  const [hover, setHover] = useState<Date | null>(null)
  /** The later of the two months on show. */
  const [month, setMonth] = useState(() => new Date(to.getFullYear(), to.getMonth(), 1))
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const outside = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); setOpen(false) } }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const toggle = () => {
    setStart(null)
    setMonth(new Date(to.getFullYear(), to.getMonth(), 1))
    setOpen(!open)
  }
  const shift = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1))
  const ordered = (a: Date, b: Date): [Date, Date] => (a <= b ? [a, b] : [b, a])

  const pick = (day: Date) => {
    if (!start) {
      setStart(day)
      setHover(day)
      return
    }
    onChange(...ordered(start, day))
    setStart(null)
    setOpen(false)
  }

  // While picking, the band follows the pointer.
  const [shownFrom, shownTo] = start ? ordered(start, hover ?? start) : [from, to]
  const day = (d: Date) => formatDate(d, { dateStyle: 'medium' })
  const arrow = 'flex h-7 w-7 items-center justify-center rounded text-foreground transition-colors hover:bg-surface'

  return (
    <div ref={ref} className="relative w-fit">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={cn(
          'flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-foreground transition-colors hover:border-accent/50',
          open && 'border-accent/60',
        )}
      >
        <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        {sameDay(from, to) ? day(from) : `${day(from)} – ${day(to)}`}
      </button>

      {open && (
        <div role="dialog" aria-label={t('insights.dateRange')} className="absolute start-0 top-full z-50 mt-1 select-none rounded-xl border border-border bg-panel p-3 shadow-xl">
          <button type="button" aria-label={t('insights.previousMonth')} onClick={() => shift(-1)} className={cn(arrow, 'absolute start-3 top-3')}>
            <ChevronLeft className="h-4 w-4 rtl:-scale-x-100" />
          </button>
          <button type="button" aria-label={t('insights.nextMonth')} onClick={() => shift(1)} className={cn(arrow, 'absolute end-3 top-3')}>
            <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
          </button>
          <div className="flex gap-4">
            {[new Date(month.getFullYear(), month.getMonth() - 1, 1), month].map((m) => (
              <Month key={m.getTime()} month={m} from={shownFrom} to={shownTo} onPick={pick} onHover={setHover} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
