import { useState } from 'react'
import { cn } from '../../lib/utils'
import { APP_ICONS, savedAppIcon, setAppIcon } from '../../lib/appIcon'
import { t } from '../../i18n'

export function AppIconPicker() {
  const [selected, setSelected] = useState(savedAppIcon)
  const [error, setError] = useState('')

  const choose = (id: string) => {
    setError('')
    setAppIcon(id).then(() => setSelected(id), (e) => setError(String(e)))
  }

  return (
    <div className="space-y-2">
      <div>
        <p className="text-xs font-medium text-foreground">{t('settings.appIcon')}</p>
        <p className="text-xs text-muted-foreground mt-0.5">
          {t('settings.shownInTheDockOr')}
        </p>
      </div>
      <div role="group" aria-label={t('settings.appIcon')} className="grid grid-cols-4 gap-2">
        {APP_ICONS.map((icon) => (
          <button
            key={icon.id}
            onClick={() => choose(icon.id)}
            aria-pressed={selected === icon.id}
            className={cn(
              'flex flex-col items-center gap-1 rounded-lg border p-2 transition-colors',
              selected === icon.id ? 'border-accent ring-1 ring-accent' : 'border-border hover:border-border-strong',
            )}
          >
            <img src={icon.src} alt="" className="h-14 w-14" />
            <span className="text-xs text-foreground">{icon.name}</span>
          </button>
        ))}
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  )
}
