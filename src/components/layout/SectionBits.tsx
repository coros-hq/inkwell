import { useRef, useState, type ReactNode, type RefObject } from 'react'
import { ChevronRight } from 'lucide-react'
import { cn } from '../../lib/utils'
import { useSidebarSections } from '../../store/useSidebarSections'
import { t } from '../../i18n'

const MIN_H = 56
const maxH = () => Math.round(window.innerHeight * 0.65)

/** A section title that folds its section away. */
export function SectionToggle({ id, label, className, icon }: { id: string; label: ReactNode; className?: string; icon?: ReactNode }) {
  const collapsed = useSidebarSections((s) => !!s.collapsed[id])
  const toggle = useSidebarSections((s) => s.toggle)
  return (
    <button
      type="button"
      aria-expanded={!collapsed}
      onClick={(e) => { e.stopPropagation(); toggle(id) }}
      className={cn('group/section flex items-center gap-1 rounded text-start hover:text-foreground', className)}
    >
      <ChevronRight className={cn('h-3 w-3 shrink-0 text-tertiary transition-transform duration-150 group-hover/section:text-foreground', !collapsed && 'rotate-90')} />
      {icon}
      {label}
    </button>
  )
}

/** A thin grab bar under a list: drag to resize it, double-click to reset, arrow keys when focused. */
export function ResizeHandle({ id, label, targetRef }: { id: string; label: string; targetRef: RefObject<HTMLElement | null> }) {
  const setHeight = useSidebarSections((s) => s.setHeight)
  const [dragging, setDragging] = useState(false)
  const start = useRef({ y: 0, h: 0 })
  const clamp = (h: number) => Math.max(MIN_H, Math.min(maxH(), h))
  const current = () => targetRef.current?.getBoundingClientRect().height ?? MIN_H

  return (
    <div
      role="slider"
      aria-orientation="vertical"
      aria-label={t('layout.resize', { label })}
      aria-valuemin={MIN_H}
      aria-valuemax={maxH()}
      aria-valuenow={Math.round(targetRef.current?.getBoundingClientRect().height ?? MIN_H)}
      tabIndex={0}
      title={t('layout.dragToResizeThisSection')}
      data-testid={`resize-${id}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        start.current = { y: e.clientY, h: current() }
        setDragging(true)
      }}
      onPointerMove={(e) => { if (dragging) setHeight(id, clamp(start.current.h + e.clientY - start.current.y)) }}
      onPointerUp={(e) => { e.currentTarget.releasePointerCapture(e.pointerId); setDragging(false) }}
      onDoubleClick={() => setHeight(id, null)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); setHeight(id, clamp(current() + 24)) }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setHeight(id, clamp(current() - 24)) }
        else if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); setHeight(id, null) }
      }}
      className="group/handle relative -mx-1 h-2.5 shrink-0 cursor-row-resize touch-none outline-none"
    >
      <span className={cn('absolute inset-x-2 top-1/2 h-px -translate-y-1/2 rounded-full bg-transparent transition-colors group-hover/handle:bg-accent/50 group-focus-visible/handle:bg-accent', dragging && 'bg-accent')} />
      <span className={cn('absolute left-1/2 top-1/2 h-1 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full bg-border-strong opacity-0 transition-opacity group-hover/handle:opacity-100 group-focus-visible/handle:opacity-100', dragging && 'bg-accent opacity-100')} />
    </div>
  )
}

/** A scrolling list with a remembered height (or a viewport-relative cap until the user picks one). */
export function Resizable({ id, label, maxVh, className, children }: { id: string; label: string; maxVh: number; className?: string; children: ReactNode }) {
  const height = useSidebarSections((s) => s.heights[id])
  const ref = useRef<HTMLDivElement>(null)
  return (
    <>
      <div ref={ref} className={cn('overflow-y-auto', className)} style={height != null ? { height } : { maxHeight: `${maxVh}vh` }}>
        {children}
      </div>
      <ResizeHandle id={id} label={label} targetRef={ref} />
    </>
  )
}
