import { useState, useRef, useCallback, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Plus, Trash2, LayoutGrid } from 'lucide-react'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  pointerWithin,
  rectIntersection,
  type CollisionDetection,
  type DragStartEvent,
  type DragOverEvent,
  type DragEndEvent,
} from '@dnd-kit/core'
import { useAppStore } from '../../store/useAppStore'
import { KanbanColumn } from './KanbanColumn'
import { TaskCard } from './TaskCard'
import { cn, glassBg } from '../../lib/utils'
import { backgroundStyle } from '../../lib/boardBackgrounds'
import { BoardBackgroundPicker } from './BoardBackgroundPicker'
import type { BoardTask, BoardColumn } from '../../types'
import { t as tr } from '../../i18n'

// ─── Types ────────────────────────────────────────────────────────────────────

type DropIndicator =
  | { type: 'before-task'; taskId: string; columnId: string }
  | { type: 'after-task'; taskId: string; columnId: string }
  | { type: 'col-end'; columnId: string }
  | { type: 'col-gap'; afterColumnId: string | null }

type ActiveDrag =
  | { type: 'task'; taskId: string; columnId: string }
  | { type: 'column'; columnId: string }

// ─── Collision detection ──────────────────────────────────────────────────────

const collisionDetection: CollisionDetection = (args) => {
  const pointer = pointerWithin(args)
  return pointer.length > 0 ? pointer : rectIntersection(args)
}

// ─── Column gap indicator (purely visual — no droppable) ─────────────────────

function ColGap({ active, isDropTarget }: { active: boolean; isDropTarget: boolean }) {
  return (
    <div
      className={cn(
        'shrink-0 transition-all duration-150 flex items-center justify-center',
        !active && 'w-0 overflow-hidden',
        active && !isDropTarget && 'w-3',
        active && isDropTarget && 'w-12',
      )}
    >
      {active && isDropTarget && (
        <div
          className="w-[3px] self-stretch rounded-full my-1"
          style={{
            background: 'hsl(var(--accent))',
            boxShadow: '0 0 8px 2px hsl(var(--accent) / 0.5)',
          }}
        />
      )}
    </div>
  )
}

// ─── BoardView ────────────────────────────────────────────────────────────────

