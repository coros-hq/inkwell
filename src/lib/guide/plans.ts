import { useAppStore } from '../../store/useAppStore'
import { BASE_ENTRIES } from './catalog'
import { openSettingsSection } from './bus'
import { formatCombo, SHORTCUT_DEFS } from '../shortcuts'
import { t } from '../../i18n'

export interface GuidePlan {
  /** `data-guide` value of the control to point at. Omitted for shortcut-only answers. */
  target?: string
  /** Breadcrumb shown in the bubble. */
  where: string[]
  tip?: string
  combo?: string
  /** Runs before we look for the target (open Settings, show the sidebar...). */
  prepare?: () => void
}

const VIEW_IDS = ['notes', 'board', 'trash']
const FEATURE_IDS = ['brainstorm', 'calendar', 'canvas'] as const
const SETTINGS_IDS = ['themes', 'appearance', 'interface', 'editor', 'features', 'shortcuts', 'abbreviations', 'activity', 'vault', 'backup', 'github', 'claude', 'about']

function showSidebar() {
  const s = useAppStore.getState()
  if (s.settingsOpen) s.setSettingsOpen(false)
  if (!s.sidebarOpen) s.toggleSidebar()
}

const titleOf = (id: string) => BASE_ENTRIES.find((e) => e.id === id)?.title ?? id

export function planFor(id: string): GuidePlan {
  const s = useAppStore.getState()

  if (id.startsWith('shortcut:')) {
    const sid = id.slice('shortcut:'.length)
    const def = SHORTCUT_DEFS.find((d) => d.id === sid)
    const combo = s.shortcuts[sid] ?? def?.defaultCombo
    return { where: [t('plans.keyboardShortcut')], combo: combo ? formatCombo(combo) : undefined, tip: def?.description }
  }

  if (VIEW_IDS.includes(id)) {
    return { target: `nav-${id}`, where: [t('catalog.sidebar'), titleOf(id)], tip: t('plans.itIsInTheQuick'), prepare: showSidebar }
  }

  if ((FEATURE_IDS as readonly string[]).includes(id)) {
    const enabled = id === 'canvas' ? s.canvasEnabled : id === 'calendar' ? s.calendarEnabled : s.brainstormEnabled
    if (enabled) {
      return { target: `nav-${id}`, where: [t('catalog.sidebar'), titleOf(id)], tip: t('plans.itIsInTheQuick'), prepare: showSidebar }
    }
    return {
      target: `feature-${id}`,
      where: [t('catalog.settings'), t('catalog.features'), titleOf(id)],
      tip: t('plans.itIsSwitchedOffTurn', { id: titleOf(id) }),
      prepare: () => openSettingsSection('features'),
    }
  }

  if (id === 'settings') {
    return { target: 'settings', where: [t('catalog.sidebar'), t('catalog.settings')], tip: t('plans.theButtonAtTheBottom'), prepare: showSidebar }
  }

  if (id === 'companion') {
    return { target: 'feature-companion', where: [t('catalog.settings'), t('catalog.features'), t('catalog.companion')], tip: t('plans.switchMeOffHereAny'), prepare: () => openSettingsSection('features') }
  }

  if (SETTINGS_IDS.includes(id)) {
    return { target: `settings-nav-${id}`, where: [t('catalog.settings'), titleOf(id)], prepare: () => openSettingsSection(id) }
  }

  return { where: [titleOf(id)] }
}

/** Wait for the pointed-at control to exist and have a size (it may mount after navigation). */
export async function waitForTarget(target: string, timeout = 1800): Promise<HTMLElement | null> {
  const t0 = performance.now()
  while (performance.now() - t0 < timeout) {
    const el = document.querySelector<HTMLElement>(`[data-guide="${target}"]`)
    if (el) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) return el
    }
    await new Promise((r) => setTimeout(r, 60))
  }
  return null
}
