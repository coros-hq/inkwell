import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { SPRING } from '../presets'
import { t } from '../../../i18n'

const BLOCKS = [
  '# Weekly review\n',
  '- Ship the new onboarding\n',
  '- Plan next sprint\n',
  '```mermaid\nA --> B\n```\n',
  '$E = mc^2$',
]
const FULL = BLOCKS.join('')
const ENDS = BLOCKS.reduce<number[]>((a, b) => [...a, (a[a.length - 1] ?? 0) + b.length], [])

/** Markdown types itself on the left while the rendered note builds on the right. */
export function NotesHero() {
  const reduced = useReducedMotion()
  const [n, setN] = useState(reduced ? FULL.length : 0)

  useEffect(() => {
    if (reduced) return
    const start = setTimeout(() => {
      const id = setInterval(() => setN((c) => { if (c >= FULL.length) { clearInterval(id); return c } return c + 1 }), 34)
    }, 500)
    return () => clearTimeout(start)
  }, [reduced])

  const show = (i: number) => n >= ENDS[i]
  const reveal = { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: SPRING }

  return (
    <div className="grid h-full w-full grid-cols-2 overflow-hidden rounded-3xl border border-border bg-surface shadow-2xl">
      <div className="relative border-r border-border bg-background/60 p-5">
        <div className="mb-3 flex gap-1.5">
          {[0, 1, 2].map((i) => <span key={i} className="h-2.5 w-2.5 rounded-full bg-border-strong/70" />)}
        </div>
        <pre className="whitespace-pre-wrap font-mono text-[12px] leading-relaxed text-muted-foreground">
          {FULL.slice(0, n)}
          <motion.span className="ml-px inline-block h-3.5 w-[2px] translate-y-0.5 bg-accent" animate={{ opacity: [1, 0, 1] }} transition={{ duration: 1, repeat: Infinity }} />
        </pre>
      </div>
      <div className="space-y-3 p-5">
        <div className="h-[18px]" />
        {show(0) && <motion.h3 {...reveal} className="text-lg font-semibold tracking-tight text-foreground">{t('onboarding.weeklyReview')}</motion.h3>}
        {(show(1) || show(2)) && (
          <ul className="space-y-1.5 text-[13px] text-foreground">
            {show(1) && <motion.li {...reveal} className="flex items-center gap-2"><span className="h-1 w-1 rounded-full bg-accent" />{t('onboarding.shipTheNewOnboarding')}</motion.li>}
            {show(2) && <motion.li {...reveal} className="flex items-center gap-2"><span className="h-1 w-1 rounded-full bg-accent" />{t('onboarding.planNextSprint')}</motion.li>}
          </ul>
        )}
        {show(3) && (
          <motion.div {...reveal} className="flex items-center gap-2 rounded-xl border border-accent/30 bg-accent/5 p-3">
            <div className="rounded-md border border-accent/50 px-3 py-1 text-[11px] text-accent">A</div>
            <svg width="28" height="8" viewBox="0 0 28 8" fill="none"><path d="M0 4h24M20 1l4 3-4 3" stroke="hsl(var(--accent))" strokeWidth="1.2" /></svg>
            <div className="rounded-md border border-accent/50 px-3 py-1 text-[11px] text-accent">B</div>
          </motion.div>
        )}
        {show(4) && <motion.div {...reveal} className="inline-block rounded-md bg-background px-3 py-1.5 font-serif text-sm italic text-foreground">E = mc<sup>2</sup></motion.div>}
      </div>
    </div>
  )
}
