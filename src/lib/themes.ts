import { t as tr } from '../i18n'
export interface ThemeDef {
  id: string
  label: string
  description: string
  dark: boolean
  preview: {
    bg: string
    sidebar: string
    accent: string
    text: string
    border: string
  }
}

export const THEMES: ThemeDef[] = [
  {
    id: 'midnight',
    label: 'Midnight',
    get description() { return tr('themes.warmDarkWithAmberGlow') },
    dark: true,
    preview: { bg: '#1a1714', sidebar: '#161412', accent: '#c07840', text: '#f5f4f2', border: '#2e2a26' },
  },
  {
    id: 'solarized_osaka',
    label: 'Solarized Osaka',
    get description() { return tr('themes.solarizedTealWithBlueAccents') },
    dark: true,
    preview: { bg: '#00141a', sidebar: '#00141a', accent: '#278bd3', text: '#9fabad', border: '#073541' },
  },
  {
    id: 'noir_ember',
    label: 'Noir Ember',
    get description() { return tr('themes.luxuryBlackWithBurntOrange') },
    dark: true,
    preview: { bg: '#0f0f0f', sidebar: '#0a0a0a', accent: '#f9761f', text: '#eeece8', border: '#242424' },
  },
  {
    id: 'ivory_ember',
    label: 'Ivory Ember',
    get description() { return tr('themes.luxuryWhiteWithBurntOrange') },
    dark: false,
    preview: { bg: '#fdfdfc', sidebar: '#f6f5f3', accent: '#e95d0c', text: '#1d1916', border: '#e6e4e0' },
  },
  {
    id: 'parchment',
    label: 'Parchment',
    get description() { return tr('themes.warmCreamWithGoldenInk') },
    dark: false,
    preview: { bg: '#f8f5f0', sidebar: '#ede9e0', accent: '#b86e2a', text: '#1e1b17', border: '#e0d8cc' },
  },
  {
    id: 'ink',
    label: 'Ink',
    get description() { return tr('themes.deepDarkWithSteelBlue') },
    dark: true,
    preview: { bg: '#0e1117', sidebar: '#0b0e14', accent: '#4da3e8', text: '#e6ecf5', border: '#1c2333' },
  },
  {
    id: 'dusk',
    label: 'Dusk',
    get description() { return tr('themes.indigoNightWithSoftViolet') },
    dark: true,
    preview: { bg: '#12101e', sidebar: '#100e1a', accent: '#9b72f0', text: '#eeebfa', border: '#201d32' },
  },
  {
    id: 'forest',
    label: 'Forest',
    get description() { return tr('themes.deepGreenWithSageLight') },
    dark: true,
    preview: { bg: '#0c1410', sidebar: '#0a1110', accent: '#4db87a', text: '#e8f3ec', border: '#172519' },
  },
  {
    id: 'gruvbox',
    label: 'Gruvbox',
    get description() { return tr('themes.retroGrooveWithWarmEarth') },
    dark: true,
    preview: { bg: '#282828', sidebar: '#1d2021', accent: '#d79921', text: '#ebdbb2', border: '#504945' },
  },
  {
    id: 'catppuccin_mocha',
    label: 'Catppuccin Mocha',
    get description() { return tr('themes.soothingPastelDarkWithMauve') },
    dark: true,
    preview: { bg: '#1e1e2e', sidebar: '#181825', accent: '#cba6f7', text: '#cdd6f4', border: '#313244' },
  },
  {
    id: 'catppuccin_latte',
    label: 'Catppuccin Latte',
    get description() { return tr('themes.soothingPastelLightWithMauve') },
    dark: false,
    preview: { bg: '#eff1f5', sidebar: '#e6e9ef', accent: '#8839ef', text: '#4c4f69', border: '#ccd0da' },
  },
  {
    id: 'finder_blue',
    label: 'Finder Blue',
    get description() { return tr('themes.cleanLightWithTheMacos') },
    dark: false,
    preview: { bg: '#f4f9fd', sidebar: '#e6f1fa', accent: '#2f9edb', text: '#1c3347', border: '#cfe3f2' },
  },
  {
    id: 'sepia',
    label: 'Sepia',
    get description() { return tr('themes.agedPaperWithTerracotta') },
    dark: false,
    preview: { bg: '#f4ebda', sidebar: '#ede2cf', accent: '#c04a1a', text: '#2a1e14', border: '#ddd1bb' },
  },
  {
    id: 'fog',
    label: 'Fog',
    get description() { return tr('themes.coolSilverWithSlateBlue') },
    dark: false,
    preview: { bg: '#f4f6f9', sidebar: '#eaedf2', accent: '#2563eb', text: '#1a2030', border: '#dde2ea' },
  },
  {
    id: 'graphite',
    label: 'Graphite',
    get description() { return tr('themes.grayscaleBlackWhiteNotionStyle') },
    dark: false,
    preview: { bg: '#ffffff', sidebar: '#f7f7f7', accent: '#171717', text: '#171717', border: '#e6e6e6' },
  },
  {
    id: 'onyx',
    label: 'Onyx',
    get description() { return tr('themes.grayscaleDarkNotionStyle') },
    dark: true,
    preview: { bg: '#1a1a1a', sidebar: '#202020', accent: '#d9d9d9', text: '#e6e6e6', border: '#2e2e2e' },
  },
]

export const isDarkTheme = (id: string): boolean =>
  THEMES.find(t => t.id === id)?.dark ?? true

export const DARK_THEMES = THEMES.filter(t => t.dark)
export const LIGHT_THEMES = THEMES.filter(t => !t.dark)

// ─── Custom themes ────────────────────────────────────────────────────────────

export interface CustomTheme {
  id: string
  label: string
  dark: boolean
  colors: {
    background: string      // hex
    foreground: string      // hex
    sidebar: string         // hex
    accent: string          // hex
    border: string          // hex
    mutedForeground?: string // hex — sidebar/icon secondary text, settings links
    borderStrong?: string    // hex — sidebar/note-list separators
  }
}

const CUSTOM_THEMES_KEY = 'inkwell-custom-themes'

export function loadCustomThemes(): CustomTheme[] {
  try {
    return JSON.parse(localStorage.getItem(CUSTOM_THEMES_KEY) ?? '[]')
  } catch {
    return []
  }
}

export function persistCustomThemes(themes: CustomTheme[]): void {
  localStorage.setItem(CUSTOM_THEMES_KEY, JSON.stringify(themes))
}
