import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { animate, motion, motionValue, useMotionValue, useReducedMotion } from 'motion/react'
import { Circle, Diamond, Frame, MousePointer2, MoveRight, Square, Type } from 'lucide-react'
import { t as tr } from '../../../i18n'

type Tool = 'select' | 'rect' | 'diamond' | 'ellipse' | 'arrow' | 'frame' | 'text'
const TOOLS: Array<{ id: Tool; Icon: ComponentType<{ className?: string }> }> = [
  { id: 'select', Icon: MousePointer2 },
  { id: 'rect', Icon: Square },
  { id: 'diamond', Icon: Diamond },
  { id: 'ellipse', Icon: Circle },
  { id: 'arrow', Icon: MoveRight },
  { id: 'frame', Icon: Frame },
  { id: 'text', Icon: Type },
]

interface Shape { id: string; kind: 'rect' | 'diamond' | 'ellipse'; x: number; y: number; w: number; h: number; label: string; accent?: boolean }
// A tiny system design: client → gateway → API → database + cache.
const SHAPES: Shape[] = [
  { id: 'client', kind: 'rect', x: 30, y: 150, w: 120, h: 52, get label() { return tr('onboarding.client') } },
  { id: 'api', kind: 'rect', x: 370, y: 150, w: 120, h: 52, label: 'API', accent: true },
  { id: 'cache', kind: 'rect', x: 590, y: 230, w: 120, h: 52, get label() { return tr('onboarding.cache') } },
  { id: 'gateway', kind: 'diamond', x: 200, y: 130, w: 120, h: 72, get label() { return tr('onboarding.gateway') } },
  { id: 'database', kind: 'ellipse', x: 590, y: 40, w: 120, h: 72, get label() { return tr('onboarding.database') } },
]
// Creation order groups shapes by tool, like someone picking a tool and placing several blocks.
const PLAN: Array<{ tool: Tool; ids: string[] }> = [
  { tool: 'rect', ids: ['client', 'api', 'cache'] },
  { tool: 'diamond', ids: ['gateway'] },
  { tool: 'ellipse', ids: ['database'] },
]

const head = (x: number, y: number) => `M${x - 9} ${y - 6} L${x} ${y} L${x - 9} ${y + 6}`
const ARROWS = [
  { d: 'M150 166 H200', head: head(200, 166), from: 'client', to: 'gateway' },
  { d: 'M320 166 H370', head: head(370, 166), from: 'gateway', to: 'api' },
  { d: 'M490 166 H540 V76 H590', head: head(590, 76), from: 'api', to: 'database' },
  { d: 'M490 166 H540 V256 H590', head: head(590, 256), from: 'api', to: 'cache' },
]

// Frames group what's inside them.
const FRAMES = [
  { x: 12, y: 112, w: 156, h: 130, get label() { return tr('onboarding.frontend') } },
  { x: 184, y: 28, w: 544, h: 280, get label() { return tr('onboarding.backend') }, count: '4 items' },
]
const corners = (b: { x: number; y: number; w: number; h: number }) => [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]

const INK = 'hsl(var(--foreground) / 0.82)'
const ACCENT = 'hsl(var(--accent))'
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const EASE = [0.4, 0, 0.2, 1] as const
const STOP = new Error('stopped')

function Handles({ b }: { b: { x: number; y: number; w: number; h: number } }) {
  return (
    <>
      {corners(b).map(([hx, hy], k) => (
        <motion.rect
          key={k} x={hx - 4.5} y={hy - 4.5} width="9" height="9" rx="2"
          fill="hsl(var(--background))" stroke={ACCENT} strokeWidth="1.6"
          initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }}
          style={{ transformBox: 'fill-box', transformOrigin: 'center' }} transition={{ delay: k * 0.04, duration: 0.2 }}
        />
      ))}
    </>
  )
}

