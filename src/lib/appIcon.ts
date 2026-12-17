// The built-in app icon styles. The images come from scripts/make-app-icons.py and
// the switching happens in src-tauri/src/app_icon.rs.

import { invoke } from '@tauri-apps/api/core'

const images = import.meta.glob<string>('../../src-tauri/icons/variants/*.png', { eager: true, query: '?url', import: 'default' })

export const APP_ICONS = [
  ['classic', 'Classic'],
  ['paper', 'Paper'],
  ['midnight', 'Midnight'],
  ['sunset', 'Sunset'],
  ['forest', 'Forest'],
  ['violet', 'Violet'],
  ['blueprint', 'Blueprint'],
  ['gold', 'Gold'],
  ['solarized', 'Solarized'],
].map(([id, name]) => ({ id, name, src: images[`../../src-tauri/icons/variants/${id}.png`] }))

const KEY = 'inkwell-app-icon'

export function savedAppIcon(): string {
  const saved = localStorage.getItem(KEY)
  return APP_ICONS.some((icon) => icon.id === saved) ? saved! : 'classic'
}

/** Switches the running app's icon and remembers the choice. */
export async function setAppIcon(id: string): Promise<void> {
  await invoke('set_app_icon', { id })
  localStorage.setItem(KEY, id)
}

/** The app always starts with its bundled icon, so put the chosen one back. */
export function restoreAppIcon(): void {
  const id = savedAppIcon()
  if (id !== 'classic') setAppIcon(id).catch((e) => console.warn('[inkwell] app icon:', e))
}
