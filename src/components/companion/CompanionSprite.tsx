import { useEffect, useRef } from 'react'
import { animate, motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react'

export type SpriteState = 'idle' | 'walking' | 'pointing' | 'talking'

const INK = '#1C1A17'
const RIM = 'rgba(255,255,255,0.22)'
const SMILE = 'M44 76 Q48 80 52 76'
const OPEN = 'M44 76 Q48 85 52 76'

/** The Inkwell creature: an ink drop with a quill. Same drawing as public/companion.svg, split so it can move. */
export function CompanionSprite({ state, facing = 1, size = 52 }: { state: SpriteState; facing?: 1 | -1; size?: number }) {
  const reduced = useReducedMotion()
  const ref = useRef<SVGSVGElement>(null)
  const lookX = useSpring(useMotionValue(0), { stiffness: 140, damping: 18 })
  const lookY = useSpring(useMotionValue(0), { stiffness: 140, damping: 18 })
  const blink = useMotionValue(1)

  // Eyes follow the pointer.
  useEffect(() => {
    if (reduced) return
    const move = (e: PointerEvent) => {
      const r = ref.current?.getBoundingClientRect()
      if (!r) return
      const dx = e.clientX - (r.left + r.width / 2)
      const dy = e.clientY - (r.top + r.height / 2)
      const d = Math.hypot(dx, dy) || 1
      const k = Math.min(1, d / 160)
      lookX.set((dx / d) * 2.4 * k * facing)
      lookY.set((dy / d) * 2 * k)
    }
    window.addEventListener('pointermove', move, { passive: true })
    return () => window.removeEventListener('pointermove', move)
  }, [reduced, facing, lookX, lookY])

  // Occasional blink.
  useEffect(() => {
    if (reduced) return
    let t: ReturnType<typeof setTimeout>
    const loop = () => {
      t = setTimeout(async () => {
        await animate(blink, [1, 0.08, 1], { duration: 0.2 })
        loop()
      }, 2600 + Math.random() * 3800)
    }
    loop()
    return () => clearTimeout(t)
  }, [reduced, blink])

  const walking = state === 'walking'
  const pointing = state === 'pointing'
  const talking = state === 'talking'

  return (
    <motion.svg
      ref={ref}
      width={size}
      height={size * (100 / 96)}
      viewBox="0 0 96 100"
      fill="none"
      aria-hidden
      className="overflow-visible"
      style={{ scaleX: facing }}
      animate={walking && !reduced ? { y: [0, -5, 0] } : { y: 0 }}
      transition={walking ? { duration: 0.34, repeat: Infinity, ease: 'easeOut' } : { duration: 0.2 }}
    >
      <ellipse cx="48" cy="94" rx="22" ry="3.2" fill="#000" fillOpacity="0.18" />
      {/* feet */}
      {[37, 59].map((cx, i) => (
        <motion.ellipse
          key={cx} cx={cx} cy="89.5" rx="6" ry="3.6" fill={INK} stroke={RIM} strokeWidth="1"
          animate={walking && !reduced ? { cy: [89.5, 86.5, 89.5] } : { cy: 89.5 }}
          transition={walking ? { duration: 0.34, repeat: Infinity, delay: i * 0.17 } : { duration: 0.15 }}
        />
      ))}
      {/* pointing arm, drawn behind the body */}
      <motion.g
        style={{ transformOrigin: '66px 70px' }}
        initial={false}
        animate={{ opacity: pointing ? 1 : 0, rotate: pointing ? [0, -8, 0] : 20 }}
        transition={{ opacity: { duration: 0.2 }, rotate: pointing ? { duration: 1.2, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.2 } }}
      >
        <path d="M66 70 Q78 66 85 56" stroke={RIM} strokeWidth="7" strokeLinecap="round" />
        <path d="M66 70 Q78 66 85 56" stroke={INK} strokeWidth="5" strokeLinecap="round" />
        <circle cx="86" cy="55" r="3.6" fill={INK} stroke={RIM} strokeWidth="1" />
      </motion.g>
      {/* body, breathing */}
      <motion.g
        style={{ transformOrigin: '48px 88px' }}
        animate={reduced ? undefined : { scaleY: [1, 1.025, 1], scaleX: [1, 0.99, 1] }}
        transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut' }}
      >
        <path d="M48 22 C48 22 26 46 26 66 a22 22 0 0 0 44 0 C70 46 48 22 48 22 Z" fill={INK} stroke={RIM} strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M35 58 C35 48 41 40 46 35" stroke="#fff" strokeOpacity="0.22" strokeWidth="3" strokeLinecap="round" />
        {/* quill */}
        <motion.g
          style={{ transformOrigin: '49px 23px' }}
          animate={reduced ? undefined : { rotate: [-3, 3, -3] }}
          transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
        >
          <path d="M49 23 C43 11 55 0 69 2 C67 15 59 23 49 23 Z" fill="hsl(var(--accent))" />
          <path d="M49 23 C55 16 61 10 67 4" stroke="#fff" strokeOpacity="0.75" strokeWidth="1.3" strokeLinecap="round" />
        </motion.g>
        {/* eyes */}
        <motion.g style={{ scaleY: blink, transformBox: 'fill-box', transformOrigin: 'center' }}>
          <ellipse cx="39" cy="64" rx="6.5" ry="7.5" fill="#fff" />
          <ellipse cx="57" cy="64" rx="6.5" ry="7.5" fill="#fff" />
          <motion.g style={{ x: lookX, y: lookY }}>
            <circle cx="40.2" cy="65.2" r="3.6" fill={INK} />
            <circle cx="58.2" cy="65.2" r="3.6" fill={INK} />
            <circle cx="41.4" cy="63.6" r="1.2" fill="#fff" />
            <circle cx="59.4" cy="63.6" r="1.2" fill="#fff" />
          </motion.g>
        </motion.g>
        <circle cx="31" cy="74" r="3.4" fill="hsl(var(--accent))" fillOpacity="0.55" />
        <circle cx="65" cy="74" r="3.4" fill="hsl(var(--accent))" fillOpacity="0.55" />
        <motion.path
          d={SMILE} stroke="#fff" strokeWidth="2" strokeLinecap="round"
          animate={{ d: talking && !reduced ? [SMILE, OPEN, SMILE] : SMILE }}
          transition={talking ? { duration: 0.5, repeat: Infinity } : { duration: 0.15 }}
        />
      </motion.g>
    </motion.svg>
  )
}
