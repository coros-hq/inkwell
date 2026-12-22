import { useCallback, useEffect, useState } from 'react'
import { FileText, Folder, RotateCcw, Trash2 } from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'
import { cn, glassBg } from '../../lib/utils'
import { listTrash, restoreFromTrash, purgeTrash, type TrashEntry } from '../../lib/safeFs'
import { t } from '../../i18n'
import { formatDateTime } from '../../i18n/format'

// Items deleted from the vault land in .inkwell/trash/ (see moveToTrash in
// safeFs.ts). This page lists them and puts them back, or erases them for good.

function formatDeleted(iso: string): string {
  const d = new Date(iso)
  return isNaN(d.getTime()) ? '' : formatDateTime(d)
}

export function TrashView() {
  const vaultPath = useAppStore(s => s.vaultPath)
  const openConfirm = useAppStore(s => s.openConfirm)
  const bodyGlass = useAppStore(s => s.bodyGlass)
  const glassOpacity = useAppStore(s => s.glassOpacity)
  const theme = useAppStore(s => s.theme)
  const [entries, setEntries] = useState<TrashEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!vaultPath) return
    try {
      setEntries(await listTrash(vaultPath))
    } catch (e) {
      setError(t('trash.couldNotRead', { error: e instanceof Error ? e.message : String(e) }))
      setEntries([])
    }
  }, [vaultPath])

  useEffect(() => { void reload() }, [reload])

  const restore = async (entry: TrashEntry) => {
    if (!vaultPath) return
    setError(null)
    try {
      await restoreFromTrash(vaultPath, entry)
      await useAppStore.getState().refreshVaultFromDisk()
    } catch (e) {
      setError(t('trash.couldNotRestore', { name: entry.name, error: e instanceof Error ? e.message : String(e) }))
    }
    await reload()
  }

  const purge = (entry?: TrashEntry) => {
    if (!vaultPath) return
    openConfirm({
      title: entry ? t('trash.deleteForever', { name: entry.name }) : t('trash.emptyTrash'),
      description: entry
        ? t('trash.thisPermanentlyDeletesTheItem')
        : t('trash.thisPermanentlyDeletesAllItems', { value: entries?.length ?? 0 }),
      confirmLabel: entry ? t('trash.deleteForever2') : t('trash.emptyTrash2'),
      destructive: true,
      onConfirm: async () => {
        setError(null)
        try { await purgeTrash(vaultPath, entry) }
        catch (e) { setError(t('trash.couldNotDelete', { error: e instanceof Error ? e.message : String(e) })) }
        await reload()
      },
    })
  }

  return (
    <div
      className={cn('flex-1 flex flex-col min-w-0', bodyGlass ? 'glass-card' : 'bg-background')}
      style={bodyGlass ? glassBg('background', glassOpacity, theme, 'card') : undefined}
    >
      <div className="flex items-center justify-between px-6 py-4 border-b border-border">
        <div>
          <h1 className="text-[15px] font-semibold text-foreground">{t('trash.trash')}</h1>
          <p className="text-[12px] text-muted-foreground mt-0.5">
            {t('trash.deletedNotesAndFoldersAre')}
          </p>
        </div>
        {!!entries?.length && (
          <button
            onClick={() => purge()}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-destructive/10 text-destructive hover:bg-destructive/20 transition-colors"
          >
            {t('trash.emptyTrash2')}
          </button>
        )}
      </div>

      {error && (
        <div className="mx-6 mt-3 px-3 py-2 rounded-md bg-destructive/10 text-destructive text-[12px]">{error}</div>
      )}

      <div className="flex-1 overflow-y-auto px-6 py-3">
        {entries === null ? null : entries.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center gap-3 text-muted-foreground">
            <Trash2 className="w-8 h-8 opacity-50" />
            <p className="text-sm">{t('trash.trashIsEmpty')}</p>
          </div>
        ) : (
          <ul className="space-y-1">
            {entries.map(entry => (
              <li key={entry.id} className="group flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-surface">
                {entry.kind === 'folder'
                  ? <Folder className="w-4 h-4 shrink-0 text-muted-foreground" />
                  : <FileText className="w-4 h-4 shrink-0 text-muted-foreground" />}
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] text-foreground truncate">{entry.name}</p>
                  <p className="text-[11px] text-tertiary truncate">
                    {entry.originalRelPath ? t('trash.from', { originalRelPath: entry.originalRelPath }) : t('trash.originalLocationUnknown')}
                    {formatDeleted(entry.deletedAt) && t('trash.deleted', { deletedAt: formatDeleted(entry.deletedAt) })}
                  </p>
                </div>
                <button
                  onClick={() => restore(entry)}
                  title={t('trash.restoreToOriginalLocation')}
                  className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-foreground bg-surface hover:bg-accent hover:text-accent-foreground transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  {t('trash.restore')}
                </button>
                <button
                  onClick={() => purge(entry)}
                  title={t('trash.deleteForever2')}
                  className="w-6 h-6 flex items-center justify-center rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
