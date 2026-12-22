import { isWindowsApp } from '../../lib/platform'
import { openNewFolderPrompt } from "../../lib/newFolderPrompt";
import { useState, useCallback, useRef, useMemo, useEffect, useLayoutEffect } from "react";
import {
  ChevronRight,
  ChevronDown,
  Folder,
  FileText,
  LayoutGrid,
  Trash2,
  FolderPlus,
  Search,
  PenLine,
  PenSquare,
  FileInput,
  MoreHorizontal,
  Tag as TagIcon,
  Lightbulb,
  CalendarDays,
  ChevronsUpDown,
} from "lucide-react";
import { TagsSection, TagFolderResults } from './TagsView'
import { ClaudeActivity } from './ClaudeActivity'
import { SettingsButton } from '../settings/SettingsDialog'
import { UpdateCard } from './UpdateCard'
import { Resizable, ResizeHandle, SectionToggle } from './SectionBits'
import { useSidebarSections } from '../../store/useSidebarSections'
import { TagPopover } from '../shared/TagPicker'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  pointerWithin,
  rectIntersection,
  type CollisionDetection,
  type DragStartEvent,
  type DragOverEvent,
  type DragEndEvent,
  type Modifier,
} from "@dnd-kit/core";
import { getEventCoordinates } from "@dnd-kit/utilities";

// Pins the drag overlay to the cursor (down-and-right, like a file manager)
// instead of anchoring it to wherever the row was first grabbed. Without this
// the visible card and the actual drop point (the pointer) drift apart, so the
// card has to be dragged well past the target for the drop to register.
const snapOverlayToCursor: Modifier = ({
  activatorEvent,
  draggingNodeRect,
  transform,
}) => {
  if (!draggingNodeRect || !activatorEvent) return transform;
  const coords = getEventCoordinates(activatorEvent);
  if (!coords) return transform;
  return {
    ...transform,
    x: transform.x + coords.x - draggingNodeRect.left - 8,
    y: transform.y + coords.y - draggingNodeRect.top - 16,
  };
};

// Prefer pointer-within (exact hit) then fall back to rect intersection.
// This eliminates false "over" readings caused by the dragged item's rect
// overlapping multiple droppables near row edges.
const collisionDetection: CollisionDetection = (args) => {
  const pointer = pointerWithin(args);
  return pointer.length > 0 ? pointer : rectIntersection(args);
};
import { useAppStore } from "../../store/useAppStore";
import { ContextMenu, type ContextMenuItem } from "../shared/ContextMenu";
import { getRecentVaults, pickVaultDirectory } from "../../lib/vault";
import { switchVault } from "../../lib/switchVault";
import { FolderIcon } from "../shared/FolderIcon";
import { FolderIconPicker } from "../shared/FolderIconPicker";
import type { Folder as FolderType, Note } from "../../types";
import { cn, glassBg } from "../../lib/utils";
import { useUiStore } from "../../store/useUiStore";
import { RANGES, DEFAULT_UI } from "../../lib/uiSettings";
import { formatCombo } from "../../lib/shortcuts";
import { startColumnResize } from "../../lib/columnResize";
import { handleListKeyNav } from "../../lib/listKeyNav";
import {
  confirmDeleteFolderItem,
  confirmDeleteNote,
  confirmDeleteSelectedNotes,
} from "../../lib/deleteActions";
import { handleNoteSelect } from "../../lib/noteSelection";
import { t as tr } from '../../i18n'

// ─── Types ───────────────────────────────────────────────────────────────────

type DragItemData =
  | { type: "note"; id: string; folderId: string | null }
  | { type: "folder"; id: string; parentId: string | null };

type DropPosition = "before" | "after" | "into";

interface DropIndicator {
  /** The droppable id being hovered */
  overId: string;
  position: DropPosition;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ROW_PADDING = 8;
const CHEVRON_WIDTH = 14;
const FOLDER_ICON_WIDTH = 14;
const ITEM_GAP = 2;

function folderPadding(depth: number): number {
  if (depth === 0) return ROW_PADDING;
  return folderIconOffset(depth - 1);
}
function folderIconOffset(depth: number): number {
  return folderPadding(depth) + CHEVRON_WIDTH + ITEM_GAP;
}
function notePadding(depth: number): number {
  return folderIconOffset(depth) + FOLDER_ICON_WIDTH + ITEM_GAP;
}

/** One item inside an open folder, joined to it by a connector line that drops
 *  from the folder's chevron and reaches to where the item's content starts. */
function TreeBranch({ depth, contentStart, children }: { depth: number; contentStart: number; children: React.ReactNode }) {
  const x = folderPadding(depth) + CHEVRON_WIDTH / 2;
  return (
    <div
      className="tree-branch"
      style={{ "--tree-x": `${x}px`, "--tree-w": `${contentStart - x - 4}px` } as React.CSSProperties}
    >
      {children}
    </div>
  );
}

const treeRowClass = cn(
  "ui-row flex items-center gap-1.5 h-[30px] pr-1.5 rounded-md transition-colors min-w-0 text-[13px] font-medium outline-none focus-visible:bg-accent/25 focus-visible:text-foreground",
);

/** Drop insertion line — dot + rule, like Finder/VSCode. */
function DropLine({ pos }: { pos: "top" | "bottom" }) {
  return (
    <div
      className={cn(
        "absolute left-0 right-0 z-10 pointer-events-none flex items-center",
        pos === "top" ? "top-0 -translate-y-1/2" : "bottom-0 translate-y-1/2",
      )}
    >
      <span className="w-2 h-2 rounded-full bg-accent shrink-0 ml-1.5" />
      <div className="flex-1 h-[1.5px] bg-accent" />
    </div>
  );
}

const sectionHeading = "text-[12px] font-semibold text-tertiary px-2 mb-1";

function QuickLink({
  icon: Icon,
  label,
  active,
  onClick,
  guide,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  active: boolean;
  onClick: () => void;
  guide?: string;
}) {
  return (
    <div
      data-guide={guide}
      className={cn(
        treeRowClass,
        "px-2.5 cursor-pointer",
        active ? "bg-active text-foreground" : "text-muted-foreground hover:text-foreground hover:bg-surface",
      )}
      onClick={onClick}
    >
      <Icon className={cn("w-3.5 h-3.5 shrink-0", active && "text-accent")} />
      <span className="truncate">{label}</span>
    </div>
  );
}

// ─── NoteRow ──────────────────────────────────────────────────────────────────

interface NoteRowProps {
  note: Note;
  isSelected: boolean;
  orderedIds: string[];
  paddingLeft: number;
  onContextMenu: (e: React.MouseEvent) => void;
  dropBefore: boolean;
  dropAfter: boolean;
  onDelete: () => void;
  renamingId: string | null;
  onStartRename: (id: string) => void;
  onCommitRename: (id: string, name: string) => void;
  onCancelRename: () => void;
}

function NoteRow({
  note,
  isSelected,
  orderedIds,
  paddingLeft,
  onContextMenu,
  dropBefore,
  dropAfter,
  onDelete,
  renamingId,
  onStartRename,
  onCommitRename,
  onCancelRename,
}: NoteRowProps) {
  const dndId = `note:${note.id}`;
  const isRenaming = renamingId === note.id;
  const tagDefs = useAppStore((s) => s.tagDefs);
  const [tagMenu, setTagMenu] = useState<{ x: number; y: number } | null>(null);
  // Tags apply to the whole selection when this note is part of it, else just to this note.
  const targetNotes = () => {
    const st = useAppStore.getState();
    return st.selectedNoteIds.includes(note.id) ? st.notes.filter((n) => st.selectedNoteIds.includes(n.id)) : [st.notes.find((n) => n.id === note.id) ?? note];
  };
  const inputRef = useRef<HTMLInputElement>(null);

  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    isDragging,
  } = useDraggable({
    id: dndId,
    data: { type: "note", id: note.id, folderId: note.folder } satisfies DragItemData,
    // External files aren't part of the folder tree — moveNote()/reorderNote()
    // assume vault-relative paths, so dragging one into a folder would try to
    // relocate the real file under the vault. Keep them out of the DnD tree entirely.
    disabled: isRenaming || note.external,
  });

