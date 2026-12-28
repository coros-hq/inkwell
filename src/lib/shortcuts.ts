import { t } from '../i18n'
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
  { id: 'search', get label() { return t('shortcuts.search') }, get description() { return t('shortcuts.openTheSearchOverlay') }, defaultCombo: 'mod+k' },
  { id: 'commandPalette', get label() { return t('shortcuts.commandPalette') }, get description() { return t('shortcuts.searchEveryShortcutAndRun') }, defaultCombo: 'mod+shift+p' },
  { id: 'toggleSidebar', get label() { return t('shortcuts.toggleSidebar') }, get description() { return t('shortcuts.showOrHideTheSidebar') }, defaultCombo: 'mod+shift+b' },
  { id: 'focusMode', get label() { return t('shortcuts.focusMode') }, get description() { return t('shortcuts.hideEverythingExceptTheOpen') }, defaultCombo: 'mod+shift+d' },
  { id: 'toggleEditorMode', get label() { return t('shortcuts.singleSplitMode') }, get description() { return t('shortcuts.switchTheOpenNoteBetween') }, defaultCombo: 'mod+shift+e' },
  { id: 'toggleViewMode', get label() { return t('shortcuts.readingView') }, get description() { return t('shortcuts.switchTheOpenNoteBetween2') }, defaultCombo: 'mod+e' },
  { id: 'focusFiles', get label() { return t('shortcuts.focusFileTree') }, get description() { return t('shortcuts.moveKeyboardFocusToThe') }, defaultCombo: 'mod+0' },
  { id: 'focusNotes', get label() { return t('shortcuts.focusNoteList') }, get description() { return t('shortcuts.moveKeyboardFocusToThe2') }, defaultCombo: 'mod+9' },
  { id: 'openFile', get label() { return t('shortcuts.openFile') }, get description() { return t('shortcuts.openAStandaloneMdFile') }, defaultCombo: 'mod+o' },
  { id: 'toggleToolbar', get label() { return t('shortcuts.toggleFormattingToolbar') }, get description() { return t('shortcuts.showOrHideTheFloating') }, defaultCombo: 'mod+shift+t' },
  { id: 'findInNote', get label() { return t('shortcuts.findInNote') }, get description() { return t('shortcuts.searchWithinTheCurrentNote') }, defaultCombo: 'mod+f' },
  // Not "mod+n" — that combo is already claimed globally (even when the app is
  // unfocused) for the quick-note capture popup, see src-tauri/src/lib.rs.
  { id: 'newNote', get label() { return t('shortcuts.newNote') }, get description() { return t('shortcuts.createANoteAtThe') }, defaultCombo: 'mod+shift+n' },
  { id: 'templates', get label() { return t('shortcuts.templates') }, get description() { return t('shortcuts.insertATemplateStartA') }, defaultCombo: 'mod+shift+m' },
  { id: 'askCompanion', get label() { return t('shortcuts.askTheCompanion') }, get description() { return t('shortcuts.openTheLittleGuideAnd') }, defaultCombo: 'mod+/' },
  { id: 'newFolder', get label() { return t('shortcuts.newFolder') }, get description() { return t('shortcuts.createAFolderInsideThe') }, defaultCombo: 'mod+shift+f' },
]

// System-wide shortcuts — registered with the OS by the Rust side
// (set_widget_shortcut in src-tauri/src/lib.rs), so they fire even while inkwell
// is hidden. Kept apart from SHORTCUT_DEFS so the command palette doesn't list them.
export const GLOBAL_SHORTCUT_DEFS: ShortcutDef[] = [
  { id: 'quickWidget', get label() { return t('shortcuts.quickWidget') }, get description() { return t('shortcuts.showOrHideTheQuick') }, defaultCombo: 'mod+shift+space' },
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
    const [code, ...rest] = String(e).split(':')
    const detail = rest.join(':')
    if (code === 'shortcut-reserved') return t('shortcuts.error.reserved')
    if (code === 'shortcut-invalid') return t('shortcuts.error.invalid', { detail })
    if (code === 'shortcut-taken') return t('shortcuts.error.taken', { detail })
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
