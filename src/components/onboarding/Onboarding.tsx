import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ArrowRight, ArrowLeft, Folder, FileText, Lock, Check } from 'lucide-react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { cn } from '../../lib/utils'
import { getRecentVaults, getLastVaultPath } from '../../lib/vault'

const ONBOARDED_KEY = 'inkwell-onboarded'

/** True only for someone who has never used Inkwell on this machine. */
export function shouldShowOnboarding(): boolean {
  try {
    // Review hook: http://localhost:1420/?onboarding forces it for anyone.
    if (new URLSearchParams(window.location.search).has('onboarding')) return true
    if (localStorage.getItem(ONBOARDED_KEY)) return false
    // Existing users (upgrading from a version without onboarding) never see it.
    if (getLastVaultPath() || getRecentVaults().length > 0) return false
    return true
  } catch {
    return false
  }
}

export function markOnboarded() {
  try { localStorage.setItem(ONBOARDED_KEY, 'true') } catch { /* storage unavailable */ }
}


const SPRING = { type: 'spring', stiffness: 220, damping: 28 } as const
const EASE = [0.22, 1, 0.36, 1] as const

/* ── Illustrations: little mock UIs, drawn with theme tokens ─────────────── */

const Line = ({ w, className }: { w: string; className?: string }) => (
  <div className={cn('h-1.5 rounded-full bg-border-strong/70', className)} style={{ width: w }} />
)

function NotesArt() {
  return (
    <div className="relative h-full w-full">
      <motion.div
        className="absolute left-[14%] top-[16%] h-[62%] w-[46%] rounded-2xl border border-border bg-background/70 p-3 backdrop-blur"
        style={{ rotate: -7 }}
        animate={{ y: [0, -5, 0] }}
        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
      >
        <div className="mb-2 flex items-center gap-1.5">
          <span className="rounded bg-accent/15 px-1.5 py-0.5 font-mono text-[9px] text-accent">mermaid</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-5 w-9 rounded-md border border-accent/40" />
          <div className="h-px w-4 bg-accent/50" />
          <div className="h-5 w-9 rounded-md border border-accent/40" />
        </div>
      </motion.div>
      <motion.div
        className="absolute right-[12%] top-[10%] h-[78%] w-[54%] rounded-2xl border border-border bg-background p-4 shadow-xl"
        style={{ rotate: 4 }}
        animate={{ y: [0, 6, 0] }}
        transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
      >
        <p className="text-[13px] font-semibold tracking-tight text-foreground"># Weekly review</p>
        <div className="mt-3 space-y-2">
          {['86%', '64%', '78%'].map((w, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="h-1 w-1 rounded-full bg-accent" />
              <Line w={w} />
            </div>
          ))}
        </div>
        <div className="mt-4 rounded-md bg-surface px-2 py-1.5 font-mono text-[9px] text-muted-foreground">
          E = mc<sup>2</sup>
        </div>
        <motion.span
          className="absolute bottom-4 right-4 h-3.5 w-px bg-accent"
          animate={{ opacity: [1, 0, 1] }}
          transition={{ duration: 1, repeat: Infinity }}
        />
      </motion.div>
    </div>
  )
}

