import { motion } from 'motion/react'
import { t } from '../../i18n'

/** Thin segmented progress line; completed segments fill, the active one fills with a sweep. */
export function Progress({ count, index, onSelect }: { count: number; index: number; onSelect: (i: number) => void }) {
  return (
    <div className="flex items-center gap-2" role="tablist" aria-label={t('onboarding.onboardingProgress')}>
      {Array.from({ length: count }, (_, i) => (
        <button
          key={i}
          role="tab"
          aria-selected={i === index}
          aria-label={t('onboarding.step', { value: i + 1 })}
          onClick={() => onSelect(i)}
          className="group flex h-5 w-10 items-center"
        >
          <span className="relative block h-[3px] w-full overflow-hidden rounded-full bg-border-strong/60 transition-colors group-hover:bg-border-strong">
            <motion.span
              className="absolute inset-0 origin-left rounded-full bg-foreground"
              initial={false}
              animate={{ scaleX: i <= index ? 1 : 0 }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            />
          </span>
        </button>
      ))}
    </div>
  )
}
