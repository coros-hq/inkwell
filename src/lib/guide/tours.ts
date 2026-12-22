import { useAppStore } from '../../store/useAppStore'
import { openSettingsSection } from './bus'
import { t, type MessageKey } from '../../i18n'

export interface TourStep {
  /** `data-guide` of the control to point at. Omit for a talk-only step. */
  target?: string
  title: string
  say: string
  /** 'click': advances when the user clicks the target. 'next': the bubble has a Next button. */
  mode: 'click' | 'next'
  prepare?: () => void
  /** Skip this step when it no longer applies (e.g. the feature is already on). */
  skipIf?: () => boolean
  /** How long to wait for the target to appear (the user may need to do something first). */
  patience?: number
  /** Shown while waiting for a slow target. */
  waitMsg?: string
}

export interface Tour {
  id: string
  title: string
  /** One line for the list. */
  blurb: string
  steps: TourStep[]
}

function showSidebar() {
  const s = useAppStore.getState()
  if (s.settingsOpen) s.setSettingsOpen(false)
  if (!s.sidebarOpen) s.toggleSidebar()
}
const settingsOpen = () => useAppStore.getState().settingsOpen

/** The "Settings" button, skipped when Settings is already showing. */
const goSettings = (): TourStep => ({
  target: 'settings', get title() { return t('tours.openSettings') }, get say() { return t('tours.everythingYouCanChangeLives') }, mode: 'click',
  prepare: showSidebar, skipIf: settingsOpen,
})
const goSection = (id: string, label: MessageKey): TourStep => ({
  target: `settings-nav-${id}`, get title() { return t(label) }, get say() { return t('tours.open', { label: t(label) }) }, mode: 'click',
  prepare: () => { if (!settingsOpen()) useAppStore.getState().setSettingsOpen(true) },
})

export const TOURS: Tour[] = [
  {
    id: 'tour:notes',
    get title() { return t('tours.writeYourFirstNote') },
    get blurb() { return t('tours.createANoteOrganiseIt') },
    steps: [
      { target: 'new-note', get title() { return t('tours.newNote') }, get say() { return t('tours.pressThePenToStart') }, mode: 'click', prepare: showSidebar },
      { target: 'new-folder', get title() { return t('tours.folders') }, get say() { return t('tours.foldersKeepRelatedNotesTogether') }, mode: 'next', prepare: showSidebar },
      { target: 'search', get title() { return t('tours.findAnything') }, get say() { return t('tours.searchNotesTagsAndEven') }, mode: 'next' },
    ],
  },
  {
    id: 'tour:board',
    get title() { return t('tours.planWithABoard') },
    get blurb() { return t('tours.kanbanColumnsForYourTasks') },
    steps: [
      { target: 'nav-board', get title() { return t('tours.openBoard') }, get say() { return t('tours.boardsLiveInTheQuick') }, mode: 'click', prepare: showSidebar },
      { target: 'new-board', get title() { return t('tours.createABoard') }, get say() { return t('tours.makeABoardForA') }, mode: 'click' },
      {
        target: 'add-task', get title() { return t('tours.addATask') }, get say() { return t('tours.addYourFirstCardTo') }, mode: 'next',
        patience: 40000, get waitMsg() { return t('tours.giveYourBoardAName') },
      },
    ],
  },
  {
    id: 'tour:whiteboard',
    get title() { return t('tours.turnOnTheWhiteboard') },
    get blurb() { return t('tours.drawDiagramsAndSketchesOn') },
    steps: [
      goSettings(),
      goSection('features', 'catalog.features'),
      {
        target: 'feature-canvas', get title() { return t('tours.switchOnCanvas') }, get say() { return t('tours.turnThisOnToAdd') }, mode: 'click',
        skipIf: () => useAppStore.getState().canvasEnabled,
        prepare: () => openSettingsSection('features'),
      },
      { target: 'nav-canvas', get title() { return t('tours.openDraw') }, get say() { return t('tours.drawIsInYourSidebar') }, mode: 'click', prepare: showSidebar, patience: 4000 },
    ],
  },
  {
    id: 'tour:theme',
    get title() { return t('tours.changeTheLook') },
    get blurb() { return t('tours.pickADarkOrLight') },
    steps: [
      goSettings(),
      goSection('themes', 'catalog.themes'),
      { target: 'themes-grid', get title() { return t('tours.pickATheme') }, get say() { return t('tours.clickAnyCardAndIt') }, mode: 'next', prepare: () => openSettingsSection('themes') },
    ],
  },
  {
    id: 'tour:backup',
    get title() { return t('tours.backUpYourNotes') },
    get blurb() { return t('tours.keepASafeCopyOf') },
    steps: [
      goSettings(),
      goSection('backup', 'catalog.backup'),
      { target: 'backup-now', get title() { return t('tours.backUpNow') }, get say() { return t('tours.chooseABackupFolderFirst') }, mode: 'next', prepare: () => openSettingsSection('backup') },
    ],
  },
  {
    id: 'tour:claude',
    get title() { return t('tours.connectClaude') },
    get blurb() { return t('tours.letClaudeDesktopReadAnd') },
    steps: [
      goSettings(),
      goSection('claude', 'catalog.claude'),
      { target: 'claude-connect', get title() { return t('tours.connect') }, get say() { return t('tours.switchThisOnToAdd') }, mode: 'next', prepare: () => openSettingsSection('claude') },
    ],
  },
]

const DONE_KEY = 'inkwell-tours-done'
export function doneTours(): string[] {
  try { return JSON.parse(localStorage.getItem(DONE_KEY) ?? '[]') as string[] } catch { return [] }
}
export function markTourDone(id: string) {
  try { localStorage.setItem(DONE_KEY, JSON.stringify([...new Set([...doneTours(), id])])) } catch { /* ignore */ }
}