function BoardArt() {
  const cols = [
    { n: 'To do', cards: ['60%', '80%'] },
    { n: 'Doing', cards: ['70%'] },
    { n: 'Done', cards: ['50%', '65%'] },
  ]
  return (
    <div className="flex h-full w-full items-center justify-center gap-3 px-8">
      {cols.map((c, ci) => (
        <div key={c.n} className="h-[78%] flex-1 rounded-xl border border-border bg-background/70 p-2.5 backdrop-blur">
          <p className="mb-2 text-[9px] font-medium uppercase tracking-wider text-tertiary">{c.n}</p>
          <div className="space-y-2">
            {c.cards.map((w, i) => (
              <motion.div
                key={i}
                className="rounded-lg border border-border bg-background p-2 shadow-sm"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...SPRING, delay: 0.15 + ci * 0.08 + i * 0.06 }}
              >
                <Line w={w} />
                <Line w="40%" className="mt-1.5 opacity-60" />
              </motion.div>
            ))}
          </div>
        </div>
      ))}
      <motion.div
        className="absolute left-[24%] top-[30%] w-[22%] rounded-lg border border-accent/50 bg-background p-2 shadow-2xl"
        animate={{ x: [0, 150, 150, 0], y: [0, 6, 0, 0], rotate: [-4, 3, 3, -4] }}
        transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut', times: [0, 0.4, 0.7, 1] }}
      >
        <Line w="75%" className="bg-accent/60" />
        <Line w="45%" className="mt-1.5" />
      </motion.div>
    </div>
  )
}

function CanvasArt() {
  const nodes = [
    { x: '14%', y: '22%', t: 'Idea' },
    { x: '60%', y: '14%', t: 'Plan' },
    { x: '40%', y: '62%', t: 'Ship' },
  ]
  return (
    <div className="relative h-full w-full">
      <div className="absolute inset-6 rounded-2xl border border-dashed border-border-strong" />
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 60" preserveAspectRatio="none" fill="none">
        <motion.path
          d="M30 17 C 42 17, 44 12, 60 12" stroke="hsl(var(--accent))" strokeWidth="0.5" vectorEffect="non-scaling-stroke"
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1, delay: 0.4 }}
        />
        <motion.path
          d="M68 22 C 68 38, 56 40, 52 40" stroke="hsl(var(--accent))" strokeWidth="0.5" vectorEffect="non-scaling-stroke"
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1, delay: 0.8 }}
        />
      </svg>
      {nodes.map((n, i) => (
        <motion.div
          key={n.t}
          className="absolute rounded-xl border border-border bg-background px-4 py-2.5 text-xs font-medium text-foreground shadow-lg"
          style={{ left: n.x, top: n.y }}
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1, y: [0, -4, 0] }}
          transition={{ opacity: { delay: i * 0.15 }, scale: { ...SPRING, delay: i * 0.15 }, y: { duration: 5 + i, repeat: Infinity, ease: 'easeInOut' } }}
        >
          {n.t}
        </motion.div>
      ))}
      <motion.div
        className="absolute right-[10%] bottom-[14%] h-14 w-20 rounded-lg border border-accent/40 bg-accent/10"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9 }}
      >
        <span className="absolute -top-2 left-2 rounded bg-background px-1 text-[9px] text-accent">Frame</span>
      </motion.div>
    </div>
  )
}

function VaultArt() {
  const files = ['Welcome.md', 'Ideas.md', 'Roadmap.md']
  return (
    <div className="flex h-full w-full items-center justify-center">
      <motion.div
        className="w-[62%] rounded-2xl border border-border bg-background p-4 shadow-xl"
        animate={{ y: [0, -4, 0] }}
        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-[11px] font-medium text-foreground">
            <Folder className="h-3.5 w-3.5 text-accent" /> Inkwell
          </div>
          <span className="flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-[9px] text-accent">
            <Lock className="h-2.5 w-2.5" /> on your disk
          </span>
        </div>
        <div className="space-y-1.5">
          {files.map((f, i) => (
            <motion.div
              key={f}
              className="flex items-center gap-2 rounded-md bg-surface px-2.5 py-1.5 text-[11px] text-muted-foreground"
              initial={{ opacity: 0, x: -14 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ ...SPRING, delay: 0.25 + i * 0.1 }}
            >
              <FileText className="h-3 w-3" /> {f}
            </motion.div>
          ))}
        </div>
      </motion.div>
    </div>
  )
}

interface Slide {
  tag: string
  title: string
  body: string
  art: () => ReactNode
}

