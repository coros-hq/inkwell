import { useAppStore } from '../../store/useAppStore'

export const SETTINGS_SECTION_EVENT = 'inkwell:settings-section'

let pending: string | null = null
/** Read (and clear) a section requested before the Settings page had mounted. */
export function consumePendingSettingsSection(): string | null {
  const p = pending
  pending = null
  return p
}

/** The section to show when Settings next mounts, without telling an open one. */
export function rememberSettingsSection(id: string) {
  pending = id
}

/** Open Settings on a given section, whether or not the page is already showing. */
export function openSettingsSection(id: string) {
  pending = id
  window.dispatchEvent(new CustomEvent(SETTINGS_SECTION_EVENT, { detail: id }))
  useAppStore.getState().setSettingsOpen(true)
}
