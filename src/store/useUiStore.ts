// The current interface settings and the user's saved templates.

import { create } from 'zustand'
import { DEFAULT_UI, sanitizeUi, type UiSettings, type UiTemplate } from '../lib/uiSettings'
import { useAppStore } from './useAppStore'

const SETTINGS_KEY = 'inkwell-ui'
const TEMPLATES_KEY = 'inkwell-ui-templates'

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch (e) {
    console.error('Failed to save interface settings:', e)
  }
}

function loadSettings(): UiSettings {
  const saved = read(SETTINGS_KEY)
  if (saved) return sanitizeUi(saved)
  // First run of the customizer: keep the sidebar width and tab mode already chosen.
  return sanitizeUi({
    ...DEFAULT_UI,
    sidebarWidth: Number(localStorage.getItem('inkwell-sidebar-width')) || DEFAULT_UI.sidebarWidth,
    noteList: localStorage.getItem('inkwell-note-sidebar-mode') ?? DEFAULT_UI.noteList,
  })
}

function loadTemplates(): UiTemplate[] {
  const saved = read(TEMPLATES_KEY)
  if (!Array.isArray(saved)) return []
  return saved
    .filter((t) => t && typeof t.id === 'string' && typeof t.name === 'string')
    .map((t) => ({ id: t.id, name: t.name, settings: sanitizeUi(t.settings) }))
}

interface UiStore {
  ui: UiSettings
  templates: UiTemplate[]
  setUi: (patch: Partial<UiSettings>) => void
  /** Saves the current look under a name; an existing template with that name is overwritten. */
  saveTemplate: (name: string) => void
  deleteTemplate: (id: string) => void
}

export const useUiStore = create<UiStore>((set, get) => ({
  ui: loadSettings(),
  templates: loadTemplates(),

  setUi: (patch) => {
    const ui = sanitizeUi({ ...get().ui, ...patch })
    write(SETTINGS_KEY, ui)
    set({ ui })
    // Sidebar visibility and list/tabs mode live in the app store, which has its
    // own toggles (shortcuts, header buttons); push changes made here to it.
    const app = useAppStore.getState()
    if (patch.noteList !== undefined) app.setNoteSidebarMode(ui.noteList)
    if (patch.showSidebar !== undefined) useAppStore.setState({ sidebarOpen: ui.showSidebar })
  },

  saveTemplate: (name) => {
    const trimmed = name.trim()
    if (!trimmed) return
    const { ui, templates } = get()
    const app = useAppStore.getState()
    // Capture what's on screen, including toggles made outside Settings.
    const settings = { ...ui, showSidebar: app.sidebarOpen, noteList: app.noteSidebarMode }
    const existing = templates.find((t) => t.name.toLowerCase() === trimmed.toLowerCase())
    const template = { id: existing?.id ?? `ui-${Date.now()}`, name: trimmed, settings }
    const next = existing ? templates.map((t) => (t === existing ? template : t)) : [...templates, template]
    write(TEMPLATES_KEY, next)
    set({ templates: next })
    get().setUi(settings)
  },

  deleteTemplate: (id) => {
    const next = get().templates.filter((t) => t.id !== id)
    write(TEMPLATES_KEY, next)
    set({ templates: next })
  },
}))

// A hidden sidebar saved in the settings stays hidden on the next launch.
if (!useUiStore.getState().ui.showSidebar) useAppStore.setState({ sidebarOpen: false })