  const { setNodeRef: setDropRef } = useDroppable({
    id: dndId,
    data: { type: "note", id: note.id, folderId: note.folder } satisfies DragItemData,
  });

  // Auto-select all text when rename input mounts
  useLayoutEffect(() => {
    if (isRenaming && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isRenaming]);

  return (
    <div ref={setDropRef} className="relative group">
      {dropBefore && <DropLine pos="top" />}
      <div
        ref={setDragRef}
        className={cn(
          treeRowClass,
          note.external ? "pr-1" : "cursor-grab active:cursor-grabbing pr-1",
          !isSelected && "hover:bg-surface",
          isSelected && "bg-active",
          isDragging && "opacity-20 pointer-events-none",
          isRenaming && "cursor-default",
        )}
        style={{ paddingLeft }}
        data-nav="note"
        data-nav-id={`note:${note.id}`}
        onClick={(e) => !isRenaming && handleNoteSelect(e, note.id, orderedIds)}
        onDoubleClick={(e) => { e.stopPropagation(); onStartRename(note.id); }}
        onContextMenu={onContextMenu}
        {...(isRenaming ? {} : { ...attributes, ...listeners })}
      >
        <FileText
          className={cn(
            "w-3.5 h-3.5 shrink-0",
            isSelected ? "text-accent" : "text-muted-foreground",
          )}
        />

        {isRenaming ? (
          <input
            ref={inputRef}
            defaultValue={note.title}
            className="flex-1 bg-transparent text-foreground text-[13px] outline-none border-b border-accent min-w-0"
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); onCommitRename(note.id, e.currentTarget.value); }
              if (e.key === "Escape") { e.preventDefault(); onCancelRename(); }
              e.stopPropagation();
            }}
            onBlur={(e) => onCommitRename(note.id, e.currentTarget.value)}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          />
        ) : (
          <span
            className={cn(
              "truncate flex-1",
              isSelected ? "text-foreground font-semibold" : "text-foreground",
            )}
          >
            {note.title}
          </span>
        )}

        {!isRenaming && note.tags.length > 0 && (
          <span className="flex items-center gap-1 shrink-0 group-hover:hidden pointer-events-none pr-1">
            {note.tags.map((t) => {
              const def = tagDefs.find((d) => d.name === t);
              return def ? <span key={t} className="w-2 h-2 rounded-full" style={{ background: def.color }} title={t} /> : null;
            })}
          </span>
        )}

        {!isRenaming && (
          <div className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0 flex items-center gap-0.5">
            <button
              className="w-5 h-5 flex items-center justify-center rounded text-muted-foreground/60 hover:text-foreground hover:bg-muted"
              onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setTagMenu({ x: r.left, y: r.bottom + 4 }); }}
              onPointerDown={(e) => e.stopPropagation()}
              tabIndex={-1}
              title={tr('layout.tags')}
            >
              <TagIcon className="w-3 h-3" />
            </button>
            <button
              className="w-5 h-5 flex items-center justify-center rounded text-muted-foreground/60 hover:text-foreground hover:bg-muted"
              onClick={(e) => { e.stopPropagation(); onContextMenu(e); }}
              onPointerDown={(e) => e.stopPropagation()}
              tabIndex={-1}
              title={tr('layout.moreOptions')}
            >
              <MoreHorizontal className="w-3 h-3" />
            </button>
            <button
              className="w-5 h-5 flex items-center justify-center rounded text-muted-foreground/60 hover:text-destructive hover:bg-destructive/10"
              onClick={(e) => { e.stopPropagation(); onDelete(); }}
              onPointerDown={(e) => e.stopPropagation()}
              tabIndex={-1}
              title={note.external ? tr('layout.removeFromLibrary') : tr('layout.deleteNote')}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>
      {dropAfter && <DropLine pos="bottom" />}
      {tagMenu && (
        <TagPopover
          x={tagMenu.x}
          y={tagMenu.y}
          onClose={() => setTagMenu(null)}
          isOn={(t) => targetNotes().every((n) => n.tags.includes(t))}
          onToggle={(t, on) => useAppStore.getState().setNotesTag(targetNotes().map((n) => n.id), t, on)}
        />
      )}
    </div>
  );
}

// ─── FolderRow ────────────────────────────────────────────────────────────────

interface FolderRowProps {
  folder: FolderType;
  depth?: number;
  siblingFolderIds: string[];
  onFolderContextMenu: (e: React.MouseEvent, folder: FolderType) => void;
  onNoteContextMenu: (e: React.MouseEvent, noteId: string, noteTitle: string) => void;
  dropIndicator: DropIndicator | null;
  renamingId: string | null;
  onStartRename: (id: string) => void;
  onCommitRename: (id: string, name: string) => void;
  onCancelRename: () => void;
}

