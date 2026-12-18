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
  { id: 'notes', title: 'Notes', keywords: ['write', 'editor', 'markdown', 'note', 'documents', 'files', 'text'] },
  { id: 'board', title: 'Board', keywords: ['kanban', 'tasks', 'todo', 'cards', 'project', 'columns', 'planning'] },
  { id: 'brainstorm', title: 'Brainstorm', keywords: ['ideas', 'outline', 'outliner', 'mind', 'think', 'bullets'] },
  { id: 'calendar', title: 'Calendar', keywords: ['events', 'schedule', 'plan', 'week', 'agenda', 'planner', 'dates', 'meeting'] },
  { id: 'canvas', title: 'Draw', keywords: ['canvas', 'whiteboard', 'diagram', 'sketch', 'excalidraw', 'drawing', 'shapes', 'frames', 'flowchart', 'arrows'] },
  { id: 'trash', title: 'Trash', keywords: ['deleted', 'restore', 'bin', 'recover', 'remove', 'undelete'] },
  { id: 'settings', title: 'Settings', keywords: ['preferences', 'options', 'configure', 'config', 'customize'] },
  { id: 'themes', title: 'Themes', keywords: ['dark', 'light', 'color', 'colour', 'mode', 'custom', 'accent', 'night'] },
  { id: 'appearance', title: 'Appearance', keywords: ['font', 'size', 'glass', 'transparency', 'blur', 'look', 'zoom', 'opacity'] },
  { id: 'interface', title: 'Interface', keywords: ['layout', 'panel', 'floating', 'sidebar', 'toolbar', 'position', 'compact'] },
  { id: 'editor', title: 'Editor', keywords: ['vim', 'spellcheck', 'wrap', 'markdown', 'typing', 'writing', 'autosave'] },
  { id: 'features', title: 'Features', keywords: ['enable', 'toggle', 'turn', 'on', 'off', 'modules', 'optional'] },
  { id: 'shortcuts', title: 'Shortcuts', keywords: ['keyboard', 'keys', 'hotkeys', 'bindings', 'remap', 'combo', 'rebind'] },
  { id: 'abbreviations', title: 'Abbreviations', keywords: ['snippets', 'expand', 'replacement', 'shortcodes', 'autocomplete'] },
  { id: 'vault', title: 'Vaults', keywords: ['folder', 'switch', 'open', 'create', 'location', 'storage', 'library', 'workspace'] },
  { id: 'backup', title: 'Backup', keywords: ['export', 'zip', 'restore', 'save', 'copy', 'archive', 'safe'] },
  { id: 'github', title: 'GitHub', keywords: ['git', 'sync', 'commit', 'push', 'repository', 'version', 'history'] },
  { id: 'claude', title: 'Claude', keywords: ['ai', 'mcp', 'assistant', 'agent', 'connect', 'skill', 'plugin'] },
  { id: 'about', title: 'About', keywords: ['version', 'update', 'tour', 'welcome', 'onboarding', 'replay', 'help', 'intro'] },
  { id: 'companion', title: 'Companion', keywords: ['creature', 'helper', 'guide', 'mascot', 'hide', 'turn', 'off', 'toggle', 'little', 'friend'] },
]

export const TOUR_ENTRIES: GuideEntry[] = [
  { id: 'tour:notes', title: 'Write your first note', tour: true, keywords: ['create', 'new', 'note', 'start', 'folder', 'beginner', 'begin', 'first', 'organise', 'organize', 'find'] },
  { id: 'tour:board', title: 'Plan with a board', tour: true, keywords: ['kanban', 'tasks', 'todo', 'cards', 'create', 'make', 'project', 'columns', 'new'] },
  { id: 'tour:whiteboard', title: 'Turn on the whiteboard', tour: true, keywords: ['draw', 'canvas', 'diagram', 'sketch', 'excalidraw', 'enable', 'drawing', 'flowchart', 'whiteboard'] },
  { id: 'tour:theme', title: 'Change the look', tour: true, keywords: ['theme', 'themes', 'dark', 'light', 'mode', 'colors', 'colours', 'appearance', 'night'] },
  { id: 'tour:backup', title: 'Back up your notes', tour: true, keywords: ['backup', 'save', 'export', 'copy', 'safe', 'archive', 'zip', 'restore'] },
  { id: 'tour:claude', title: 'Connect Claude', tour: true, keywords: ['claude', 'ai', 'mcp', 'desktop', 'assistant', 'connect', 'agent', 'integration'] },
]

export function shortcutEntries(defs: Array<{ id: string; label: string; description: string }>): GuideEntry[] {
  return defs.map((d) => ({
    id: `shortcut:${d.id}`,
    title: d.label,
    keywords: ['shortcut', 'keyboard', 'key', 'hotkey'],
    description: d.description,
  }))
}