const SLIDES: Slide[] = [
  { tag: 'Notes', title: 'Write in plain Markdown', body: 'Live preview, Mermaid, math and tables. Every note stays a regular .md file.', art: () => <NotesArt /> },
  { tag: 'Boards', title: 'Plan with boards', body: 'Kanban boards and a calendar live right next to your notes.', art: () => <BoardArt /> },
  { tag: 'Canvas', title: 'Think on the canvas', body: 'Sketch diagrams and group ideas in frames on an infinite whiteboard.', art: () => <CanvasArt /> },
  { tag: 'Vault', title: 'Your notes, your folder', body: 'Everything lives on your own disk. No account, no lock-in.', art: () => <VaultArt /> },
]

const CARD_W = 460
const GAP = 446

const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .55 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")"

export function Onboarding({ onDone }: { onDone: () => void }) {
  const [index, setIndex] = useState(0)
  const [dir, setDir] = useState<1 | -1>(1)
  const [leaving, setLeaving] = useState(false)
  const last = index === SLIDES.length - 1
  const slide = SLIDES[index]

  const finish = useCallback(() => {
    markOnboarded()
    setLeaving(true) // plays the exit, then onExitComplete hands over to the vault picker
  }, [])

  const go = useCallback((to: number) => {
    if (to < 0 || to >= SLIDES.length) return
    setDir(to > index ? 1 : -1)
    setIndex(to)
  }, [index])

  const next = useCallback(() => (last ? finish() : go(index + 1)), [last, finish, go, index])
  const back = useCallback(() => go(index - 1), [go, index])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); next() }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); back() }
      else if (e.key === 'Escape') finish()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [next, back, finish])

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence onExitComplete={onDone}>
        {!leaving && (
          <motion.div
            key="onboarding"
            data-testid="onboarding"
            className="relative flex h-full w-full items-center justify-center overflow-hidden bg-sidebar p-6"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.4 } }}
          >
            {/* Grain + a single beam of light, like the reference backdrops */}
            <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.09] mix-blend-overlay" style={{ backgroundImage: GRAIN }} />
            <motion.div
              aria-hidden
              className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[260px] -translate-x-1/2 rotate-[24deg] blur-3xl"
              style={{ background: 'linear-gradient(to bottom, hsl(var(--accent) / 0.35), transparent)' }}
              animate={{ opacity: [0.5, 0.9, 0.5], x: [-40, 40, -40] }}
              transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
            />

            <motion.div
              className="relative flex w-full max-w-[960px] flex-col items-center overflow-hidden rounded-[32px] border border-border bg-background px-8 pb-9 pt-8 shadow-2xl"
              initial={{ opacity: 0, y: 40, scale: 0.96, filter: 'blur(10px)' }}
              animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -24, scale: 0.97, filter: 'blur(8px)', transition: { duration: 0.35, ease: 'easeIn' } }}
              transition={{ duration: 0.8, ease: EASE }}
            >
              <button
                className="absolute right-6 top-5 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
                onClick={finish}
              >
                Skip
              </button>

              {/* Badge */}
              <div className="flex items-center gap-2 rounded-full bg-surface px-3 py-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                <span className="tabular-nums text-tertiary">{String(index + 1).padStart(2, '0')}</span>
                <span className="h-1.5 w-1.5 rounded-full bg-foreground" />
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span key={slide.tag} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }}>
                    {slide.tag}
                  </motion.span>
                </AnimatePresence>
              </div>

              {/* Carousel: active card centred, neighbours peek in behind it */}
              <div className="relative mt-7 h-[280px] w-full">
                {SLIDES.map((sl, i) => {
                  const off = i - index
                  const active = off === 0
                  return (
                    <motion.div
                      key={sl.tag}
                      className={cn(
                        'absolute left-1/2 top-0 h-full overflow-hidden rounded-[28px] border border-border bg-surface',
                        !active && 'cursor-pointer',
                      )}
                      style={{ width: CARD_W, marginLeft: -CARD_W / 2, zIndex: 10 - Math.abs(off) }}
                      initial={false}
                      animate={{
                        x: off * GAP,
                        scale: active ? 1 : 0.86,
                        opacity: Math.abs(off) > 1 ? 0 : active ? 1 : 0.55,
                        filter: active ? 'blur(0px)' : 'blur(1.5px)',
                      }}
                      transition={SPRING}
                      onClick={() => !active && go(i)}
                      aria-hidden={!active}
                    >
                      {/* re-mount the art on activation so its entrance plays */}
                      {active ? <div key={`a-${index}`} className="h-full w-full">{sl.art()}</div> : <div className="h-full w-full opacity-60">{sl.art()}</div>}
                    </motion.div>
                  )
                })}

                {(['prev', 'next'] as const).map((side) => {
                  const disabled = side === 'prev' ? index === 0 : last
                  return (
                    <motion.button
                      key={side}
                      aria-label={side === 'prev' ? 'Back' : 'Next'}
                      onClick={side === 'prev' ? back : next}
                      className={cn(
                        'absolute top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-foreground text-background shadow-lg',
                        side === 'prev' ? 'left-3' : 'right-3',
                      )}
                      animate={{ opacity: disabled ? 0 : 1, scale: disabled ? 0.6 : 1 }}
                      style={{ pointerEvents: disabled ? 'none' : 'auto' }}
                      whileHover={{ scale: 1.1 }}
                      whileTap={{ scale: 0.92 }}
                      tabIndex={disabled ? -1 : 0}
                    >
                      {side === 'prev' ? <ArrowLeft className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}
                    </motion.button>
                  )
                })}
              </div>

              {/* Headline + copy, direction-aware */}
              <div className="relative mt-8 flex min-h-[7.5rem] w-full max-w-xl items-start justify-center overflow-hidden text-center">
                <AnimatePresence mode="wait" custom={dir} initial={false}>
                  <motion.div
                    key={index}
                    custom={dir}
                    variants={{
                      enter: (d: number) => ({ opacity: 0, y: 18 * d, filter: 'blur(6px)' }),
                      center: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.45, ease: EASE } },
                      exit: (d: number) => ({ opacity: 0, y: -14 * d, filter: 'blur(6px)', transition: { duration: 0.18 } }),
                    }}
                    initial="enter"
                    animate="center"
                    exit="exit"
                  >
                    <h1 className="text-[34px] font-semibold leading-tight tracking-tight text-foreground">{slide.title}</h1>
                    <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">{slide.body}</p>
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* Dots: shared-layout pill */}
              <div className="mt-5 flex items-center gap-1" role="tablist" aria-label="Onboarding progress">
                {SLIDES.map((sl, i) => (
                  <button
                    key={sl.tag}
                    role="tab"
                    aria-selected={i === index}
                    aria-label={`Step ${i + 1}`}
                    onClick={() => go(i)}
                    className="relative flex h-4 w-5 items-center justify-center"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-border-strong" />
                    {i === index && (
                      <motion.span layoutId="onb-pill" transition={SPRING} className="absolute h-1.5 w-5 rounded-full bg-gradient-to-r from-accent to-accent/50" />
                    )}
                  </button>
                ))}
              </div>

              {/* CTA */}
              <motion.button
                autoFocus
                layout
                transition={SPRING}
                onClick={next}
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.96 }}
                className="mt-7 flex h-11 items-center gap-2 rounded-full bg-foreground px-7 text-sm font-medium text-background shadow-[0_0_0_1px_hsl(var(--accent)/0.5),0_8px_30px_-8px_hsl(var(--accent)/0.6)]"
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={last ? 'start' : 'cont'}
                    className="flex items-center gap-2"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.15 }}
                  >
                    {last ? <>Get started <Check className="h-4 w-4" /></> : 'Continue'}
                  </motion.span>
                </AnimatePresence>
              </motion.button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  )
}
