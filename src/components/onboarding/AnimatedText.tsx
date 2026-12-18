import { motion } from 'motion/react'
import { EASE } from './presets'
import type { ElementType } from 'react'

/** Apple-style word-by-word blur-up reveal. Keeps the full string as the accessible name. */
export function AnimatedText({
  text, as = 'span', className, delay = 0, stagger = 0.045,
}: { text: string; as?: ElementType; className?: string; delay?: number; stagger?: number }) {
  const Tag = as
  return (
    <Tag className={className} aria-label={text}>
      {text.split(' ').map((w, i, arr) => (
        <span key={i} aria-hidden className="inline-block overflow-hidden pb-[0.12em] align-bottom">
          <motion.span
            className="inline-block"
            initial={{ opacity: 0, y: 22, filter: 'blur(8px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.7, ease: EASE, delay: delay + i * stagger }}
          >
            {w}{i < arr.length - 1 ? '\u00A0' : ''}
          </motion.span>
        </span>
      ))}
    </Tag>
  )
}
