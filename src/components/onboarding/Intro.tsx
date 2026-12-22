import { useEffect, useRef, useState } from 'react'
import { animate, motion, useMotionValue, useReducedMotion } from 'motion/react'
import { AnimatedText } from './AnimatedText'
import { EASE } from './presets'
import { CONTAINER, FEATHER, SWASH } from './logoPaths'
import { t as tr } from '../../i18n'

// Where the quill's nib sits in the icon's own coordinates.
const TIP = { x: 256, y: 788 }
// A cursive flourish the quill writes before settling into the logo.
const SIGNATURE =
  'M170 760 C 210 620, 290 540, 330 630 C 365 710, 285 790, 335 715 C 380 650, 430 590, 462 672 C 482 730, 515 768, 556 696 C 585 646, 620 640, 628 702 C 636 752, 680 760, 716 700 C 746 654, 790 648, 828 690 C 856 722, 880 744, 905 726'

// Timeline (seconds)
const WRITE_AT = 0.5
const WRITE_FOR = 1.6
const LIFT_AT = WRITE_AT + WRITE_FOR + 0.1 // quill leaves the paper
const DROP_AT = LIFT_AT + 0.5 // quill falls into the container
const TEXT_AT = DROP_AT + 0.5

/** The quill signs the screen, then drops into its container to become the Inkwell logo. */
function Mark() {
  const reduced = useReducedMotion()
  const sig = useRef<SVGPathElement>(null)
  const fx = useMotionValue(0)
  const fy = useMotionValue(0)

  useEffect(() => {
    if (reduced) return
    const path = sig.current
    if (!path) return
    const len = path.getTotalLength()
    const place = (p: number) => {
      const pt = path.getPointAtLength(p * len)
      fx.set(pt.x - TIP.x)
      fy.set(pt.y - TIP.y)
    }
    place(0)
    let dead = false
    const controls: Array<{ stop: () => void }> = []
    ;(async () => {
      const write = animate(0, 1, { duration: WRITE_FOR, delay: WRITE_AT, ease: 'easeInOut', onUpdate: place })
      controls.push(write)
      await write
      if (dead) return
      const lift = [
        animate(fx, 0, { duration: 0.5, ease: 'easeInOut' }),
        animate(fy, -300, { duration: 0.5, ease: 'easeInOut' }),
      ]
      controls.push(...lift)
      await Promise.all(lift)
      if (dead) return
      controls.push(animate(fy, 0, { type: 'spring', stiffness: 150, damping: 12 }))
    })()
    return () => { dead = true; controls.forEach((c) => c.stop()) }
  }, [reduced, fx, fy])

  const t = (delay: number, duration = 0.4) => (reduced ? { duration: 0 } : { delay, duration })

  return (
    <motion.div
      className="h-36 w-36"
      initial={{ scale: reduced ? 1 : 2.3 }}
      animate={{ scale: 1 }}
      transition={reduced ? { duration: 0 } : { delay: LIFT_AT, duration: 1, ease: EASE }}
    >
      <svg viewBox="100 100 824 824" className="h-full w-full overflow-visible" fill="none" role="img" aria-label="Inkwell">
        {/* the container the quill ends up in */}
        <motion.path
          d={CONTAINER}
          fill="#1C1A17"
          stroke="hsl(0 0% 100% / 0.08)"
          strokeWidth="6"
          initial={{ opacity: reduced ? 1 : 0, scale: reduced ? 1 : 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={t(DROP_AT - 0.1, 0.5)}
          style={{ transformOrigin: '512px 512px', transformBox: 'fill-box' }}
        />
        {/* the signature, fading out as the logo's own underline takes over */}
        <motion.path
          ref={sig}
          d={SIGNATURE}
          stroke="hsl(var(--foreground))"
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: reduced ? 1 : 0, opacity: reduced ? 0 : 1 }}
          animate={{ pathLength: 1, opacity: reduced ? 0 : [1, 1, 0] }}
          transition={reduced ? { duration: 0 } : {
            pathLength: { delay: WRITE_AT, duration: WRITE_FOR, ease: 'easeInOut' },
            opacity: { delay: WRITE_AT, duration: WRITE_FOR + 1.2, times: [0, 0.6, 1] },
          }}
        />
        <motion.path d={SWASH} fill="white" initial={{ opacity: reduced ? 1 : 0 }} animate={{ opacity: 1 }} transition={t(DROP_AT + 0.2)} />
        {/* quill in ink colour while it writes on the bare screen... */}
        <motion.g
          style={{ x: fx, y: fy, fill: 'hsl(var(--foreground))' }}
          initial={{ opacity: 0 }}
          animate={{ opacity: reduced ? 0 : [0, 1, 1, 0] }}
          transition={reduced ? { duration: 0 } : { delay: 0.2, duration: DROP_AT + 0.5, times: [0, 0.12, 0.85, 1] }}
        >
          {FEATHER.map((d, i) => <path key={i} d={d} />)}
        </motion.g>
        {/* ...and in white once it has dropped into the container */}
        <motion.g
          style={{ x: fx, y: fy }}
          fill="white"
          initial={{ opacity: reduced ? 1 : 0 }}
          animate={{ opacity: 1 }}
          transition={t(DROP_AT, 0.3)}
        >
          {FEATHER.map((d, i) => <path key={i} d={d} />)}
        </motion.g>
      </svg>
    </motion.div>
  )
}

export function Intro() {
  const reduced = useReducedMotion()
  // Mounted on a timer (not a long animation delay) so the welcome line always follows the logo.
  const [showText, setShowText] = useState(!!reduced)
  useEffect(() => {
    if (reduced) return
    const t = setTimeout(() => setShowText(true), TEXT_AT * 1000)
    return () => clearTimeout(t)
  }, [reduced])
  return (
    <div className="flex flex-col items-center gap-9 text-center" data-testid="onboarding-intro">
      <Mark />
      <h1 className="min-h-[3.2rem] text-[44px] font-semibold leading-tight tracking-tight text-foreground">
        {showText && <AnimatedText text={tr('onboarding.welcomeToInkwell')} stagger={0.09} />}
      </h1>
    </div>
  )
}
