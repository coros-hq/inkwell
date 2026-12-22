import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Columns2, List, Maximize2, Minimize2, X } from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'
import type { NotePane, NotePaneId } from '../../store/noteWorkspace'
import { cn, glassBg } from '../../lib/utils'
import { ContextMenu } from '../shared/ContextMenu'
import { EditorPane } from './EditorPane'
import { isWindowsApp } from '../../lib/platform'
import { useUiStore } from '../../store/useUiStore'
import { t, isRtl, logicalKey } from '../../i18n'

/** True when nothing to the left of the workspace clears the macOS traffic lights. */
function useNeedsTrafficSpacer() {
  const { sidebarOpen, focusMode, noteSidebarMode, sidebarSide } = { ...useAppStore(), ...useUiStore(st => st.ui) }
  const sidebarLeft = sidebarOpen && !focusMode && sidebarSide !== 'right'
  const listShown = noteSidebarMode === 'list' && !focusMode
  return !isWindowsApp && !sidebarLeft && !listShown
}

function PaneTabs({ pane, split, spacer }: { pane: NotePane; split: boolean; spacer: boolean }) {
  const s = useAppStore()
  const [menu, setMenu] = useState<{ x: number; y: number; noteId: string } | null>(null)
  const showTabs = split || s.noteSidebarMode === 'tabs'
  const buttonClass = 'h-8 w-8 shrink-0 flex items-center justify-center rounded text-muted-foreground hover:bg-surface hover:text-foreground'
  return (
    <div className="h-9 shrink-0 flex items-center border-b border-border gap-1 px-1" data-testid="pane-tabs">
      {spacer && pane.id === s.notePanes[0].id && <div className="w-20 shrink-0" data-tauri-drag-region />}
      {s.noteSidebarMode === 'tabs' && <button className={buttonClass} title={t('layout.showNoteList')} onClick={() => s.setNoteSidebarMode('list')}><List size={14} /></button>}
      <div className="flex flex-1 min-w-0 items-stretch overflow-x-auto h-full" role="tablist" aria-label={t('layout.openNotes')}>
        {showTabs ? pane.tabs.map(id => {
          const note = s.notes.find(n => n.id === id)
          if (!note) return null
          return (
            <div key={id} className={cn('group flex items-center shrink-0 max-w-[180px] border-e border-border', pane.activeNoteId === id && 'bg-active')}
              onContextMenu={e => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, noteId: id }) }}>
              <button role="tab" aria-selected={pane.activeNoteId === id} className="text-xs truncate px-3 py-2 min-w-0 text-foreground"
                onClick={() => s.openNoteInPane(id, pane.id)}>{note.title}</button>
              <button title={t('layout.closeTab')} aria-label={t('layout.closeTab2', { title: note.title })} className="p-1 me-1 text-muted-foreground hover:text-foreground rounded hover:bg-surface"
                onClick={() => s.closePaneTab(pane.id, id)}><X size={12} /></button>
            </div>
          )
        }) : <span className="px-2 self-center text-xs text-muted-foreground">{t('layout.notes')}</span>}
      </div>
      <button className={buttonClass} title={split ? t('layout.openToTheRight') : t('layout.splitView')} disabled={!pane.activeNoteId}
        onClick={() => s.openNoteToRight(pane.activeNoteId)}><Columns2 size={14} /></button>
      {split && <>
        <button className={buttonClass} title={s.maximizedNotePaneId === pane.id ? t('layout.restoreSplit') : t('layout.maximizePane')}
          onClick={() => s.maximizeNotePane(s.maximizedNotePaneId === pane.id ? null : pane.id)}>
          {s.maximizedNotePaneId === pane.id ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>
        <button className={buttonClass} title={t('layout.closePane')} onClick={() => s.closeNotePane(pane.id)}><X size={14} /></button>
      </>}
      {menu && <ContextMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)} items={[
        { label: t('layout.openToTheRight'), onClick: () => s.openNoteToRight(menu.noteId) },
        { label: t('layout.closeTab'), onClick: () => s.closePaneTab(pane.id, menu.noteId) },
      ]} />}
    </div>
  )
}

