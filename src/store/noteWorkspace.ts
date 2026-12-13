import type { AppState } from './useAppStore'
import type { EditorMode } from '../types'

export type NotePaneId = 'left' | 'right'
export interface NotePane {
  id: NotePaneId
  tabs: string[]
  activeNoteId: string | null
  modes: Record<string, EditorMode>
  beforeView: Record<string, EditorMode>
}
export interface EditorTarget { paneId: NotePaneId; noteId: string | null }
export interface NoteWorkspaceState {
  notePanes: NotePane[]
  activeNotePaneId: NotePaneId
  maximizedNotePaneId: NotePaneId | null
  notePaneRatio: number
  focusNotePane: (id: NotePaneId) => void
  openNoteInPane: (noteId: string, paneId: NotePaneId) => void
  openNoteToRight: (noteId: string | null) => void
  /** Opens every id as a tab in the pane (existing tabs kept); the last id becomes active. */
  openNotesInPane: (noteIds: string[], paneId: NotePaneId) => void
  closeNotePane: (id: NotePaneId) => void
  closePaneTab: (paneId: NotePaneId, noteId: string) => void
  setNotePaneRatio: (ratio: number) => void
  maximizeNotePane: (id: NotePaneId | null) => void
}
export const emptyNotePane = (id: NotePaneId): NotePane => ({ id, tabs: [], activeNoteId: null, modes: {}, beforeView: {} })
export const activeEditorTarget = (s: AppState): EditorTarget => ({
  paneId: s.activeNotePaneId,
  noteId: s.notePanes.find(p => p.id === s.activeNotePaneId)?.activeNoteId ?? null,
})

/** Legacy navigation fields mirror the active pane; list multi-selection is independent. */
function activeFields(panes: NotePane[], id: NotePaneId) {
  const pane = panes.find(p => p.id === id)!
  return { notePanes: panes, activeNotePaneId: id, lastSelectedNoteId: pane.activeNoteId, openTabs: pane.tabs }
}
export function noteWorkspaceSlice(set: (patch: Partial<AppState>) => void, get: () => AppState): NoteWorkspaceState {
  const saved = Number(localStorage.getItem('inkwell-note-pane-ratio') ?? 0.5)
  return {
    notePanes: [emptyNotePane('left')], activeNotePaneId: 'left', maximizedNotePaneId: null,
    notePaneRatio: Number.isFinite(saved) ? Math.max(0.2, Math.min(0.8, saved)) : 0.5,
    focusNotePane: id => {
      const s = get()
      if (s.activeNotePaneId === id || !s.notePanes.some(p => p.id === id)) return
      set({ ...activeFields(s.notePanes, id), maximizedNotePaneId: s.maximizedNotePaneId ? id : null })
    },
    openNoteInPane: (noteId, id) => {
      const s = get()
      if (!s.notes.some(n => n.id === noteId) || !s.notePanes.some(p => p.id === id)) return
      const panes = s.notePanes.map(p => p.id === id ? {
        ...p, activeNoteId: noteId, tabs: p.tabs.includes(noteId) ? p.tabs : [...p.tabs, noteId],
      } : p)
      set({ ...activeFields(panes, id), activeView: 'notes', maximizedNotePaneId: s.maximizedNotePaneId ? id : null })
    },
    openNotesInPane: (noteIds, id) => {
      const s = get()
      const valid = noteIds.filter(n => s.notes.some(x => x.id === n))
      if (!valid.length || !s.notePanes.some(p => p.id === id)) return
      const panes = s.notePanes.map(p => p.id === id ? {
        ...p, activeNoteId: valid[valid.length - 1], tabs: [...new Set([...p.tabs, ...valid])],
      } : p)
      set({ ...activeFields(panes, id), activeView: 'notes', maximizedNotePaneId: s.maximizedNotePaneId ? id : null })
    },
    openNoteToRight: noteId => {
      const s = get()
      if (noteId && !s.notes.some(n => n.id === noteId)) return
      // A remaining right pane is normalized to left before another split.
      const left = { ...s.notePanes[0], id: 'left' as const }
      const right = s.notePanes[1] ?? emptyNotePane('right')
      const modes = { ...right.modes }
      if (noteId && modes[noteId] === undefined) modes[noteId] = s.getEditorMode(noteId)
      const source = s.notePanes.find(p => p.id === s.activeNotePaneId)!
      const beforeView = noteId && source.beforeView[noteId] ? { ...right.beforeView, [noteId]: source.beforeView[noteId] } : right.beforeView
      const nextRight = { ...right, modes, beforeView, activeNoteId: noteId,
        tabs: noteId && !right.tabs.includes(noteId) ? [...right.tabs, noteId] : right.tabs }
      set({ ...activeFields([left, nextRight], 'right'), maximizedNotePaneId: null, activeView: 'notes' })
    },
    closeNotePane: id => {
      const s = get()
      if (s.notePanes.length === 1) return
      const removed = s.notePanes.find(p => p.id === id)!
      const remaining = s.notePanes.find(p => p.id !== id)!
      const pane = { ...remaining, tabs: [...new Set([...remaining.tabs, ...removed.tabs])],
        activeNoteId: remaining.activeNoteId ?? removed.activeNoteId }
      set({ ...activeFields([pane], pane.id), maximizedNotePaneId: null })
    },
    closePaneTab: (paneId, noteId) => {
      const s = get()
      const panes = s.notePanes.map(p => {
        if (p.id !== paneId) return p
        const index = p.tabs.indexOf(noteId)
        const tabs = p.tabs.filter(id => id !== noteId)
        return { ...p, tabs, activeNoteId: p.activeNoteId === noteId ? tabs[index] ?? tabs[index - 1] ?? null : p.activeNoteId }
      })
      set(activeFields(panes, s.activeNotePaneId))
    },
    setNotePaneRatio: ratio => {
      if (!Number.isFinite(ratio)) return
      const value = Math.max(0.2, Math.min(0.8, ratio))
      localStorage.setItem('inkwell-note-pane-ratio', String(value))
      set({ notePaneRatio: value })
    },
    maximizeNotePane: id => {
      const s = get()
      if (id && !s.notePanes.some(p => p.id === id)) return
      set({ ...(id ? activeFields(s.notePanes, id) : {}), maximizedNotePaneId: id })
    },
  }
}

