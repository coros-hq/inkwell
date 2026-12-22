import { previewScrollMemory } from '../../lib/noteViewMemory'
import type { NotePaneId } from '../../store/noteWorkspace'
import { isWindowsApp } from '../../lib/platform'
import {
  Pin,
  PenLine,
  Trash2,
  PanelLeftOpen,
  Link2,
  Paperclip,
  Plus,
  GitBranch,
  FilePlus2,
  Columns2,
  Eye,
  LayoutTemplate,
  Check,
} from "lucide-react";
import { ShareDialog } from "../editor/ShareDialog";
import { GitHubSyncDialog } from "../shared/GitHubSyncDialog";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAppStore } from "../../store/useAppStore";
import {
  confirmDeleteNote,
} from "../../lib/deleteActions";
import { MarkdownEditor } from "../editor/MarkdownEditor";
import { SplitView } from "../editor/SplitView";
import { EditorToolbar } from "../editor/EditorToolbar";
import { ChartInsertDialog } from "../editor/ChartInsertDialog";
import { BoardRefDialog } from "../editor/BoardRefDialog";
import { BrainstormRefDialog } from "../editor/BrainstormRefDialog";
import { NoteSearchBar } from "../editor/NoteSearchBar";
import { LinksPanel } from "../editor/LinksPanel";
import { NoteTagsMenu } from "../editor/NoteTagsMenu";
import { MediaPanel } from "../editor/MediaPanel";
import { EditorViewProvider } from "../editor/EditorViewContext";
import { StructureRail } from "../editor/StructureRail";
import { RichPreview } from "../editor/RichPreview";
import { ImageViewer } from "../editor/ImageViewer";
import { listNoteImages } from "../../lib/noteImages";
import { cn } from "../../lib/utils";
import { formatDate } from "../../lib/utils";
import { comboMatches } from "../../lib/shortcuts";
import { collectAncestors } from "../../lib/noteTree";
import { t } from '../../i18n'

/** Hover label for an icon-only button (styled by [data-tip] in index.css). */
const tip = (label: string) => ({ "data-tip": label, "aria-label": label });

