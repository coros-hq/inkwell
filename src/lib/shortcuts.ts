// Customizable keyboard shortcuts. "mod" means Cmd on macOS / Ctrl on Windows &
// Linux, matching the (e.metaKey || e.ctrlKey) convention used everywhere else
// in this codebase. Only shortcuts bound to a printable key (letters, etc.) are
// listed here — a combo with no modifier would fire while typing, so every
// default requires at least one.

export interface ShortcutDef {
  id: string
  label: string
  description: string
  defaultCombo: string
}

export const SHORTCUT_DEFS: ShortcutDef[] = [
  { id: 'search', label: 'Search', description: 'Open the search overlay', defaultCombo: 'mod+k' },
  { id: 'commandPalette', label: 'Command Palette', description: 'Search every shortcut and run it', defaultCombo: 'mod+shift+p' },
  { id: 'toggleSidebar', label: 'Toggle Sidebar', description: 'Show or hide the sidebar', defaultCombo: 'mod+shift+b' },
  { id: 'focusMode', label: 'Focus Mode', description: 'Hide everything except the open note', defaultCombo: 'mod+shift+d' },
  { id: 'toggleEditorMode', label: 'Single / Split Mode', description: 'Switch the open note between Normal (single) and Markdown (split) mode', defaultCombo: 'mod+shift+e' },
  { id: 'toggleViewMode', label: 'Reading View', description: 'Switch the open note between editing and a read-only rendered view', defaultCombo: 'mod+e' },
  { id: 'focusFiles', label: 'Focus File Tree', description: 'Move keyboard focus to the folders & notes (arrows, Enter, F2 to rename, Esc to return to the editor)', defaultCombo: 'mod+0' },
  { id: 'focusNotes', label: 'Focus Note List', description: 'Move keyboard focus to the notes of the open folder', defaultCombo: 'mod+9' },
  { id: 'openFile', label: 'Open File', description: 'Open a standalone .md file into this vault', defaultCombo: 'mod+o' },
  { id: 'toggleToolbar', label: 'Toggle Formatting Toolbar', description: 'Show or hide the floating formatting bar in the editor', defaultCombo: 'mod+shift+t' },
  { id: 'findInNote', label: 'Find in Note', description: 'Search within the current note', defaultCombo: 'mod+f' },
  // Not "mod+n" — that combo is already claimed globally (even when the app is
  // unfocused) for the quick-note capture popup, see src-tauri/src/lib.rs.
  { id: 'newNote', label: 'New Note', description: 'Create a note at the library root', defaultCombo: 'mod+shift+n' },
  { id: 'templates', label: 'Templates', description: 'Insert a template, start a note from one, or save the open note as one', defaultCombo: 'mod+shift+m' },
  { id: 'askCompanion', label: 'Ask the Companion', description: 'Open the little guide and ask where something is', defaultCombo: 'mod+/' },
  { id: 'newFolder', label: 'New Folder', description: 'Create a folder inside the selected folder', defaultCombo: 'mod+shift+f' },
]

// System-wide shortcuts — registered with the OS by the Rust side
// (set_widget_shortcut in src-tauri/src/lib.rs), so they fire even while inkwell
// is hidden. Kept apart from SHORTCUT_DEFS so the command palette doesn't list them.
export const GLOBAL_SHORTCUT_DEFS: ShortcutDef[] = [
  { id: 'quickWidget', label: 'Quick Widget', description: 'Show or hide the quick-actions widget, from anywhere', defaultCombo: 'mod+shift+space' },
]

export const DEFAULT_SHORTCUTS: Record<string, string> = Object.fromEntries(
  [...SHORTCUT_DEFS, ...GLOBAL_SHORTCUT_DEFS].map(d => [d.id, d.defaultCombo]),
)

const STORAGE_KEY = 'inkwell-shortcuts'

export function loadShortcuts(): Record<string, string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const saved = raw ? (JSON.parse(raw) as Record<string, string>) : {}
    // Old default collided with the editor's Bold; a saved copy of it is not a user choice.
    if (saved.toggleSidebar === 'mod+b') delete saved.toggleSidebar
    return { ...DEFAULT_SHORTCUTS, ...saved }
  } catch {
    return { ...DEFAULT_SHORTCUTS }
  }
}

export function saveShortcuts(shortcuts: Record<string, string>): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(shortcuts))
}

/** Normalizes a KeyboardEvent into a canonical combo string, e.g. "mod+shift+b". */
export function eventToCombo(e: KeyboardEvent): string {
  const parts: string[] = []
  if (e.metaKey || e.ctrlKey) parts.push('mod')
  if (e.shiftKey) parts.push('shift')
  if (e.altKey) parts.push('alt')
  parts.push(e.key.toLowerCase())
  return parts.join('+')
}

/** Like eventToCombo, but names the key by its physical position (e.code), since
 * the OS registers global shortcuts that way — and ⌥/Alt can turn e.key into a
 * symbol ("å"). e.g. KeyA → "a", Digit1 → "1", Space → "space". */
export function eventToGlobalCombo(e: KeyboardEvent): string {
  const parts: string[] = []
  if (e.metaKey || e.ctrlKey) parts.push('mod')
  if (e.shiftKey) parts.push('shift')
  if (e.altKey) parts.push('alt')
  parts.push(e.code.replace(/^Key|^Digit/, '').toLowerCase())
  return parts.join('+')
}

/** "mod+shift+space" → "CommandOrControl+Shift+space" (global-hotkey syntax; key names are case-insensitive). */
export function comboToAccelerator(combo: string): string {
  const names: Record<string, string> = { mod: 'CommandOrControl', shift: 'Shift', alt: 'Alt' }
  return combo.split('+').map(p => names[p] ?? p).join('+')
}

/** Registers the quick widget's global shortcut with the OS. Resolves to an error message, or null on success. */
export async function applyWidgetShortcut(combo: string): Promise<string | null> {
  try {
    const { invoke } = await import('@tauri-apps/api/core')
    await invoke('set_widget_shortcut', { accelerator: comboToAccelerator(combo) })
    return null
  } catch (e) {
    return String(e)
  }
}

export function comboMatches(e: KeyboardEvent, combo: string | undefined): boolean {
  if (!combo) return false
  return eventToCombo(e) === combo
}

/** A combo bound to a printable key must include a modifier, or it'd fire while typing. */
export function hasModifier(combo: string): boolean {
  return combo.includes('+')
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform ?? navigator.userAgent ?? '')

const MOD_SYMBOLS: Record<string, string> = { mod: '⌘', shift: '⇧', alt: '⌥' }
const MOD_LABELS: Record<string, string> = { mod: 'Ctrl', shift: 'Shift', alt: 'Alt' }

/** Human-readable form for display, e.g. "mod+shift+b" → "⌘⇧B" (mac) or "Ctrl+Shift+B". */
export function formatCombo(combo: string): string {
  const parts = combo.split('+')
  const key = parts[parts.length - 1]
  const mods = parts.slice(0, -1)
  const keyLabel = key.length === 1 ? key.toUpperCase() : key.charAt(0).toUpperCase() + key.slice(1)
  if (isMac) return mods.map(m => MOD_SYMBOLS[m] ?? m).join('') + keyLabel
  return [...mods.map(m => MOD_LABELS[m] ?? m), keyLabel].join('+')
}
