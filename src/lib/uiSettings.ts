import { t } from '../i18n'
// What Settings → Interface can change, and the ready-made looks. Colours and
// fonts are deliberately not here: they come from the theme and font settings.

export interface UiSettings {
  // Panels
  panelStyle: 'flat' | 'floating'
  /** Space around floating panels, px. */
  panelGap: number
  /** Corner radius of floating panels, px. */
  panelRadius: number
  panelShadow: 'none' | 'soft' | 'strong'
  /** How solid the floating sidebar and note list are, %. The writing area stays solid. */
  panelOpacity: number
  // Sidebar & note list
  density: 'compact' | 'default' | 'comfortable'
  previewLines: 0 | 1 | 2 | 3
  colorBars: boolean
  noteDividers: boolean
  newNoteButton: boolean
  // Layout
  sidebarSide: 'left' | 'right'
  showSidebar: boolean
  noteList: 'list' | 'tabs'
  sidebarWidth: number
  noteListWidth: number
}

export interface UiTemplate {
  id: string
  name: string
  description?: string
  settings: UiSettings
}

export const RANGES = {
  panelGap: { min: 4, max: 20 },
  panelRadius: { min: 0, max: 24 },
  panelOpacity: { min: 50, max: 100 },
  sidebarWidth: { min: 180, max: 480 },
  noteListWidth: { min: 220, max: 480 },
} as const

/** The app as it has always looked. */
export const DEFAULT_UI: UiSettings = {
  panelStyle: 'flat',
  panelGap: 8,
  panelRadius: 12,
  panelShadow: 'soft',
  panelOpacity: 100,
  density: 'default',
  previewLines: 2,
  colorBars: false,
  noteDividers: false,
  newNoteButton: false,
  sidebarSide: 'left',
  showSidebar: true,
  noteList: 'list',
  sidebarWidth: 224,
  noteListWidth: 272,
}

export const BUILT_IN_UI_TEMPLATES: UiTemplate[] = [
  { id: 'builtin:classic', get name() { return t('uiSettings.name.classic') }, get description() { return t('uiSettings.theStandardInkwellLayout') }, settings: DEFAULT_UI },
  {
    id: 'builtin:mail',
    get name() { return t('uiSettings.name.mail') },
    get description() { return t('uiSettings.floatingPanelsColourBarsAnd') },
    settings: {
      ...DEFAULT_UI,
      panelStyle: 'floating',
      panelGap: 10,
      panelRadius: 16,
      panelOpacity: 85,
      density: 'comfortable',
      previewLines: 1,
      colorBars: true,
      noteDividers: true,
      newNoteButton: true,
      sidebarWidth: 240,
      noteListWidth: 320,
    },
  },
  {
    id: 'builtin:compact',
    get name() { return t('uiSettings.name.compact') },
    get description() { return t('uiSettings.tightRowsTitlesOnly') },
    settings: { ...DEFAULT_UI, density: 'compact', previewLines: 0, noteDividers: true, sidebarWidth: 200, noteListWidth: 240 },
  },
  {
    id: 'builtin:writer',
    get name() { return t('uiSettings.name.writer') },
    get description() { return t('uiSettings.aWidePageWithNotes') },
    settings: { ...DEFAULT_UI, panelStyle: 'floating', panelGap: 14, panelRadius: 14, noteList: 'tabs', sidebarWidth: 200 },
  },
]

/** Fills gaps and discards invalid values, so old or hand-edited data can't break the layout. */
export function sanitizeUi(raw: unknown): UiSettings {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const choices: Partial<Record<keyof UiSettings, readonly unknown[]>> = {
    panelStyle: ['flat', 'floating'],
    panelShadow: ['none', 'soft', 'strong'],
    density: ['compact', 'default', 'comfortable'],
    previewLines: [0, 1, 2, 3],
    sidebarSide: ['left', 'right'],
    noteList: ['list', 'tabs'],
  }
  const out: Record<string, unknown> = { ...DEFAULT_UI }
  for (const key of Object.keys(DEFAULT_UI) as (keyof UiSettings)[]) {
    const value = input[key]
    const range = RANGES[key as keyof typeof RANGES]
    if (choices[key]) {
      if (choices[key]!.includes(value)) out[key] = value
    } else if (range) {
      if (typeof value === 'number' && Number.isFinite(value)) out[key] = Math.round(Math.min(range.max, Math.max(range.min, value)))
    } else if (typeof value === 'boolean') {
      out[key] = value
    }
  }
  return out as unknown as UiSettings
}

export function sameUi(a: UiSettings, b: UiSettings): boolean {
  return (Object.keys(DEFAULT_UI) as (keyof UiSettings)[]).every((key) => a[key] === b[key])
}
