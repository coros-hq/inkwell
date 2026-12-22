import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion } from 'motion/react'
import { ArrowRight, Check, MousePointerClick, Route, Search as SearchIcon, X } from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'
import { comboMatches, SHORTCUT_DEFS } from '../../lib/shortcuts'
import { BASE_ENTRIES, TOUR_ENTRIES, shortcutEntries, type GuideEntry } from '../../lib/guide/catalog'
import { doneTours, markTourDone, TOURS, type Tour } from '../../lib/guide/tours'
import { search } from '../../lib/guide/match'
import { planFor, waitForTarget, type GuidePlan } from '../../lib/guide/plans'
import { CompanionSprite, type SpriteState } from './CompanionSprite'
import { cn } from '../../lib/utils'
import { t as tr, isRtl } from '../../i18n'

type Corner = 'br' | 'bl' | 'tr' | 'tl'
const CORNER_KEY = 'inkwell-companion-corner'
const SZ_W = 52
const SZ_H = 54
const MARGIN = 16
const SPRING = { type: 'spring', stiffness: 70, damping: 14 } as const

const loadCorner = (): Corner => {
  try {
    const c = localStorage.getItem(CORNER_KEY)
    return c === 'br' || c === 'bl' || c === 'tr' || c === 'tl' ? c : isRtl() ? 'bl' : 'br' // away from the sidebar
  } catch { return 'br' }
}
const home = (c: Corner) => {
  const W = window.innerWidth, H = window.innerHeight
  return { x: c[1] === 'r' ? W - SZ_W - MARGIN : MARGIN, y: c[0] === 'b' ? H - SZ_H - MARGIN : MARGIN }
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

interface StepInfo {
  i: number; n: number; tourTitle: string; title: string; mode: 'click' | 'next'; last: boolean
  waiting?: boolean; missing?: boolean; done?: boolean
}
interface Pointing { entry: GuideEntry; plan: GuidePlan; rect: DOMRect | null; step?: StepInfo }

/** A small guide in the corner. Click, ask where something is, and it walks over and points. No AI. */
export function Companion() {
  const reduced = useReducedMotion()
  const shortcuts = useAppStore((s) => s.shortcuts)
  const entries = useMemo(() => [...TOUR_ENTRIES, ...BASE_ENTRIES, ...shortcutEntries(SHORTCUT_DEFS.filter((d) => d.id !== 'commandPalette' && d.id !== 'askCompanion'))], [])

  const [corner, setCorner] = useState<Corner>(loadCorner)
  const start = home(loadCorner())
  const x = useMotionValue(start.x)
  const y = useMotionValue(start.y)
  const [sprite, setSprite] = useState<SpriteState>('idle')
  const [facing, setFacing] = useState<1 | -1>(-1)
  const [open, setOpen] = useState(false)
  const [menu, setMenu] = useState(false)
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const [pointing, setPointing] = useState<Pointing | null>(null)
  const [placement, setPlacement] = useState({ above: true, right: true })
  const input = useRef<HTMLInputElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const dragging = useRef(false)
  const runId = useRef(0)
  const unlisten = useRef<(() => void) | null>(null)
  const stepper = useRef<(tour: Tour, from: number, dir?: 1 | -1) => Promise<void>>(async () => {})
  const [done, setDone] = useState<string[]>(doneTours)

  const results = useMemo(() => search(query, entries), [query, entries])
  const placeFor = () => ({ above: y.get() > 230, right: x.get() > window.innerWidth / 2 })

  const goHome = useCallback(async (c: Corner = corner) => {
    const h = home(c)
    if (reduced) { x.set(h.x); y.set(h.y); setSprite('idle'); return }
    setFacing(h.x > x.get() ? 1 : -1)
    setSprite('walking')
    await Promise.all([animate(x, h.x, SPRING), animate(y, h.y, SPRING)])
    setFacing(c[1] === 'r' ? -1 : 1)
    setSprite('idle')
  }, [corner, reduced, x, y])

  const dismiss = useCallback(() => {
    clearTimeout(dismissTimer.current)
    unlisten.current?.(); unlisten.current = null
    runId.current++
    setOpen(false); setMenu(false); setQuery(''); setCursor(0)
    if (pointing) { setPointing(null); void goHome() } else setSprite('idle')
    btn.current?.focus({ preventScroll: true })
  }, [pointing, goHome])

  // Stand beside a control, on the side with more room. Resolves false if something newer took over.
  const walkBeside = async (rect: DOMRect, id: number) => {
    const W = window.innerWidth, H = window.innerHeight
    const onRight = rect.left > W / 2
    const tx = clamp(onRight ? rect.left - SZ_W - 14 : rect.right + 14, 8, W - SZ_W - 8)
    const ty = clamp(rect.top + rect.height / 2 - SZ_H / 2, 8, H - SZ_H - 8)
    setFacing(onRight ? 1 : -1)
    if (reduced) { x.set(tx); y.set(ty) } else {
      setSprite('walking')
      await Promise.all([animate(x, tx, SPRING), animate(y, ty, SPRING)])
    }
    return id === runId.current
  }

  // ── Guided tours: point, wait for the user to click, move on ──────────────
  const finishTour = (tour: Tour) => {
    markTourDone(tour.id); setDone(doneTours())
    const entry = { id: tour.id, title: tour.title, keywords: [] } as GuideEntry
    setPointing({ entry, rect: null, plan: { where: [], tip: tr('companion.thatIsTheWholeTour') }, step: { i: tour.steps.length - 1, n: tour.steps.length, tourTitle: tour.title, title: tr('companion.allDone'), mode: 'next', last: true, done: true } })
    setPlacement(placeFor()); setSprite('talking')
    dismissTimer.current = setTimeout(() => { setPointing(null); void goHome() }, 5000)
  }

  const runStep = async (tour: Tour, from: number, dir: 1 | -1 = 1) => {
    const id = ++runId.current
    clearTimeout(dismissTimer.current)
    unlisten.current?.(); unlisten.current = null
    setOpen(false); setMenu(false)
    let i = from
    while (tour.steps[i]?.skipIf?.()) i += dir
    if (i >= tour.steps.length) { finishTour(tour); return }
    if (i < 0) { i = 0; while (tour.steps[i]?.skipIf?.()) i++ }
    const step = tour.steps[i]
    const entry = { id: tour.id, title: tour.title, keywords: [] } as GuideEntry
    const info = (extra: Partial<StepInfo> = {}): StepInfo => ({ i, n: tour.steps.length, tourTitle: tour.title, title: step.title, mode: step.mode, last: i === tour.steps.length - 1, ...extra })
    const talk = (tip: string, extra: Partial<StepInfo>) => {
      setPointing({ entry, rect: null, plan: { where: [], tip }, step: info(extra) })
      setPlacement(placeFor()); setSprite('talking')
    }
    step.prepare?.()

    if (!step.target) { talk(step.say, {}); return }
    let el = await waitForTarget(step.target, step.waitMsg ? 500 : step.patience ?? 2500)
    if (id !== runId.current) return
    if (!el && step.waitMsg) {
      talk(step.waitMsg, { waiting: true })
      el = await waitForTarget(step.target, step.patience ?? 30000)
      if (id !== runId.current) return
    }
    if (!el) { talk(tr('companion.iCannotSeeThatOn'), { missing: true }); return }

    setPointing({ entry, rect: el.getBoundingClientRect(), plan: { target: step.target, where: [], tip: step.say }, step: info() })
    if (step.mode === 'click') {
      const sel = `[data-guide="${step.target}"]`
      const on = (e: MouseEvent) => {
        if (!(e.target as Element | null)?.closest?.(sel)) return
        unlisten.current?.(); unlisten.current = null
        setTimeout(() => { if (id === runId.current) void stepper.current(tour, i + 1, 1) }, 380)
      }
      document.addEventListener('click', on, true)
      unlisten.current = () => document.removeEventListener('click', on, true)
    }
    if (!(await walkBeside(el.getBoundingClientRect(), id))) return
    setPlacement(placeFor()); setSprite('pointing')
  }
  stepper.current = runStep

  // Walk to the control, then point.
  const ask = useCallback(async (entry: GuideEntry) => {
    const id = ++runId.current
    clearTimeout(dismissTimer.current)
    unlisten.current?.(); unlisten.current = null
    setOpen(false); setMenu(false); setQuery(''); setCursor(0)
    const tour = entry.id.startsWith('tour:') ? TOURS.find((t) => t.id === entry.id) : undefined
    if (tour) { void stepper.current(tour, 0); return }
    const plan = planFor(entry.id)
    plan.prepare?.()

    const el = plan.target ? await waitForTarget(plan.target) : null
    if (id !== runId.current) return
    const rect = el?.getBoundingClientRect() ?? null

    if (rect) {
      setPointing({ entry, plan, rect })
      if (!(await walkBeside(rect, id))) return
    } else {
      setPointing({ entry, plan, rect: null })
    }
    setPlacement(placeFor())
    setSprite('pointing')
    dismissTimer.current = setTimeout(() => { setPointing(null); void goHome() }, 11000)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goHome, reduced])

  // Keep the ring on the control if layout shifts or the window resizes.
  useEffect(() => {
    if (!pointing?.plan.target) return
    const target = pointing.plan.target
    const id = setInterval(() => {
      const el = document.querySelector<HTMLElement>(`[data-guide="${target}"]`)
      const r = el?.getBoundingClientRect() ?? null
      setPointing((p) => (p && p.plan.target === target && r && (!p.rect || r.left !== p.rect.left || r.top !== p.rect.top || r.width !== p.rect.width) ? { ...p, rect: r } : p))
    }, 300)
    return () => clearInterval(id)
  }, [pointing?.plan.target])

  // Shortcut + Escape + window resize.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const { shortcuts: sc, recordingShortcut } = useAppStore.getState()
      if (recordingShortcut) return
      if (comboMatches(e, sc.askCompanion)) {
        e.preventDefault()
        if (pointing) dismiss()
        setOpen((o) => !o)
      } else if (e.key === 'Escape' && (open || pointing || menu)) {
        dismiss()
      }
    }
    const resize = () => { if (!pointing && !dragging.current) { const h = home(corner); x.set(h.x); y.set(h.y) } }
    window.addEventListener('keydown', key)
    window.addEventListener('resize', resize)
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('resize', resize) }
  }, [open, pointing, menu, corner, dismiss, x, y])

  useEffect(() => { if (open) { setPlacement(placeFor()); setSprite('talking'); requestAnimationFrame(() => input.current?.focus()) } else if (!pointing) setSprite('idle') },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [open])
  useEffect(() => () => clearTimeout(dismissTimer.current), [])

  // Click vs. drag on the creature; dropping snaps it to the nearest corner.
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    const sx = e.clientX, sy = e.clientY, ox = x.get(), oy = y.get()
    let moved = false
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return
      if (!moved) { moved = true; dragging.current = true; setOpen(false); setMenu(false) }
      x.set(ox + ev.clientX - sx); y.set(oy + ev.clientY - sy)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      if (!moved) { dragging.current = false; if (pointing) dismiss(); else setOpen((o) => !o); return }
      const c: Corner = `${y.get() + SZ_H / 2 > window.innerHeight / 2 ? 'b' : 't'}${x.get() + SZ_W / 2 > window.innerWidth / 2 ? 'r' : 'l'}` as Corner
      setCorner(c)
      try { localStorage.setItem(CORNER_KEY, c) } catch { /* ignore */ }
      void goHome(c).then(() => { dragging.current = false })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const onInputKey = (e: React.KeyboardEvent) => {
    const n = results.length
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => (n ? (c + 1) % n : 0)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => (n ? (c - 1 + n) % n : 0)) }
    else if (e.key === 'Enter') {
      e.preventDefault()
      if (results[cursor]) void ask(results[cursor])
      else if (query.trim()) searchNotes()
    }
  }
  const searchNotes = () => {
    const s = useAppStore.getState()
    const q = query.trim()
    dismiss()
    s.setSearchMode('notes'); s.setSearchQuery(q); s.setSearchOpen(true)
  }
  const nextCorner = () => {
    const order: Corner[] = ['br', 'bl', 'tl', 'tr']
    const c = order[(order.indexOf(corner) + 1) % order.length]
    setCorner(c); setMenu(false)
    try { localStorage.setItem(CORNER_KEY, c) } catch { /* ignore */ }
    void goHome(c)
  }
  const askShortcut = shortcuts.askCompanion

  const bubblePos = cn(placement.above ? 'bottom-full mb-3' : 'top-full mt-3', placement.right ? 'right-0' : 'left-0')
  const rect = pointing?.rect

  return (
    <>
      {/* spotlight ring on the real control */}
      <AnimatePresence>
        {rect && (
          <motion.div
            key={pointing?.plan.target}
            aria-hidden
            className="pointer-events-none fixed z-[39] rounded-lg"
            style={{ left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8 }}
            initial={{ opacity: 0, scale: 1.08 }}
            animate={{ opacity: 1, scale: 1, boxShadow: ['0 0 0 2px hsl(var(--accent)), 0 0 0 5px hsl(var(--accent) / 0.25)', '0 0 0 2px hsl(var(--accent)), 0 0 0 11px hsl(var(--accent) / 0)', '0 0 0 2px hsl(var(--accent)), 0 0 0 5px hsl(var(--accent) / 0.25)'] }}
            exit={{ opacity: 0 }}
            transition={{ opacity: { duration: 0.25 }, scale: { duration: 0.25 }, boxShadow: { duration: 1.6, repeat: Infinity, ease: 'easeInOut' } }}
          />
        )}
      </AnimatePresence>

      <motion.div data-testid="companion" className="fixed left-0 top-0 z-[40]" style={{ x, y, width: SZ_W, height: SZ_H }}>
        <button
          ref={btn}
          aria-label={tr('companion.askTheInkwellCompanion')}
          aria-expanded={open}
          title={tr('companion.askWhere', { key: askShortcut ? askShortcut.replace('mod', '⌘') : '' })}
          onPointerDown={onPointerDown}
          onContextMenu={(e) => { e.preventDefault(); setOpen(false); setMenu((m) => !m) }}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (pointing) dismiss(); else setOpen((o) => !o) } }}
          className="relative block h-full w-full cursor-pointer touch-none select-none rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <CompanionSprite state={sprite} facing={facing} size={SZ_W} />
        </button>

        <AnimatePresence>
          {open && (
            <motion.div
              role="dialog" aria-label={tr('companion.askTheCompanion')}
              className={cn('absolute z-10 w-[300px] rounded-2xl border border-border bg-background p-3 shadow-2xl', bubblePos)}
              initial={{ opacity: 0, y: placement.above ? 8 : -8, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.18 }}
            >
              <div className="flex items-center gap-2 rounded-xl bg-surface px-3 py-2">
                <SearchIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <input
                  ref={input} value={query} onChange={(e) => { setQuery(e.target.value); setCursor(0) }} onKeyDown={onInputKey}
                  placeholder={tr('companion.whereIsHowDoI')}
                  className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-tertiary"
                />
              </div>
              <div className="mt-2 space-y-0.5">
                {query.trim() === '' ? (
                  <div className="pt-1">
                    <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-tertiary">{tr('companion.guidedTours')}</p>
                    {TOURS.map((t) => (
                      <button key={t.id} data-testid={`tour-${t.id.slice(5)}`} onClick={() => void stepper.current(t, 0).then(() => undefined)} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start hover:bg-surface">
                        <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-full border', done.includes(t.id) ? 'border-accent bg-accent/15 text-accent' : 'border-border text-tertiary')}>
                          {done.includes(t.id) ? <Check className="h-3 w-3" /> : <Route className="h-3 w-3" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm text-foreground">{t.title}</span>
                          <span className="block truncate text-[11px] text-muted-foreground">{t.blurb}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                ) : results.length ? (
                  results.map((r, i) => (
                    <button
                      key={r.id} onClick={() => void ask(r)} onMouseEnter={() => setCursor(i)}
                      className={cn('flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-start text-sm', i === cursor ? 'bg-active text-foreground' : 'text-muted-foreground')}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate">{r.title}</span>
                        {r.tour && <span className="shrink-0 rounded-full bg-accent/15 px-1.5 py-0.5 text-[10px] font-medium text-accent">{tr('companion.tour')}</span>}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
                    </button>
                  ))
                ) : (
                  <button onClick={searchNotes} className="w-full rounded-lg px-2.5 py-2 text-start text-xs text-muted-foreground hover:bg-surface hover:text-foreground">
                    {tr('companion.searchNotesFor', { query: query.trim() })}
                  </button>
                )}
              </div>
            </motion.div>
          )}

          {menu && (
            <motion.div
              className={cn('absolute z-10 w-44 rounded-xl border border-border bg-background p-1 text-xs shadow-2xl', bubblePos)}
              initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
            >
              <button onClick={nextCorner} className="w-full rounded-lg px-2.5 py-1.5 text-start text-foreground hover:bg-surface">{tr('companion.moveToAnotherCorner')}</button>
              <button onClick={() => useAppStore.getState().setCompanionEnabled(false)} className="w-full rounded-lg px-2.5 py-1.5 text-start text-foreground hover:bg-surface">{tr('companion.turnOffCompanion')}</button>
            </motion.div>
          )}

          {pointing && sprite !== 'walking' && (
            <motion.div
              role="status" data-testid="companion-bubble"
              className={cn('absolute z-10 w-[280px] rounded-2xl border border-border bg-background p-3.5 shadow-2xl', bubblePos)}
              initial={{ opacity: 0, y: placement.above ? 8 : -8, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
            >
              <button onClick={dismiss} aria-label={tr('companion.endGuide')} className="absolute end-2 top-2 rounded-md p-1 text-tertiary hover:text-foreground"><X className="h-3 w-3" /></button>
              {pointing.step ? (
                <>
                  {!pointing.step.done && (
                    <div className="flex items-center gap-2 pe-5">
                      <div className="flex gap-1">
                        {Array.from({ length: pointing.step.n }, (_, k) => (
                          <span key={k} className={cn('h-1 w-5 rounded-full', k <= pointing.step!.i ? 'bg-accent' : 'bg-border-strong/60')} />
                        ))}
                      </div>
                      <span className="text-[10px] font-medium text-tertiary">{pointing.step.i + 1}/{pointing.step.n}</span>
                    </div>
                  )}
                  <p className="mt-2 pe-5 text-sm font-medium text-foreground">{pointing.step.title}</p>
                  {pointing.plan.tip && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{pointing.plan.tip}</p>}
                  {pointing.step.mode === 'click' && !pointing.step.waiting && !pointing.step.missing && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-accent"><MousePointerClick className="h-3.5 w-3.5" />{' '} {tr('companion.clickItToContinue')}</p>
                  )}
                  <div className="mt-3 flex items-center justify-between">
                    {!pointing.step.done && pointing.step.i > 0 ? (
                      <button onClick={() => void stepper.current(TOURS.find((t) => t.id === pointing.entry.id)!, pointing.step!.i - 1, -1)} className="text-xs text-muted-foreground hover:text-foreground">{tr('companion.back')}</button>
                    ) : <span />}
                    <div className="flex items-center gap-2">
                      {pointing.step.missing && (
                        <button onClick={() => void stepper.current(TOURS.find((t) => t.id === pointing.entry.id)!, pointing.step!.i)} className="text-xs text-muted-foreground hover:text-foreground">{tr('companion.tryAgain')}</button>
                      )}
                      {!pointing.step.done && pointing.step.mode === 'click' && (
                        <button onClick={() => void stepper.current(TOURS.find((t) => t.id === pointing.entry.id)!, pointing.step!.i + 1)} className="text-xs text-muted-foreground hover:text-foreground">{tr('companion.skip')}</button>
                      )}
                      {pointing.step.done ? (
                        <button onClick={dismiss} className="rounded-lg bg-foreground px-3 py-1 text-xs font-medium text-background">{tr('companion.close')}</button>
                      ) : pointing.step.mode === 'next' && !pointing.step.waiting && !pointing.step.missing ? (
                        <button
                          data-testid="tour-next"
                          onClick={() => void stepper.current(TOURS.find((t) => t.id === pointing.entry.id)!, pointing.step!.i + 1)}
                          className="rounded-lg bg-foreground px-3 py-1 text-xs font-medium text-background"
                        >
                          {pointing.step.last ? tr('companion.done') : tr('companion.next')}
                        </button>
                      ) : null}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <p className="pe-5 text-sm font-medium text-foreground">{pointing.entry.title}</p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                    {pointing.plan.where.map((w, i) => (
                      <span key={i} className="flex items-center gap-1">{i > 0 && <span className="text-tertiary">›</span>}<span className={i === pointing.plan.where.length - 1 ? 'font-medium text-accent' : ''}>{w}</span></span>
                    ))}
                  </p>
                  {pointing.plan.combo && <kbd className="mt-2 inline-block rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-xs text-foreground">{pointing.plan.combo}</kbd>}
                  {pointing.plan.tip && <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{pointing.plan.tip}</p>}
                  {!rect && pointing.plan.target && <p className="mt-2 text-xs text-muted-foreground">{tr('companion.iCouldNotSeeIt')}</p>}
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </>
  )
}