function FolderRow({
  folder,
  depth = 0,
  siblingFolderIds: _siblingFolderIds,
  onFolderContextMenu,
  onNoteContextMenu,
  dropIndicator,
  renamingId,
  onStartRename,
  onCommitRename,
  onCancelRename,
}: FolderRowProps) {
  const { selectedNoteIds, toggleFolder, activeView, setActiveView, createNote } =
    useAppStore();
  const folderMeta = useAppStore((s) => s.folderMeta[folder.id]);
  const allFolderMeta = useAppStore((s) => s.folderMeta);
  const tagDefs = useAppStore((s) => s.tagDefs);
  const isTicked = useAppStore((s) => s.selectedFolderIds.includes(folder.id));
  const isScoped = useAppStore((s) => s.selectedFolderId === folder.id);
  const isRevealed = useAppStore((s) => s.revealedFolderId === folder.id);
  const [collapsedTags, setCollapsedTags] = useState<Set<string>>(new Set());
  const [tagMenu, setTagMenu] = useState<{ x: number; y: number } | null>(null);
  // Tags apply to every ticked folder when this one is ticked, else just to this folder.
  const targetFolderIds = () => {
    const ids = useAppStore.getState().selectedFolderIds;
    return ids.includes(folder.id) ? ids : [folder.id];
  };
  const isRenamingThis = renamingId === folder.id;
  const folderInputRef = useRef<HTMLInputElement>(null);

  // Opened from a tag result: bring the row into view; the highlight below fades on its own.
  useEffect(() => {
    if (!isRevealed) return;
    document
      .querySelector(`[data-nav-id="folder:${CSS.escape(folder.id)}"]`)
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [isRevealed, folder.id]);

  useLayoutEffect(() => {
    if (isRenamingThis && folderInputRef.current) {
      folderInputRef.current.focus();
      folderInputRef.current.select();
    }
  }, [isRenamingThis]);

  // Optional grouping: subfolders and notes sit under their first tag; untagged ones go last.
  const groups: { tag: string | null; folders: FolderType[]; notes: Note[] }[] | null = folderMeta?.groupByTags
    ? (() => {
        const byTag = new Map<string, { tag: string; folders: FolderType[]; notes: Note[] }>();
        const untagged = { tag: null as string | null, folders: [] as FolderType[], notes: [] as Note[] };
        const bucket = (t: string | undefined) => {
          if (!t) return untagged;
          const k = t.toLowerCase();
          let g = byTag.get(k);
          if (!g) { g = { tag: t, folders: [], notes: [] }; byTag.set(k, g); }
          return g;
        };
        for (const c of folder.children) bucket(allFolderMeta[c.id]?.tags?.[0]).folders.push(c);
        for (const n of folder.notes) bucket(n.tags[0]).notes.push(n);
        const list = [...byTag.values()].sort((a, b) => a.tag.localeCompare(b.tag)) as typeof untagged[];
        if (untagged.folders.length || untagged.notes.length) list.push(untagged);
        return list;
      })()
    : null;
  const noteOrderedIds = (groups ? groups.flatMap((g) => g.notes) : folder.notes).map((n) => n.id);
  const paddingLeft = folderPadding(depth);
  const dndId = `folder:${folder.id}`;

  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    isDragging,
  } = useDraggable({
    id: dndId,
    data: {
      type: "folder",
      id: folder.id,
      parentId: folder.parentId,
    } satisfies DragItemData,
    disabled: isRenamingThis,
  });

  // Droppable on the outer header wrapper — covers the full row height
  // including inter-row margins, eliminating gap flicker.
  const { setNodeRef: setDropRef } = useDroppable({
    id: dndId,
    data: {
      type: "folder",
      id: folder.id,
      parentId: folder.parentId,
    } satisfies DragItemData,
  });

  // Determine this folder header's drop state
  const myIndicator =
    dropIndicator?.overId === dndId ? dropIndicator.position : null;
  const dropBefore = myIndicator === "before";
  const dropAfter = myIndicator === "after";
  const dropInto = myIndicator === "into";

  const childFolderIds = folder.children.map((c) => c.id);

  const renderNote = (note: Note) => {
          const isNoteSelected = selectedNoteIds.includes(note.id);
          const noteId = `note:${note.id}`;
          return (
            <TreeBranch key={note.id} depth={depth} contentStart={notePadding(depth)}>
            <NoteRow
              note={note}
              isSelected={isNoteSelected}
              orderedIds={noteOrderedIds}
              paddingLeft={notePadding(depth)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onNoteContextMenu(e, note.id, note.title);
              }}
              dropBefore={
                dropIndicator?.overId === noteId &&
                dropIndicator.position === "before"
              }
              dropAfter={
                dropIndicator?.overId === noteId &&
                dropIndicator.position === "after"
              }
              onDelete={() => confirmDeleteNote(note.id, note.title)}
              renamingId={renamingId}
              onStartRename={onStartRename}
              onCommitRename={onCommitRename}
              onCancelRename={onCancelRename}
            />
            </TreeBranch>
          );
        };

  const renderChild = (child: FolderType) => (
    <TreeBranch key={child.id} depth={depth} contentStart={folderPadding(depth + 1)}>
    <FolderRow
                  folder={child}
                  depth={depth + 1}
                  siblingFolderIds={childFolderIds}
                  onFolderContextMenu={onFolderContextMenu}
                  onNoteContextMenu={onNoteContextMenu}
                  dropIndicator={dropIndicator}
                  renamingId={renamingId}
                  onStartRename={onStartRename}
                  onCommitRename={onCommitRename}
                  onCancelRename={onCancelRename}
                />
    </TreeBranch>
  );

  return (
    <div>
      {/* Folder header row — droppable wraps the visible row */}
      <div ref={setDropRef} className="relative group">
        {dropBefore && <DropLine pos="top" />}
        <div
          ref={setDragRef}
          className={cn(
            treeRowClass,
            "relative cursor-pointer transition-colors duration-500",
            !dropInto && !isTicked && (isScoped ? "bg-surface" : "hover:bg-surface"),
            isTicked && !dropInto && "bg-active",
            isRevealed && !dropInto && "bg-accent/20 ring-1 ring-accent/60",
            dropInto && "ring-2 ring-accent bg-accent/15",
            isDragging && "opacity-20 pointer-events-none",
          )}
          style={{ paddingLeft }}
          data-nav="folder"
          data-nav-id={`folder:${folder.id}`}
          data-nav-expanded={folder.expanded}
          data-nav-parent={folder.parentId ?? undefined}
          onClick={(e) => {
            if (isRenamingThis) return;
            // ⌘/Ctrl-click ticks folders for tag assignment instead of expanding.
            if (e.metaKey || e.ctrlKey) {
              useAppStore.getState().toggleFolderSelected(folder.id);
              return;
            }
            if (useAppStore.getState().selectedFolderIds.length) useAppStore.getState().clearSelectedFolders();
            // A click expands/collapses and scopes the note list to this
            // folder, leaving the active note untouched.
            toggleFolder(folder.id);
            useAppStore.setState({ selectedFolderId: folder.id });
            if (activeView !== 'notes') setActiveView('notes');
          }}
          onDoubleClick={(e) => { e.stopPropagation(); onStartRename(folder.id); }}
          onContextMenu={(e) => onFolderContextMenu(e, folder)}
          {...(isRenamingThis ? {} : { ...attributes, ...listeners })}
        >
          <span
            className={cn(
              "w-4 h-4 flex items-center justify-center shrink-0 text-muted-foreground",
            )}
          >
            {folder.expanded ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
          </span>
          <FolderIcon
            icon={folderMeta?.icon}
            className={cn(
              "w-3.5 h-3.5 shrink-0",
              !folderMeta?.icon && "text-muted-foreground",
            )}
          />
          {isRenamingThis ? (
            <input
              ref={folderInputRef}
              defaultValue={folder.name}
              className="flex-1 bg-transparent text-foreground text-[13px] outline-none border-b border-accent min-w-0"
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); onCommitRename(folder.id, e.currentTarget.value); }
                if (e.key === "Escape") { e.preventDefault(); onCancelRename(); }
                e.stopPropagation();
              }}
              onBlur={(e) => onCommitRename(folder.id, e.currentTarget.value)}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
            />
          ) : (
            <span
              className={cn(
                "truncate",
                depth === 0
                  ? "text-foreground font-medium"
                  : "text-foreground",
              )}
            >
              {folder.name}
            </span>
          )}

          {!isRenamingThis && (folderMeta?.tags?.length ?? 0) > 0 && (
            <span className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1 group-hover:hidden pointer-events-none">
              {folderMeta!.tags!.map((t) => {
                const def = tagDefs.find((d) => d.name === t);
                return def ? (
                  <span key={t} className="w-2 h-2 rounded-full" style={{ background: def.color }} title={t} />
                ) : null;
              })}
            </span>
          )}

          {!isRenamingThis && (
            <div className="ml-auto opacity-0 group-hover:opacity-100 transition-opacity shrink-0 flex items-center gap-0.5">
              <button
                className="w-5 h-5 flex items-center justify-center rounded text-muted-foreground/60 hover:text-foreground hover:bg-muted"
                onClick={(e) => { e.stopPropagation(); createNote(folder.id); }}
                onPointerDown={(e) => e.stopPropagation()}
                tabIndex={-1}
                title={tr('layout.newNoteInThisFolder')}
              >
                <PenLine className="w-3 h-3" />
              </button>
              <button
                className="w-5 h-5 flex items-center justify-center rounded text-muted-foreground/60 hover:text-foreground hover:bg-muted"
                onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setTagMenu({ x: r.left, y: r.bottom + 4 }); }}
                onPointerDown={(e) => e.stopPropagation()}
                tabIndex={-1}
                title={tr('layout.tags')}
              >
                <TagIcon className="w-3 h-3" />
              </button>
              <button
                className="w-5 h-5 flex items-center justify-center rounded text-muted-foreground/60 hover:text-foreground hover:bg-muted"
                onClick={(e) => { e.stopPropagation(); onFolderContextMenu(e, folder); }}
                onPointerDown={(e) => e.stopPropagation()}
                tabIndex={-1}
                title={tr('layout.moreOptions')}
              >
                <MoreHorizontal className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
        {dropAfter && <DropLine pos="bottom" />}
        {tagMenu && (
          <TagPopover
            x={tagMenu.x}
            y={tagMenu.y}
            onClose={() => setTagMenu(null)}
            isOn={(t) => {
              const meta = useAppStore.getState().folderMeta;
              return targetFolderIds().every((id) => meta[id]?.tags?.includes(t));
            }}
            onToggle={(t, on) => useAppStore.getState().setFoldersTag(targetFolderIds(), t, on)}
          />
        )}
      </div>

      {folder.expanded && (
        <div className="mt-1">
          {groups
            ? groups.map((g) => {
                const key = g.tag ?? "__untagged__";
                const collapsed = collapsedTags.has(key);
                return (
                  <div key={key}>
                    <TreeBranch depth={depth} contentStart={notePadding(depth)}>
                    <button
                      className="w-full flex items-center gap-1 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
                      style={{ paddingLeft: notePadding(depth) }}
                      onClick={() =>
                        setCollapsedTags((prev) => {
                          const next = new Set(prev);
                          if (next.has(key)) next.delete(key);
                          else next.add(key);
                          return next;
                        })
                      }
                    >
                      {collapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      <span className="truncate">{g.tag ? `#${g.tag}` : tr('layout.untagged')}</span>
                      <span className="ml-1 opacity-60">{g.folders.length + g.notes.length}</span>
                    </button>
                    </TreeBranch>
                    {!collapsed && g.folders.map(renderChild)}
                    {!collapsed && g.notes.map(renderNote)}
                  </div>
                );
              })
            : <>
                {folder.children.map(renderChild)}
                {folder.notes.map(renderNote)}
              </>}
        </div>
      )}
    </div>
  );
}

