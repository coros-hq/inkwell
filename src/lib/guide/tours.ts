import { useAppStore } from '../../store/useAppStore'
import { openSettingsSection } from './bus'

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
  target: 'settings', title: 'Open Settings', say: 'Everything you can change lives here.', mode: 'click',
  prepare: showSidebar, skipIf: settingsOpen,
})
const goSection = (id: string, label: string): TourStep => ({
  target: `settings-nav-${id}`, title: label, say: `Open ${label}.`, mode: 'click',
  prepare: () => { if (!settingsOpen()) useAppStore.getState().setSettingsOpen(true) },
})

export const TOURS: Tour[] = [
  {
    id: 'tour:notes',
    title: 'Write your first note',
    blurb: 'Create a note, organise it, find it again',
    steps: [
      { target: 'new-note', title: 'New note', say: 'Press the pen to start a note in the open folder. Notes are plain Markdown files.', mode: 'click', prepare: showSidebar },
      { target: 'new-folder', title: 'Folders', say: 'Folders keep related notes together. They are real folders on your disk.', mode: 'next', prepare: showSidebar },
      { target: 'search', title: 'Find anything', say: 'Search notes, tags and even commands here, or press the shortcut from anywhere.', mode: 'next' },
    ],
  },
  {
    id: 'tour:board',
    title: 'Plan with a board',
    blurb: 'Kanban columns for your tasks',
    steps: [
      { target: 'nav-board', title: 'Open Board', say: 'Boards live in the quick links.', mode: 'click', prepare: showSidebar },
      { target: 'new-board', title: 'Create a board', say: 'Make a board for a project.', mode: 'click' },
      {
        target: 'add-task', title: 'Add a task', say: 'Add your first card to a column. Drag cards between columns as work moves along.', mode: 'next',
        patience: 40000, waitMsg: 'Give your board a name and press Enter. I will wait.',
      },
    ],
  },
  {
    id: 'tour:whiteboard',
    title: 'Turn on the whiteboard',
    blurb: 'Draw diagrams and sketches on a canvas',
    steps: [
      goSettings(),
      goSection('features', 'Features'),
      {
        target: 'feature-canvas', title: 'Switch on Canvas', say: 'Turn this on to add Draw to your sidebar.', mode: 'click',
        skipIf: () => useAppStore.getState().canvasEnabled,
        prepare: () => openSettingsSection('features'),
      },
      { target: 'nav-canvas', title: 'Open Draw', say: 'Draw is in your sidebar now. Open it to start sketching.', mode: 'click', prepare: showSidebar, patience: 4000 },
    ],
  },
  {
    id: 'tour:theme',
    title: 'Change the look',
    blurb: 'Pick a dark or light theme',
    steps: [
      goSettings(),
      goSection('themes', 'Themes'),
      { target: 'themes-grid', title: 'Pick a theme', say: 'Click any card and it applies right away. You can also build your own.', mode: 'next', prepare: () => openSettingsSection('themes') },
    ],
  },
  {
    id: 'tour:backup',
    title: 'Back up your notes',
    blurb: 'Keep a safe copy of your vault',
    steps: [
      goSettings(),
      goSection('backup', 'Backup'),
      { target: 'backup-now', title: 'Back up now', say: 'Choose a backup folder first if this is greyed out, then press it. You can also turn on automatic backups.', mode: 'next', prepare: () => openSettingsSection('backup') },
    ],
  },
  {
    id: 'tour:claude',
    title: 'Connect Claude',
    blurb: 'Let Claude Desktop read and write your notes',
    steps: [
      goSettings(),
      goSection('claude', 'Claude'),
      { target: 'claude-connect', title: 'Connect', say: 'Switch this on to add Inkwell to Claude Desktop. Nothing leaves your machine.', mode: 'next', prepare: () => openSettingsSection('claude') },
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
