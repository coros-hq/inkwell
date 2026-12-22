import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { SPRING_SOFT } from './presets'

// Where the accent glow rests for intro (-1) and each step.
const GLOW = [
  { x: '0%', y: '-30%', s: 1.1 },
  { x: '-28%', y: '-10%', s: 1 },
  { x: '28%', y: '-10%', s: 1.05 },
  { x: '0%', y: '10%', s: 0.95 },
  { x: '-12%', y: '-20%', s: 1.1 },
]

/** Full-bleed backdrop: calm background plus one soft accent glow that drifts per step. */
export function Stage({ index, children }: { index: number; children: ReactNode }) {
  const g = GLOW[index + 1] ?? GLOW[0]
  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-background">
      <div data-tauri-drag-region className="absolute inset-x-0 top-0 z-30 h-8" />
      <motion.div
        aria-hidden
        className="pointer-events-none absolute start-1/2 top-1/2 h-[900px] w-[900px] -ms-[450px] -mt-[450px] rounded-full"
        style={{ background: 'radial-gradient(closest-side, hsl(var(--accent) / 0.22), transparent 70%)' }}
        animate={{ x: g.x, y: g.y, scale: g.s }}
        transition={SPRING_SOFT}
      />
      <motion.div
        aria-hidden
        className="pointer-events-none absolute start-1/2 top-1/2 h-[500px] w-[500px] -ms-[250px] -mt-[250px] rounded-full opacity-60"
        style={{ background: 'radial-gradient(closest-side, hsl(var(--accent) / 0.14), transparent 70%)' }}
        animate={{ x: ['-20%', '20%', '-20%'], y: ['10%', '-10%', '10%'] }}
        transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }}
      />
      {children}
    </div>
  )
}
