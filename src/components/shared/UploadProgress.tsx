import { AlertCircle, Check, Loader2 } from 'lucide-react'
import { useUploads } from '../../lib/uploads'
import { cn } from '../../lib/utils'
import { t } from '../../i18n'

/** Bottom-right card shown while files are being copied into the vault. */
export function UploadProgress() {
  const { total, done, progress, current, failed } = useUploads()
  if (!total) return null

  const finished = done === total
  const uploaded = total - failed.length
  const percent = Math.round(progress * 100)
  const files = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`

  return (
    <div role="status" className="fixed bottom-4 right-4 z-[110] w-72 rounded-lg border border-border bg-card p-3 shadow-lg">
      <div className="flex items-center gap-2 text-xs font-medium text-foreground">
        {!finished ? (
          <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-accent" />
        ) : failed.length ? (
          <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-500" />
        ) : (
          <Check className="w-3.5 h-3.5 shrink-0 text-accent" />
        )}
        <span className="flex-1">
          {!finished
            ? t('shared.uploadingOf', { value: done + 1, total })
            : failed.length
              ? t('shared.uploadedOf', { uploaded, total: files(total) })
              : t('shared.uploaded', { total: files(total) })}
        </span>
        <span className="tabular-nums text-muted-foreground">{percent}%</span>
      </div>
      <p className={cn('mt-1 truncate text-[11px]', finished && failed.length ? 'text-red-500' : 'text-muted-foreground')}>
        {finished && failed.length ? t('shared.failed', { names: failed.join(', ') }) : current}
      </p>
      <div
        role="progressbar"
        aria-label={t('shared.uploadProgress')}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-2 h-1 overflow-hidden rounded-full bg-surface"
      >
        <div className="h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}
