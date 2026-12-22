import { t, useI18n } from '.'

/** The Rust side draws the tray menu and window titles, so it is told the words. */
async function sendNativeLabels() {
  if (!('__TAURI_INTERNALS__' in window)) return
  const { invoke } = await import('@tauri-apps/api/core')
  await invoke('set_native_labels', {
    labels: {
      open: t('native.open'),
      quickActions: t('native.quickActions'),
      newQuickNote: t('native.newQuickNote'),
      quit: t('native.quit'),
      quickNoteTitle: t('native.quickNoteTitle'),
    },
  })
}

/** Keeps the native menu in step with the language. Call from the main window only. */
export function syncNativeLabels() {
  const send = () => void sendNativeLabels().catch((e) => console.warn('[inkwell] native labels:', e))
  send()
  useI18n.subscribe(send)
}
