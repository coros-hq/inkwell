import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { SPRING } from '../presets'
import { t } from '../../../i18n'

type ColId = 'todo' | 'doing' | 'done'
type Cols = Record<ColId, string[]>

const TITLES: Record<ColId, string> = { get todo() { return t('onboarding.toDo') }, doing: 'Doing', done: 'Done' }
const ORDER: ColId[] = ['todo', 'doing', 'done']
const CARD_H = 50
const START: Cols = { todo: ['a', 'b'], doing: ['c'], done: ['d', 'e'] }
const END: Cols = { todo: ['b'], doing: ['c'], done: ['a', 'd', 'e'] }
// The hero card ('a') is dragged To do → Doing, then Doing → Done.
const MOVES: Array<{ id: string; to: ColId; index: number }> = [
  { id: 'a', to: 'doing', index: 0 },
  { id: 'a', to: 'done', index: 0 },
]
const WIDTHS: Record<string, [string, string]> = { a: ['72%', '44%'], b: ['60%', '38%'], c: ['70%', '40%'], d: ['52%', '34%'], e: ['66%', '42%'] }

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

function CardBody({ id }: { id: string }) {
  const [w1, w2] = WIDTHS[id]
  const hero = id === 'a'
  return (
    <>
      <div className={`h-1.5 rounded-full ${hero ? 'bg-accent/70' : 'bg-border-strong/70'}`} style={{ width: w1 }} />
      <div className="mt-2 h-1.5 rounded-full bg-border-strong/60" style={{ width: w2 }} />
    </>
  )
}

interface Overlay { id: string; x: number; y: number; w: number; h: number; lifted: boolean }

/** A kanban board where one card is dragged like a real DnD: it lifts, the gap closes behind it,
 *  a drop slot opens ahead of it, and it settles into place. */
export function BoardHero() {
  const reduced = useReducedMotion()
  const [cols, setCols] = useState<Cols>(reduced ? END : START)
  const [hidden, setHidden] = useState<string | null>(null)
  const [slot, setSlot] = useState<{ col: ColId; index: number } | null>(null)
  const [overlay, setOverlay] = useState<Overlay | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const cardEls = useRef<Record<string, HTMLDivElement | null>>({})
  const slotEl = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (reduced) return
    let dead = false
    const rel = (el: Element) => {
      const r = el.getBoundingClientRect()
      const o = root.current!.getBoundingClientRect()
      return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }
    }
    const wait = async (ms: number) => { await sleep(ms); return dead }

    ;(async () => {
      if (await wait(1500)) return
      let current = START
      for (const m of MOVES) {
        const el = cardEls.current[m.id]
        if (!el) return
        const from = (Object.keys(current) as ColId[]).find((c) => current[c].includes(m.id))!
        // 1. press: the card is picked up where it sits
        const r = rel(el)
        setOverlay({ id: m.id, ...r, lifted: false })
        setHidden(m.id)
        if (await wait(250)) return
        setOverlay((o) => o && { ...o, lifted: true })
        if (await wait(450)) return
        // 2. drag starts: the gap closes behind it and a drop slot opens at the target
        const without = { ...current, [from]: current[from].filter((x) => x !== m.id) }
        current = without
        setCols(without)
        setSlot({ col: m.to, index: m.index })
        if (await wait(600)) return
        // 3. glide the card over the slot
        if (!slotEl.current) return
        const s = rel(slotEl.current)
        setOverlay((o) => o && { ...o, x: s.x, y: s.y, w: s.w })
        if (await wait(900)) return
        // 4. drop: settle, then the real card takes the slot
        setOverlay((o) => o && { ...o, lifted: false })
        if (await wait(260)) return
        const next = { ...current, [m.to]: [...current[m.to].slice(0, m.index), m.id, ...current[m.to].slice(m.index)] }
        current = next
        setCols(next)
        setSlot(null)
        setHidden(null)
        setOverlay(null)
        if (await wait(1300)) return
      }
    })()
    return () => { dead = true }
  }, [reduced])

  return (
    <div ref={root} className="relative grid h-full w-full grid-cols-3 gap-3 overflow-hidden rounded-3xl border border-border bg-surface p-4 shadow-2xl">
      {ORDER.map((col, ci) => {
        const items: Array<{ kind: 'card'; id: string } | { kind: 'slot' }> = cols[col].map((id) => ({ kind: 'card' as const, id }))
        if (slot && slot.col === col) items.splice(slot.index, 0, { kind: 'slot' })
        return (
          <div key={col} className="rounded-2xl border border-border bg-background/70 p-3">
            <p className="mb-3 text-[10px] font-medium uppercase tracking-wider text-tertiary">{TITLES[col]}</p>
            <div className="flex flex-col gap-2.5">
              {items.map((it) =>
                it.kind === 'slot' ? (
                  <motion.div
                    key="slot"
                    ref={slotEl}
                    layout
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: CARD_H, opacity: 1 }}
                    transition={SPRING}
                    className="rounded-xl border border-dashed border-accent/50 bg-accent/5"
                  />
                ) : (
                  <motion.div
                    key={it.id}
                    ref={(el) => { cardEls.current[it.id] = el }}
                    layout
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: hidden === it.id ? 0 : 1, y: 0 }}
                    transition={{ ...SPRING, delay: reduced ? 0 : 0.2 + ci * 0.1 }}
                    style={{ height: CARD_H }}
                    className="rounded-xl border border-border bg-background p-2.5 shadow-sm"
                  >
                    <CardBody id={it.id} />
                  </motion.div>
                ),
              )}
            </div>
          </div>
        )
      })}

      {overlay && (
        <motion.div
          key="drag"
          className="pointer-events-none absolute start-0 top-0 z-10 rounded-xl border border-accent/60 bg-background p-2.5"
          style={{ width: overlay.w, height: overlay.h }}
          initial={{ x: overlay.x, y: overlay.y, scale: 1, rotate: 0, boxShadow: '0 1px 2px rgba(0,0,0,0.1)' }}
          animate={{
            x: overlay.x,
            y: overlay.y,
            scale: overlay.lifted ? 1.05 : 1,
            rotate: overlay.lifted ? 2 : 0,
            boxShadow: overlay.lifted ? '0 18px 40px -10px rgba(0,0,0,0.45)' : '0 1px 2px rgba(0,0,0,0.1)',
          }}
          transition={{ x: { duration: 0.85, ease: [0.4, 0, 0.2, 1] }, y: { duration: 0.85, ease: [0.4, 0, 0.2, 1] }, scale: SPRING, rotate: SPRING, boxShadow: { duration: 0.25 } }}
        >
          <CardBody id={overlay.id} />
        </motion.div>
      )}
    </div>
  )
}