/** Routes all existing navigation paths (including async note creation) into the active pane. */
export function reconcileNoteWorkspace(s: AppState, previous: AppState): Partial<AppState> | null {
  if (s.vaultPath !== previous.vaultPath) {
    const pane = emptyNotePane('left')
    const id = s.lastSelectedNoteId
    if (id && s.notes.some(n => n.id === id)) { pane.tabs = [id]; pane.activeNoteId = id }
    return { ...activeFields([pane], 'left'), maximizedNotePaneId: null,
      chartInsertRequest: null, boardRefRequest: null, brainstormRefRequest: null, templatePickerOpen: false }
  }
  // Workspace actions already updated their own state and legacy mirrors atomically.
  if (s.notePanes !== previous.notePanes || s.activeNotePaneId !== previous.activeNotePaneId) return null
  const navigating = s.lastSelectedNoteId !== previous.lastSelectedNoteId || s.selectedNoteIds !== previous.selectedNoteIds
  if (!navigating && s.notes === previous.notes) return null
  const valid = new Set(s.notes.map(n => n.id))
  let changed = false
  const panes = s.notePanes.map(p => {
    let tabs = p.tabs.filter(id => valid.has(id))
    let activeNoteId = p.activeNoteId
    if (activeNoteId && !valid.has(activeNoteId)) activeNoteId = tabs[0] ?? null
    if (navigating && p.id === s.activeNotePaneId) {
      activeNoteId = s.lastSelectedNoteId && valid.has(s.lastSelectedNoteId) ? s.lastSelectedNoteId : null
      if (activeNoteId && !tabs.includes(activeNoteId)) tabs = [...tabs, activeNoteId]
    }
    if (tabs.length === p.tabs.length && tabs.every((id, i) => id === p.tabs[i]) && activeNoteId === p.activeNoteId) return p
    changed = true
    return { ...p, tabs, activeNoteId }
  })
  if (!changed) return null
  return activeFields(panes, s.activeNotePaneId)
}
