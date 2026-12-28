import { Folder, FileText, Lock } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { SPRING } from '../presets'
import { t } from '../../../i18n'

const FILES = ['Welcome.md', 'Ideas.md', 'Roadmap.md', 'Meeting notes.md']

/** A plain folder of plain files, with the "on your disk" lock settling in. */
export function VaultHero() {
  const reduced = useReducedMotion()
  return (
    <div className="flex h-full w-full items-center justify-center">
      <motion.div
        className="w-[78%] max-w-[420px] rounded-3xl border border-border bg-background p-6 shadow-2xl"
        initial={{ opacity: 0, y: 24, scale: 0.97 }}
        animate={reduced ? { opacity: 1, y: 0, scale: 1 } : { opacity: 1, y: [0, -5, 0], scale: 1 }}
        transition={{ opacity: { duration: 0.5 }, scale: SPRING, y: { duration: 6, repeat: Infinity, ease: 'easeInOut', delay: 0.5 } }}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-medium text-foreground">
            <Folder className="h-4 w-4 text-accent" /> Inkwell
          </div>
          <motion.span
            className="flex items-center gap-1 rounded-full bg-accent/15 px-2.5 py-1 text-[10px] font-medium text-accent"
            initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ ...SPRING, delay: 1.2 }}
          >
            <Lock className="h-3 w-3" />{' '} {t('onboarding.onYourDisk')}
          </motion.span>
        </div>
        <div className="space-y-2">
          {FILES.map((f, i) => (
            <motion.div
              key={f}
              className="flex items-center gap-2.5 rounded-xl bg-surface px-3.5 py-2.5 text-[13px] text-muted-foreground"
              initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ ...SPRING, delay: 0.3 + i * 0.12 }}
            >
              <FileText className="h-3.5 w-3.5" /> {f}
            </motion.div>
          ))}
        </div>
      </motion.div>
    </div>
  )
}