export function EditorPane({ paneId }: { paneId: NotePaneId }) {
  const {
    notes,
    folders,
    selectedNoteIds,
    notePanes,
    selectedFolderId,
    getEditorMode,
    setNoteEditorMode,
    toggleNoteViewMode,
    pinNote,
    saveAsTemplate,
    saveStatus,
    saveError,
    createNote,
    selectNote,
    createFolder,
    openPrompt,
    renameNote,
    sidebarOpen,
    toggleSidebar,
    focusMode,
    vaultPath,
  } = useAppStore();

  const primaryNoteId = notePanes.find(p => p.id === paneId)?.activeNoteId ?? null;
  const note = notes.find((n) => n.id === primaryNoteId);
  const editorMode = note ? getEditorMode(note.id, paneId) : "normal";
  const [editingTitle, setEditingTitle] = useState("");

  useEffect(() => {
    setEditingTitle(note?.title ?? "");
  }, [note?.id, note?.title]);

  // Close panels when switching notes
  useEffect(() => {
    setLinksOpen(false);
    setMediaOpen(false);
  }, [note?.id]);

  // ── Links panel ───────────────────────────────────────────────────────────
  const [linksOpen, setLinksOpen] = useState(false);

  // ── Media panel ───────────────────────────────────────────────────────────
  const [mediaOpen, setMediaOpen] = useState(false);

  // ── Save as template — brief checkmark as confirmation ───────────────────
  const [templateSavedId, setTemplateSavedId] = useState<string | null>(null);
  useEffect(() => {
    if (!templateSavedId) return;
    const timer = setTimeout(() => setTemplateSavedId(null), 2000);
    return () => clearTimeout(timer);
  }, [templateSavedId]);

  // ── GitHub sync dialog ────────────────────────────────────────────────────
  const [githubSyncOpen, setGithubSyncOpen] = useState(false);

  // ── Image viewer — index into the note's images, null when closed ─────────
  const [viewedImage, setViewedImage] = useState<number | null>(null);
  useEffect(() => setViewedImage(null), [note?.id]);
  const noteImages = useMemo(
    () => (viewedImage === null || !note ? [] : listNoteImages(note.content)),
    [viewedImage, note?.content],
  );

  const openClickedImage = (e: React.MouseEvent) => {
    const ref = (e.target as HTMLElement).closest<HTMLElement>("[data-note-image]")?.dataset.noteImage;
    if (!ref || !note) return;
    const index = listNoteImages(note.content).findIndex((image) => image.ref === ref);
    if (index >= 0) setViewedImage(index);
  };

  // ── Structure rail scroller ──────────────────────────────────────────────
  const [scrollerEl, setScrollerEl] = useState<HTMLElement | null>(null);
  // Reset on cleanup (when the old note/mode goes away), not in the effect
  // body — the body runs after the editor's own mount effect (child effects
  // fire before parent effects) and would immediately null out the real
  // scroller it just registered via onScrollerReady.
  useEffect(() => () => setScrollerEl(null), [note?.id, editorMode]);

  useEffect(() => {
    if (editorMode !== 'view' || !scrollerEl || !note) return;
    const key = `${vaultPath}:${paneId}:${note.id}`;
    scrollerEl.scrollTop = previewScrollMemory.get(key) ?? 0;
    const remember = () => previewScrollMemory.set(key, scrollerEl.scrollTop);
    scrollerEl.addEventListener('scroll', remember);
    return () => { remember(); scrollerEl.removeEventListener('scroll', remember); };
  }, [scrollerEl, note?.id, editorMode, paneId, vaultPath]);

  // ── In-note search ────────────────────────────────────────────────────────
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchMatchIndex, setSearchMatchIndex] = useState(0);

  // All char offsets of matches in note.content
  const searchMatches = useMemo(() => {
    if (!searchQuery || searchQuery.length < 1 || !note) return [];
    const content = note.content.toLowerCase();
    const q = searchQuery.toLowerCase();
    const offsets: number[] = [];
    let i = content.indexOf(q);
    while (i !== -1) {
      offsets.push(i);
      i = content.indexOf(q, i + 1);
    }
    return offsets;
  }, [searchQuery, note?.content]);

  // Reset match index when query or note changes
  useEffect(() => {
    setSearchMatchIndex(0);
  }, [searchQuery, note?.id]);

  const openSearch = useCallback(() => setSearchOpen(true), []);
  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    setSearchQuery("");
    setSearchMatchIndex(0);
  }, []);

  const goNext = useCallback(() => {
    if (!searchMatches.length) return;
    setSearchMatchIndex((i) => (i + 1) % searchMatches.length);
  }, [searchMatches.length]);

  const goPrev = useCallback(() => {
    if (!searchMatches.length) return;
    setSearchMatchIndex(
      (i) => (i - 1 + searchMatches.length) % searchMatches.length,
    );
  }, [searchMatches.length]);

  // Find in note — user-remappable, see Settings > Shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const { shortcuts, recordingShortcut } = useAppStore.getState();
      if (recordingShortcut || useAppStore.getState().activeNotePaneId !== paneId || useAppStore.getState().activeView !== "notes") return;
      if (comboMatches(e, shortcuts.findInNote)) {
        e.preventDefault();
        openSearch();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [openSearch, paneId]);

  const folder = note?.folder
    ? (function findFolder(fs: typeof folders): (typeof folders)[0] | null {
        for (const f of fs) {
          if (f.id === note?.folder) return f;
          const found = findFolder(f.children);
          if (found) return found;
        }
        return null;
      })(folders)
    : null;

  const parentFolder = folder?.parentId
    ? (function findFolder(fs: typeof folders): (typeof folders)[0] | null {
        for (const f of fs) {
          if (f.id === folder.parentId) return f;
          const found = findFolder(f.children);
          if (found) return found;
        }
        return null;
      })(folders)
    : null;

  const handleNewNote = () => {
    if (selectedFolderId) {
      createNote(selectedFolderId);
      return;
    }
    openPrompt({
      title: t('layout.newFolder'),
      description: t('layout.createAFolderForYour'),
      placeholder: t('layout.folderName'),
      confirmLabel: t('layout.create'),
      onConfirm: (name) => {
        createFolder(name, null);
        const folderId = useAppStore.getState().selectedFolderId;
        if (folderId) createNote(folderId);
      },
    });
  };

  if (!note) {
    return (
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <div
          className="flex-1 flex flex-col items-center justify-center gap-5"
        >
          <div className="w-16 h-16 flex items-center justify-center rounded-2xl bg-surface border border-border-strong shadow-sm">
            <PenLine className="w-7 h-7 text-muted-foreground" strokeWidth={1.75} />
          </div>
          <div className="text-center">
            <p className="text-[15px] font-bold text-foreground">{t('layout.nothingOpen')}</p>
            <p className="text-[13px] text-muted-foreground mt-1">{t('layout.pickANoteFromThe')}</p>
          </div>
          <button
            onClick={handleNewNote}
            className="flex items-center gap-1.5 h-9 px-4 rounded-full bg-accent text-accent-foreground text-[13px] font-semibold shadow-sm hover:opacity-90 transition-opacity"
            title={t('layout.newNote')}
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} />
            {t('layout.newNote')}
          </button>
        </div>
      </div>
    );
  }

  const saveLabel = saveError
    ? t('layout.saveFailed')
    : saveStatus === "saving"
      ? "Saving..."
      : t('layout.savedJustNow');

  const commitTitle = () => {
    if (!note) return;
    const trimmed = editingTitle.trim() || "Untitled";
    if (trimmed !== note.title) {
      renameNote(note.id, trimmed);
    } else {
      setEditingTitle(note.title);
    }
  };

  return (
    <div
      className="flex-1 flex overflow-hidden min-w-0"
    >
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        {/* Keeps the macOS window controls clear of the text in focus mode */}
        {focusMode && !isWindowsApp && <div className="h-8 shrink-0" data-tauri-drag-region />}
        {/* Top bar — minimal: breadcrumb + title left, actions tucked right, no divider */}
        <div className={cn("shrink-0 flex flex-wrap items-center px-3 gap-x-3 gap-y-1 py-2", focusMode ? "hidden" : "min-h-12")} data-tauri-drag-region>
          {!sidebarOpen && (
            <button
              className="w-7 h-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-surface transition-colors shrink-0"
              onClick={toggleSidebar}
              title={t('layout.showSidebar', { key: '⌘⇧B' })}
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          )}
          {selectedNoteIds.length > 1 && (
            <span className="text-xs text-accent font-medium shrink-0">
              {t('layout.notesSelected', { count: selectedNoteIds.length })}
            </span>
          )}
          {/* Breadcrumb */}
          <div className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground min-w-0 flex-1">
            {parentFolder && (
              <>
                <span className="hover:text-foreground transition-colors truncate max-w-[120px]">{parentFolder.name}</span>
                <span className="text-tertiary">›</span>
              </>
            )}
            {folder && (
              <>
                <span className="hover:text-foreground transition-colors truncate max-w-[120px]">{folder.name}</span>
                <span className="text-tertiary">›</span>
              </>
            )}
            {note && collectAncestors(notes, note.id).reverse().map((ancestor) => (
              <span key={ancestor.id} className="flex items-center gap-1.5 min-w-0">
                <button
                  className="hover:text-foreground transition-colors truncate max-w-[120px]"
                  onClick={() => selectNote(ancestor.id)}
                  title={ancestor.title}
                >
                  {ancestor.title}
                </button>
                <span className="text-tertiary">›</span>
              </span>
            ))}
            <input
              type="text"
              value={editingTitle}
              onChange={(e) => setEditingTitle(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitTitle();
                  e.currentTarget.blur();
                }
                if (e.key === "Escape") {
                  setEditingTitle(note.title);
                  e.currentTarget.blur();
                }
              }}
              placeholder={t('layout.untitled')}
              className={cn(
                "min-w-[4ch] max-w-[280px] flex-1 truncate",
                "text-[12.5px] font-medium text-foreground bg-transparent",
                "border-none outline-none p-0",
                "placeholder:text-muted-foreground placeholder:font-normal",
                "focus:ring-0",
              )}
            />
          </div>

          {/* Right controls */}
          <div className="flex items-center gap-1 min-w-0 max-w-full overflow-x-auto">
            <span
              className={`text-[11px] me-1 ${saveError ? "text-red-500" : "text-tertiary"}`}
              title={saveError ?? undefined}
            >
              {saveLabel}
            </span>

            {/* Reading view — rendered, read-only */}
            <button
              className={cn(
                "w-7 h-7 flex items-center justify-center rounded-md transition-colors",
                editorMode === "view"
                  ? "text-accent bg-active"
                  : "text-muted-foreground hover:text-foreground hover:bg-surface",
              )}
              onClick={() => toggleNoteViewMode(note.id, paneId)}
              aria-pressed={editorMode === "view"}
              aria-label={t('layout.readingView')}
              data-tip={editorMode === "view" ? t("editor.backToEditing", { key: "⌘E" }) : t("editor.readingView", { key: "⌘E" })}
            >
              <Eye className="w-3.5 h-3.5" />
            </button>

            {/* Markdown mode toggle — small escape hatch, not a primary control */}
            <button
              className={cn(
                "w-7 h-7 flex items-center justify-center rounded-md transition-colors",
                editorMode === "markdown"
                  ? "text-accent bg-active"
                  : "text-muted-foreground hover:text-foreground hover:bg-surface",
              )}
              onClick={() =>
                setNoteEditorMode(note.id, editorMode === "markdown" ? "normal" : "markdown", paneId)
              }
              {...tip(editorMode === "markdown" ? t('layout.switchToNormalMode') : t('layout.switchToMarkdownMode'))}
            >
              <Columns2 className="w-3.5 h-3.5" />
            </button>

            {!note.external && (
              <button
                className="w-7 h-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-surface transition-colors"
                onClick={() => createNote(note.folder, note.id)}
                {...tip(t('layout.newSubNote'))}
              >
                <FilePlus2 className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              className={cn(
                "w-7 h-7 flex items-center justify-center rounded-md transition-colors",
                note.pinned
                  ? "text-accent"
                  : "text-muted-foreground hover:text-foreground hover:bg-surface",
              )}
              onClick={() => pinNote(note.id)}
              {...tip(note.pinned ? t("editor.unpin") : t("editor.pin"))}
            >
              <Pin className={cn("w-3.5 h-3.5", note.pinned && "fill-accent")} />
            </button>

            <button
              onClick={() => setLinksOpen((v) => !v)}
              className={cn(
                "w-7 h-7 flex items-center justify-center rounded-md transition-colors",
                linksOpen
                  ? "text-accent bg-active"
                  : "text-muted-foreground hover:text-foreground hover:bg-surface",
              )}
              {...tip(t("editor.links"))}
            >
              <Link2 className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => setMediaOpen((v) => !v)}
              className={cn(
                "w-7 h-7 flex items-center justify-center rounded-md transition-colors",
                mediaOpen
                  ? "text-accent bg-active"
                  : "text-muted-foreground hover:text-foreground hover:bg-surface",
              )}
              {...tip(t('layout.mediaAttachments'))}
            >
              <Paperclip className="w-3.5 h-3.5" />
            </button>

            <button
              className="w-7 h-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
              onClick={() =>
                confirmDeleteNote(note.id, note.title)
              }
              {...tip(t('layout.deleteNote'))}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>

            <button
              className="w-7 h-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-surface transition-colors"
              onClick={() => {
                saveAsTemplate(note.id);
                setTemplateSavedId(note.id);
              }}
              {...tip(templateSavedId === note.id ? t('layout.savedToTemplates') : t('layout.saveAsTemplate'))}
            >
              {templateSavedId === note.id ? (
                <Check className="w-3.5 h-3.5 text-accent" />
              ) : (
                <LayoutTemplate className="w-3.5 h-3.5" />
              )}
            </button>

            <ShareDialog note={note} vaultPath={vaultPath ?? undefined} />

            <button
              className="w-7 h-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-surface transition-colors"
              onClick={() => setGithubSyncOpen(true)}
              {...tip(t('layout.syncWithGithub'))}
            >
              <GitBranch className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Meta line */}
        {editorMode !== "normal" && !focusMode && (
          <div className="px-10 pt-2 pb-0 shrink-0">
            <p className="text-xs text-muted-foreground">
              {parentFolder && `${parentFolder.name} / `}
              {folder?.name} · {t('layout.edited', { date: formatDate(note.updatedAt) })} ·{" "}
              {t('common.wordCount', { count: note.wordCount })}
            </p>
          </div>
        )}

        {/* Editor body */}
        <EditorViewProvider paneId={paneId} noteId={note.id}>
          {searchOpen && (
            <NoteSearchBar
              query={searchQuery}
              onQueryChange={setSearchQuery}
              onClose={closeSearch}
              matchIndex={searchMatchIndex}
              matches={searchMatches}
              onNext={goNext}
              onPrev={goPrev}
            />
          )}
          {editorMode === "normal" && !focusMode && <NoteTagsMenu noteId={note.id} tags={note.tags} />}
          <div className="flex-1 overflow-hidden relative" onClick={openClickedImage}>
            {editorMode === "normal" && (
              <MarkdownEditor noteId={note.id} content={note.content} onScrollerReady={setScrollerEl} topPadding={focusMode ? 64 : 24} />
            )}
            {editorMode === "markdown" && (
              <SplitView noteId={note.id} content={note.content} />
            )}
            {editorMode === "view" && (
              <>
                <RichPreview
                  content={note.content}
                  noteId={note.id}
                  searchQuery={searchOpen ? searchQuery : ""}
                  searchMatchIndex={searchMatchIndex}
                  onScrollerReady={setScrollerEl}
                />
                <StructureRail content={note.content} scrollerEl={scrollerEl} />
              </>
            )}

            {editorMode === "normal" && !focusMode && <EditorToolbar />}
            {editorMode === "normal" && !focusMode && <StructureRail content={note.content} scrollerEl={scrollerEl} />}
            {/* Mounted for both modes — the "/chart" slash command is available in the
                Markdown-mode source pane too (see SplitView), and needs somewhere to
                route openChartInsertDialog()'s request regardless of which pane it fired from. */}
            <ChartInsertDialog />
            <BoardRefDialog />
            <BrainstormRefDialog />
          </div>
        </EditorViewProvider>
      </div>

      {/* Right panels */}
      {linksOpen && !focusMode && (
        <LinksPanel noteId={note.id} onClose={() => setLinksOpen(false)} />
      )}
      {mediaOpen && !focusMode && (
        <MediaPanel noteId={note.id} onClose={() => setMediaOpen(false)} />
      )}

      {viewedImage !== null && noteImages[viewedImage] && (
        <ImageViewer
          images={noteImages}
          index={viewedImage}
          onIndexChange={setViewedImage}
          onClose={() => setViewedImage(null)}
          vaultPath={vaultPath}
          searchRoot={note.searchRoot}
        />
      )}

      <GitHubSyncDialog
        open={githubSyncOpen}
        onClose={() => setGithubSyncOpen(false)}
        noteId={note.id}
      />
    </div>
  );
}
