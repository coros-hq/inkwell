import { createContext, useContext, useRef } from 'react'
import type { EditorView } from '@codemirror/view'
import type { EditorTarget, NotePaneId } from '../../store/noteWorkspace'

type ViewRef = React.MutableRefObject<EditorView | null>
const EditorViewContext = createContext<{ viewRef: ViewRef; paneId: NotePaneId; noteId: string } | null>(null)

export function EditorViewProvider({ children, paneId, noteId }: { children: React.ReactNode; paneId: NotePaneId; noteId: string }) {
  const viewRef = useRef<EditorView | null>(null)
  return <EditorViewContext.Provider value={{ viewRef, paneId, noteId }}>{children}</EditorViewContext.Provider>
}
function useEditorContext() {
  const ctx = useContext(EditorViewContext)
  if (!ctx) throw new Error('Editor context must be inside EditorViewProvider')
  return ctx
}
export function useEditorViewRef(): ViewRef { return useEditorContext().viewRef }
export function useEditorIdentity() {
  const { paneId, noteId } = useEditorContext()
  return { paneId, noteId }
}
export function useOwnEditorRequest<T extends EditorTarget>(request: T | null): T | null {
  const { paneId, noteId } = useEditorIdentity()
  return request?.paneId === paneId && request.noteId === noteId ? request : null
}