// ─── Sidebar ──────────────────────────────────────────────────────────────────

export function Sidebar() {
  const {
    folders,
    notes,
    activeView,
    selectedNoteIds,
    setSearchOpen,
    setActiveView,
    createNote,
    openExternalNote,
    moveNotes,
    reorderNote,
    moveFolder,
    renameNote,
    renameFolder,
    setFolderIcon,
    toggleFolderGroupByTags,
    toggleFolder,
    selectedFolderId,
    clearFolderSelection,
    sidebarGlass,
    glassOpacity,
    theme,
    canvasEnabled,
    brainstormEnabled,
    calendarEnabled,
    updateInfo,
    vaultPath,
    // dismissUpdateNotice,
  } = useAppStore();
  const quickCollapsed = useSidebarSections((st) => !!st.collapsed.quick);
  const foldersCollapsed = useSidebarSections((st) => !!st.collapsed.folders);
  const foldersHeight = useSidebarSections((st) => st.heights.folders);
  const openFilesCollapsed = useSidebarSections((st) => !!st.collapsed.openFiles);
  const foldersBox = useRef<HTMLDivElement>(null);

  // ── Inline rename state ─────────────────────────────────────────────────────
  const [renamingId, setRenamingId] = useState<string | null>(null);

  const startRename = useCallback((id: string) => {
    setContextMenu(null);
    setRenamingId(id);
  }, []);

  const commitRename = useCallback((id: string, rawName: string) => {
    if (!renamingId) return;
    setRenamingId(null);
    const trimmed = rawName.trim();
    if (!trimmed) return;
    // Determine if it's a note or folder id
    const isNote = notes.some((n) => n.id === id);
    if (isNote) {
      renameNote(id, trimmed);
    } else {
      renameFolder(id, trimmed);
    }
  }, [renamingId, notes, renameNote, renameFolder]);

  const cancelRename = useCallback(() => setRenamingId(null), []);

  // Keyboard shortcut: Delete/Backspace deletes selected notes (when not typing)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== "Backspace" && e.key !== "Delete") return;
      // Let the canvas view handle its own deletions
      if (activeView === 'canvas') return;
      if (useAppStore.getState().recordingShortcut) return;
      const target = e.target as HTMLElement;
      if (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable
      )
        return;
      if (selectedNoteIds.length > 0) {
        e.preventDefault();
        confirmDeleteSelectedNotes();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [selectedNoteIds, activeView]);

  const pinnedNotes = notes.filter((n) => n.pinned);
  const rootNotes = notes.filter((n) => n.folder === null && !n.external);
  const externalNotes = notes.filter((n) => n.external);
  const rootFolderIds = folders.map((f) => f.id);

  const [iconPickerFolderId, setIconPickerFolderId] = useState<string | null>(null);
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const openFolderInTree = (folder: FolderType) => {
    const chain: string[] = [];
    let cur: FolderType | null = folder;
    while (cur) { chain.unshift(cur.id); cur = cur.parentId ? findFolderById(folders, cur.parentId) : null; }
    for (const id of chain) {
      const f = findFolderById(useAppStore.getState().folders, id);
      if (f && !f.expanded) toggleFolder(id);
    }
    useAppStore.getState().revealFolder(folder.id);
  };
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    items: ContextMenuItem[];
  } | null>(null);

  // ── Vault switcher (top-left) ───────────────────────────────────────────────
  const openVaultMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const open = async (path: string | null, empty = false) => {
      if (!path || path === vaultPath) return;
      try {
        await switchVault(path, empty);
      } catch (err) {
        console.error(err);
        useAppStore.getState().setSaveError("Couldn't open that vault. The folder may have moved or been deleted.");
      }
    };
    const recents = getRecentVaults();
    const items: ContextMenuItem[] = recents.map((v) => ({
      label: v.name,
      checked: v.path === vaultPath,
      onClick: () => open(v.path),
    }));
    items.push(
      { label: tr('layout.openFolder'), separator: items.length > 0, onClick: async () => open(await pickVaultDirectory()) },
      { label: tr('layout.newVault'), onClick: async () => open(await pickVaultDirectory(), true) },
    );
    setContextMenu({ x: rect.left, y: rect.bottom + 4, items });
  };

  const [activeItem, setActiveItem] = useState<{
    type: "note" | "folder";
    label: string;
  } | null>(null);
  const [dropIndicator, setDropIndicator] = useState<DropIndicator | null>(null);
  // Ref mirror so handleDragEnd never reads a stale closure value
  const dropIndicatorRef = useRef<DropIndicator | null>(null);
  // Last classified position per over-target, for drag-over hysteresis
  const lastPosRef = useRef<{ overId: string; position: DropPosition } | null>(
    null,
  );
  const expandTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Only trigger a re-render when the indicator actually changes
  const updateDropIndicator = useCallback((next: DropIndicator | null) => {
    const prev = dropIndicatorRef.current;
    if (next?.overId === prev?.overId && next?.position === prev?.position) return;
    dropIndicatorRef.current = next;
    setDropIndicator(next);
  }, []);


  const sensors = useSensors(
    // 5 px = quick to pick up, still ignores click jitter
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );

  // Flat id → folder lookup, rebuilt only when the tree changes. Used on every
  // drag-over event, so it must not re-walk the tree each time.
  const folderById = useMemo(() => {
    const m = new Map<string, FolderType>();
    for (const f of flatFolders(folders)) m.set(f.id, f);
    return m;
  }, [folders]);

  // ── Root drop zone ──────────────────────────────────────────────────────────
  const { setNodeRef: setRootRef, isOver: isRootHeadingOver } = useDroppable({
    id: "root",
    data: { type: "root" },
  });

  // The empty space beneath the folder list is also a "move to root" target,
  // so dragging a folder out doesn't require hitting the thin Library heading.
  const { setNodeRef: setRootEmptyRef, isOver: isRootEmptyOver } = useDroppable({
    id: "root-empty",
    data: { type: "root" },
  });

  const isRootOver = isRootHeadingOver || isRootEmptyOver;

  // ── Destination label shown in DragOverlay ──────────────────────────────────
  const dropDestinationLabel = useMemo(() => {
    if (isRootOver) return "Library";
    if (!dropIndicator) return null;
    const { overId, position } = dropIndicator;
    if (overId.startsWith("folder:")) {
      const folderId = overId.slice(7);
      const folder = folderById.get(folderId);
      if (!folder) return null;
      if (position === "into") return folder.name;
      if (folder.parentId) {
        return folderById.get(folder.parentId)?.name ?? "Library";
      }
      return "Library";
    }
    if (overId.startsWith("note:")) {
      const noteId = overId.slice(5);
      const note = notes.find((n) => n.id === noteId);
      if (!note) return null;
      if (!note.folder) return "Library";
      return folderById.get(note.folder)?.name ?? "Library";
    }
    return null;
  }, [dropIndicator, isRootOver, folders, notes]);

  // ── DnD handlers ───────────────────────────────────────────────────────────

  const handleDragStart = ({ active }: DragStartEvent) => {
    const data = active.data.current as DragItemData;
    const label =
      data.type === "note"
        ? (notes.find((n) => n.id === data.id)?.title ?? "Note")
        : (flatFolders(folders).find((f) => f.id === data.id)?.name ??
          "Folder");
    setActiveItem({ type: data.type, label });
  };

  const handleDragOver = ({ active, over }: DragOverEvent) => {
    const overRootType = (over?.data.current as { type?: string } | undefined)
      ?.type;
    if (!over || overRootType === "root") {
      updateDropIndicator(null);
      return;
    }

    const activeData = active.data.current as DragItemData;
    const overData = over.data.current as DragItemData;
    const overId = over.id as string;

    // Reference point = vertical centre of the dragged row (its live translated
    // rect). Both rects come from @dnd-kit in the same, scroll-corrected frame,
    // so the ratio stays accurate even while the sidebar auto-scrolls — unlike
    // reconstructing the pointer from `delta`.
    const overRect = over.rect;
    const dragRect = active.rect.current.translated;
    const refY = dragRect
      ? dragRect.top + dragRect.height / 2
      : overRect.top + overRect.height / 2;
    const ratio = (refY - overRect.top) / overRect.height;

    let position: DropPosition;

    if (overData.type === "folder") {
      if (activeData.type === "note") {
        position = "into";
      } else {
        // Nesting is the wide default (middle 60 %); the outer 20 % reorders.
        // Hysteresis: once a zone is chosen it stays chosen until the pointer
        // crosses a looser boundary, so the indicator doesn't flicker between
        // "into" and "before/after" while you hover near an edge.
        const prev =
          lastPosRef.current?.overId === overId
            ? lastPosRef.current.position
            : null;
        if (prev === "into") {
          position = ratio < 0.12 ? "before" : ratio > 0.88 ? "after" : "into";
        } else if (prev === "before") {
          position =
            ratio > 0.35 ? (ratio > 0.88 ? "after" : "into") : "before";
        } else if (prev === "after") {
          position =
            ratio < 0.65 ? (ratio < 0.12 ? "before" : "into") : "after";
        } else {
          position = ratio < 0.2 ? "before" : ratio > 0.8 ? "after" : "into";
        }
      }
    } else {
      position = ratio < 0.5 ? "before" : "after";
    }
    lastPosRef.current = { overId, position };

    updateDropIndicator({ overId, position });

    // Auto-expand collapsed folder after 700 ms of hovering "into" it
    if (overData.type === "folder" && position === "into") {
      const folder = folderById.get(overData.id);
      if (folder && !folder.expanded && !expandTimerRef.current) {
        expandTimerRef.current = setTimeout(() => {
          useAppStore.getState().toggleFolder(overData.id);
          expandTimerRef.current = null;
        }, 700);
      }
    } else {
      if (expandTimerRef.current) {
        clearTimeout(expandTimerRef.current);
        expandTimerRef.current = null;
      }
    }
  };

  const clearExpandTimer = () => {
    if (expandTimerRef.current) {
      clearTimeout(expandTimerRef.current);
      expandTimerRef.current = null;
    }
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveItem(null);
    clearExpandTimer();
    lastPosRef.current = null;

    // Read from ref — guaranteed current even if state batching delayed the update
    const indicator = dropIndicatorRef.current;
    updateDropIndicator(null);

    if (!over) return;

    const activeData = active.data.current as DragItemData;
    const overData = over.data.current as DragItemData;

    // ── Drop on a root zone (Library heading or the empty space below) ─────
    if ((overData as { type?: string })?.type === "root") {
      if (activeData.type === "note") {
        moveNotes([activeData.id], null);
      } else {
        moveFolder(activeData.id, null, null);
      }
      return;
    }

    // ── Folder dropped directly onto a note — relocate it to that note's
    //    folder (or the root if the note is unfiled) ─────────────────────────
    if (activeData.type === "folder" && overData.type === "note") {
      const targetNote = notes.find((n) => n.id === overData.id);
      moveFolder(activeData.id, targetNote?.folder ?? null, null);
      return;
    }

    if (!indicator) return;

    const { position } = indicator;

    // ── Note being dragged ──────────────────────────────────────────────────
    if (activeData.type === "note") {
      if (overData.type === "folder") {
        // Move note into folder
        if (overData.id !== activeData.folderId) {
          moveNotes([activeData.id], overData.id);
        }
      } else {
        // Reorder note relative to another note
        const targetNote = notes.find((n) => n.id === overData.id);
        if (!targetNote) return;
        const targetFolderId = targetNote.folder;

        if (position === "before") {
          reorderNote(activeData.id, targetFolderId, overData.id);
        } else {
          // Find the note after the target
          const siblings =
            targetFolderId === null
              ? notes.filter((n) => n.folder === null)
              : folders.reduce<Note[]>((acc, f) => {
                const found = findNotesInFolder(f, targetFolderId);
                return found ?? acc;
              }, []);
          const idx = siblings.findIndex((n) => n.id === overData.id);
          const insertBeforeId = siblings[idx + 1]?.id ?? null;
          reorderNote(activeData.id, targetFolderId, insertBeforeId);
        }
      }
      return;
    }

    // ── Folder being dragged ────────────────────────────────────────────────
    if (activeData.type === "folder") {
      if (activeData.id === overData.id) return;

      if (overData.type === "folder") {
        if (position === "into") {
          moveFolder(activeData.id, overData.id, null);
        } else if (position === "before") {
          const parentId =
            overData.type === "folder" ? overData.parentId : null;
          moveFolder(activeData.id, parentId, overData.id);
        } else {
          // after: insert after this folder in its parent
          const parentId =
            overData.type === "folder" ? overData.parentId : null;
          const siblings =
            parentId === null
              ? folders
              : (findFolderChildren(folders, parentId) ?? []);
          const idx = siblings.findIndex((f) => f.id === overData.id);
          const insertBeforeId = siblings[idx + 1]?.id ?? null;
          moveFolder(activeData.id, parentId, insertBeforeId);
        }
      }
    }
  };

  const handleDragCancel = () => {
    setActiveItem(null);
    updateDropIndicator(null);
    clearExpandTimer();
    lastPosRef.current = null;
  };

  // ── Context menus ───────────────────────────────────────────────────────────

  // One row per existing tag. If the right-clicked folder is part of a ⌘-click
  // selection the toggle applies to every ticked folder, otherwise just to it.
  const tagMenuItems = (folder: FolderType) => {
    const st = useAppStore.getState();
    const targets = st.selectedFolderIds.includes(folder.id) ? st.selectedFolderIds : [folder.id];
    return st.tagDefs.map((t, i) => {
      const allHave = targets.every((id) => st.folderMeta[id]?.tags?.includes(t.name));
      return {
        label: t.name,
        dotColor: t.color,
        checked: allHave,
        separator: i === 0,
        onClick: () => st.setFoldersTag(targets, t.name, !allHave),
      };
    });
  };

  // Same toggle rows as folders; applies to every selected note when the
  // right-clicked one is part of the selection.
  const noteTagMenuItems = (noteId: string) => {
    const st = useAppStore.getState();
    const targets = st.selectedNoteIds.includes(noteId) ? st.selectedNoteIds : [noteId];
    const targetNotes = st.notes.filter((n) => targets.includes(n.id));
    return st.tagDefs.map((t, i) => {
      const allHave = targetNotes.every((n) => n.tags.includes(t.name));
      return {
        label: t.name,
        dotColor: t.color,
        checked: allHave,
        separator: i === 0,
        onClick: () => st.setNotesTag(targets, t.name, !allHave),
      };
    });
  };

  const openFolderContextMenu = (e: React.MouseEvent, folder: FolderType) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: tr('layout.newNote'), onClick: () => createNote(folder.id) },
        { label: tr('layout.rename'), onClick: () => startRename(folder.id) },
        { label: tr('layout.changeIcon'), onClick: () => setIconPickerFolderId(folder.id) },
        ...tagMenuItems(folder),
        {
          label: useAppStore.getState().folderMeta[folder.id]?.groupByTags
            ? tr('layout.ungroup')
            : tr('layout.groupByTag'),
          onClick: () => toggleFolderGroupByTags(folder.id),
        },
        {
          label: tr('layout.deleteFolder'),
          destructive: true,
          onClick: () => confirmDeleteFolderItem(folder),
        },
      ],
    });
  };

  const openNoteContextMenu = (
    e: React.MouseEvent,
    noteId: string,
    noteTitle: string,
    external?: boolean,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: tr('layout.openToTheRight'), onClick: () => useAppStore.getState().openNoteToRight(noteId) },
        { label: tr('layout.rename'), onClick: () => startRename(noteId) },
        ...(external ? [] : noteTagMenuItems(noteId)),
        { label: tr('layout.saveAsTemplate'), onClick: () => useAppStore.getState().saveAsTemplate(noteId) },
        external
          ? {
            label: tr('layout.removeFromLibrary'),
            onClick: () => confirmDeleteNote(noteId, noteTitle, true),
          }
          : {
            label: tr('layout.deleteNote'),
            destructive: true,
            onClick: () => confirmDeleteNote(noteId, noteTitle),
          },
      ],
    });
  };

  const handleNewFolder = openNewFolderPrompt;

  // Always creates at the library root — creating inside a specific folder is
  // done via that folder's right-click context menu ("New note").
  const handleNewNote = () => {
    createNote(null);
  };

  const pinnedOrderedIds = pinnedNotes.map((n) => n.id);
  const rootNoteOrderedIds = rootNotes.map((n) => n.id);
  const externalOrderedIds = externalNotes.map((n) => n.id);

  const { sidebarWidth, sidebarSide, density, newNoteButton } = useUiStore((s) => s.ui);
  const setUi = useUiStore((s) => s.setUi);
  const newNoteShortcut = useAppStore((s) => s.shortcuts.newNote);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      // Vertical list — never auto-scroll sideways, and ease into the vertical
      // scroll instead of the default hard ramp near the edges.
      autoScroll={{
        threshold: { x: 0, y: 0.18 },
        acceleration: 8,
        interval: 8,
      }}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div
        className={cn(
          "ui-panel ui-sidebar shrink-0 flex flex-col h-full overflow-hidden relative",
          // glass = translucent tint over the native macOS blur (see set_vibrancy); no CSS blur
          sidebarGlass ? "glass-pane" : "bg-sidebar",
        )}
        data-density={density}
        style={{ width: sidebarWidth, ...(sidebarGlass ? glassBg('sidebar', glassOpacity, theme) : {}) }}
      >
        <div
          onMouseDown={(e) => startColumnResize(e, {
            width: sidebarWidth,
            ...RANGES.sidebarWidth,
            // On the right, dragging leftwards makes the column wider.
            direction: sidebarSide === "right" ? -1 : 1,
            onResize: (width) => setUi({ sidebarWidth: width }),
          })}
          onDoubleClick={() => setUi({ sidebarWidth: DEFAULT_UI.sidebarWidth })}
          className={cn(
            "absolute top-0 h-full w-1.5 z-20 cursor-col-resize hover:bg-accent/40 active:bg-accent/60 transition-colors",
            sidebarSide === "right" ? "left-0" : "right-0",
          )}
        />
        {!isWindowsApp && <div className="h-8 shrink-0" data-tauri-drag-region />}

        <div className="flex items-center justify-between px-3 pb-3.5">
          <button
            className="flex items-center gap-1 min-w-0 -ml-1.5 pl-1.5 pr-1 py-0.5 rounded-md hover:bg-surface transition-colors"
            onClick={openVaultMenu}
            title={tr('layout.switchVault', { vaultPath: vaultPath ?? "" })}
          >
            <span className="font-sans text-[17px] font-bold text-foreground tracking-tight truncate">
              {vaultPath?.split("/").pop() || "Inkwell"}
            </span>
            <ChevronsUpDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          </button>
          <div className="flex items-center gap-1">
            <button
              className="w-7 h-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-surface transition-colors"
              onClick={handleNewFolder}
              data-guide="new-folder"
              title={selectedFolderId ? tr('layout.newSubfolder') : tr('layout.newFolder2')}
            >
              <FolderPlus className="w-4 h-4" strokeWidth={2.25} />
            </button>
            <button
              className="w-7 h-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-surface transition-colors"
              onClick={handleNewNote}
              data-guide="new-note"
              title={tr('layout.newNote')}
            >
              <PenLine className="w-4 h-4" strokeWidth={2.25} />
            </button>
            <button
              className="w-7 h-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-surface transition-colors"
              onClick={() => openExternalNote()}
              title={tr('layout.openFile', { key: '⌘O' })}
            >
              <FileInput className="w-4 h-4" strokeWidth={2.25} />
            </button>
          </div>
        </div>

        {newNoteButton && (
          <div className="px-3 pb-2.5">
            <button
              className="w-full flex items-center gap-2 h-9 px-3.5 rounded-lg bg-foreground text-background text-[13px] font-semibold hover:opacity-90 transition-opacity dark:bg-surface dark:text-foreground dark:border dark:border-border-strong dark:hover:bg-active"
              onClick={handleNewNote}
              data-testid="large-new-note"
            >
              <PenLine className="w-3.5 h-3.5" strokeWidth={2.25} />
              <span className="flex-1 text-left">{tr('layout.newNote')}</span>
              {newNoteShortcut && <span className="text-[10px] opacity-60">{formatCombo(newNoteShortcut)}</span>}
            </button>
          </div>
        )}

        <div className="px-3 pb-3.5">
          <button
            className="w-full flex items-center gap-2 h-8 px-2.5 bg-background border border-border-strong rounded-md text-[13px] font-medium text-muted-foreground hover:text-foreground hover:border-accent/40 transition-colors"
            onClick={() => setSearchOpen(true)}
            data-guide="search"
          >
            <Search className="w-3.5 h-3.5" strokeWidth={2.25} />
            <span className="flex-1 text-left">{tr('layout.search')}</span>
            <span className="text-[10px] font-semibold text-tertiary">⌘K</span>
          </button>
        </div>

        {selectedNoteIds.length > 1 && (
          <div className="mx-2 mb-1 flex items-center gap-1.5 rounded-md bg-accent/10 border border-accent/25 px-2 py-1.5">
            <span className="text-[11px] font-medium text-accent flex-1">
              {selectedNoteIds.length === 1
                ? tr('layout.1Note')
                : tr('layout.notes2', { count: selectedNoteIds.length })}{" "}
              selected
            </span>
            <button
              className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-destructive/10 text-destructive hover:bg-destructive/20 transition-colors shrink-0"
              onClick={confirmDeleteSelectedNotes}
            >
              <Trash2 className="w-3 h-3" />
              {tr('layout.delete')}
            </button>
          </div>
        )}

        {/* The sidebar itself never scrolls: quick links stay put and each list
            below scrolls inside its own box. */}
        <div className="flex-1 min-h-0 flex flex-col gap-5 px-2 overflow-hidden">
          <div className="shrink-0">
            <SectionToggle id="quick" label={tr('layout.quickLinks')} className={sectionHeading} />
            {!quickCollapsed && (<>
            <QuickLink icon={FileText} label={tr('layout.notes')} guide="nav-notes" active={activeView === "notes"} onClick={() => useAppStore.setState({ selectedFolderId: null, activeView: "notes" })} />
            <QuickLink icon={LayoutGrid} label={tr('layout.board')} guide="nav-board" active={activeView === "board"} onClick={() => setActiveView("board")} />
            {brainstormEnabled && (
              <QuickLink icon={Lightbulb} label={tr('layout.brainstorm')} guide="nav-brainstorm" active={activeView === "brainstorm"} onClick={() => setActiveView("brainstorm")} />
            )}
            {calendarEnabled && (
              <QuickLink icon={CalendarDays} label={tr('layout.calendar')} guide="nav-calendar" active={activeView === "calendar"} onClick={() => setActiveView("calendar")} />
            )}
            {canvasEnabled && (
              <QuickLink icon={PenSquare} label={tr('layout.draw')} guide="nav-canvas" active={activeView === "canvas"} onClick={() => setActiveView("canvas")} />
            )}
            <QuickLink icon={Trash2} label={tr('layout.trash')} guide="nav-trash" active={activeView === "trash"} onClick={() => setActiveView("trash")} />
            </>)}
          </div>

          <div
            ref={foldersBox}
            className={cn("relative flex flex-col min-h-0", foldersCollapsed || foldersHeight != null ? "shrink-0" : "flex-1 min-h-[120px]")}
            style={!foldersCollapsed && foldersHeight != null ? { height: foldersHeight } : undefined}
          >
          <div className={cn("overflow-y-auto space-y-4 -mx-1 px-1", !foldersCollapsed && "flex-1 min-h-0")} data-nav-list="sidebar" onKeyDown={handleListKeyNav}>
          {activeTag && (
            <TagFolderResults
              tag={activeTag}
              onClear={() => setActiveTag(null)}
              onFolderContextMenu={openFolderContextMenu}
              onOpenFolder={openFolderInTree}
              onNoteContextMenu={(e, n) => openNoteContextMenu(e, n.id, n.title, n.external)}
            />
          )}
          {pinnedNotes.length > 0 && (
            <div>
              <p className={sectionHeading}>
                {tr('layout.pinned')}
              </p>
              {pinnedNotes.map((note) => {
                const isNoteSelected = selectedNoteIds.includes(note.id);
                const noteId = `note:${note.id}`;
                return (
                  <NoteRow
                    key={note.id}
                    note={note}
                    isSelected={isNoteSelected}
                    orderedIds={pinnedOrderedIds}
                    paddingLeft={ROW_PADDING}
                    onContextMenu={(e) => openNoteContextMenu(e, note.id, note.title, note.external)}
                    dropBefore={dropIndicator?.overId === noteId && dropIndicator.position === "before"}
                    dropAfter={dropIndicator?.overId === noteId && dropIndicator.position === "after"}
                    onDelete={() => confirmDeleteNote(note.id, note.title, note.external)}
                    renamingId={renamingId}
                    onStartRename={startRename}
                    onCommitRename={commitRename}
                    onCancelRename={cancelRename}
                  />
                );
              })}
            </div>
          )}

          <div>
            {/* Library heading — click to deselect folder, DnD root drop zone */}
            <div
              ref={setRootRef}
              className={cn(
                "flex items-center px-2 py-1 mb-1 rounded-md transition-colors cursor-pointer select-none",
                selectedFolderId === null && !isRootOver && "bg-surface",
                isRootOver && "bg-accent/15 ring-2 ring-accent/50",
              )}
              onClick={clearFolderSelection}
            >
              <SectionToggle
                id="folders"
                label={tr('layout.folders')}
                className={cn(
                  "text-[12px] font-semibold flex-1",
                  selectedFolderId === null
                    ? "text-foreground"
                    : "text-tertiary",
                )}
              />
              {isRootOver && (
                <span className="text-[9px] text-accent font-medium">
                  {tr('layout.dropHere')}
                </span>
              )}
            </div>

            {/* Root (unfiled) notes */}
            {!foldersCollapsed && rootNotes.map((note) => {
              const isNoteSelected = selectedNoteIds.includes(note.id);
              const noteId = `note:${note.id}`;
              return (
                <NoteRow
                  key={note.id}
                  note={note}
                  isSelected={isNoteSelected}
                  orderedIds={rootNoteOrderedIds}
                  paddingLeft={ROW_PADDING}
                  onContextMenu={(e) => openNoteContextMenu(e, note.id, note.title)}
                  dropBefore={dropIndicator?.overId === noteId && dropIndicator.position === "before"}
                  dropAfter={dropIndicator?.overId === noteId && dropIndicator.position === "after"}
                  onDelete={() => confirmDeleteNote(note.id, note.title)}
                  renamingId={renamingId}
                  onStartRename={startRename}
                  onCommitRename={commitRename}
                  onCancelRename={cancelRename}
                />
              );
            })}

            {/* Folders */}
            {!foldersCollapsed && folders.map((folder) => (
              <FolderRow
                key={folder.id}
                folder={folder}
                siblingFolderIds={rootFolderIds}
                onFolderContextMenu={openFolderContextMenu}
                onNoteContextMenu={openNoteContextMenu}
                dropIndicator={dropIndicator}
                renamingId={renamingId}
                onStartRename={startRename}
                onCommitRename={commitRename}
                onCancelRename={cancelRename}
              />
            ))}

            {!foldersCollapsed && folders.length === 0 && rootNotes.length === 0 && (
              <p className="text-xs text-muted-foreground px-2 py-1">
                {tr('layout.noNotesYet')}
              </p>
            )}

            {/* Fills the leftover space so dropping a folder anywhere below the
                list moves it back to the library root. */}
            {!foldersCollapsed && (
              <div
                ref={setRootEmptyRef}
                className={cn(
                  "min-h-[48px] rounded-md transition-colors",
                  isRootEmptyOver && "bg-accent/15 ring-2 ring-accent/50",
                )}
              />
            )}
          </div>

          </div>
          {!foldersCollapsed && <ResizeHandle id="folders" label="folders" targetRef={foldersBox} />}
          </div>

          <div className="shrink-0">
            <TagsSection active={activeTag} onSelect={setActiveTag} />
          </div>

          <ClaudeActivity />

          {externalNotes.length > 0 && (
            <div className="shrink-0 -mx-1 px-1">
              <SectionToggle id="openFiles" label={tr('layout.openFiles')} className={sectionHeading} />
              {!openFilesCollapsed && (
              <Resizable id="openFiles" label={tr('layout.openFiles2')} maxVh={20}>
              {externalNotes.map((note) => {
                const isNoteSelected = selectedNoteIds.includes(note.id);
                return (
                  <NoteRow
                    key={note.id}
                    note={note}
                    isSelected={isNoteSelected}
                    orderedIds={externalOrderedIds}
                    paddingLeft={ROW_PADDING}
                    onContextMenu={(e) => openNoteContextMenu(e, note.id, note.title, true)}
                    dropBefore={false}
                    dropAfter={false}
                    onDelete={() => confirmDeleteNote(note.id, note.title, true)}
                    renamingId={renamingId}
                    onStartRename={startRename}
                    onCommitRename={commitRename}
                    onCancelRename={cancelRename}
                  />
                );
              })}
              </Resizable>
              )}
            </div>
          )}
        </div>

        {/* Update notice: an invitation, then live progress. Never a modal. */}
        <UpdateCard />

        {/* Settings button */}
        <div className={cn("px-2 py-2 shrink-0", !updateInfo && "mt-auto")}>
          <SettingsButton />
        </div>

        {contextMenu && (
          <ContextMenu
            x={contextMenu.x}
            y={contextMenu.y}
            items={contextMenu.items}
            onClose={() => setContextMenu(null)}
          />
        )}

        {iconPickerFolderId && (
          <FolderIconPicker
            current={useAppStore.getState().folderMeta[iconPickerFolderId]?.icon}
            onSelect={(icon) => setFolderIcon(iconPickerFolderId, icon)}
            onClose={() => setIconPickerFolderId(null)}
          />
        )}

      </div>

      {/* Drag overlay — looks like the actual row + destination badge */}
      <DragOverlay
        modifiers={[snapOverlayToCursor]}
        // No fly-back animation — the row should just appear in its new spot,
        // like Finder / Notion, rather than the ghost gliding back first.
        dropAnimation={null}
      >
        {activeItem && (
          <div className="flex flex-col gap-1 pointer-events-none w-[196px]">
            {/* Row preview */}
            <div
              className={cn(
                treeRowClass,
                "px-2 bg-sidebar border border-border/70 shadow-lg shadow-black/25 rounded-md",
              )}
            >
              {activeItem.type === "note" ? (
                <FileText className="w-3.5 h-3.5 text-accent shrink-0" />
              ) : (
                <>
                  <span className="w-4 h-4 flex items-center justify-center shrink-0">
                    <ChevronRight className="w-3 h-3 text-muted-foreground" />
                  </span>
                  <Folder className="w-3.5 h-3.5 text-accent shrink-0" />
                </>
              )}
              <span className="truncate text-foreground">
                {activeItem.label}
              </span>
            </div>
            {/* Destination badge */}
            {dropDestinationLabel && (
              <div className="flex items-center gap-1 px-2 py-0.5 bg-accent text-[10px] font-medium rounded-md mx-1 w-fit">
                <span className="opacity-70">→</span>
                <span className="truncate max-w-[140px]">
                  {dropDestinationLabel}
                </span>
              </div>
            )}
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function findNotesInFolder(
  folder: FolderType,
  folderId: string,
): Note[] | null {
  if (folder.id === folderId) return folder.notes;
  for (const child of folder.children) {
    const found = findNotesInFolder(child, folderId);
    if (found) return found;
  }
  return null;
}

function findFolderById(folders: FolderType[], id: string): FolderType | null {
  for (const f of folders) {
    if (f.id === id) return f;
    const found = findFolderById(f.children, id);
    if (found) return found;
  }
  return null;
}

function findFolderChildren(
  folders: FolderType[],
  parentId: string,
): FolderType[] | null {
  for (const f of folders) {
    if (f.id === parentId) return f.children;
    const found = findFolderChildren(f.children, parentId);
    if (found) return found;
  }
  return null;
}

function flatFolders(folders: FolderType[]): FolderType[] {
  return folders.flatMap((f) => [f, ...flatFolders(f.children)]);
}
