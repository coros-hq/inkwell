import { useAppStore } from '../store/useAppStore'

export interface NoteViewMemory {
  anchor: number
  head: number
  scrollTop: number
  scrollLeft: number
}
export const noteViewMemory = new Map<string, NoteViewMemory>()
export const previewScrollMemory = new Map<string, number>()
useAppStore.subscribe((s, previous) => {
  if (s.vaultPath !== previous.vaultPath) {
    noteViewMemory.clear()
    previewScrollMemory.clear()
  }
})
