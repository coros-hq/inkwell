import { t } from '../../i18n'
// Pure data for the Companion's "where is X?" search. No app imports, so it can be tested in Node.

export interface GuideEntry {
  id: string
  title: string
  keywords: string[]
  /** Shortcut entries carry their description so it can be matched too. */
  description?: string
  /** A guided, multi-step walkthrough rather than a single answer. */
  tour?: boolean
}

export const BASE_ENTRIES: GuideEntry[] = [
  { id: 'notes', get title() { return t('catalog.notes') }, keywords: ['write', 'editor', 'markdown', 'note', 'documents', 'files', 'text'] },
  { id: 'board', get title() { return t('catalog.board') }, keywords: ['kanban', 'tasks', 'todo', 'cards', 'project', 'columns', 'planning'] },
  { id: 'brainstorm', get title() { return t('catalog.brainstorm') }, keywords: ['ideas', 'outline', 'outliner', 'mind', 'think', 'bullets'] },
  { id: 'calendar', get title() { return t('catalog.calendar') }, keywords: ['events', 'schedule', 'plan', 'week', 'agenda', 'planner', 'dates', 'meeting'] },
  { id: 'canvas', get title() { return t('catalog.draw') }, keywords: ['canvas', 'whiteboard', 'diagram', 'sketch', 'excalidraw', 'drawing', 'shapes', 'frames', 'flowchart', 'arrows'] },
  { id: 'trash', get title() { return t('catalog.trash') }, keywords: ['deleted', 'restore', 'bin', 'recover', 'remove', 'undelete'] },
  { id: 'settings', get title() { return t('catalog.settings') }, keywords: ['preferences', 'options', 'configure', 'config', 'customize'] },
  { id: 'themes', get title() { return t('catalog.themes') }, keywords: ['dark', 'light', 'color', 'colour', 'mode', 'custom', 'accent', 'night'] },
  { id: 'appearance', get title() { return t('catalog.appearance') }, keywords: ['font', 'size', 'glass', 'transparency', 'blur', 'look', 'zoom', 'opacity'] },
  { id: 'interface', get title() { return t('catalog.interface') }, keywords: ['layout', 'panel', 'floating', 'sidebar', 'toolbar', 'position', 'compact'] },
  { id: 'editor', get title() { return t('catalog.editor') }, keywords: ['vim', 'spellcheck', 'wrap', 'markdown', 'typing', 'writing', 'autosave'] },
  { id: 'features', get title() { return t('catalog.features') }, keywords: ['enable', 'toggle', 'turn', 'on', 'off', 'modules', 'optional'] },
  { id: 'shortcuts', get title() { return t('catalog.shortcuts') }, keywords: ['keyboard', 'keys', 'hotkeys', 'bindings', 'remap', 'combo', 'rebind'] },
  { id: 'abbreviations', get title() { return t('catalog.abbreviations') }, keywords: ['snippets', 'expand', 'replacement', 'shortcodes', 'autocomplete'] },
  { id: 'activity', get title() { return t('catalog.activity') }, keywords: ['dashboard', 'stats', 'statistics', 'history', 'tracking', 'usage', 'progress', 'productivity'] },
  { id: 'vault', get title() { return t('catalog.vaults') }, keywords: ['folder', 'switch', 'open', 'create', 'location', 'storage', 'library', 'workspace'] },
  { id: 'backup', get title() { return t('catalog.backup') }, keywords: ['export', 'zip', 'restore', 'save', 'copy', 'archive', 'safe'] },
  { id: 'github', get title() { return t('catalog.github') }, keywords: ['git', 'sync', 'commit', 'push', 'repository', 'version', 'history'] },
  { id: 'claude', get title() { return t('catalog.claude') }, keywords: ['ai', 'mcp', 'assistant', 'agent', 'connect', 'skill', 'plugin'] },
  { id: 'about', get title() { return t('catalog.about') }, keywords: ['version', 'update', 'tour', 'welcome', 'onboarding', 'replay', 'help', 'intro'] },
  { id: 'companion', get title() { return t('catalog.companion') }, keywords: ['creature', 'helper', 'guide', 'mascot', 'hide', 'turn', 'off', 'toggle', 'little', 'friend'] },
]

export const TOUR_ENTRIES: GuideEntry[] = [
  { id: 'tour:notes', get title() { return t('catalog.writeYourFirstNote') }, tour: true, keywords: ['create', 'new', 'note', 'start', 'folder', 'beginner', 'begin', 'first', 'organise', 'organize', 'find'] },
  { id: 'tour:board', get title() { return t('catalog.planWithABoard') }, tour: true, keywords: ['kanban', 'tasks', 'todo', 'cards', 'create', 'make', 'project', 'columns', 'new'] },
  { id: 'tour:whiteboard', get title() { return t('catalog.turnOnTheWhiteboard') }, tour: true, keywords: ['draw', 'canvas', 'diagram', 'sketch', 'excalidraw', 'enable', 'drawing', 'flowchart', 'whiteboard'] },
  { id: 'tour:theme', get title() { return t('catalog.changeTheLook') }, tour: true, keywords: ['theme', 'themes', 'dark', 'light', 'mode', 'colors', 'colours', 'appearance', 'night'] },
  { id: 'tour:backup', get title() { return t('catalog.backUpYourNotes') }, tour: true, keywords: ['backup', 'save', 'export', 'copy', 'safe', 'archive', 'zip', 'restore'] },
  { id: 'tour:claude', get title() { return t('catalog.connectClaude') }, tour: true, keywords: ['claude', 'ai', 'mcp', 'desktop', 'assistant', 'connect', 'agent', 'integration'] },
]

export function shortcutEntries(defs: Array<{ id: string; label: string; description: string }>): GuideEntry[] {
  return defs.map((d) => ({
    id: `shortcut:${d.id}`,
    get title() { return d.label },
    keywords: ['shortcut', 'keyboard', 'key', 'hotkey'],
    get description() { return d.description },
  }))
}