export function BoardView() {
  const {
    boards,
    boardColumns,
    boardTasks,
    activeBoardId,
    setActiveBoardId,
    createBoard,
    deleteBoard,
    addBoardColumn,
    reorderBoardColumns,
    moveBoardTask,
    openPrompt,
    openConfirm,
    sidebarOpen,
    toggleSidebar,
    bodyGlass,
    glassOpacity,
    theme,
    vaultPath,
  } = useAppStore()

  const board = boards.find(b => b.id === activeBoardId)

  // A per-board wallpaper wins over everything; otherwise, with the window blur on,
  // the board sits on the same translucent glass card as the editor.
  const wallpaper = backgroundStyle(board?.background, vaultPath)
  const surface = wallpaper
    ? { className: '', style: wallpaper }
    : {
        className: bodyGlass ? 'glass-card' : 'bg-background',
        style: bodyGlass ? glassBg('background', glassOpacity, theme, 'card') : undefined,
      }
  const columns: BoardColumn[] = board
    ? board.columnIds.map(id => boardColumns.find(c => c.id === id)).filter(Boolean) as BoardColumn[]
    : []

  const [activeDrag, setActiveDrag] = useState<ActiveDrag | null>(null)
  const [dropIndicator, setDropIndicator] = useState<DropIndicator | null>(null)
  const dropIndicatorRef = useRef<DropIndicator | null>(null)
  const [addingColumn, setAddingColumn] = useState(false)
  const [newColName, setNewColName] = useState('')

  const updateDropIndicator = useCallback((next: DropIndicator | null) => {
    const prev = dropIndicatorRef.current
    if (
      next?.type === prev?.type &&
      (next as { taskId?: string })?.taskId === (prev as { taskId?: string })?.taskId &&
      (next as { columnId?: string })?.columnId === (prev as { columnId?: string })?.columnId &&
      (next as { afterColumnId?: string | null })?.afterColumnId === (prev as { afterColumnId?: string | null })?.afterColumnId
    ) return
    dropIndicatorRef.current = next
    setDropIndicator(next)
  }, [])

  // ⌘⌥1–9 jumps to the Nth board
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || !e.altKey) return
      const n = Number(e.code.replace('Digit', ''))
      if (!(n >= 1 && n <= 9)) return
      const target = useAppStore.getState().boards[n - 1]
      if (target) { e.preventDefault(); setActiveBoardId(target.id) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setActiveBoardId])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
  )

  const handleDragStart = ({ active }: DragStartEvent) => {
    const data = active.data.current as { type: string; taskId?: string; columnId?: string }
    if (data.type === 'task') {
      setActiveDrag({ type: 'task', taskId: data.taskId!, columnId: data.columnId! })
    } else if (data.type === 'column') {
      setActiveDrag({ type: 'column', columnId: data.columnId! })
    }
  }

  const handleDragOver = ({ active, over, delta, activatorEvent }: DragOverEvent) => {
    if (!over) { updateDropIndicator(null); return }

    const activeData = active.data.current as { type: string; taskId?: string; columnId?: string }
    const overData = over.data.current as { type: string; taskId?: string; columnId?: string; afterColumnId?: string | null }

    if (activeData.type === 'task') {
      if (overData.type === 'task' && overData.taskId !== activeData.taskId) {
        const rect = over.rect
        const pointerY = (activatorEvent as PointerEvent).clientY + delta.y
        const ratio = (pointerY - rect.top) / rect.height
        const position = ratio < 0.5 ? 'before-task' : 'after-task'
        updateDropIndicator({ type: position, taskId: overData.taskId!, columnId: overData.columnId! })
      } else if (overData.type === 'col-end') {
        updateDropIndicator({ type: 'col-end', columnId: overData.columnId! })
      } else {
        updateDropIndicator(null)
      }
    } else if (activeData.type === 'column') {
      // Detect insert position by x-coordinate vs hovered column center.
      // Works regardless of which droppable within the column the pointer hits.
      const targetColId = overData.columnId  // set on both task and col-end droppables
      if (!targetColId || targetColId === activeData.columnId) {
        updateDropIndicator(null)
        return
      }
      const pointerX = (activatorEvent as PointerEvent).clientX + delta.x
      const colCenterX = over.rect.left + over.rect.width / 2
      const targetIdx = columns.findIndex(c => c.id === targetColId)
      const dragIdx  = columns.findIndex(c => c.id === activeData.columnId)

      if (pointerX < colCenterX) {
        // Insert BEFORE targetCol → afterId = column just before targetCol
        const afterId = targetIdx > 0 ? columns[targetIdx - 1].id : null
        // Skip if that would be a no-op (dragged col is already right before target)
        if (afterId === activeData.columnId) { updateDropIndicator(null); return }
        updateDropIndicator({ type: 'col-gap', afterColumnId: afterId })
      } else {
        // Insert AFTER targetCol
        // Skip if dragged col is already right after target
        if (dragIdx === targetIdx + 1) { updateDropIndicator(null); return }
        updateDropIndicator({ type: 'col-gap', afterColumnId: targetColId })
      }
    }
  }

  const handleDragEnd = ({ active }: DragEndEvent) => {
    const indicator = dropIndicatorRef.current
    const drag = activeDrag
    setActiveDrag(null)
    updateDropIndicator(null)

    if (!indicator || !drag) return

    if (drag.type === 'task') {
      if (indicator.type === 'before-task') {
        moveBoardTask(drag.taskId, indicator.columnId, indicator.taskId)
      } else if (indicator.type === 'after-task') {
        // Find the task AFTER the indicator task in its column
        const col = boardColumns.find(c => c.id === indicator.columnId)
        if (!col) return
        const idx = col.taskIds.indexOf(indicator.taskId)
        const nextId = col.taskIds[idx + 1] ?? null
        moveBoardTask(drag.taskId, indicator.columnId, nextId)
      } else if (indicator.type === 'col-end') {
        moveBoardTask(drag.taskId, indicator.columnId, null)
      }
    } else if (drag.type === 'column' && board) {
      if (indicator.type === 'col-gap') {
        // Reorder columns
        const colIds = board.columnIds.filter(id => id !== drag.columnId)
        const afterId = indicator.afterColumnId
        if (afterId === null) {
          reorderBoardColumns(board.id, [drag.columnId, ...colIds])
        } else {
          const idx = colIds.indexOf(afterId)
          colIds.splice(idx + 1, 0, drag.columnId)
          reorderBoardColumns(board.id, colIds)
        }
      }
    }
    void active
  }

  const handleDragCancel = () => {
    setActiveDrag(null)
    updateDropIndicator(null)
  }

  const handleCreateBoard = () => {
    openPrompt({
      title: tr('board.newBoard'),
      placeholder: tr('board.boardName'),
      confirmLabel: tr('board.create'),
      onConfirm: (name) => createBoard(name),
    })
  }

  const handleDeleteBoard = () => {
    if (!board) return
    openConfirm({
      title: tr('board.delete', { name: board.name }),
      description: tr('board.thisWillPermanentlyDeleteThe'),
      confirmLabel: tr('board.deleteBoard'),
      destructive: true,
      onConfirm: () => deleteBoard(board.id),
    })
  }

  const handleAddColumn = () => {
    if (!board || !newColName.trim()) return
    addBoardColumn(board.id, newColName.trim())
    setNewColName('')
    setAddingColumn(false)
  }

  const draggingTask = activeDrag?.type === 'task'
    ? boardTasks.find(t => t.id === activeDrag.taskId)
    : null

  const draggingColumn = activeDrag?.type === 'column'
    ? columns.find(c => c.id === activeDrag.columnId)
    : null

  // ── Empty state ─────────────────────────────────────────────────────────────

  if (boards.length === 0) {
    return (
      <div className={cn('flex-1 flex flex-col overflow-hidden min-w-0', surface.className)} style={surface.style}>
        <div className="h-10 shrink-0 border-b border-border flex items-center px-4 gap-2" data-tauri-drag-region>
          {!sidebarOpen && (
            <button
              className="w-7 h-7 flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-surface transition-colors"
              onClick={toggleSidebar}
              title={tr('board.showSidebar', { key: '⌘⇧B' })}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="flex-1 flex flex-col items-center justify-center gap-3">
          <LayoutGrid className="w-10 h-10 text-tertiary" />
          <p className="text-sm font-medium text-foreground">{tr('board.noBoardsYet')}</p>
          <p className="text-xs text-muted-foreground">{tr('board.createABoardToStart')}</p>
          <button
            onClick={handleCreateBoard}
            data-guide="new-board"
            className="mt-1 px-4 py-2 bg-accent text-accent-foreground text-sm font-medium rounded-md hover:opacity-90 transition-opacity"
          >
            {tr('board.newBoard')}
          </button>
        </div>
      </div>
    )
  }

  const totalTasks = columns.reduce((sum, c) => sum + c.taskIds.length, 0)

  return (
    <div className={cn('flex-1 flex flex-col overflow-hidden min-w-0', surface.className)} style={surface.style}>
      {/* Top bar */}
      <div className={cn('h-10 shrink-0 border-b border-border flex items-center px-4 gap-3 relative z-20', wallpaper && 'bg-background/80 backdrop-blur-md')} data-tauri-drag-region>
        {!sidebarOpen && (
          <button
            className="w-7 h-7 flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-surface transition-colors shrink-0"
            onClick={toggleSidebar}
            title={tr('board.showSidebar', { key: '⌘⇧B' })}
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
        )}

        {/* Board tabs — every board is one click away */}
        <div className="flex items-center gap-1 min-w-0 overflow-x-auto no-scrollbar" role="tablist" aria-label={tr('board.boards')}>
          {boards.map((b, i) => {
            const active = b.id === activeBoardId
            return (
              <button
                key={b.id}
                role="tab"
                aria-selected={active}
                onClick={() => setActiveBoardId(b.id)}
                title={i < 9 ? `${b.name} (⌘⌥${i + 1})` : b.name}
                className={cn(
                  'shrink-0 max-w-[180px] truncate px-2.5 py-1 rounded-md text-[13px] transition-colors',
                  active
                    ? 'bg-accent/10 text-accent font-semibold'
                    : 'text-muted-foreground hover:text-foreground hover:bg-surface',
                )}
              >
                {b.name}
              </button>
            )
          })}
          <button
            onClick={handleCreateBoard}
            data-guide="new-board"
            className="shrink-0 w-6 h-6 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-surface transition-colors"
            title={tr('board.newBoard')}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <span className="text-xs text-muted-foreground shrink-0">{totalTasks} {totalTasks === 1 ? 'task' : 'tasks'}</span>

        <div className="flex-1" />

        {board && <BoardBackgroundPicker board={board} />}

        <button
          onClick={handleDeleteBoard}
          className="w-7 h-7 flex items-center justify-center rounded text-muted-foreground hover:text-red-500 hover:bg-surface transition-colors"
          title={tr('board.deleteBoard')}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={() => setAddingColumn(true)}
          className="flex items-center gap-1.5 text-xs text-muted-foreground border border-border rounded-md px-2.5 py-1 hover:text-foreground hover:border-foreground transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          {tr('board.addColumn')}
        </button>
      </div>

      {/* Board body */}
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className="flex-1 min-h-0 overflow-auto">
          <div className="flex gap-0 p-4 min-h-full items-start min-w-max">

            {/* Start gap (before first column) */}
            <ColGap
              active={activeDrag?.type === 'column'}
              isDropTarget={dropIndicator?.type === 'col-gap' && dropIndicator.afterColumnId === null}
            />

            {columns.map((col) => {
              const tasks = col.taskIds
                .map(id => boardTasks.find(t => t.id === id))
                .filter(Boolean) as BoardTask[]
              return (
                <div key={col.id} className="flex items-start">
                  <KanbanColumn
                    column={col}
                    onWallpaper={!!wallpaper}
                    tasks={tasks}
                    isDraggingTask={activeDrag?.type === 'task'}
                    isDraggingColumn={activeDrag?.type === 'column'}
                    activeDragTaskId={activeDrag?.type === 'task' ? activeDrag.taskId : null}
                    activeDragColumnId={activeDrag?.type === 'column' ? activeDrag.columnId : null}
                    dropIndicator={dropIndicator}
                  />
                  <ColGap
                    active={activeDrag?.type === 'column'}
                    isDropTarget={dropIndicator?.type === 'col-gap' && dropIndicator.afterColumnId === col.id}
                  />
                </div>
              )
            })}

            {/* Add column form */}
            {addingColumn ? (
              <div className="w-[260px] shrink-0 ms-3">
                <input
                  autoFocus
                  value={newColName}
                  onChange={e => setNewColName(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') handleAddColumn()
                    if (e.key === 'Escape') { setAddingColumn(false); setNewColName('') }
                  }}
                  onBlur={() => { if (newColName.trim()) handleAddColumn(); else { setAddingColumn(false); setNewColName('') } }}
                  placeholder={tr('board.columnName')}
                  className="w-full text-sm bg-card border border-accent/50 rounded-md px-3 py-2 text-foreground placeholder:text-muted-foreground outline-none"
                />
              </div>
            ) : null}
          </div>
        </div>

        {/* Drag overlay — portaled: the glass card's backdrop-filter would otherwise become the
            containing block for its position:fixed and offset it from the cursor. */}
        {createPortal(
        <DragOverlay dropAnimation={{ duration: 120, easing: 'ease-out' }}>
          {draggingTask && (
            <div className="w-[260px] opacity-95 border border-accent/40 rounded-lg">
              <TaskCard task={draggingTask} isOverlay />
            </div>
          )}
          {draggingColumn && (
            <div className="w-[260px] opacity-90 bg-panel border-2 border-accent/40 rounded-xl p-3 ring-1 ring-accent/20">
              <span className="text-sm font-semibold text-foreground">{draggingColumn.name}</span>
              <div className="mt-3 space-y-1.5">
                <div className="h-10 rounded-lg bg-surface/60 border border-border/40" />
                <div className="h-10 rounded-lg bg-surface/40 border border-border/30" />
                <div className="h-8 rounded-lg bg-surface/20 border border-border/20" />
              </div>
            </div>
          )}
        </DragOverlay>,
        document.body,
        )}
      </DndContext>
    </div>
  )
}
