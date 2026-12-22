import { ArrowRight, ArrowUpCircle, Check, Download, Loader2, RotateCw, TriangleAlert } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useAppStore } from '../../store/useAppStore'
import { cn } from '../../lib/utils'
import { t } from '../../i18n'
import { formatBytes, formatNumber } from '../../i18n/format'


/** Progress track: a determinate fill, or a travelling highlight when the size is unknown. */
function Bar({ value, label }: { value: number | null; label: string }) {
  const reduced = useReducedMotion()
  return (
    <div
      role="progressbar" aria-label={label}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={value === null ? undefined : Math.round(value)}
      className="relative mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-accent/15"
    >
      {value === null ? (
        <motion.div
          className="absolute inset-y-0 w-2/5 rounded-full bg-gradient-to-r from-transparent via-accent to-transparent"
          animate={reduced ? { x: '75%' } : { x: ['-100%', '260%'] }}
          transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
        />
      ) : (
        <>
          <motion.div
            className="absolute inset-y-0 start-0 rounded-full bg-gradient-to-r from-accent/70 to-accent"
            initial={false}
            animate={{ width: `${Math.max(2, value)}%` }}
            transition={{ type: 'spring', stiffness: 120, damping: 24 }}
          />
          {!reduced && value < 100 && (
            <motion.div
              className="absolute inset-y-0 w-10 bg-gradient-to-r from-transparent via-white/40 to-transparent"
              animate={{ x: ['-40px', '260px'] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'linear' }}
            />
          )}
        </>
      )}
    </div>
  )
}

/** The sidebar's update notice: an invitation first, then a live view of what the installer is doing. */
export function UpdateCard() {
  const info = useAppStore((s) => s.updateInfo)
  const state = useAppStore((s) => s.updateInstallState)
  const progress = useAppStore((s) => s.updateProgress)
  const portable = useAppStore((s) => s.isPortable)
  const install = useAppStore((s) => s.installUpdate)
  if (!info) return null

  const busy = state === 'downloading' || state === 'installing' || state === 'restarting'
  const error = state === 'error'
  const pct = progress.total ? Math.min(100, (progress.downloaded / progress.total) * 100) : null

  const Icon = error ? TriangleAlert : state === 'downloading' ? Download : state === 'installing' ? Loader2 : state === 'restarting' ? Check : ArrowUpCircle
  const title = error ? t('layout.updateFailed')
    : state === 'downloading' ? t('layout.downloadingUpdate')
    : state === 'installing' ? t('layout.installing')
    : state === 'restarting' ? t('layout.restartingInkwell')
    : t('layout.updateAvailable')
  const subtitle = error ? t('layout.checkYourConnectionAndRetry')
    : state === 'downloading'
      ? (progress.total ? `${formatNumber(Math.round(pct ?? 0) / 100, { style: 'percent' })} · ${t('layout.downloadedOf', { done: formatNumber(progress.downloaded / 1024 ** 2, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), total: formatBytes(progress.total) })}` : formatBytes(progress.downloaded))
    : state === 'installing' ? t('layout.almostThere')
    : state === 'restarting' ? t('layout.backInAMoment')
    : portable ? t('layout.onDownloadPage', { version: info.version }) : t('layout.clickToInstall', { version: info.version })

  const body = (
    <>
      <div className="flex items-center gap-2.5">
        <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', error ? 'bg-red-500/15 text-red-500' : 'bg-accent/15 text-accent')}>
          <Icon className={cn('h-4 w-4', state === 'installing' && 'animate-spin')} />
        </span>
        <span className="min-w-0 flex-1 text-start">
          <span className="block truncate text-xs font-semibold text-foreground">{title}</span>
          <span className="block truncate text-[11px] tabular-nums text-muted-foreground">{subtitle}</span>
        </span>
        {!busy && (error ? <RotateCw className="h-3.5 w-3.5 shrink-0 text-red-500" /> : <ArrowRight className="h-3.5 w-3.5 shrink-0 text-accent" />)}
      </div>
      {state === 'downloading' && <Bar value={pct} label={t('layout.downloadProgress')} />}
      {state === 'installing' && <Bar value={null} label={t('layout.installing')} />}
      {state === 'restarting' && <Bar value={100} label={t('layout.restarting')} />}
    </>
  )

  const shell = cn(
    'w-full rounded-xl border p-2.5 transition-colors',
    error ? 'border-red-500/30 bg-red-500/10' : 'border-accent/25 bg-gradient-to-br from-accent/15 to-accent/5',
  )

  return (
    <motion.div className="px-2 pt-2 shrink-0" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
      {busy ? (
        <div data-testid="update-card" data-state={state} role="status" aria-live="polite" className={shell}>{body}</div>
      ) : (
        <button
          data-testid="update-card" data-state={state}
          onClick={() => void install()}
          title={portable ? t('layout.openTheDownloadPageFor', { version: info.version }) : t('layout.installVersion', { version: info.version })}
          className={cn(shell, 'block hover:border-accent/50 hover:from-accent/20')}
        >
          {body}
        </button>
      )}
    </motion.div>
  )
}

// Dev aid: run `simulateUpdate()` in the console to preview the whole flow with fake data.
if (typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).simulateUpdate = () => useAppStore.getState().simulateUpdate()
}