/** Excalidraw-style: a cursor picks tools, drags shapes out, wires arrows, and groups them in frames. */
export function CanvasHero() {
  const reduced = useReducedMotion()
  const root = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const toolEls = useRef<Partial<Record<Tool, HTMLSpanElement | null>>>({})
  const arrowEls = useRef<Array<SVGPathElement | null>>([])

  const grow = useMemo(() => SHAPES.map(() => motionValue(reduced ? 1 : 0)), [reduced])
  const arrowP = useMemo(() => ARROWS.map(() => motionValue(reduced ? 1 : 0)), [reduced])
  const frameP = useMemo(() => FRAMES.map(() => motionValue(reduced ? 1 : 0)), [reduced])
  const cx = useMotionValue(0)
  const cy = useMotionValue(0)
  const press = useMotionValue(1)

  const [tool, setTool] = useState<Tool>(reduced ? 'select' : 'select')
  const [labels, setLabels] = useState<Record<string, string>>(() => (reduced ? Object.fromEntries(SHAPES.map((s) => [s.id, s.label])) : {}))
  const [heads, setHeads] = useState<boolean[]>(() => ARROWS.map(() => !!reduced))
  const [selected, setSelected] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [framesDone, setFramesDone] = useState(reduced ? FRAMES.length : 0)
  const [groupSelected, setGroupSelected] = useState(!!reduced)
  const [cursorOn, setCursorOn] = useState(false)
  const [clicks, setClicks] = useState(0)
  const [dragId, setDragId] = useState<string | null>(null)

  useEffect(() => {
    if (reduced) return
    const rootEl = root.current
    if (!rootEl) return
    let dead = false
    const alive = () => { if (dead) throw STOP }
    const wait = async (ms: number) => { await sleep(ms); alive() }

    // SVG user units (viewBox "0 4 760 366", meet) → pixels inside the container.
    const P = (x: number, y: number): [number, number] => {
      const W = rootEl.clientWidth, H = rootEl.clientHeight
      const s = Math.min(W / 760, H / 366)
      return [(W - 760 * s) / 2 + x * s, (H - 366 * s) / 2 + (y - 4) * s]
    }
    const moveTo = async (x: number, y: number, ms: number) => {
      await Promise.all([animate(cx, x, { duration: ms / 1000, ease: EASE }), animate(cy, y, { duration: ms / 1000, ease: EASE })])
      alive()
    }
    const down = () => { setClicks((c) => c + 1); animate(press, 0.86, { duration: 0.08 }) }
    const up = () => { animate(press, 1, { duration: 0.12 }) }
    // Centre of an element in container pixels. getBoundingClientRect respects the toolbar's
    // centring transform (offsetLeft does not); dividing by the scale undoes any parent zoom.
    const centre = (el: Element): [number, number] => {
      const r = el.getBoundingClientRect()
      const o = rootEl.getBoundingClientRect()
      const k = o.width / rootEl.clientWidth || 1
      return [(r.left + r.width / 2 - o.left) / k, (r.top + r.height / 2 - o.top) / k]
    }
    const pickTool = async (t: Tool) => {
      const el = toolEls.current[t]
      if (!el) return
      const [tx, ty] = centre(el)
      await moveTo(tx, ty, 480)
      down(); await wait(90); up(); setTool(t); await wait(180)
    }
    /** Drag a box from its top-left corner to its bottom-right: the shape grows under the cursor. */
    const dragOut = async (mv: typeof grow[number], b: { x: number; y: number; w: number; h: number }, ms: number) => {
      const [sx, sy] = P(b.x, b.y)
      await moveTo(sx, sy, 420)
      down()
      await animate(mv, 1, {
        duration: ms / 1000, ease: EASE,
        onUpdate: (v) => { const [px, py] = P(b.x + b.w * v, b.y + b.h * v); cx.set(px); cy.set(py) },
      })
      up(); alive()
    }
    const type = async (id: string, text: string) => {
      for (let k = 1; k <= text.length; k++) {
        setLabels((l) => ({ ...l, [id]: text.slice(0, k) }))
        await wait(48)
      }
    }

    ;(async () => {
      const [w0, h0] = [rootEl.clientWidth, rootEl.clientHeight]
      cx.set(w0 - 90); cy.set(h0 - 70)
      await wait(800)
      setCursorOn(true)
      await wait(300)

      // 1. shapes: pick a tool, drag each block out, name it
      for (const g of PLAN) {
        await pickTool(g.tool)
        for (const id of g.ids) {
          const i = SHAPES.findIndex((s) => s.id === id)
          const sh = SHAPES[i]
          setDragId(id)
          await dragOut(grow[i], sh, 560)
          setDragId(null)
          setSelected(id)
          await type(id, sh.label)
          await wait(160)
          setSelected(null)
        }
      }

      // 2. arrows: drag from one block to the next; the target lights up when the arrow binds to it
      await pickTool('arrow')
      for (let i = 0; i < ARROWS.length; i++) {
        const el = arrowEls.current[i]
        if (!el) return
        const len = el.getTotalLength()
        const start = el.getPointAtLength(0)
        const IN = 12 // how far inside each shape the cursor grabs / drops
        const [sx, sy] = P(start.x - IN, start.y)
        await moveTo(sx, sy, 380)
        down()
        setHover(ARROWS[i].from)
        let bound = false
        await animate(arrowP[i], 1, {
          duration: 0.7, ease: EASE,
          onUpdate: (v) => {
            const pt = el.getPointAtLength(v * len)
            // Ease the cursor out of the source shape and into the target shape.
            const off = -IN * Math.max(0, 1 - v / 0.2) + IN * Math.max(0, (v - 0.8) / 0.2)
            const [px, py] = P(pt.x + off, pt.y)
            cx.set(px); cy.set(py)
            if (v > 0.15) setHover((h) => (h === ARROWS[i].from ? null : h))
            if (!bound && v > 0.82) { bound = true; setHover(ARROWS[i].to) }
          },
        })
        up(); alive()
        setHeads((h) => h.map((x, k) => (k === i ? true : x)))
        await wait(140)
        setHover(null)
      }

      // 3. frames: drag a frame around each group
      await pickTool('frame')
      for (let i = 0; i < FRAMES.length; i++) {
        await dragOut(frameP[i], FRAMES[i], 750)
        setFramesDone(i + 1)
        await wait(220)
      }

      // 4. select the Backend group: it moves as one
      await pickTool('select')
      const bf = FRAMES[1]
      const [lx, ly] = P(bf.x + 60, bf.y)
      await moveTo(lx, ly, 520)
      down(); await wait(90); up()
      setGroupSelected(true)
      await wait(1400)
      setCursorOn(false)
    })().catch((e) => { if (e !== STOP) console.error(e) })

    return () => { dead = true }
  }, [reduced, grow, arrowP, frameP, cx, cy, press])

  const shapeStroke = (s: Shape) => (selected === s.id || hover === s.id || s.accent ? ACCENT : INK)

  return (
    <div
      ref={root}
      className="relative h-full w-full overflow-hidden rounded-3xl border border-border bg-surface shadow-2xl"
      style={{ backgroundImage: 'radial-gradient(hsl(var(--border-strong) / 0.6) 1px, transparent 1px)', backgroundSize: '22px 22px' }}
    >
      <svg className="absolute inset-0 h-full w-full" viewBox="0 4 760 366" preserveAspectRatio="xMidYMid meet" fill="none">
        {/* frames sit behind what they group */}
        {FRAMES.map((f, i) => {
          const sel = groupSelected && i === FRAMES.length - 1
          return (
            <g key={f.label}>
              <motion.rect
                x={f.x} y={f.y} width={f.w} height={f.h} rx="18"
                fill={sel ? 'hsl(var(--accent) / 0.07)' : 'hsl(var(--foreground) / 0.03)'}
                stroke={sel ? ACCENT : 'hsl(var(--foreground) / 0.45)'}
                strokeWidth="1.6"
                strokeDasharray={sel ? undefined : '7 6'}
                vectorEffect="non-scaling-stroke"
                style={{ scaleX: frameP[i], scaleY: frameP[i], transformBox: 'fill-box', transformOrigin: '0% 0%' }}
              />
              <motion.g initial={{ opacity: 0 }} animate={{ opacity: framesDone > i ? 1 : 0 }} transition={{ duration: reduced ? 0 : 0.35 }}>
                <rect x={f.x + 14} y={f.y - 11} width={f.label.length * 8 + 20} height="22" rx="7" fill={sel ? ACCENT : 'hsl(var(--background))'} stroke={sel ? 'none' : 'hsl(var(--foreground) / 0.3)'} />
                <text x={f.x + 24} y={f.y + 4} fontSize="12" fontWeight="600" fill={sel ? 'hsl(var(--background))' : 'hsl(var(--foreground))'}>{f.label}</text>
                {'count' in f && (
                  <motion.text x={f.x + f.w - 16} y={f.y + 4} textAnchor="end" fontSize="11" fill={ACCENT} initial={{ opacity: 0 }} animate={{ opacity: sel ? 1 : 0 }}>
                    {f.count}
                  </motion.text>
                )}
              </motion.g>
              {sel && <Handles b={f} />}
            </g>
          )
        })}

        {/* arrows */}
        {ARROWS.map((a, i) => (
          <g key={i}>
            <motion.path
              ref={(el) => { arrowEls.current[i] = el }}
              d={a.d} stroke={INK} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"
              style={{ pathLength: arrowP[i] }}
            />
            <motion.path d={a.head} stroke={INK} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" initial={{ opacity: 0 }} animate={{ opacity: heads[i] ? 1 : 0 }} transition={{ duration: 0.12 }} />
          </g>
        ))}

        {/* shapes: dragged out from their top-left corner */}
        {SHAPES.map((s, i) => {
          const common = { fill: 'hsl(var(--background))', stroke: shapeStroke(s), strokeWidth: 2.4, strokeLinejoin: 'round' as const, vectorEffect: 'non-scaling-stroke' as const }
          return (
            <g key={s.id}>
              <motion.g style={{ scaleX: grow[i], scaleY: grow[i], transformBox: 'fill-box', transformOrigin: '0% 0%' }}>
                {s.kind === 'rect' && <rect x={s.x} y={s.y} width={s.w} height={s.h} rx="12" {...common} />}
                {s.kind === 'ellipse' && <ellipse cx={s.x + s.w / 2} cy={s.y + s.h / 2} rx={s.w / 2} ry={s.h / 2} {...common} />}
                {s.kind === 'diamond' && (
                  <polygon points={`${s.x + s.w / 2},${s.y} ${s.x + s.w},${s.y + s.h / 2} ${s.x + s.w / 2},${s.y + s.h} ${s.x},${s.y + s.h / 2}`} {...common} />
                )}
              </motion.g>
              <text
                x={s.x + s.w / 2} y={s.y + s.h / 2 + 5} textAnchor="middle" fontSize="15" fontWeight="600"
                fill={s.accent ? ACCENT : 'hsl(var(--foreground))'}
              >
                {labels[s.id] ?? ''}
              </text>
              {selected === s.id && <Handles b={s} />}
              {dragId === s.id && (
                <motion.rect
                  x={s.x} y={s.y} width={s.w} height={s.h}
                  stroke={ACCENT} strokeWidth="1.4" strokeDasharray="5 4" vectorEffect="non-scaling-stroke"
                  style={{ scaleX: grow[i], scaleY: grow[i], transformBox: 'fill-box', transformOrigin: '0% 0%' }}
                />
              )}
            </g>
          )
        })}
      </svg>

      <div ref={bar} className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-xl border border-border bg-background px-1.5 py-1 shadow-lg">
        {TOOLS.map(({ id, Icon }) => (
          <span
            key={id}
            ref={(el) => { toolEls.current[id] = el }}
            className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors duration-150 ${tool === id ? 'bg-accent/15 text-accent' : 'text-muted-foreground'}`}
          >
            <Icon className="h-3.5 w-3.5" />
          </span>
        ))}
      </div>

      {/* the mouse pointer */}
      <motion.div
        className="pointer-events-none absolute start-0 top-0 z-20"
        style={{ x: cx, y: cy }}
        initial={{ opacity: 0 }}
        animate={{ opacity: cursorOn ? 1 : 0 }}
        transition={{ duration: 0.25 }}
      >
        <motion.span
          key={clicks}
          className="absolute -start-3 -top-3 h-6 w-6 rounded-full bg-accent/30"
          initial={{ scale: 0.3, opacity: clicks ? 0.9 : 0 }}
          animate={{ scale: 1.6, opacity: 0 }}
          transition={{ duration: 0.45 }}
        />
        <motion.svg width="20" height="24" viewBox="0 0 20 24" style={{ scale: press, transformOrigin: '0 0' }} className="drop-shadow-md">
          <path d="M1.5 1.5 L1.5 18 L6 14 L9.2 21.5 L12 20.3 L8.9 13 L15 13 Z" fill="hsl(var(--foreground))" stroke="hsl(var(--background))" strokeWidth="1.5" strokeLinejoin="round" />
        </motion.svg>
      </motion.div>
    </div>
  )
}
