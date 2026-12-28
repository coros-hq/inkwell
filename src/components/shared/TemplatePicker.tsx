import { useEffect, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { EditorView } from '@codemirror/view'
import { FileText, LayoutTemplate } from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'
import { BUILT_IN_TEMPLATES, TEMPLATES_FOLDER, fillTemplate, type NoteTemplate } from '../../lib/templates'
import { cn } from '../../lib/utils'
import { t as tr } from '../../i18n'

/** The note editor currently on screen, if any (reading view has none). */
function openEditor(): { view: EditorView; noteId: string } | null {
  const host = document.querySelector<HTMLElement>('[data-pane-active="true"] [data-note-editor]')
  const view = host && EditorView.findFromDOM(host)
  return view ? { view, noteId: host.dataset.noteEditor! } : null
}

export function TemplatePicker() {
  const open = useAppStore(s => s.templatePickerOpen)
  return open ? <PickerDialog /> : null
}

function PickerDialog() {
  const { notes, activeView, lastSelectedNoteId, setTemplatePickerOpen, createNote, selectNote, setActiveView, saveAsTemplate } = useAppStore()
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  // Read once: the dialog takes focus, but the editor behind it stays put.
  const [editor] = useState(() => (activeView === 'notes' ? openEditor() : null))

  const own: NoteTemplate[] = notes
    .filter(n => n.folder === TEMPLATES_FOLDER)
    .map(n => ({ id: n.id, name: n.title, description: tr('shared.yourTemplate'), title: n.title, content: n.content }))
  const matches = [...own, ...BUILT_IN_TEMPLATES].filter(t => t.name.toLowerCase().includes(query.trim().toLowerCase()))
  const active = Math.min(cursor, Math.max(matches.length - 1, 0))
  const current = notes.find(n => n.id === (editor?.noteId ?? lastSelectedNoteId))
  const canSave = !!current && current.folder !== TEMPLATES_FOLDER

  useEffect(() => { setCursor(0) }, [query])

  const close = () => setTemplatePickerOpen(false)

  const makeNote = (t: NoteTemplate) => {
    close()
    setActiveView('notes')
    const title = fillTemplate(t.title, '')
    const existing = t.daily ? notes.find(n => n.folder === null && n.title === title) : undefined
    if (existing) selectNote(existing.id)
    else createNote(null, null, fillTemplate(t.content, title))
  }

  const insert = (t: NoteTemplate) => {
    if (!editor) return makeNote(t)
    if (!editor.view.dom.isConnected || !useAppStore.getState().notes.some(n => n.id === editor.noteId)) { close(); return }
    const { view, noteId } = editor
    const doc = view.state.doc.toString()
    const title = notes.find(n => n.id === noteId)?.title ?? ''
    let text = fillTemplate(t.content, title)
    // A note that already has a heading doesn't need the template's.
    if (/^#\s+\S/m.test(doc)) text = text.replace(/^#\s+.*\n+/, '')
    const { from, to } = view.state.selection.main
    if (from > 0 && view.state.doc.lineAt(from).from !== from) text = `\n${text}`
    close()
    view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length } })
    setTimeout(() => view.focus(), 0)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(Math.min(active + 1, matches.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(Math.max(active - 1, 0)) }
    else if (e.key === 'Enter' && matches[active]) {
      e.preventDefault()
      if (e.metaKey || e.ctrlKey) makeNote(matches[active])
      else insert(matches[active])
    }
  }

  return (
    <Dialog.Root open onOpenChange={o => { if (!o) close() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm" />
        <Dialog.Content
          data-testid="template-picker"
          aria-describedby={undefined}
          onCloseAutoFocus={e => e.preventDefault()}
          className="fixed left-1/2 top-24 z-50 w-[480px] max-w-[calc(100vw-2rem)] -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-card shadow-2xl"
        >
          <Dialog.Title className="sr-only">{tr('shared.templates')}</Dialog.Title>
          <div className="flex items-center gap-3 border-b border-border px-4">
            <LayoutTemplate className="w-4 h-4 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={tr('shared.findATemplate')}
              className="h-12 flex-1 border-0 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div className="max-h-[320px] overflow-y-auto">
            {matches.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{tr('shared.nothingFound')}</p>}
            {matches.map((t, i) => (
              <button
                key={t.id}
                onMouseMove={() => setCursor(i)}
                onClick={e => (e.metaKey || e.ctrlKey ? makeNote(t) : insert(t))}
                className={cn('flex w-full items-center gap-3 px-4 py-2.5 text-start', i === active && 'bg-active')}
              >
                <FileText className="w-4 h-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0">
                  <span className="block truncate text-sm text-foreground">{t.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{t.description}</span>
                </span>
              </button>
            ))}
          </div>
          {canSave && (
            <button
              onClick={() => { saveAsTemplate(current.id); setQuery('') }}
              className="w-full truncate border-t border-border px-4 py-2.5 text-start text-xs text-foreground hover:bg-active"
            >
              {tr('shared.saveAsTemplateNamed', { title: current.title })}
            </button>
          )}
          <div className="flex items-center gap-4 border-t border-border px-4 py-2 text-[10px] text-tertiary">
            <span><kbd className="font-mono">↵</kbd> {editor ? tr('shared.insertHere') : tr('shared.newNote')}</span>
            {editor && <span><kbd className="font-mono">⌘/Ctrl ↵</kbd>{' '} {tr('shared.newNote')}</span>}
            <span className="ms-auto font-mono">{'{{title}} {{date}} {{time}} {{day}}'}</span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