export function NoteWorkspace() {
  const { notePanes, activeNotePaneId, maximizedNotePaneId, notePaneRatio, setNotePaneRatio, focusNotePane, bodyGlass, glassOpacity, theme } = useAppStore()
  const needsSpacer = useNeedsTrafficSpacer()
  const host = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [dragging, setDragging] = useState(false)
  const cleanup = useRef<(() => void) | null>(null)
  useEffect(() => {
    const observer = new ResizeObserver(entries => setWidth(entries[0].contentRect.width))
    if (host.current) observer.observe(host.current)
    return () => { observer.disconnect(); cleanup.current?.() }
  }, [])
  const split = notePanes.length === 2
  const narrow = width > 0 && width < 646
  const soloId = narrow ? activeNotePaneId : maximizedNotePaneId
  const available = Math.max(1, width - 6)
  const minimum = Math.min(0.5, 320 / available)
  const ratio = Math.max(minimum, Math.min(1 - minimum, notePaneRatio))
  const resize = (value: number) => setNotePaneRatio(Math.max(minimum, Math.min(1 - minimum, value)))
  const startResize = (event: PointerEvent) => {
    if (event.button !== 0) return
    event.preventDefault()
    cleanup.current?.()
    setDragging(true)
    const move = (e: globalThis.PointerEvent) => {
      const rect = host.current?.getBoundingClientRect()
      if (rect) resize((isRtl() ? rect.right - e.clientX : e.clientX - rect.left) / available)
    }
    const stop = () => {
      setDragging(false)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      cleanup.current = null
    }
    cleanup.current = stop
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }
  const activate = (id: NotePaneId) => focusNotePane(id)
  const switcher = split && (narrow || !!maximizedNotePaneId)
  return (
    <div ref={host} className="flex-1 flex flex-col min-w-0 overflow-hidden" data-testid="note-workspace">
      {switcher && <div className="h-9 shrink-0 flex items-stretch gap-1 px-1 border-b border-border" role="group" aria-label={t('layout.switchNotePane')}>
        {needsSpacer && <div className="w-20 shrink-0" data-tauri-drag-region />}
        {notePanes.map((p, i) => <button key={p.id} className={cn('px-3 text-xs border-e border-border text-foreground', activeNotePaneId === p.id ? 'bg-active' : 'text-muted-foreground hover:bg-surface')}
          aria-pressed={activeNotePaneId === p.id} onClick={() => activate(p.id)}>{t('layout.pane', { n: i + 1 })}</button>)}
      </div>}
      <div className="flex flex-1 min-h-0 min-w-0">
        {notePanes.map((pane, index) => <div key={pane.id} className="contents">
          {index === 1 && !soloId && <div role="separator" aria-label={t('layout.resizeNotePanes')} aria-orientation="vertical" tabIndex={0}
            aria-valuemin={Math.round(minimum * 100)} aria-valuemax={Math.round((1 - minimum) * 100)} aria-valuenow={Math.round(ratio * 100)}
            className={cn('w-1.5 shrink-0 cursor-col-resize touch-none hover:bg-accent/30 focus-visible:bg-accent/30 outline-none', dragging && 'bg-accent/30')}
            onPointerDown={startResize} onDoubleClick={() => setNotePaneRatio(0.5)}
            onKeyDown={e => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); resize(ratio + (logicalKey(e.key) === 'ArrowLeft' ? -0.05 : 0.05)) }
              if (e.key === 'Home') { e.preventDefault(); setNotePaneRatio(0.5) }
            }} />}
          <section role="region" aria-label={t('layout.notePane', { value: index + 1 })} data-note-pane={pane.id} data-pane-active={activeNotePaneId === pane.id}
            hidden={!!soloId && soloId !== pane.id}
            onPointerDownCapture={() => activate(pane.id)} onFocusCapture={() => activate(pane.id)}
            className={cn('ui-panel flex flex-col min-w-0 overflow-hidden', bodyGlass ? 'glass-card' : 'bg-background', split && activeNotePaneId === pane.id && 'ring-1 ring-inset ring-border-strong')}
            style={{ ...(bodyGlass ? glassBg('background', glassOpacity, theme, 'card') : {}),
              display: soloId && soloId !== pane.id ? 'none' : undefined,
              flex: !split || soloId ? '1 1 0%' : `0 0 ${index === 0 ? available * ratio : available * (1 - ratio)}px` }}>
            <PaneTabs pane={pane} split={split} spacer={needsSpacer && !switcher} />
            <EditorPane paneId={pane.id} />
          </section>
        </div>)}
      </div>
    </div>
  )
}
