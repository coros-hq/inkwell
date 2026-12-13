import { useEffect } from 'react'
import { SettingsPanel } from './SettingsDialog'
import { useAppStore } from '../../store/useAppStore'
import { isWindowsApp } from '../../lib/platform'

/** Settings as a full page inside the main window (opened from the sidebar, Esc or Back to leave). */
export function SettingsPage() {
  const close = () => useAppStore.getState().setSettingsOpen(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const s = useAppStore.getState()
      if (s.recordingShortcut) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (document.querySelector('[role="dialog"]')) return
      close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div data-testid="settings-page" className="ui-panel flex h-full min-w-0 flex-1 flex-col bg-background text-foreground">
      {/* Invisible drag strip; on macOS it also clears the traffic lights. */}
      {!isWindowsApp && <div data-tauri-drag-region className="h-8 shrink-0" />}
      <SettingsPanel onBack={close} />
    </div>
  )
}
