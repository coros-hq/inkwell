import {
  noteWorkspaceSlice,
  reconcileNoteWorkspace,
  activeEditorTarget,
  type NoteWorkspaceState,
  type NotePaneId,
  type EditorTarget,
} from "./noteWorkspace";
import { configDir } from "../lib/dataRoot";
import { APP_FONT_KEY, applyAppFont, savedAppFont } from "../lib/appFont";
import { create } from "zustand";
import type {
  Note,
  Folder,
  Task,
  Subtask,
  EditorMode,
  ActiveView,
  Board,
  BoardBackground,
  BoardColumn,
  BoardTask,
  BoardComment,
  Brainstorm,
  BrainstormNode,
  BrainstormRelation,
  CalendarEvent,
  LinkedItem,
  Attachment,
} from "../types";
import {
  extractTitleFromContent,
  countWords,
  setContentTitle,
  autoNamedPath,
  slugifyTitle,
} from "../lib/utils";
import { genId } from "../lib/id";
import { recordActivity, forgetCompletion, type ActivityAction } from "../lib/userActivity";
import { TEMPLATES_FOLDER } from "../lib/templates";
import { canNestUnder, collectDescendantIds } from "../lib/noteTree";
import {
  getVaultSession,
  type Peer,
  type SyncStatus,
  type VaultRole,
} from "../lib/sync/vaultSession";
import {
  writeNoteFile,
  deleteNoteFile,
  createFolderDir,
  deleteFolderDir,
  renameItem,
  writeNoteMeta,
  writeBoardsFile,
  readBrainstormsFile,
  writeBrainstormsFile,
  readCalendarFile,
  writeCalendarFile,
  watchCalendarFile,
  pickExternalMarkdownFile,
  loadExternalNote,
  addExternalFileToVault,
  removeExternalFileFromVault,
  renameExternalFileInVault,
  readVaultFS,
  readAppData,
  readFoldersFile,
  writeFoldersFile,
  type FolderMeta,
  type TagDef,
  writeAppData,
} from "../lib/vault";
import {
  isGitRepo,
  gitInit,
  setGitRemote,
  gitStatus,
  gitAddAll,
  gitCommit,
  gitPull,
  gitPush,
  gitRemoteUrl,
  gitCurrentBranch,
  gitHasRemoteBranch,
  describeError,
} from "../lib/gitSync";
import {
  isImported,
  macCalendarSupported,
  macDeleteEvent,
  macEnsureInkwellCalendar,
  macListCalendars,
  macRequestAccess,
  macStatus,
  planSync,
  signature,
  type SyncUpdate,
  type MacAccess,
  type MacCalendarConfig,
  type MacCalendarInfo,
} from "../lib/macCalendar";
import { saveNote } from "../lib/fs";
import { openExternalUrl } from "../lib/openExternal";
import { loadShortcuts, saveShortcuts, DEFAULT_SHORTCUTS } from "../lib/shortcuts";
import { checkForAppUpdate } from "../lib/updateCheck";
import type { Update } from "@tauri-apps/plugin-updater";

export interface SharedVaultInfo {
  vaultId: string;
  teamId: string | null;
  role: VaultRole;
}

export interface RefreshOptions {
  /** Absolute paths whose on-disk content should replace the in-memory note
   * body. Notes not listed keep their current content (new notes always take
   * disk content). Omit to adopt disk content for every note. */
  adoptContentFor?: Set<string>;
}

// ─── Active-vault state file ──────────────────────────────────────────────────
// Written to ~/.inkwell/active-vault whenever the user opens a vault.
// The MCP server reads this file on every tool call so it always operates
// on the vault currently open in the app, regardless of the static env var.

// Native NSVisualEffectView vibrancy applies to the whole window regardless of
// which region's CSS actually reveals it — so it only needs to be on if *either*
// the sidebar or the body glass toggle is on, off only when both are off.
function syncVibrancy(enabled: boolean, dark: boolean): void {
  if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
    import("@tauri-apps/api/core").then(({ invoke }) => {
      invoke("set_vibrancy", { enabled, dark }).catch(console.error);
    });
  }
}

// Grant the asset protocol access to the vault folder so images (served via
// convertFileSrc) display. The dialog plugin does this for the picked folder on
// first open, but a vault reopened from disk on restart never touches the dialog
// and the static tauri.conf.json scope doesn't reliably cover external drives on
// Windows — so re-grant on every open. See allow_asset_path in src-tauri/lib.rs.
function allowAssetPath(vaultPath: string): void {
  if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
    import("@tauri-apps/api/core").then(({ invoke }) => {
      invoke("allow_asset_path", { path: vaultPath }).catch(console.error);
    });
  }
}

async function writeActiveVaultFile(vaultPath: string): Promise<void> {
  try {
    const { writeTextFile, mkdir } = await import("@tauri-apps/plugin-fs");
    const dir = await configDir();
    await mkdir(dir, { recursive: true });
    await writeTextFile(`${dir}/active-vault`, vaultPath);
  } catch (e) {
    console.warn("[inkwell] could not write active-vault file:", e);
  }
}

// ─── First-run welcome content ────────────────────────────────────────────────

const WELCOME_CONTENT = `# Welcome to inkwell ✒️

Your notes live here as plain Markdown files — no cloud sync, no lock-in, no noise.

---

## What you can do

**Write** in a distraction-free editor that gets out of your way.

**Organize** your notes into folders. Drag and drop to restructure anytime.

**View your way** — switch between Edit, Split, and Preview modes from the top bar.

**Attach files** — drop PDFs, images, and documents inline using the paperclip button. They preview right inside the note.

---

## Markdown basics

- **Bold**, _italic_, ~~strikethrough~~, \`inline code\`
- # Headings up to ### H3
- > Blockquotes for things worth remembering
- ==Highlighted== text for the things that really matter

Tables render with subtle row striping:

| Feature     | Status |
|-------------|--------|
| Editor      | ✅     |
| Board view  | ✅     |
| Attachments | ✅     |
| Themes      | ✅     |

---

## Keyboard shortcuts

- **⌘K** — search across all notes
- **⌘⇧B** — toggle the sidebar
- **⌘F** — search inside the current note

Open **Settings** (bottom of the sidebar) to choose a theme, adjust the editor font, or switch vaults.

---

*Everything you write is saved automatically to your vault folder as \`.md\` files. Open them in any text editor, back them up however you like — they're yours.*
`;
import type { VaultData } from "../lib/vault";
// VaultData is used by openVault — note it no longer includes 'version'
import {
  isDarkTheme,
  loadCustomThemes,
  persistCustomThemes,
  type CustomTheme,
} from "../lib/themes";
import { deriveThemeVars, applyCustomThemeVars, clearCustomThemeVars } from "../lib/themeUtils";
import { t as tr } from "../i18n";

export const TOOLBAR_POSITIONS = ["bottom", "top", "left", "right"] as const;
export type ToolbarPosition = (typeof TOOLBAR_POSITIONS)[number];

export interface NamePromptConfig {
  title: string;
  description?: string;
  placeholder?: string;
  defaultValue?: string;
  confirmLabel?: string;
  /** When provided, the dialog shows a "destination" picker. The selected
   *  option's `id` (a folder id, or `null` for the library root) is passed to
   *  `onConfirm` as the second argument. */
  destinations?: { id: string | null; label: string }[];
  initialDestinationId?: string | null;
  onConfirm: (name: string, destinationId?: string | null) => void;
}

export interface Abbreviation {
  key: string;
  value: string;
}

// ─── Editor mode (Normal / Markdown) ───────────────────────────────────────────
// The global default and per-note overrides are pure UI preferences (not note
// content), so they live in localStorage rather than the vault's note metadata.

function loadNoteEditorModes(): Record<string, EditorMode> {
  try {
    return JSON.parse(localStorage.getItem("inkwell-note-editor-modes") ?? "{}");
  } catch {
    return {};
  }
}

// The mode a note was in before it entered read-only view, so leaving view restores it.
const modeBeforeView = new Map<string, EditorMode>();

/** What goes to localStorage: view mode is session-only, so a note never reopens read-only. */
function persistableModes(modes: Record<string, EditorMode>): Record<string, EditorMode> {
  const out: Record<string, EditorMode> = {};
  for (const [id, mode] of Object.entries(modes)) {
    if (mode !== "view") out[id] = mode;
    else {
      const before = modeBeforeView.get(id);
      if (before) out[id] = before;
    }
  }
  return out;
}

export interface ConfirmConfig {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
}

export interface AppState extends NoteWorkspaceState {
  vaultPath: string | null;
  folders: Folder[];
  notes: Note[];
  tasks: Task[];
  activeView: ActiveView;
  selectedNoteIds: string[];
  lastSelectedNoteId: string | null;
  selectedFolderId: string | null;
  /** Notes currently open as tabs, in tab order — separate from selectedNoteIds,
   *  which tracks the (possibly multi-note) list selection for bulk actions. */
  openTabs: string[];
  closeTab: (id: string) => void;
  /** Global default editor mode applied to notes with no per-note override. */
  defaultEditorMode: EditorMode;
  setDefaultEditorMode: (mode: EditorMode) => void;
  /** Per-note overrides, keyed by note id — independent of later global default changes. */
  noteEditorModes: Record<string, EditorMode>;
  setNoteEditorMode: (noteId: string, mode: EditorMode, paneId?: NotePaneId) => void;
  /** Flips a note between read-only view and whichever editing mode it was in. */
  toggleNoteViewMode: (noteId: string, paneId?: NotePaneId) => void;
  /** Resolves a note's effective mode: its override, else the global default. */
  getEditorMode: (noteId: string, paneId?: NotePaneId) => EditorMode;
  /** Split ratio (0–1, source pane share) for Markdown mode, remembered globally. */
  markdownSplitRatio: number;
  setMarkdownSplitRatio: (ratio: number) => void;
  /**
   * Drives the chart-builder dialog: "insert" (from the "/chart" slash command)
   * inserts a fresh ```chart block at a doc position; "edit" (from an existing
   * block's "Edit with chart builder" action) replaces that block's range with
   * the edited data. Null when the dialog is closed.
   */
  chartInsertRequest:
    | ((
        | { mode: "insert"; pos: number }
        | { mode: "edit"; from: number; to: number; spec: string }
      ) &
        EditorTarget)
    | null;
  openChartInsertDialog: (pos: number) => void;
  openChartEditDialog: (from: number, to: number, spec: string) => void;
  closeChartInsertDialog: () => void;
  /** Drives the board/task picker ("/board", "/task", toolbar): where to insert in the editor. */
  boardRefRequest: ({ pos: number; kind: "board" | "task" } & EditorTarget) | null;
  openBoardRefDialog: (pos: number, kind?: "board" | "task") => void;
  closeBoardRefDialog: () => void;
  theme: "dark" | "light";
  themeName: string;
  customThemes: CustomTheme[];
  setTheme: (name: string) => void;
  saveCustomTheme: (theme: CustomTheme) => void;
  deleteCustomTheme: (id: string) => void;
  editorFontSize: string;
  editorFontFamily: string;
  editorLineHeight: string;
  /** Max width of the note column in px, or "none" for full width. */
  editorWidth: string;
  setEditorSettings: (
    settings: Partial<{
      editorFontSize: string;
      editorFontFamily: string;
      editorLineHeight: string;
      editorWidth: string;
    }>,
  ) => void;
  /** The floating formatting toolbar in the editor. */
  toolbarVisible: boolean;
  setToolbarVisible: (visible: boolean) => void;
  toolbarPosition: ToolbarPosition;
  setToolbarPosition: (position: ToolbarPosition) => void;
  sidebarGlass: boolean;
  setSidebarGlass: (enabled: boolean) => void;
  bodyGlass: boolean;
  setBodyGlass: (enabled: boolean) => void;
  glassOpacity: number;
  setGlassOpacity: (percent: number) => void;
  shortcuts: Record<string, string>;
  setShortcut: (id: string, combo: string) => void;
  resetShortcuts: () => void;
  /** True while the Settings > Shortcuts recorder is capturing a new key combo — every
   * other window-level shortcut handler checks this first so it doesn't also fire on
   * the keystroke being recorded. Transient UI state, not persisted. */
  recordingShortcut: boolean;
  canvasEnabled: boolean;
  setCanvasEnabled: (enabled: boolean) => void;
  brainstormEnabled: boolean;
  setBrainstormEnabled: (enabled: boolean) => void;
  calendarEnabled: boolean;
  setCalendarEnabled: (enabled: boolean) => void;
  /** The little guide creature in the corner. On unless the user turned it off. */
  companionEnabled: boolean;
  setCompanionEnabled: (enabled: boolean) => void;
  /** Two-way sync with the macOS Calendar app (macOS desktop only). */
  macCalendar: MacCalendarConfig;
  macCalendarAccess: MacAccess;
  macCalendars: MacCalendarInfo[];
  macCalendarSyncing: boolean;
  macCalendarError: string | null;
  macCalendarLastSync: number | null;
  macCalendarSummary: string | null;
  setMacCalendarEnabled: (enabled: boolean) => Promise<void>;
  setMacCalendarHidden: (ids: string[]) => void;
  refreshMacCalendars: () => Promise<void>;
  syncMacCalendar: () => Promise<void>;
  // Canvas data is stored globally (independent of whichever vault is open) by
  // default. If set, canvas data instead reads/writes to this specific vault's
  // .inkwell/canvas.json regardless of the open vault.
  canvasLinkedVaultPath: string | null;
  setCanvasLinkedVaultPath: (path: string | null) => void;
  vimModeEnabled: boolean;
  setVimModeEnabled: (enabled: boolean) => void;
  abbreviationTrigger: string;
  abbreviations: Abbreviation[];
  setAbbreviationTrigger: (trigger: string) => void;
  setAbbreviations: (abbrevs: Abbreviation[]) => void;
  searchOpen: boolean;
  searchQuery: string;
  /** Which tab the search overlay (⌘K) / command palette (⌘⇧P) opens on. */
  searchMode: "notes" | "commands" | "tags";
  setSearchMode: (mode: "notes" | "commands" | "tags") => void;
  activeTaskId: string | null;
  saveStatus: "saved" | "saving" | "idle";
  /** Set when a disk write failed; cleared by the next successful save. */
  saveError: string | null;
  setSaveError: (message: string | null) => void;
  prompt: NamePromptConfig | null;
  confirm: ConfirmConfig | null;
  updateInfo: Update | null;
  /** idle → downloading (with updateProgress) → installing → restarting; or error. */
  updateInstallState: "idle" | "downloading" | "installing" | "restarting" | "error";
  /** Bytes received so far; `total` is null until the server says how big the download is. */
  updateProgress: { downloaded: number; total: number | null };
  /** Plays the whole update flow with fake data so the sidebar card can be previewed. */
  simulateUpdate: () => void;
  /** Running as the unzipped portable build (Windows): updates are a manual download, not an in-app install. */
  isPortable: boolean;
  checkForUpdates: () => Promise<void>;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  installUpdate: () => Promise<void>;
  dismissUpdateNotice: () => void;

  openVault: (path: string, data: VaultData | null) => void;
  closeVault: () => void;
  openPrompt: (config: NamePromptConfig) => void;
  closePrompt: () => void;
  openConfirm: (config: ConfirmConfig) => void;
  closeConfirm: () => void;
  selectNote: (
    id: string,
    options?: { additive?: boolean; range?: boolean; orderedIds?: string[] },
  ) => void;
  clearNoteSelection: () => void;
  clearFolderSelection: () => void;
  selectFolder: (id: string) => void;
  toggleFolder: (id: string) => void;
  toggleTheme: () => void;
  setSearchOpen: (open: boolean) => void;
  setSearchQuery: (q: string) => void;
  pinNote: (id: string) => void;
  createNote: (folderId: string | null, parentId?: string | null, content?: string) => void;
  templatePickerOpen: boolean;
  setTemplatePickerOpen: (open: boolean) => void;
  /** Copies a note into the Templates folder, leaving the selection as it is. */
  saveAsTemplate: (noteId: string) => void;
  /** Nests `noteId` under `parentId` (or back to top level with null). Descendants follow. */
  setNoteParent: (noteId: string, parentId: string | null) => void;
  renameNote: (id: string, title: string) => void;
  renameFolder: (id: string, newName: string) => void;
  createFolder: (name: string, parentId?: string | null) => void;
  deleteNote: (id: string) => void;
  deleteNotes: (ids: string[]) => void;
  deleteFolder: (id: string) => void;
  moveNote: (noteId: string, targetFolderId: string | null) => void;
  moveNotes: (noteIds: string[], targetFolderId: string | null) => void;
  reorderNote: (
    noteId: string,
    targetFolderId: string | null,
    insertBeforeNoteId: string | null,
  ) => void;
  moveFolder: (
    folderId: string,
    targetParentId: string | null,
    insertBeforeFolderId: string | null,
  ) => void;
  updateNote: (id: string, content: string) => void;
  applyRemoteNoteUpdate: (id: string, content: string) => void;
  openExternalNote: () => Promise<void>;
  setActiveTask: (id: string | null) => void;
  sidebarOpen: boolean;
  toggleSidebar: () => void;
  /** Distraction-free: only the open note's editor is shown. Not persisted. */
  focusMode: boolean;
  toggleFocusMode: () => void;
  /** 'list' shows the NoteList column; 'tabs' hides it in favor of a
   *  VSCode/Obsidian-style tab strip at the top of the editor pane. */
  noteSidebarMode: "list" | "tabs";
  setNoteSidebarMode: (mode: "list" | "tabs") => void;
  setActiveView: (view: ActiveView) => void;
  setSaveStatus: (status: "saved" | "saving" | "idle") => void;
  toggleSubtask: (taskId: string, subtaskId: string) => void;
  addSubtask: (taskId: string, title: string) => void;
  addNoteLink: (noteId: string, item: LinkedItem) => void;
  removeNoteLink: (noteId: string, itemId: string) => void;
  addAttachment: (noteId: string, attachment: Attachment) => void;
  removeAttachment: (noteId: string, attachmentId: string) => void;

  // ─── Brainstorm (personal outliner, local-only) ─────────────────────────────
  brainstorms: Brainstorm[];
  activeBrainstormId: string | null;
  setActiveBrainstormId: (id: string | null) => void;
  createBrainstorm: (title?: string) => string;
  renameBrainstorm: (id: string, title: string) => void;
  deleteBrainstorm: (id: string) => void;
  /** `relations` is left untouched when omitted. */
  setBrainstormRoot: (id: string, root: BrainstormNode[], relations?: BrainstormRelation[]) => void;
  /** Adds imported brainstorms and opens the first one. */
  addBrainstorms: (items: Brainstorm[]) => void;
  brainstormRefRequest: ({ pos: number } & EditorTarget) | null;
  // ─── Calendar (personal weekly planner, local-only) ─────────────────────────
  calendarEvents: CalendarEvent[];
  /** Set by search to make the Calendar jump to an event and open its sheet. */
  calendarFocusId: string | null;
  openCalendarEvent: (id: string) => void;
  clearCalendarFocus: () => void;
  addCalendarEvent: (event: Omit<CalendarEvent, "id" | "done"> & { done?: boolean }) => string;
  updateCalendarEvent: (id: string, patch: Partial<Omit<CalendarEvent, "id">>) => void;
  deleteCalendarEvent: (id: string) => void;
  openBrainstormRefDialog: (pos: number) => void;
  closeBrainstormRefDialog: () => void;

  // ─── Board system ───────────────────────────────────────────────────────────
  boards: Board[];
  boardColumns: BoardColumn[];
  boardTasks: BoardTask[];
  activeBoardId: string | null;
  activeBoardTaskId: string | null;

  /** Per-folder icon / tag-grouping, keyed by folder id (persisted in .inkwell/folders.json). */
  folderMeta: Record<string, FolderMeta>;
  setFolderIcon: (folderId: string, icon: string | null) => void;
  toggleFolderGroupByTags: (folderId: string) => void;
  /** User-created tags (name + colour), persisted in .inkwell/folders.json. */
  tagDefs: TagDef[];
  createTag: (name: string, color: string) => void;
  updateTag: (oldName: string, name: string, color: string) => void;
  deleteTag: (name: string) => void;
  /** Add (on) or remove (off) a tag on each of the given folders. */
  setFoldersTag: (folderIds: string[], tag: string, on: boolean) => void;
  /** Add (on) or remove (off) a tag on each of the given notes (stored in their frontmatter). */
  setNotesTag: (noteIds: string[], tag: string, on: boolean) => void;
  /** Folder briefly highlighted (and scrolled to) after being opened from a tag result. */
  revealedFolderId: string | null;
  revealFolder: (id: string) => void;
  /** Folders ticked with ⌘/Ctrl-click, the target of tag assignment. */
  selectedFolderIds: string[];
  toggleFolderSelected: (id: string) => void;
  clearSelectedFolders: () => void;

  createBoard: (name: string) => void;
  deleteBoard: (id: string) => void;
  setBoardBackground: (boardId: string, background: BoardBackground | null) => void;
  setActiveBoardId: (id: string | null) => void;
  setActiveBoardTaskId: (id: string | null) => void;
  addBoardColumn: (boardId: string, name: string) => void;
  renameBoardColumn: (columnId: string, name: string) => void;
  deleteBoardColumn: (columnId: string) => void;
  reorderBoardColumns: (boardId: string, columnIds: string[]) => void;
  createBoardTask: (columnId: string, title: string, priority?: BoardTask["priority"]) => void;
  updateBoardTask: (taskId: string, updates: Partial<Omit<BoardTask, "id" | "boardId">>) => void;
  deleteBoardTask: (taskId: string) => void;
  moveBoardTask: (taskId: string, toColumnId: string, beforeTaskId?: string | null) => void;
  addBoardTaskSubtask: (taskId: string, title: string) => void;
  toggleBoardTaskSubtask: (taskId: string, subtaskId: string) => void;
  deleteBoardTaskSubtask: (taskId: string, subtaskId: string) => void;
  addBoardTaskComment: (taskId: string, content: string) => void;

  // ─── Team sync ──────────────────────────────────────────────────────────────
  /** Non-null once the active vault is linked to a cloud vault (see .inkwell/team.json). */
  sharedVault: SharedVaultInfo | null;
  setSharedVault: (shared: SharedVaultInfo | null) => void;
  /** Other people currently in this shared vault (Realtime Presence). */
  peers: Peer[];
  setPeers: (peers: Peer[]) => void;
  /** Rows applied during a catch-up in progress (e.g. first download after joining). */
  syncProgress: number | null;
  setSyncProgress: (rows: number | null) => void;
  /** One-off message about the shared vault (e.g. access revoked). */
  collabNotice: string | null;
  setCollabNotice: (notice: string | null) => void;
  /** Applied when a remote peer's board/column/task change arrives via vaultSession — a plain
   * set(), same shape as openVault, so it flows through the existing debounced-save path. */
  applyRemoteBoardsUpdate: (
    boards: Board[],
    boardColumns: BoardColumn[],
    boardTasks: BoardTask[],
  ) => void;
  /** Cloud sync status for the active shared vault — distinct from saveStatus
   * (which tracks the local-disk write on every keystroke). Idle when unshared. */
  syncStatus: SyncStatus;
  setSyncStatus: (status: SyncStatus) => void;

  // ─── Git sync ───────────────────────────────────────────────────────────────
  // Opt-in, per-vault, whole-vault sync over the system `git` binary — no token
  // or credential is stored by inkwell for this feature (auth is whatever the
  // user's system git/SSH already does). See git-sync-feature-design.md.
  gitSyncEnabled: boolean;
  gitAutoCommit: boolean;
  gitSyncStatus: "idle" | "syncing" | "dirty" | "conflict" | "error";
  lastSyncedAt: Date | null;
  gitSyncError: string | null;
  /** Set when a file-watcher refresh sees the currently-open note changed on
   * disk while it may have unsaved local edits — surfaced as a banner rather
   * than silently picking a winner. */
  conflictNoteId: string | null;
  conflictDiskContent: string | null;
  setGitSyncEnabled: (enabled: boolean, remoteUrl?: string) => Promise<void>;
  /** Add/update the `origin` remote on an already-initialized repo — the only
   * way to fix a repo that ended up without one (or with the wrong one). */
  updateGitRemote: (remoteUrl: string) => Promise<void>;
  setGitAutoCommit: (enabled: boolean) => void;
  syncNow: () => Promise<void>;
  /** Re-reads the vault from disk and folds in external changes (git pull,
   * iCloud/Dropbox/Syncthing, a manual edit) without resetting selection or
   * the open editor — see vaultWatcher.ts, which calls this on fs change events. */
  refreshVaultFromDisk: (opts?: RefreshOptions) => Promise<void>;
  resolveConflictKeepMine: () => void;
  resolveConflictReloadFromDisk: () => void;
  /** Commits (never pushes) if gitAutoCommit is on and the tree is dirty —
   * called from a debounced subscribe in AppShell.tsx after edits settle. */
  autoCommitIfDue: () => Promise<void>;
}

function updateFolderNotes(
  folders: Folder[],
  noteId: string,
  updater: (n: Note) => Note,
): Folder[] {
  return folders.map((f) => ({
    ...f,
    notes: f.notes.map((n) => (n.id === noteId ? updater(n) : n)),
    children: updateFolderNotes(f.children, noteId, updater),
  }));
}

function findFolderById(folders: Folder[], id: string): Folder | null {
  for (const f of folders) {
    if (f.id === id) return f;
    const found = findFolderById(f.children, id);
    if (found) return found;
  }
  return null;
}

function remapFolderMeta(
  meta: Record<string, FolderMeta>,
  oldId: string,
  newId: string,
): Record<string, FolderMeta> {
  const out: Record<string, FolderMeta> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (k === oldId) out[newId] = v;
    else if (k.startsWith(`${oldId}/`)) out[newId + k.slice(oldId.length)] = v;
    else out[k] = v;
  }
  return out;
}

function dropFolderMeta(meta: Record<string, FolderMeta>, id: string): Record<string, FolderMeta> {
  const out: Record<string, FolderMeta> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (k !== id && !k.startsWith(`${id}/`)) out[k] = v;
  }
  return out;
}

function isMetaEmpty(e: FolderMeta): boolean {
  return !e.icon && !e.groupByTags && !e.tags?.length;
}

let revealTimer: ReturnType<typeof setTimeout> | null = null;

function persistFolderMeta(
  vaultPath: string | null,
  meta: Record<string, FolderMeta>,
  tags: TagDef[] = useAppStore.getState().tagDefs,
) {
  if (vaultPath) writeFoldersFile(vaultPath, meta, tags);
}

function renameFolderInTree(
  folders: Folder[],
  id: string,
  newName: string,
  newId: string,
  newPath: string,
): Folder[] {
  return folders.map((f) => {
    if (f.id === id) return { ...f, id: newId, name: newName, path: newPath };
    return { ...f, children: renameFolderInTree(f.children, id, newName, newId, newPath) };
  });
}

function toggleFolderById(folders: Folder[], id: string): Folder[] {
  return folders.map((f) => {
    if (f.id === id) return { ...f, expanded: !f.expanded };
    return { ...f, children: toggleFolderById(f.children, id) };
  });
}

function insertFolderIntoTree(
  folders: Folder[],
  parentId: string | null,
  newFolder: Folder,
): Folder[] {
  if (parentId === null) return [...folders, newFolder];
  return folders.map((f) => {
    if (f.id === parentId) {
      return { ...f, expanded: true, children: [...f.children, newFolder] };
    }
    return {
      ...f,
      children: insertFolderIntoTree(f.children, parentId, newFolder),
    };
  });
}

function addNoteToFolderTree(folders: Folder[], folderId: string, note: Note): Folder[] {
  return folders.map((f) => {
    if (f.id === folderId) {
      return {
        ...f,
        notes: [note, ...f.notes.filter((n) => n.id !== note.id)],
      };
    }
    return { ...f, children: addNoteToFolderTree(f.children, folderId, note) };
  });
}

function removeNoteFromFolderTree(folders: Folder[], noteId: string): Folder[] {
  return folders.map((f) => ({
    ...f,
    notes: f.notes.filter((n) => n.id !== noteId),
    children: removeNoteFromFolderTree(f.children, noteId),
  }));
}

function insertNoteIntoFolderAt(
  folders: Folder[],
  folderId: string,
  note: Note,
  insertBeforeId: string | null,
): Folder[] {
  return folders.map((f) => {
    if (f.id === folderId) {
      const rest = f.notes.filter((n) => n.id !== note.id);
      if (insertBeforeId === null) return { ...f, notes: [...rest, note] };
      const idx = rest.findIndex((n) => n.id === insertBeforeId);
      return {
        ...f,
        notes: idx === -1 ? [...rest, note] : [...rest.slice(0, idx), note, ...rest.slice(idx)],
      };
    }
    return {
      ...f,
      children: insertNoteIntoFolderAt(f.children, folderId, note, insertBeforeId),
    };
  });
}

function insertFolderAt(
  folders: Folder[],
  parentId: string | null,
  folder: Folder,
  insertBeforeId: string | null,
): Folder[] {
  if (parentId === null) {
    const rest = folders.filter((f) => f.id !== folder.id);
    if (insertBeforeId === null) return [...rest, folder];
    const idx = rest.findIndex((f) => f.id === insertBeforeId);
    return idx === -1 ? [...rest, folder] : [...rest.slice(0, idx), folder, ...rest.slice(idx)];
  }
  return folders.map((f) => {
    if (f.id === parentId) {
      const rest = f.children.filter((c) => c.id !== folder.id);
      if (insertBeforeId === null) return { ...f, children: [...rest, folder], expanded: true };
      const idx = rest.findIndex((c) => c.id === insertBeforeId);
      return {
        ...f,
        expanded: true,
        children:
          idx === -1 ? [...rest, folder] : [...rest.slice(0, idx), folder, ...rest.slice(idx)],
      };
    }
    return {
      ...f,
      children: insertFolderAt(f.children, parentId, folder, insertBeforeId),
    };
  });
}

/**
 * Returns the absolute disk path for a folder.
 * Folder IDs are now vault-relative paths (e.g. "Projects/Research"),
 * so we just join vaultPath + folderId.
 */
function buildFolderPath(vaultPath: string | null, folderId: string): string {
  if (!vaultPath) return folderId;
  return `${vaultPath}/${folderId}`;
}

function removeFolderFromTree(folders: Folder[], folderId: string): Folder[] {
  return folders
    .filter((f) => f.id !== folderId)
    .map((f) => ({
      ...f,
      children: removeFolderFromTree(f.children, folderId),
    }));
}

/**
 * Rewrites a moved folder subtree so every descendant folder's id/path/parentId
 * and every contained note's `folder`/`path` reflect the new location.
 * Folder ids are vault-relative paths, so relocating is a prefix swap
 * (`oldId` → `newId`) applied through the whole subtree.
 */
function rekeySubtree(
  folder: Folder,
  oldId: string,
  newId: string,
  newParentId: string | null,
  vaultPath: string | null,
): Folder {
  const swapId = (id: string): string =>
    id === oldId ? newId : id.startsWith(`${oldId}/`) ? newId + id.slice(oldId.length) : id;

  const walk = (f: Folder, parentId: string | null): Folder => {
    const id = swapId(f.id);
    const path = vaultPath ? `${vaultPath}/${id}` : id;
    return {
      ...f,
      id,
      path,
      parentId,
      notes: f.notes.map((n) => {
        const fileName = n.path.split("/").pop() ?? "";
        return { ...n, folder: id, path: `${path}/${fileName}` };
      }),
      children: f.children.map((c) => walk(c, id)),
    };
  };

  return walk(folder, newParentId);
}

function collectNoteIdsFromFolder(folder: Folder): string[] {
  const ids = folder.notes.map((n) => n.id);
  for (const child of folder.children) {
    ids.push(...collectNoteIdsFromFolder(child));
  }
  return ids;
}

function removeNotesFromFolderTree(folders: Folder[], noteIds: Set<string>): Folder[] {
  return folders.map((f) => ({
    ...f,
    notes: f.notes.filter((n) => !noteIds.has(n.id)),
    children: removeNotesFromFolderTree(f.children, noteIds),
  }));
}

function findFolderPath(folders: Folder[], id: string, path: string[] = []): string[] | null {
  for (const f of folders) {
    if (f.id === id) return [...path, f.id];
    const found = findFolderPath(f.children, id, [...path, f.id]);
    if (found) return found;
  }
  return null;
}

function isFolderInsideDeleted(
  folders: Folder[],
  deletedId: string,
  folderId: string | null,
): boolean {
  if (!folderId) return false;
  if (folderId === deletedId) return true;
  const path = findFolderPath(folders, folderId);
  return path?.includes(deletedId) ?? false;
}

// Brainstorms are personal: written to .inkwell/brainstorms.json only, never
// pushed to a vault session. Debounced because every keystroke edits a node.
let brainstormSaveTimer: ReturnType<typeof setTimeout> | null = null;
function reportDeleteFailure(e: unknown) {
  console.error("[inkwell] delete failed:", e);
  useAppStore
    .getState()
    .setSaveError("Couldn't move the item to trash — it was not deleted from disk.");
}

function saveBrainstorms(immediate = false) {
  if (brainstormSaveTimer) clearTimeout(brainstormSaveTimer);
  const run = () => {
    brainstormSaveTimer = null;
    const { vaultPath, brainstorms } = useAppStore.getState();
    if (!vaultPath) return;
    writeBrainstormsFile(vaultPath, { version: 1, brainstorms }).catch(console.error);
  };
  if (immediate) run();
  else brainstormSaveTimer = setTimeout(run, 400);
}

// Past this size a note is written on a trailing debounce while typing: every
// keystroke would otherwise serialize and ship the whole file over IPC. Smaller
// notes keep the immediate write. Pending writes are flushed when the vault
// changes and when the window is hidden or closing.
const LARGE_NOTE_CHARS = 100_000;
const LARGE_NOTE_WRITE_DELAY_MS = 500;
const pendingNoteWrites = new Map<string, ReturnType<typeof setTimeout>>();

type StoreSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
// Rewrites each note's tags through `next`, updating both the flat list and the folder
// tree, and saving only the notes whose tags actually changed.
function applyNoteTags(set: StoreSet, get: () => AppState, next: (n: Note) => string[]) {
  const changed = new Map<string, Note>();
  for (const n of get().notes) {
    const tags = next(n);
    if (tags.length !== n.tags.length || tags.some((t, i) => t !== n.tags[i]))
      changed.set(n.id, { ...n, tags });
  }
  if (!changed.size) return;
  set((s) => {
    let folders = s.folders;
    for (const [id, n] of changed) folders = updateFolderNotes(folders, id, () => n);
    return { notes: s.notes.map((n) => changed.get(n.id) ?? n), folders };
  });
  for (const n of changed.values()) persistNote(n);
}

function persistNote(n: Note) {
  (n.external ? saveNote(n.path, n.content) : writeNoteFile(n)).catch(console.error);
}

// A note the app named (`untitled-<ts>.md`) takes its filename from its `# `
// heading once typing pauses, unless the user renamed it themselves (see
// autoNamedPath). Debounced so the file isn't renamed on every keystroke.
const AUTO_RENAME_DELAY_MS = 1200;
const pendingAutoRenames = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleAutoRename(id: string) {
  const pending = pendingAutoRenames.get(id);
  if (pending) clearTimeout(pending);
  pendingAutoRenames.set(
    id,
    setTimeout(() => {
      pendingAutoRenames.delete(id);
      const note = useAppStore.getState().notes.find((n) => n.id === id);
      if (!note || note.external) return;
      const newPath = autoNamedPath(note.path, note.title);
      if (!newPath) return;
      const oldPath = note.path;
      // Same order as renameNote: point the store at the new path first so any
      // write that follows lands there, then move the file.
      const setPath = (path: string) =>
        useAppStore.setState((s) => ({
          notes: s.notes.map((n) => (n.id === id ? { ...n, path } : n)),
          folders: updateFolderNotes(s.folders, id, (n) => ({ ...n, path })),
        }));
      setPath(newPath);
      renameItem(oldPath, newPath).catch((e) => {
        console.error(e);
        setPath(oldPath);
      });
    }, AUTO_RENAME_DELAY_MS),
  );
}

function scheduleNoteWrite(note: Note) {
  const pending = pendingNoteWrites.get(note.id);
  if (pending) clearTimeout(pending);
  if (note.content.length < LARGE_NOTE_CHARS) {
    pendingNoteWrites.delete(note.id);
    persistNote(note);
    return;
  }
  pendingNoteWrites.set(
    note.id,
    setTimeout(() => {
      pendingNoteWrites.delete(note.id);
      const latest = useAppStore.getState().notes.find((n) => n.id === note.id);
      if (latest) persistNote(latest);
    }, LARGE_NOTE_WRITE_DELAY_MS),
  );
}

export function flushNoteWrites() {
  for (const [id, timer] of pendingNoteWrites) {
    clearTimeout(timer);
    const latest = useAppStore.getState().notes.find((n) => n.id === id);
    if (latest) persistNote(latest);
  }
  pendingNoteWrites.clear();
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", flushNoteWrites);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushNoteWrites();
  });
}

// Calendar is app-wide (not tied to a vault): one file in the app data dir,
// loaded once and debounced like brainstorms. Saves wait for that first load so
// an early edit can never overwrite the file with an empty list.
let calendarSaveTimer: ReturnType<typeof setTimeout> | null = null;
let calendarLoad: Promise<void> | null = null;
function loadCalendarOnce(legacyVaultPath: string) {
  calendarLoad ??= readCalendarFile(legacyVaultPath)
    .then((data) => {
      // Keep anything added before the file finished loading.
      const early = useAppStore.getState().calendarEvents;
      const loaded = data?.events ?? [];
      const seen = new Set(loaded.map((e) => e.id));
      useAppStore.setState({
        calendarEvents: [...loaded, ...early.filter((e) => !seen.has(e.id))],
      });
    })
    .catch(console.error);
  return calendarLoad;
}
// The Claude MCP server edits calendar.json directly; fold those edits in. A
// pending local save wins (it already includes everything in memory).
let calendarWatching = false;
function watchCalendarOnce() {
  if (calendarWatching) return;
  calendarWatching = true;
  watchCalendarFile(() => {
    if (calendarSaveTimer) return;
    readCalendarFile()
      .then((data) => {
        if (data?.events && !calendarSaveTimer)
          useAppStore.setState({ calendarEvents: data.events });
      })
      .catch(console.error);
  });
}
function saveCalendar(immediate = false) {
  if (calendarSaveTimer) clearTimeout(calendarSaveTimer);
  const run = () => {
    calendarSaveTimer = null;
    const write = () =>
      writeCalendarFile({ version: 1, events: useAppStore.getState().calendarEvents });
    (calendarLoad ? calendarLoad.then(write) : write()).catch(console.error);
  };
  if (immediate) run();
  else calendarSaveTimer = setTimeout(run, 400);
}

// Sync with the macOS Calendar app. Config lives in localStorage like the other
// feature toggles; the events themselves (with their link to Calendar) live in
// calendar.json. One sync runs at a time; a request that arrives mid-sync re-runs after.
const MAC_CALENDAR_KEY = "inkwell-mac-calendar";
function loadMacCalendarConfig(): MacCalendarConfig {
  const off: MacCalendarConfig = { enabled: false, hiddenIds: [], inkwellId: null };
  try {
    const raw = JSON.parse(localStorage.getItem(MAC_CALENDAR_KEY) ?? "null");
    return raw && macCalendarSupported ? { ...off, ...raw, hiddenIds: raw.hiddenIds ?? [] } : off;
  } catch {
    return off;
  }
}
function saveMacCalendarConfig(cfg: MacCalendarConfig) {
  localStorage.setItem(MAC_CALENDAR_KEY, JSON.stringify(cfg));
}
// A sync that never answers (Calendar not responding) must not block every later one.
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<never>((_, rej) =>
      setTimeout(() => rej(new Error("Calendar didn't respond — try Sync again.")), ms),
    ),
  ]);
}
let macSyncRunning = false;
let macSyncAgain = false;
let macSyncTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleMacSync(delay = 1500) {
  if (!useAppStore.getState().macCalendar.enabled) return;
  if (macSyncTimer) clearTimeout(macSyncTimer);
  macSyncTimer = setTimeout(() => {
    macSyncTimer = null;
    useAppStore.getState().syncMacCalendar();
  }, delay);
}
let macAutoSyncStarted = false;
function startMacAutoSync() {
  if (macAutoSyncStarted || !macCalendarSupported) return;
  macAutoSyncStarted = true;
  macStatus()
    .then((macCalendarAccess) => useAppStore.setState({ macCalendarAccess }))
    .catch(console.error);
  scheduleMacSync(0);
  setInterval(() => scheduleMacSync(0), 5 * 60_000);
  window.addEventListener("focus", () => scheduleMacSync(500));
}

// Write boards immediately after any board mutation.
// localStorage write is synchronous (survives Tauri WebView reloads and app restarts).
// Disk write is async but also completes quickly for normal close/reopen.
function flushBoards(
  vaultPath: string | null,
  boards: Board[],
  boardColumns: BoardColumn[],
  boardTasks: BoardTask[],
) {
  if (!vaultPath) return;
  const data = { version: 1, boards, boardColumns, boardTasks };
  // 1. Synchronous localStorage backup (survives hot-reload and Cmd+R)
  try {
    localStorage.setItem(`inkwell-boards:${vaultPath}`, JSON.stringify(data));
  } catch {
    /* quota exceeded */
  }
  // 2. Async disk write (portable across machines)
  writeBoardsFile(vaultPath, data).catch(console.error);
  // 3. Push to the shared doc if this vault is synced — a no-op for unshared
  // vaults (no session) and for updates that originated
  // remotely (state already matches the doc, so the diff-patch finds nothing
  // to change and no outbound update is generated).
  getVaultSession(vaultPath)?.pushBoards({ boards, boardColumns, boardTasks });
}

// ── Activity log (Settings → Activity) ───────────────────────────────────────

function logNote(action: ActivityAction, note: { id: string; title: string }) {
  recordActivity(useAppStore.getState().vaultPath, {
    kind: "note",
    action,
    id: note.id,
    title: note.title,
  });
}

function logTask(action: ActivityAction, task: { id: string; title: string }) {
  recordActivity(useAppStore.getState().vaultPath, {
    kind: "task",
    action,
    id: task.id,
    title: task.title,
  });
}

/** A green column means done, as on a new board. */
function logTaskMove(before: BoardTask, toColumnId: string, title: string) {
  if (before.columnId === toColumnId) return;
  const { boardColumns, vaultPath } = useAppStore.getState();
  const isDone = (id: string) => boardColumns.find((c) => c.id === id)?.color === "green";
  if (!isDone(toColumnId)) {
    forgetCompletion(vaultPath, before.id);
    logTask("moved", { id: before.id, title });
  } else if (!isDone(before.columnId)) {
    logTask("completed", { id: before.id, title });
  }
}

export const useAppStore = create<AppState>((set, get) => ({
  ...noteWorkspaceSlice(set, get),
  vaultPath: null,
  folders: [],
  notes: [],
  tasks: [],
  activeView: "notes",
  selectedNoteIds: [],
  lastSelectedNoteId: null,
  selectedFolderId: null,
  openTabs: [],
  defaultEditorMode:
    (localStorage.getItem("inkwell-default-editor-mode") as EditorMode | null) ?? "normal",
  noteEditorModes: loadNoteEditorModes(),
  markdownSplitRatio: Number(localStorage.getItem("inkwell-markdown-split-ratio")) || 0.5,
  chartInsertRequest: null,
  templatePickerOpen: false,
  boardRefRequest: null,
  theme: "dark",
  themeName: "midnight",
  customThemes: loadCustomThemes(),
  editorFontSize: localStorage.getItem("inkwell-editor-fontSize") ?? "15px",
  editorFontFamily: savedAppFont(),
  editorLineHeight: localStorage.getItem("inkwell-editor-lineHeight") ?? "1.7",
  editorWidth: localStorage.getItem("inkwell-editor-width") ?? "740px",
  toolbarVisible: localStorage.getItem("inkwell-toolbar-visible") !== "false",
  toolbarPosition: (TOOLBAR_POSITIONS as readonly string[]).includes(
    localStorage.getItem("inkwell-toolbar-position") ?? "",
  )
    ? (localStorage.getItem("inkwell-toolbar-position") as ToolbarPosition)
    : "bottom",
  sidebarGlass: localStorage.getItem("inkwell-sidebar-glass") === "true",
  bodyGlass: localStorage.getItem("inkwell-body-glass") === "true",
  glassOpacity: Number(localStorage.getItem("inkwell-glass-opacity") ?? 70),
  shortcuts: loadShortcuts(),
  recordingShortcut: false,
  canvasEnabled: localStorage.getItem("inkwell-canvas-enabled") === "true",
  brainstormEnabled: localStorage.getItem("inkwell-brainstorm-enabled") === "true",
  calendarEnabled: localStorage.getItem("inkwell-calendar-enabled") === "true",
  companionEnabled: localStorage.getItem("inkwell-companion-enabled") !== "false",
  canvasLinkedVaultPath: localStorage.getItem("inkwell-canvas-linked-vault"),
  vimModeEnabled: localStorage.getItem("inkwell-vim-mode") === "true",
  abbreviationTrigger: localStorage.getItem("inkwell-abbrev-trigger") ?? ":",
  abbreviations: JSON.parse(localStorage.getItem("inkwell-abbreviations") ?? "[]"),
  searchOpen: false,
  searchQuery: "",
  searchMode: "notes",
  activeTaskId: null,
  saveStatus: "saved",
  saveError: null,
  sidebarOpen: true,
  focusMode: false,
  noteSidebarMode:
    (localStorage.getItem("inkwell-note-sidebar-mode") as "list" | "tabs" | null) ?? "list",
  prompt: null,
  confirm: null,
  updateInfo: null,
  updateInstallState: "idle",
  updateProgress: { downloaded: 0, total: null },
  boards: [],
  brainstorms: [],
  activeBrainstormId: null,
  brainstormRefRequest: null,
  calendarEvents: [],
  macCalendar: loadMacCalendarConfig(),
  macCalendarAccess: macCalendarSupported ? "notDetermined" : "unsupported",
  macCalendars: [],
  macCalendarSyncing: false,
  macCalendarError: null,
  macCalendarLastSync: null,
  macCalendarSummary: null,
  calendarFocusId: null,
  boardColumns: [],
  boardTasks: [],
  activeBoardId: null,
  folderMeta: {},
  tagDefs: [],
  revealedFolderId: null,
  selectedFolderIds: [],
  activeBoardTaskId: null,
  sharedVault: null,
  syncStatus: "idle",
  peers: [],
  syncProgress: null,
  collabNotice: null,

  gitSyncEnabled: false,
  gitAutoCommit: false,
  gitSyncStatus: "idle",
  lastSyncedAt: null,
  gitSyncError: null,
  conflictNoteId: null,
  conflictDiskContent: null,

  openVault: (path, data) => {
    // Flush pending brainstorm edits to the vault we're leaving, otherwise the
    // debounced write would land in the new vault with its (empty) list.
    if (brainstormSaveTimer) saveBrainstorms(true);
    if (calendarSaveTimer) saveCalendar(true);
    flushNoteWrites();

    // Flush boards to boards.json before switching vaults
    const current = get();
    if (current.vaultPath && current.vaultPath !== path) {
      flushBoards(current.vaultPath, current.boards, current.boardColumns, current.boardTasks);
    }

    let folders = data?.folders ?? [];
    // Back-fill linkedItems for notes from older vault files
    let notes = (data?.notes ?? []).map((n) => ({
      ...n,
      linkedItems: n.linkedItems ?? [],
    }));
    const tasks = data?.tasks ?? [];
    const boards = data?.boards ?? [];
    const boardColumns = data?.boardColumns ?? [];
    const boardTasks = data?.boardTasks ?? [];

    // First-run: seed a welcome note so the vault isn't empty
    if (!data) {
      const folderId = genId("folder");
      const noteId = genId("note");
      const folderPath = `${path}/getting-started`;
      const welcomeNote: Note = {
        id: noteId,
        title: "Welcome to inkwell",
        content: WELCOME_CONTENT,
        path: `${folderPath}/welcome-to-inkwell.md`,
        folder: folderId,
        tags: [],
        pinned: false,
        createdAt: new Date(),
        updatedAt: new Date(),
        wordCount: WELCOME_CONTENT.split(/\s+/).filter(Boolean).length,
        attachments: [],
        linkedItems: [],
      };
      const welcomeFolder: Folder = {
        id: folderId,
        name: "Getting Started",
        path: folderPath,
        parentId: null,
        children: [],
        notes: [welcomeNote],
        expanded: true,
      };
      folders = [welcomeFolder];
      notes = [welcomeNote];
    }

    set({
      vaultPath: path,
      folders,
      notes,
      tasks,
      boards,
      boardColumns,
      boardTasks,
      activeBoardId: boards[0]?.id ?? null,
      brainstorms: [],
      activeBrainstormId: null,
      selectedNoteIds: notes.length > 0 ? [notes[0].id] : [],
      lastSelectedNoteId: notes[0]?.id ?? null,
      openTabs: notes.length > 0 ? [notes[0].id] : [],
      selectedFolderId: folders[0]?.id ?? null,
      activeView: "notes",
      gitSyncEnabled: false,
      gitAutoCommit: false,
      gitSyncStatus: "idle",
      lastSyncedAt: null,
      gitSyncError: null,
      conflictNoteId: null,
      conflictDiskContent: null,
      saveError: null,
    });

    const unreadable = data?.unreadable ?? [];
    if (unreadable.length > 0) {
      const shown = unreadable
        .slice(0, 5)
        .map((p) => p.replace(`${path}/`, ""))
        .join("\n");
      const more = unreadable.length > 5 ? `\n…and ${unreadable.length - 5} more` : "";
      get().openConfirm({
        title: tr("store.notesCouldNotLoad", { count: unreadable.length }),
        description: tr("store.theseFilesExistOnDisk", { shown, more }),
        confirmLabel: tr("store.ok"),
        destructive: false,
        onConfirm: () => {},
      });
    }

    // Tell the MCP server which vault is active so it always operates
    // on the correct path rather than the stale env-var value.
    writeActiveVaultFile(path);

    // Re-grant asset-protocol access so images display after a restart (the
    // dialog only grants it on first open — a reopen from disk doesn't).
    allowAssetPath(path);

    // Brainstorms live in their own file (local-only), loaded separately.
    readBrainstormsFile(path)
      .then((data) => {
        if (get().vaultPath !== path) return;
        const brainstorms = data?.brainstorms ?? [];
        set({ brainstorms, activeBrainstormId: brainstorms[0]?.id ?? null });
      })
      .catch(console.error);

    loadCalendarOnce(path).then(watchCalendarOnce).then(startMacAutoSync);

    set({ folderMeta: {}, tagDefs: [], selectedFolderIds: [] });
    readFoldersFile(path)
      .then(({ folders: folderMeta, tags: tagDefs }) => {
        if (get().vaultPath !== path) return;
        set({ folderMeta, tagDefs });
      })
      .catch(console.error);

    // Git sync settings live in this vault's own app.json, not the VaultData
    // shape passed in above — fetch them separately once the vault is open.
    readAppData(path)
      .then((appData) => {
        if (get().vaultPath !== path) return; // vault switched again before this resolved
        set({
          gitSyncEnabled: appData?.gitSyncEnabled ?? false,
          gitAutoCommit: appData?.gitAutoCommit ?? false,
        });
      })
      .catch(console.error);
  },

  closeVault: () => {
    flushNoteWrites();
    if (brainstormSaveTimer) saveBrainstorms(true);
    if (calendarSaveTimer) saveCalendar(true);
    set({
      brainstorms: [],
      activeBrainstormId: null,
      vaultPath: null,
      folders: [],
      notes: [],
      tasks: [],
      selectedNoteIds: [],
      lastSelectedNoteId: null,
      selectedFolderId: null,
      openTabs: [],
    });
  },

  openPrompt: (config) => set({ prompt: config }),
  closePrompt: () => set({ prompt: null }),
  openConfirm: (config) => set({ confirm: config }),
  closeConfirm: () => set({ confirm: null }),

  selectNote: (id, options) => {
    const note = get().notes.find((n) => n.id === id);
    if (!note) return;

    const { additive = false, range = false, orderedIds = [] } = options ?? {};
    const { selectedNoteIds, lastSelectedNoteId, openTabs } = get();

    let nextIds: string[];

    if (range && lastSelectedNoteId && orderedIds.length > 0) {
      const start = orderedIds.indexOf(lastSelectedNoteId);
      const end = orderedIds.indexOf(id);
      if (start !== -1 && end !== -1) {
        const lo = Math.min(start, end);
        const hi = Math.max(start, end);
        nextIds = orderedIds.slice(lo, hi + 1);
      } else {
        nextIds = [id];
      }
    } else if (additive) {
      nextIds = selectedNoteIds.includes(id)
        ? selectedNoteIds.filter((x) => x !== id)
        : [...selectedNoteIds, id];
    } else {
      nextIds = [id];
    }

    set({
      selectedNoteIds: nextIds,
      lastSelectedNoteId: id,
      // Viewing "all notes" (no folder scope) stays that way: narrowing the
      // list to the note's folder would hide the other notes while the
      // sidebar shows no matching folder highlighted.
      selectedFolderId: get().selectedFolderId === null ? null : note.folder,
      openTabs: openTabs.includes(id) ? openTabs : [...openTabs, id],
    });
  },

  closeTab: (id) => get().closePaneTab(get().activeNotePaneId, id),

  clearNoteSelection: () => set({ selectedNoteIds: [], lastSelectedNoteId: null }),
  clearFolderSelection: () =>
    set({
      selectedFolderId: null,
      selectedNoteIds: [],
      lastSelectedNoteId: null,
    }),

  selectFolder: (id) => {
    const folder = findFolderById(get().folders, id);
    if (folder) {
      const firstNoteId = folder.notes[0]?.id ?? null;
      set((s) => ({
        selectedFolderId: id,
        selectedNoteIds: firstNoteId ? [firstNoteId] : [],
        lastSelectedNoteId: firstNoteId,
        openTabs:
          firstNoteId && !s.openTabs.includes(firstNoteId)
            ? [...s.openTabs, firstNoteId]
            : s.openTabs,
      }));
    }
  },

  toggleFolder: (id) => set((s) => ({ folders: toggleFolderById(s.folders, id) })),

  setDefaultEditorMode: (mode) => {
    localStorage.setItem("inkwell-default-editor-mode", mode);
    set({ defaultEditorMode: mode });
  },

  setNoteEditorMode: (noteId, mode, paneId = get().activeNotePaneId) => {
    set((s) => {
      const noteEditorModes = { ...s.noteEditorModes, [noteId]: mode };
      localStorage.setItem(
        "inkwell-note-editor-modes",
        JSON.stringify(persistableModes(noteEditorModes)),
      );
      const notePanes = s.notePanes.map((p) => ({
        ...p,
        modes: {
          ...p.modes,
          [noteId]:
            p.id === paneId
              ? mode
              : (p.modes[noteId] ?? s.noteEditorModes[noteId] ?? s.defaultEditorMode),
        },
      }));
      return { noteEditorModes, notePanes };
    });
  },

  toggleNoteViewMode: (noteId, paneId = get().activeNotePaneId) => {
    const current = get().getEditorMode(noteId, paneId);
    const pane = get().notePanes.find((p) => p.id === paneId);
    if (!pane) return;
    if (current === "view") {
      get().setNoteEditorMode(noteId, pane.beforeView[noteId] ?? "normal", paneId);
    } else {
      modeBeforeView.set(noteId, current);
      set((s) => ({
        notePanes: s.notePanes.map((p) =>
          p.id === paneId
            ? {
                ...p,
                beforeView: { ...p.beforeView, [noteId]: current },
              }
            : p,
        ),
      }));
      get().setNoteEditorMode(noteId, "view", paneId);
    }
  },

  getEditorMode: (noteId, paneId = get().activeNotePaneId) => {
    const s = get();
    return (
      s.notePanes.find((p) => p.id === paneId)?.modes[noteId] ??
      s.noteEditorModes[noteId] ??
      s.defaultEditorMode
    );
  },

  setMarkdownSplitRatio: (ratio) => {
    const clamped = Math.min(0.8, Math.max(0.2, ratio));
    localStorage.setItem("inkwell-markdown-split-ratio", String(clamped));
    set({ markdownSplitRatio: clamped });
  },

  openChartInsertDialog: (pos) =>
    set({ chartInsertRequest: { mode: "insert", pos, ...activeEditorTarget(get()) } }),
  openChartEditDialog: (from, to, spec) =>
    set({ chartInsertRequest: { mode: "edit", from, to, spec, ...activeEditorTarget(get()) } }),
  closeChartInsertDialog: () => set({ chartInsertRequest: null }),
  openBoardRefDialog: (pos, kind = "board") =>
    set({ boardRefRequest: { pos, kind, ...activeEditorTarget(get()) } }),
  closeBoardRefDialog: () => set({ boardRefRequest: null }),

  setTheme: (name: string) => {
    const custom = get().customThemes.find((t) => t.id === name);
    const dark = custom ? custom.dark : isDarkTheme(name);
    document.documentElement.classList.toggle("dark", dark);
    if (custom) {
      delete document.documentElement.dataset.theme;
      applyCustomThemeVars(deriveThemeVars(custom.colors, dark));
    } else {
      clearCustomThemeVars();
      document.documentElement.dataset.theme = name;
    }
    localStorage.setItem("inkwell-theme", name);
    localStorage.setItem(dark ? "inkwell-last-dark-theme" : "inkwell-last-light-theme", name);
    set({ themeName: name, theme: dark ? "dark" : "light" });
    // Keep native vibrancy's blur material in sync with the newly-selected
    // theme — otherwise it keeps rendering the previous theme's tint.
    const { sidebarGlass, bodyGlass } = get();
    if (sidebarGlass || bodyGlass) syncVibrancy(true, dark);
  },

  toggleTheme: () => {
    const { themeName, customThemes } = get();
    const custom = customThemes.find((t) => t.id === themeName);
    const dark = custom ? custom.dark : isDarkTheme(themeName);
    const next = dark
      ? (localStorage.getItem("inkwell-last-light-theme") ?? "parchment")
      : (localStorage.getItem("inkwell-last-dark-theme") ?? "midnight");
    const nextCustom = get().customThemes.find((t) => t.id === next);
    const nextDark = nextCustom ? nextCustom.dark : isDarkTheme(next);
    document.documentElement.classList.toggle("dark", nextDark);
    if (nextCustom) {
      delete document.documentElement.dataset.theme;
      applyCustomThemeVars(deriveThemeVars(nextCustom.colors, nextDark));
    } else {
      clearCustomThemeVars();
      document.documentElement.dataset.theme = next;
    }
    localStorage.setItem("inkwell-theme", next);
    localStorage.setItem(nextDark ? "inkwell-last-dark-theme" : "inkwell-last-light-theme", next);
    set({ themeName: next, theme: nextDark ? "dark" : "light" });
    const { sidebarGlass, bodyGlass } = get();
    if (sidebarGlass || bodyGlass) syncVibrancy(true, nextDark);
  },

  saveCustomTheme: (theme) => {
    set((s) => {
      const idx = s.customThemes.findIndex((t) => t.id === theme.id);
      const next =
        idx >= 0
          ? s.customThemes.map((t, i) => (i === idx ? theme : t))
          : [...s.customThemes, theme];
      persistCustomThemes(next);
      return { customThemes: next };
    });
  },

  deleteCustomTheme: (id) => {
    set((s) => {
      const next = s.customThemes.filter((t) => t.id !== id);
      persistCustomThemes(next);
      if (s.themeName === id) {
        clearCustomThemeVars();
        document.documentElement.classList.add("dark");
        document.documentElement.dataset.theme = "midnight";
        localStorage.setItem("inkwell-theme", "midnight");
        return { customThemes: next, themeName: "midnight", theme: "dark" };
      }
      return { customThemes: next };
    });
  },

  setEditorSettings: (settings) => {
    if (settings.editorFontSize)
      localStorage.setItem("inkwell-editor-fontSize", settings.editorFontSize);
    if (settings.editorFontFamily) {
      localStorage.setItem(APP_FONT_KEY, settings.editorFontFamily);
      applyAppFont(settings.editorFontFamily);
    }
    if (settings.editorLineHeight)
      localStorage.setItem("inkwell-editor-lineHeight", settings.editorLineHeight);
    if (settings.editorWidth) localStorage.setItem("inkwell-editor-width", settings.editorWidth);
    set(settings);
  },

  setToolbarVisible: (visible) => {
    localStorage.setItem("inkwell-toolbar-visible", String(visible));
    set({ toolbarVisible: visible });
  },

  setToolbarPosition: (position) => {
    localStorage.setItem("inkwell-toolbar-position", position);
    set({ toolbarPosition: position });
  },

  setSidebarGlass: (enabled) => {
    localStorage.setItem("inkwell-sidebar-glass", String(enabled));
    set({ sidebarGlass: enabled });
    syncVibrancy(enabled || get().bodyGlass, get().theme === "dark");
  },

  setBodyGlass: (enabled) => {
    localStorage.setItem("inkwell-body-glass", String(enabled));
    set({ bodyGlass: enabled });
    syncVibrancy(enabled || get().sidebarGlass, get().theme === "dark");
  },

  setGlassOpacity: (percent) => {
    const clamped = Math.min(100, Math.max(0, percent));
    localStorage.setItem("inkwell-glass-opacity", String(clamped));
    set({ glassOpacity: clamped });
  },

  setShortcut: (id, combo) => {
    const shortcuts = { ...get().shortcuts, [id]: combo };
    saveShortcuts(shortcuts);
    set({ shortcuts });
  },

  resetShortcuts: () => {
    saveShortcuts(DEFAULT_SHORTCUTS);
    set({ shortcuts: { ...DEFAULT_SHORTCUTS } });
  },

  isPortable: false,

  settingsOpen: false,
  setSettingsOpen: (open) => set({ settingsOpen: open }),

  checkForUpdates: async () => {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      set({ isPortable: await invoke<boolean>("is_portable") });
    } catch {
      /* not running in Tauri */
    }
    const update = await checkForAppUpdate();
    if (update) set({ updateInfo: update, updateInstallState: "idle" });
  },

  installUpdate: async () => {
    const update = get().updateInfo;
    if (!update) return;
    // A portable copy has nothing to install over: send the user to the download page for the new zip.
    if (get().isPortable && !(update as unknown as { __simulated?: boolean }).__simulated) {
      openExternalUrl("https://github.com/coros-hq/inkwell/releases/latest");
      return;
    }
    set({ updateInstallState: "downloading", updateProgress: { downloaded: 0, total: null } });
    try {
      let downloaded = 0;
      await update.downloadAndInstall((ev) => {
        if (ev.event === "Started") {
          set({ updateProgress: { downloaded: 0, total: ev.data.contentLength ?? null } });
        } else if (ev.event === "Progress") {
          downloaded += ev.data.chunkLength;
          set((s) => ({ updateProgress: { downloaded, total: s.updateProgress.total } }));
        } else if (ev.event === "Finished") {
          set({ updateInstallState: "installing" });
        }
      });
      set({ updateInstallState: "restarting" });
      if ((update as unknown as { __simulated?: boolean }).__simulated) {
        // Preview only: there is nothing to relaunch into.
        await new Promise((r) => setTimeout(r, 2600));
        set({
          updateInfo: null,
          updateInstallState: "idle",
          updateProgress: { downloaded: 0, total: null },
        });
        return;
      }
      const { relaunch } = await import("@tauri-apps/plugin-process");
      await relaunch();
    } catch (e) {
      console.error("[inkwell] update install failed:", e);
      set({ updateInstallState: "error" });
    }
  },

  simulateUpdate: () => {
    if (get().updateInstallState !== "idle") return;
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const fake = {
      version: "9.9.9",
      currentVersion: "3.5.0",
      __simulated: true,
      close: async () => {},
      downloadAndInstall: async (cb?: (e: unknown) => void) => {
        const total = 48 * 1024 * 1024;
        cb?.({ event: "Started", data: { contentLength: total } });
        let sent = 0;
        while (sent < total) {
          await sleep(90);
          const chunk = Math.min(
            total - sent,
            Math.round((total / 55) * (0.6 + Math.random() * 0.8)),
          );
          sent += chunk;
          cb?.({ event: "Progress", data: { chunkLength: chunk } });
        }
        cb?.({ event: "Finished" });
        await sleep(1800);
      },
    } as unknown as Update;
    set({
      updateInfo: fake,
      updateInstallState: "idle",
      updateProgress: { downloaded: 0, total: null },
    });
  },

  // Session-only — the Update resource is closed and forgotten, so a
  // still-outdated app shows the notice again on the next launch rather than
  // staying silenced forever.
  dismissUpdateNotice: () => {
    get()
      .updateInfo?.close()
      .catch(() => {});
    set({ updateInfo: null, updateInstallState: "idle" });
  },

  setCanvasEnabled: (enabled) => {
    localStorage.setItem("inkwell-canvas-enabled", String(enabled));
    set({ canvasEnabled: enabled });
    if (!enabled && get().activeView === "canvas") {
      set({ activeView: "notes" });
    }
  },

  setBrainstormEnabled: (enabled) => {
    localStorage.setItem("inkwell-brainstorm-enabled", String(enabled));
    set({ brainstormEnabled: enabled });
    if (!enabled && get().activeView === "brainstorm") {
      set({ activeView: "notes" });
    }
  },

  setCompanionEnabled: (enabled) => {
    localStorage.setItem("inkwell-companion-enabled", String(enabled));
    set({ companionEnabled: enabled });
  },

  setCalendarEnabled: (enabled) => {
    localStorage.setItem("inkwell-calendar-enabled", String(enabled));
    set({ calendarEnabled: enabled });
    if (!enabled && get().activeView === "calendar") {
      set({ activeView: "notes" });
    }
  },

  setCanvasLinkedVaultPath: (path) => {
    if (path) localStorage.setItem("inkwell-canvas-linked-vault", path);
    else localStorage.removeItem("inkwell-canvas-linked-vault");
    set({ canvasLinkedVaultPath: path });
  },

  setVimModeEnabled: (enabled) => {
    localStorage.setItem("inkwell-vim-mode", String(enabled));
    set({ vimModeEnabled: enabled });
  },

  setAbbreviationTrigger: (trigger) => {
    localStorage.setItem("inkwell-abbrev-trigger", trigger);
    set({ abbreviationTrigger: trigger });
  },

  setAbbreviations: (abbrevs) => {
    localStorage.setItem("inkwell-abbreviations", JSON.stringify(abbrevs));
    set({ abbreviations: abbrevs });
  },

  setSearchOpen: (open) => set({ searchOpen: open }),
  setSearchQuery: (q) => set({ searchQuery: q }),
  setSearchMode: (mode) => set({ searchMode: mode }),

  pinNote: (id) => {
    set((s) => ({
      notes: s.notes.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n)),
      folders: updateFolderNotes(s.folders, id, (n) => ({
        ...n,
        pinned: !n.pinned,
      })),
    }));
  },

  createFolder: (name, parentId = null) => {
    const trimmed = name.trim();
    if (!trimmed) return;

    const { vaultPath } = get();

    // Folder ID = vault-relative path (e.g. "Projects" or "Projects/Research")
    const parentFolder = parentId ? findFolderById(get().folders, parentId) : null;
    const id = parentFolder ? `${parentFolder.id}/${trimmed}` : trimmed;
    const absolutePath = vaultPath ? `${vaultPath}/${id}` : id;

    const newFolder: Folder = {
      id,
      name: trimmed,
      path: absolutePath,
      parentId: parentId ?? null,
      expanded: true,
      children: [],
      notes: [],
    };

    // Create directory on disk
    createFolderDir(absolutePath).catch(console.error);

    set((s) => ({
      folders: insertFolderIntoTree(s.folders, parentId ?? null, newFolder),
      selectedFolderId: id,
      selectedNoteIds: [],
      lastSelectedNoteId: null,
      activeView: "notes",
    }));
  },

  setTemplatePickerOpen: (open) => set({ templatePickerOpen: open }),

  saveAsTemplate: (noteId) => {
    const { notes, folders, vaultPath } = get();
    const source = notes.find((n) => n.id === noteId);
    if (!source) return;
    const folderAbsPath = buildFolderPath(vaultPath, TEMPLATES_FOLDER);
    const slug = slugifyTitle(source.title);
    const taken = notes.some((n) => n.path === `${folderAbsPath}/${slug}.md`);
    const template: Note = {
      ...source,
      id: genId("note"),
      path: `${folderAbsPath}/${taken ? `${slug}-${Date.now()}` : slug}.md`,
      folder: TEMPLATES_FOLDER,
      pinned: false,
      parentId: null,
      external: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      attachments: [],
      linkedItems: [],
    };
    // writeNoteFile creates the folder if it isn't there yet.
    writeNoteFile(template).catch(console.error);
    const tree = findFolderById(folders, TEMPLATES_FOLDER)
      ? folders
      : insertFolderIntoTree(folders, null, {
          id: TEMPLATES_FOLDER,
          name: TEMPLATES_FOLDER,
          path: folderAbsPath,
          parentId: null,
          expanded: false,
          children: [],
          notes: [],
        });
    set((s) => ({
      notes: [template, ...s.notes],
      folders: addNoteToFolderTree(tree, TEMPLATES_FOLDER, template),
    }));
  },

  createNote: (folderId, parentId = null, content = "") => {
    const id = genId("note");
    const { vaultPath } = get();
    const folderAbsPath = folderId ? buildFolderPath(vaultPath, folderId) : (vaultPath ?? ".");
    const newNote: Note = {
      id,
      title: content ? extractTitleFromContent(content) : "Untitled",
      content,
      path: `${folderAbsPath}/${content ? slugifyTitle(extractTitleFromContent(content)) : "untitled"}-${Date.now()}.md`,
      folder: folderId,
      tags: [],
      pinned: false,
      parentId,
      createdAt: new Date(),
      updatedAt: new Date(),
      wordCount: countWords(content),
      attachments: [],
      linkedItems: [],
    };
    // Write .md file to disk immediately
    writeNoteFile(newNote).catch(console.error);
    logNote("created", newNote);

    set((s) => ({
      notes: [newNote, ...s.notes],
      selectedNoteIds: [id],
      lastSelectedNoteId: id,
      selectedFolderId: folderId,
      openTabs: [...s.openTabs, id],
      folders: folderId ? addNoteToFolderTree(s.folders, folderId, newNote) : s.folders,
      activeView: "notes",
    }));
  },

  openExternalNote: async () => {
    const { vaultPath, notes } = get();
    if (!vaultPath) return;
    const showOpenError = (path: string | null, reason: string) =>
      get().openConfirm({
        title: tr("store.couldntOpenFile"),
        description: path ? `${path}\n\n${reason}` : reason,
        confirmLabel: tr("store.ok"),
        cancelLabel: tr("store.close"),
        onConfirm: () => {},
      });

    let path: string | null;
    try {
      path = await pickExternalMarkdownFile();
    } catch (e) {
      console.error("[inkwell] file picker failed:", e);
      showOpenError(null, `The file picker failed: ${e instanceof Error ? e.message : String(e)}`);
      return;
    }
    if (!path) return;

    const existing = notes.find((n) => n.path === path);
    if (existing) {
      set((s) => ({
        selectedNoteIds: [existing.id],
        lastSelectedNoteId: existing.id,
        selectedFolderId: null,
        openTabs: s.openTabs.includes(existing.id) ? s.openTabs : [...s.openTabs, existing.id],
        activeView: "notes",
      }));
      return;
    }

    const result = await loadExternalNote(path);
    if ("error" in result) {
      showOpenError(path, result.message);
      return;
    }
    const note = result.note;
    // Remembering the file for the next launch is best-effort: failing to record
    // it must not stop it from opening now.
    try {
      await addExternalFileToVault(vaultPath, path);
    } catch (e) {
      console.error("[inkwell] couldn't remember external file:", e);
    }

    set((s) => ({
      notes: [note, ...s.notes],
      selectedNoteIds: [note.id],
      lastSelectedNoteId: note.id,
      selectedFolderId: null,
      openTabs: [...s.openTabs, note.id],
      activeView: "notes",
    }));
  },

  moveNotes: (noteIds, targetFolderId) => {
    const uniqueIds = [...new Set(noteIds)];
    for (const noteId of uniqueIds) {
      get().moveNote(noteId, targetFolderId);
    }
  },

  moveNote: (noteId, targetFolderId) => {
    const { notes, vaultPath } = get();
    const note = notes.find((n) => n.id === noteId);
    if (!note || note.folder === targetFolderId) return;

    const folderAbsPath = targetFolderId
      ? buildFolderPath(vaultPath, targetFolderId)
      : (vaultPath ?? ".");
    const filename = note.path.split("/").pop() ?? `note-${Date.now()}.md`;
    const newAbsPath = `${folderAbsPath}/${filename}`;
    // A nested note moved away from its parent's folder is detached from it.
    const parent = note.parentId ? notes.find((n) => n.id === note.parentId) : null;
    const detach = !!note.parentId && (!parent || parent.folder !== targetFolderId);
    const updatedNote: Note = {
      ...note,
      folder: targetFolderId,
      path: newAbsPath,
      parentId: detach ? null : note.parentId,
      updatedAt: new Date(),
    };

    // Move file on disk
    renameItem(note.path, newAbsPath)
      .then(() => {
        if (detach) return writeNoteFile(updatedNote);
      })
      .catch(console.error);

    set((s) => {
      const withoutOld = removeNoteFromFolderTree(s.folders, noteId);
      return {
        notes: s.notes.map((n) => (n.id === noteId ? updatedNote : n)),
        folders: targetFolderId
          ? addNoteToFolderTree(withoutOld, targetFolderId, updatedNote)
          : withoutOld,
        selectedFolderId: targetFolderId,
      };
    });

    // Children travel with their parent.
    for (const childId of collectDescendantIds(get().notes, noteId)) {
      get().moveNote(childId, targetFolderId);
    }
  },

  setNoteParent: (noteId, parentId) => {
    const { notes } = get();
    const note = notes.find((n) => n.id === noteId);
    if (!note || note.external) return;
    if ((note.parentId ?? null) === parentId) return;

    let parent: Note | undefined;
    if (parentId) {
      parent = notes.find((n) => n.id === parentId);
      if (!parent || parent.external || !canNestUnder(notes, noteId, parentId)) return;
    }

    const updated: Note = { ...note, parentId, updatedAt: new Date() };
    set((s) => ({
      notes: s.notes.map((n) => (n.id === noteId ? updated : n)),
      folders: updateFolderNotes(s.folders, noteId, () => updated),
    }));
    persistNote(updated);

    // Nesting under a note in another folder pulls the note (and its children) there.
    if (parent && parent.folder !== note.folder) {
      get().moveNote(noteId, parent.folder);
    }
  },

  reorderNote: (noteId, targetFolderId, insertBeforeNoteId) => {
    const { notes } = get();
    const note = notes.find((n) => n.id === noteId);
    if (!note) return;

    if (note.folder === targetFolderId) {
      // Same parent — pure positional reorder, no path change needed
      set((s) => {
        if (targetFolderId === null) {
          const rest = s.notes.filter((n) => n.id !== noteId);
          if (insertBeforeNoteId === null) return { notes: [...rest, note] };
          const idx = rest.findIndex((n) => n.id === insertBeforeNoteId);
          return {
            notes: idx === -1 ? [...rest, note] : [...rest.slice(0, idx), note, ...rest.slice(idx)],
          };
        }
        return {
          folders: insertNoteIntoFolderAt(
            removeNoteFromFolderTree(s.folders, noteId),
            targetFolderId,
            note,
            insertBeforeNoteId,
          ),
        };
      });
      return;
    }

    // Moving across folders — update path
    const { vaultPath } = get();
    const folderAbsPath = targetFolderId
      ? buildFolderPath(vaultPath, targetFolderId)
      : (vaultPath ?? ".");
    const filename = note.path.split("/").pop()!;
    const newAbsPath = `${folderAbsPath}/${filename}`;
    const parent = note.parentId ? notes.find((n) => n.id === note.parentId) : null;
    const detach = !!note.parentId && (!parent || parent.folder !== targetFolderId);
    const updated = {
      ...note,
      folder: targetFolderId,
      path: newAbsPath,
      parentId: detach ? null : note.parentId,
      updatedAt: new Date(),
    };
    renameItem(note.path, newAbsPath)
      .then(() => {
        if (detach) return writeNoteFile(updated);
      })
      .catch(console.error);

    set((s) => {
      let foldersNew = removeNoteFromFolderTree(s.folders, noteId);
      let notesNew = s.notes.map((n) => (n.id === noteId ? updated : n));
      if (targetFolderId) {
        foldersNew = insertNoteIntoFolderAt(
          foldersNew,
          targetFolderId,
          updated,
          insertBeforeNoteId,
        );
      } else {
        notesNew = s.notes.filter((n) => n.id !== noteId);
        const idx = insertBeforeNoteId
          ? notesNew.findIndex((n) => n.id === insertBeforeNoteId)
          : -1;
        notesNew =
          idx === -1
            ? [...notesNew, updated]
            : [...notesNew.slice(0, idx), updated, ...notesNew.slice(idx)];
      }
      return { folders: foldersNew, notes: notesNew };
    });

    // Children travel with their parent.
    for (const childId of collectDescendantIds(get().notes, noteId)) {
      get().moveNote(childId, targetFolderId);
    }
  },

  moveFolder: (folderId, targetParentId, insertBeforeFolderId) => {
    if (folderId === targetParentId) return;
    const { folders, vaultPath } = get();
    // Can't drop a folder into itself or one of its own descendants.
    if (
      targetParentId &&
      (targetParentId === folderId || targetParentId.startsWith(`${folderId}/`))
    )
      return;
    const folder = findFolderById(folders, folderId);
    if (!folder) return;

    // New vault-relative ID = targetParentId/folderName or just folderName
    const folderName = folderId.split("/").pop()!;
    const newId = targetParentId ? `${targetParentId}/${folderName}` : folderName;

    // Same parent → this is a reorder, not a relocation. Reposition in place
    // without touching ids or the filesystem.
    if (newId === folderId) {
      set((s) => {
        const moving = findFolderById(s.folders, folderId);
        if (!moving) return {};
        return {
          folders: insertFolderAt(
            removeFolderFromTree(s.folders, folderId),
            targetParentId,
            moving,
            insertBeforeFolderId,
          ),
        };
      });
      return;
    }

    // Refuse to clobber an existing folder of the same name at the destination.
    const destSiblings =
      targetParentId === null ? folders : (findFolderById(folders, targetParentId)?.children ?? []);
    if (destSiblings.some((f) => f.id === newId)) {
      console.warn(`moveFolder: "${newId}" already exists at the destination`);
      return;
    }

    const newAbsPath = vaultPath ? `${vaultPath}/${newId}` : newId;
    if (folder.path !== newAbsPath) {
      renameItem(folder.path, newAbsPath).catch(console.error);
    }

    // Rebuild the subtree with corrected ids/paths/parentIds and note pointers.
    const rekeyed = rekeySubtree(folder, folderId, newId, targetParentId, vaultPath);

    // Every note inside the moved subtree needs its flat-list entry updated too.
    const noteMoves = new Map<string, { folder: string; path: string }>();
    const gatherNotes = (f: Folder) => {
      for (const n of f.notes) noteMoves.set(n.id, { folder: f.id, path: n.path });
      f.children.forEach(gatherNotes);
    };
    gatherNotes(rekeyed);

    set((s) => {
      let selectedFolderId = s.selectedFolderId;
      if (
        selectedFolderId &&
        (selectedFolderId === folderId || selectedFolderId.startsWith(`${folderId}/`))
      ) {
        selectedFolderId = newId + selectedFolderId.slice(folderId.length);
      }
      return {
        folders: insertFolderAt(
          removeFolderFromTree(s.folders, folderId),
          targetParentId,
          rekeyed,
          insertBeforeFolderId,
        ),
        notes: s.notes.map((n) => (noteMoves.has(n.id) ? { ...n, ...noteMoves.get(n.id)! } : n)),
        selectedFolderId,
        folderMeta: remapFolderMeta(s.folderMeta, folderId, newId),
      };
    });
    persistFolderMeta(vaultPath, get().folderMeta);
  },

  updateNote: (id, content) => {
    const wordCount = countWords(content);
    const title = extractTitleFromContent(content);
    const updatedAt = new Date();
    const before = get().notes.find((n) => n.id === id);
    if (before && before.content !== content && !before.external) logNote("edited", { id, title });
    set((s) => {
      const updatedNotes = s.notes.map((n) =>
        n.id === id ? { ...n, content, title, wordCount, updatedAt } : n,
      );
      // Write file to disk (fire-and-forget — AppShell debounce handles save status).
      // External files never get inkwell's frontmatter wrapping — they're saved as
      // plain raw text so a foreign file's existing format is left untouched.
      const updated = updatedNotes.find((n) => n.id === id);
      if (updated) {
        scheduleNoteWrite(updated);
        if (!updated.external) scheduleAutoRename(id);
      }
      return {
        notes: updatedNotes,
        folders: updateFolderNotes(s.folders, id, (n) => ({
          ...n,
          content,
          title,
          wordCount,
          updatedAt,
        })),
      };
    });
  },

  applyRemoteNoteUpdate: (id, content) => {
    const wordCount = countWords(content);
    const title = extractTitleFromContent(content);
    const updatedAt = new Date();
    set((s) => {
      const updatedNotes = s.notes.map((n) =>
        n.id === id ? { ...n, content, title, wordCount, updatedAt } : n,
      );
      const updated = updatedNotes.find((n) => n.id === id);
      if (updated && !updated.external) writeNoteFile(updated).catch(console.error);
      return {
        notes: updatedNotes,
        folders: updateFolderNotes(s.folders, id, (n) => ({
          ...n,
          content,
          title,
          wordCount,
          updatedAt,
        })),
      };
    });
  },

  renameNote: (id, title) => {
    const { notes, vaultPath } = get();
    const note = notes.find((n) => n.id === id);
    if (!note) return;

    const trimmed = title.trim() || "Untitled";
    const content = setContentTitle(note.content, trimmed);
    const updatedAt = new Date();
    if (trimmed !== note.title && !note.external) logNote("edited", { id, title: trimmed });

    // External files rename in place — they live outside the vault tree, so
    // (unlike regular notes) the new path must stay in the file's own directory,
    // never move it under vaultPath.
    const folderAbsPath = note.external
      ? note.path.substring(0, note.path.lastIndexOf("/"))
      : note.folder
        ? buildFolderPath(vaultPath, note.folder)
        : (vaultPath ?? ".");
    const newPath = `${folderAbsPath}/${slugifyTitle(trimmed)}.md`;

    // Rename file on disk (old path → new path)
    if (note.path !== newPath) {
      renameItem(note.path, newPath).catch(console.error);
      if (note.external && vaultPath) {
        renameExternalFileInVault(vaultPath, note.path, newPath).catch(console.error);
      }
    }

    set((s) => ({
      notes: s.notes.map((n) =>
        n.id === id ? { ...n, title: trimmed, content, path: newPath, updatedAt } : n,
      ),
      folders: updateFolderNotes(s.folders, id, (n) => ({
        ...n,
        title: trimmed,
        content,
        path: newPath,
        updatedAt,
      })),
    }));
  },

  setFolderIcon: (folderId, icon) => {
    const { vaultPath, folderMeta } = get();
    const next = { ...folderMeta };
    const entry = { ...next[folderId] };
    if (icon) entry.icon = icon;
    else delete entry.icon;
    if (!isMetaEmpty(entry)) next[folderId] = entry;
    else delete next[folderId];
    set({ folderMeta: next });
    persistFolderMeta(vaultPath, next);
  },

  toggleFolderGroupByTags: (folderId) => {
    const { vaultPath, folderMeta } = get();
    const next = { ...folderMeta };
    const entry = { ...next[folderId] };
    if (entry.groupByTags) delete entry.groupByTags;
    else entry.groupByTags = true;
    if (!isMetaEmpty(entry)) next[folderId] = entry;
    else delete next[folderId];
    set({ folderMeta: next });
    persistFolderMeta(vaultPath, next);
  },

  createTag: (name, color) => {
    const trimmed = name.trim().replace(/^#+/, "");
    if (!trimmed || get().tagDefs.some((t) => t.name.toLowerCase() === trimmed.toLowerCase()))
      return;
    const tagDefs = [...get().tagDefs, { name: trimmed, color }];
    set({ tagDefs });
    persistFolderMeta(get().vaultPath, get().folderMeta, tagDefs);
  },

  updateTag: (oldName, name, color) => {
    const trimmed = name.trim().replace(/^#+/, "");
    const { tagDefs, folderMeta, vaultPath } = get();
    if (
      !trimmed ||
      (trimmed.toLowerCase() !== oldName.toLowerCase() &&
        tagDefs.some((t) => t.name.toLowerCase() === trimmed.toLowerCase()))
    )
      return;
    const nextDefs = tagDefs.map((t) => (t.name === oldName ? { name: trimmed, color } : t));
    const nextMeta: Record<string, FolderMeta> = {};
    for (const [k, v] of Object.entries(folderMeta)) {
      nextMeta[k] = v.tags ? { ...v, tags: v.tags.map((t) => (t === oldName ? trimmed : t)) } : v;
    }
    set({ tagDefs: nextDefs, folderMeta: nextMeta });
    persistFolderMeta(vaultPath, nextMeta, nextDefs);
    if (trimmed !== oldName)
      applyNoteTags(set, get, (n) => n.tags.map((t) => (t === oldName ? trimmed : t)));
  },

  deleteTag: (name) => {
    const { tagDefs, folderMeta, vaultPath } = get();
    const nextDefs = tagDefs.filter((t) => t.name !== name);
    const nextMeta: Record<string, FolderMeta> = {};
    for (const [k, v] of Object.entries(folderMeta)) {
      const entry = v.tags ? { ...v, tags: v.tags.filter((t) => t !== name) } : v;
      if (!entry.tags?.length) delete entry.tags;
      if (!isMetaEmpty(entry)) nextMeta[k] = entry;
    }
    set({ tagDefs: nextDefs, folderMeta: nextMeta });
    persistFolderMeta(vaultPath, nextMeta, nextDefs);
    applyNoteTags(set, get, (n) => n.tags.filter((t) => t !== name));
  },

  setNotesTag: (noteIds, tag, on) => {
    const ids = new Set(noteIds);
    applyNoteTags(set, get, (n) => {
      if (!ids.has(n.id)) return n.tags;
      const rest = n.tags.filter((t) => t !== tag);
      return on ? [...rest, tag] : rest;
    });
  },

  setFoldersTag: (folderIds, tag, on) => {
    const { folderMeta, vaultPath } = get();
    const next = { ...folderMeta };
    for (const id of folderIds) {
      const entry = { ...next[id] };
      const tags = (entry.tags ?? []).filter((t) => t !== tag);
      if (on) tags.push(tag);
      if (tags.length) entry.tags = tags;
      else delete entry.tags;
      if (!isMetaEmpty(entry)) next[id] = entry;
      else delete next[id];
    }
    set({ folderMeta: next });
    persistFolderMeta(vaultPath, next);
  },

  revealFolder: (id) => {
    set({ revealedFolderId: id });
    if (revealTimer) clearTimeout(revealTimer);
    revealTimer = setTimeout(() => {
      if (get().revealedFolderId === id) set({ revealedFolderId: null });
    }, 2500);
  },

  toggleFolderSelected: (id) =>
    set((s) => ({
      selectedFolderIds: s.selectedFolderIds.includes(id)
        ? s.selectedFolderIds.filter((x) => x !== id)
        : [...s.selectedFolderIds, id],
    })),
  clearSelectedFolders: () => set({ selectedFolderIds: [] }),

  renameFolder: (id, newName) => {
    const { folders, vaultPath } = get();
    const folder = findFolderById(folders, id);
    if (!folder) return;

    const trimmed = newName.trim() || folder.name;
    if (trimmed === folder.name) return;

    // New id = parent prefix + new slug
    const parentPrefix = folder.parentId ? `${folder.parentId}/` : "";
    const newId = `${parentPrefix}${trimmed}`;
    const newPath = vaultPath ? `${vaultPath}/${newId}` : newId;

    if (folder.path !== newPath) {
      renameItem(folder.path, newPath).catch(console.error);
    }

    set((s) => ({
      folders: renameFolderInTree(s.folders, id, trimmed, newId, newPath),
      folderMeta: remapFolderMeta(s.folderMeta, id, newId),
    }));
    persistFolderMeta(vaultPath, get().folderMeta);
  },

  deleteNotes: (requestedIds) => {
    if (requestedIds.length === 0) return;
    // Deleting a parent deletes everything nested under it.
    const idSet = new Set(requestedIds);
    for (const id of requestedIds) {
      for (const childId of collectDescendantIds(get().notes, id)) idSet.add(childId);
    }
    const ids = [...idSet];

    // Delete files from disk — except external files, which inkwell doesn't own.
    // Removing one from the sidebar only untracks it; the file itself is untouched.
    const { notes, vaultPath } = get();
    for (const id of ids) {
      const note = notes.find((n) => n.id === id);
      if (!note) continue;
      if (note.external) {
        if (vaultPath) removeExternalFileFromVault(vaultPath, note.path).catch(console.error);
      } else {
        deleteNoteFile(note.path, vaultPath).catch(reportDeleteFailure);
        logNote("deleted", note);
      }
    }

    set((s) => {
      const folders = removeNotesFromFolderTree(s.folders, idSet);
      const notes = s.notes.filter((n) => !idSet.has(n.id));

      let selectedNoteIds = s.selectedNoteIds.filter((id) => !idSet.has(id));
      let lastSelectedNoteId = s.lastSelectedNoteId;
      let selectedFolderId = s.selectedFolderId;

      if (lastSelectedNoteId && idSet.has(lastSelectedNoteId)) {
        lastSelectedNoteId = selectedNoteIds[selectedNoteIds.length - 1] ?? null;
      }

      if (selectedNoteIds.length === 0) {
        let fallbackId: string | null = null;
        if (selectedFolderId) {
          const folder = findFolderById(folders, selectedFolderId);
          fallbackId = folder?.notes[0]?.id ?? null;
        } else {
          fallbackId = notes.find((n) => n.folder === null)?.id ?? null;
        }
        selectedNoteIds = fallbackId ? [fallbackId] : [];
        lastSelectedNoteId = fallbackId;
      }

      return {
        folders,
        notes,
        selectedNoteIds,
        lastSelectedNoteId,
        selectedFolderId,
        openTabs: s.openTabs.filter((tid) => !idSet.has(tid)),
      };
    });
  },

  deleteNote: (id) => {
    get().deleteNotes([id]);
  },

  deleteFolder: (id) => {
    const folder = findFolderById(get().folders, id);
    if (!folder) return;

    // Delete directory from disk (recursive)
    deleteFolderDir(folder.path, get().vaultPath).catch(reportDeleteFailure);

    const noteIdsToDelete = new Set(collectNoteIdsFromFolder(folder));
    for (const note of get().notes) {
      if (noteIdsToDelete.has(note.id)) logNote("deleted", note);
    }

    set((s) => ({ folderMeta: dropFolderMeta(s.folderMeta, id) }));
    persistFolderMeta(get().vaultPath, get().folderMeta);

    set((s) => {
      const folders = removeFolderFromTree(s.folders, id);
      const notes = s.notes.filter((n) => !noteIdsToDelete.has(n.id));

      let selectedNoteIds = s.selectedNoteIds.filter((id) => !noteIdsToDelete.has(id));
      let lastSelectedNoteId = s.lastSelectedNoteId;
      let selectedFolderId = s.selectedFolderId;

      const selectionAffected =
        isFolderInsideDeleted(s.folders, id, s.selectedFolderId) ||
        s.selectedNoteIds.some((noteId) => noteIdsToDelete.has(noteId));

      if (selectionAffected) {
        selectedFolderId = folders[0]?.id ?? null;
        const fallbackId = selectedFolderId
          ? (findFolderById(folders, selectedFolderId)?.notes[0]?.id ?? null)
          : null;
        selectedNoteIds = fallbackId ? [fallbackId] : [];
        lastSelectedNoteId = fallbackId;
      }

      return {
        folders,
        notes,
        selectedNoteIds,
        lastSelectedNoteId,
        selectedFolderId,
        openTabs: s.openTabs.filter((tid) => !noteIdsToDelete.has(tid)),
      };
    });
  },

  setActiveTask: (id) => set({ activeTaskId: id }),

  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  toggleFocusMode: () => set((s) => ({ focusMode: !s.focusMode })),

  setNoteSidebarMode: (mode) => {
    localStorage.setItem("inkwell-note-sidebar-mode", mode);
    set({ noteSidebarMode: mode });
  },

  setActiveBrainstormId: (id) => set({ activeBrainstormId: id }),
  createBrainstorm: (title = "Untitled brainstorm") => {
    const id = genId("brainstorm");
    const now = new Date().toISOString();
    const first: BrainstormNode = { id: genId("bn"), text: "", children: [] };
    set((s) => ({
      brainstorms: [...s.brainstorms, { id, title, createdAt: now, updatedAt: now, root: [first] }],
      activeBrainstormId: id,
    }));
    saveBrainstorms(true);
    return id;
  },
  renameBrainstorm: (id, title) => {
    set((s) => ({
      brainstorms: s.brainstorms.map((b) =>
        b.id === id ? { ...b, title, updatedAt: new Date().toISOString() } : b,
      ),
    }));
    saveBrainstorms();
  },
  deleteBrainstorm: (id) => {
    set((s) => {
      const remaining = s.brainstorms.filter((b) => b.id !== id);
      return {
        brainstorms: remaining,
        activeBrainstormId:
          s.activeBrainstormId === id ? (remaining[0]?.id ?? null) : s.activeBrainstormId,
      };
    });
    saveBrainstorms(true);
  },
  setBrainstormRoot: (id, root, relations) => {
    set((s) => ({
      brainstorms: s.brainstorms.map((b) =>
        b.id === id
          ? { ...b, root, ...(relations ? { relations } : {}), updatedAt: new Date().toISOString() }
          : b,
      ),
    }));
    saveBrainstorms();
  },
  addBrainstorms: (items) => {
    if (items.length === 0) return;
    set((s) => ({
      brainstorms: [...s.brainstorms, ...items],
      activeBrainstormId: items[0].id,
    }));
    saveBrainstorms(true);
  },
  openCalendarEvent: (id) => set({ calendarFocusId: id, activeView: "calendar" }),
  clearCalendarFocus: () => set({ calendarFocusId: null }),
  addCalendarEvent: (event) => {
    const id = genId("cal");
    set((s) => ({ calendarEvents: [...s.calendarEvents, { done: false, ...event, id }] }));
    saveCalendar();
    scheduleMacSync();
    return id;
  },
  updateCalendarEvent: (id, patch) => {
    set((s) => ({
      calendarEvents: s.calendarEvents.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
    saveCalendar();
    // Ticking off, reordering and recolouring never leave the planner.
    if (Object.keys(patch).some((k) => k !== "done" && k !== "order" && k !== "color"))
      scheduleMacSync();
  },
  deleteCalendarEvent: (id) => {
    const link = get().calendarEvents.find((e) => e.id === id)?.mac;
    set((s) => ({ calendarEvents: s.calendarEvents.filter((e) => e.id !== id) }));
    saveCalendar(true);
    if (link && !link.readOnly && get().macCalendar.enabled) {
      macDeleteEvent(link.id).catch((e) => set({ macCalendarError: String(e) }));
    }
  },

  setMacCalendarEnabled: async (enabled) => {
    const cfg = get().macCalendar;
    if (!enabled) {
      const next = { ...cfg, enabled: false };
      saveMacCalendarConfig(next);
      // Events mirrored from other calendars go; the ones in the "Inkwell" calendar stay.
      set((s) => ({
        macCalendar: next,
        macCalendarError: null,
        calendarEvents: s.calendarEvents.filter((e) => !isImported(e, cfg.inkwellId)),
      }));
      saveCalendar();
      return;
    }
    if (!macCalendarSupported) {
      set({ macCalendarError: tr("store.syncingWithCalendarIsOnly") });
      return;
    }
    try {
      let access = await macStatus();
      if (access === "notDetermined") {
        await macRequestAccess();
        access = await macStatus();
      }
      set({ macCalendarAccess: access });
      if (access !== "authorized") {
        set({ macCalendarError: tr("store.calendarAccessWasntGrantedAllow") });
        return;
      }
      const [calendars, mine] = await Promise.all([macListCalendars(), macEnsureInkwellCalendar()]);
      const next = { enabled: true, hiddenIds: cfg.hiddenIds, inkwellId: mine.id };
      saveMacCalendarConfig(next);
      set({ macCalendar: next, macCalendars: calendars, macCalendarError: null });
      await get().syncMacCalendar();
    } catch (e) {
      set({ macCalendarError: String(e) });
    }
  },
  setMacCalendarHidden: (ids) => {
    const next = { ...get().macCalendar, hiddenIds: ids };
    saveMacCalendarConfig(next);
    set({ macCalendar: next });
    scheduleMacSync(300);
  },
  refreshMacCalendars: async () => {
    try {
      set({ macCalendars: await macListCalendars() });
    } catch (e) {
      set({ macCalendarError: String(e) });
    }
  },
  syncMacCalendar: async () => {
    const cfg = get().macCalendar;
    if (!cfg.enabled || !macCalendarSupported) return;
    if (macSyncRunning) {
      macSyncAgain = true;
      return;
    }
    macSyncRunning = true;
    set({ macCalendarSyncing: true });
    try {
      await calendarLoad;
      // Saved as soon as an event reaches Calendar, so an interrupted sync never recreates it.
      const applyUpdate = (e: CalendarEvent, u: SyncUpdate): CalendarEvent => {
        // Edited since the plan was made: keep the edit and let the next sync send it.
        const untouched = signature(e) === u.base;
        return {
          ...e,
          ...(untouched && { ...u.fields, ...(u.color && { color: u.color }) }),
          mac: u.mac,
        };
      };
      const plan = await withTimeout(
        planSync(get().calendarEvents, cfg, (id, u) => {
          set((s) => ({
            calendarEvents: s.calendarEvents.map((e) => (e.id === id ? applyUpdate(e, u) : e)),
          }));
          saveCalendar(true);
        }),
        60_000,
      );
      // Turned off while syncing: still record the links of events just pushed, but import nothing.
      if (!get().macCalendar.enabled) {
        plan.add = [];
        plan.remove.clear();
      }
      if (plan.remove.size || plan.update.size || plan.add.length) {
        set((s) => {
          const kept = s.calendarEvents.flatMap((e) => {
            if (plan.remove.has(e.id)) return [];
            const u = plan.update.get(e.id);
            return [u ? applyUpdate(e, u) : e];
          });
          return {
            calendarEvents: [...kept, ...plan.add.map((a) => ({ ...a, id: genId("cal") }))],
          };
        });
        saveCalendar(true);
      }
      if (plan.inkwellId !== cfg.inkwellId && get().macCalendar.enabled) {
        const next = { ...get().macCalendar, inkwellId: plan.inkwellId };
        saveMacCalendarConfig(next);
        set({ macCalendar: next });
      }
      set({
        macCalendarError: plan.error,
        macCalendarLastSync: Date.now(),
        macCalendarSummary: `${plan.summary}; added ${plan.add.length}, removed ${plan.remove.size}`,
      });
    } catch (e) {
      set({ macCalendarError: String(e) });
    } finally {
      macSyncRunning = false;
      set({ macCalendarSyncing: false });
      if (macSyncAgain) {
        macSyncAgain = false;
        scheduleMacSync(300);
      }
    }
  },
  openBrainstormRefDialog: (pos) =>
    set({ brainstormRefRequest: { pos, ...activeEditorTarget(get()) } }),
  closeBrainstormRefDialog: () => set({ brainstormRefRequest: null }),

  setActiveView: (view) => set({ activeView: view }),

  setSaveStatus: (status) => set({ saveStatus: status }),
  setSaveError: (message) => set({ saveError: message }),

  toggleSubtask: (taskId, subtaskId) => {
    set((s) => ({
      tasks: s.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              subtasks: t.subtasks.map((st: Subtask) =>
                st.id === subtaskId ? { ...st, completed: !st.completed } : st,
              ),
            }
          : t,
      ),
    }));
  },

  addSubtask: (taskId, title) => {
    const newSub: Subtask = {
      id: genId("sub"),
      title,
      completed: false,
    };
    set((s) => ({
      tasks: s.tasks.map((t) =>
        t.id === taskId ? { ...t, subtasks: [...t.subtasks, newSub] } : t,
      ),
    }));
  },

  addNoteLink: (noteId, item) => {
    const updateNote = (n: Note) => {
      if (n.id !== noteId) return n;
      const already = (n.linkedItems ?? []).some((l) => l.id === item.id && l.type === item.type);
      if (already) return n;
      return { ...n, linkedItems: [...(n.linkedItems ?? []), item] };
    };
    set((s) => {
      const notes = s.notes.map(updateNote);
      const updated = notes.find((n) => n.id === noteId);
      if (updated && s.vaultPath) {
        writeNoteMeta(s.vaultPath, noteId, {
          attachments: updated.attachments,
          linkedItems: updated.linkedItems,
        }).catch(console.error);
      }
      return {
        notes,
        folders: updateFolderNotes(s.folders, noteId, updateNote),
      };
    });
  },

  removeNoteLink: (noteId, itemId) => {
    const updateNote = (n: Note) =>
      n.id !== noteId
        ? n
        : {
            ...n,
            linkedItems: (n.linkedItems ?? []).filter((l) => l.id !== itemId),
          };
    set((s) => {
      const notes = s.notes.map(updateNote);
      const updated = notes.find((n) => n.id === noteId);
      if (updated && s.vaultPath) {
        writeNoteMeta(s.vaultPath, noteId, {
          attachments: updated.attachments,
          linkedItems: updated.linkedItems,
        }).catch(console.error);
      }
      return {
        notes,
        folders: updateFolderNotes(s.folders, noteId, updateNote),
      };
    });
  },

  addAttachment: (noteId, attachment) => {
    const updateNote = (n: Note) =>
      n.id !== noteId ? n : { ...n, attachments: [...(n.attachments ?? []), attachment] };
    set((s) => {
      const notes = s.notes.map(updateNote);
      const updated = notes.find((n) => n.id === noteId);
      if (updated && s.vaultPath) {
        writeNoteMeta(s.vaultPath, noteId, {
          attachments: updated.attachments,
          linkedItems: updated.linkedItems,
        }).catch(console.error);
      }
      return {
        notes,
        folders: updateFolderNotes(s.folders, noteId, updateNote),
      };
    });
  },

  removeAttachment: (noteId, attachmentId) => {
    const updateNote = (n: Note) =>
      n.id !== noteId
        ? n
        : {
            ...n,
            attachments: (n.attachments ?? []).filter((a) => a.id !== attachmentId),
          };
    set((s) => {
      const notes = s.notes.map(updateNote);
      const updated = notes.find((n) => n.id === noteId);
      if (updated && s.vaultPath) {
        writeNoteMeta(s.vaultPath, noteId, {
          attachments: updated.attachments,
          linkedItems: updated.linkedItems,
        }).catch(console.error);
      }
      return {
        notes,
        folders: updateFolderNotes(s.folders, noteId, updateNote),
      };
    });
  },

  // ─── Board actions ──────────────────────────────────────────────────────────

  createBoard: (name) => {
    const boardId = genId("board");
    const colDefs = [
      { name: "To Do", color: "blue" },
      { name: "In Progress", color: "amber" },
      { name: "In Review", color: "red" },
      { name: "Done", color: "green" },
    ];
    const columns: BoardColumn[] = colDefs.map((def) => ({
      id: genId("col"),
      boardId,
      name: def.name,
      color: def.color,
      taskIds: [],
    }));
    const board: Board = {
      id: boardId,
      name,
      columnIds: columns.map((c) => c.id),
    };
    set((s) => ({
      boards: [...s.boards, board],
      boardColumns: [...s.boardColumns, ...columns],
      activeBoardId: boardId,
    }));
    const { vaultPath, boards, boardColumns, boardTasks } = get();
    flushBoards(vaultPath, boards, boardColumns, boardTasks);
  },

  deleteBoard: (id) => {
    set((s) => {
      const remaining = s.boards.filter((b) => b.id !== id);
      return {
        boards: remaining,
        boardColumns: s.boardColumns.filter((c) => c.boardId !== id),
        boardTasks: s.boardTasks.filter((t) => t.boardId !== id),
        activeBoardId: remaining[0]?.id ?? null,
      };
    });
    const { vaultPath, boards, boardColumns, boardTasks } = get();
    flushBoards(vaultPath, boards, boardColumns, boardTasks);
  },

  setBoardBackground: (boardId, background) => {
    set((s) => ({
      boards: s.boards.map((b) => {
        if (b.id !== boardId) return b;
        const { background: _old, ...rest } = b;
        return background ? { ...rest, background } : rest;
      }),
    }));
    const { vaultPath, boards, boardColumns, boardTasks } = get();
    flushBoards(vaultPath, boards, boardColumns, boardTasks);
  },

  setActiveBoardId: (id) => set({ activeBoardId: id }),

  setActiveBoardTaskId: (id) => set({ activeBoardTaskId: id }),

  addBoardColumn: (boardId, name) => {
    const colId = genId("col");
    const column: BoardColumn = {
      id: colId,
      boardId,
      name,
      color: "blue",
      taskIds: [],
    };
    set((s) => ({
      boardColumns: [...s.boardColumns, column],
      boards: s.boards.map((b) =>
        b.id === boardId ? { ...b, columnIds: [...b.columnIds, colId] } : b,
      ),
    }));
    const { vaultPath, boards, boardColumns, boardTasks } = get();
    flushBoards(vaultPath, boards, boardColumns, boardTasks);
  },

  renameBoardColumn: (columnId, name) => {
    set((s) => ({
      boardColumns: s.boardColumns.map((c) => (c.id === columnId ? { ...c, name } : c)),
    }));
    const { vaultPath, boards, boardColumns, boardTasks } = get();
    flushBoards(vaultPath, boards, boardColumns, boardTasks);
  },

  deleteBoardColumn: (columnId) => {
    set((s) => {
      const column = s.boardColumns.find((c) => c.id === columnId);
      if (!column) return {};
      return {
        boardColumns: s.boardColumns.filter((c) => c.id !== columnId),
        boardTasks: s.boardTasks.filter((t) => t.columnId !== columnId),
        boards: s.boards.map((b) =>
          b.id === column.boardId
            ? { ...b, columnIds: b.columnIds.filter((id) => id !== columnId) }
            : b,
        ),
      };
    });
    const { vaultPath, boards, boardColumns, boardTasks } = get();
    flushBoards(vaultPath, boards, boardColumns, boardTasks);
  },

  reorderBoardColumns: (boardId, columnIds) => {
    set((s) => ({
      boards: s.boards.map((b) => (b.id === boardId ? { ...b, columnIds } : b)),
    }));
    const { vaultPath, boards, boardColumns, boardTasks } = get();
    flushBoards(vaultPath, boards, boardColumns, boardTasks);
  },

  createBoardTask: (columnId, title, priority = "medium") => {
    const column = get().boardColumns.find((c) => c.id === columnId);
    if (!column) return;
    const taskId = genId("btask");
    const task: BoardTask = {
      id: taskId,
      boardId: column.boardId,
      columnId,
      title,
      description: "",
      priority,
      tags: [],
      subtasks: [],
      comments: [],
      createdAt: new Date().toISOString(),
    };
    set((s) => ({
      boardTasks: [...s.boardTasks, task],
      boardColumns: s.boardColumns.map((c) =>
        c.id === columnId ? { ...c, taskIds: [...c.taskIds, taskId] } : c,
      ),
    }));
    const { vaultPath, boards, boardColumns, boardTasks } = get();
    flushBoards(vaultPath, boards, boardColumns, boardTasks);
    logTask("created", task);
  },

  updateBoardTask: (taskId, updates) => {
    const before = get().boardTasks.find((t) => t.id === taskId);
    set((s) => {
      const task = s.boardTasks.find((t) => t.id === taskId);
      if (!task) return {};
      const newTask = { ...task, ...updates };
      // If columnId changed, move task between column arrays
      if (updates.columnId && updates.columnId !== task.columnId) {
        const columns = s.boardColumns.map((c) => {
          if (c.id === task.columnId)
            return { ...c, taskIds: c.taskIds.filter((id) => id !== taskId) };
          if (c.id === updates.columnId) return { ...c, taskIds: [...c.taskIds, taskId] };
          return c;
        });
        return {
          boardTasks: s.boardTasks.map((t) => (t.id === taskId ? newTask : t)),
          boardColumns: columns,
        };
      }
      return {
        boardTasks: s.boardTasks.map((t) => (t.id === taskId ? newTask : t)),
      };
    });
    const { vaultPath, boards, boardColumns, boardTasks } = get();
    flushBoards(vaultPath, boards, boardColumns, boardTasks);
    if (!before) return;
    const after = { ...before, ...updates };
    logTaskMove(before, after.columnId, after.title);
    const edited = Object.entries(updates).some(
      ([k, v]) =>
        k !== "columnId" && JSON.stringify(v) !== JSON.stringify(before[k as keyof BoardTask]),
    );
    if (edited) logTask("updated", after);
  },

  deleteBoardTask: (taskId) => {
    const before = get().boardTasks.find((t) => t.id === taskId);
    set((s) => {
      const task = s.boardTasks.find((t) => t.id === taskId);
      if (!task) return {};
      return {
        boardTasks: s.boardTasks.filter((t) => t.id !== taskId),
        boardColumns: s.boardColumns.map((c) =>
          c.id === task.columnId ? { ...c, taskIds: c.taskIds.filter((id) => id !== taskId) } : c,
        ),
      };
    });
    const { vaultPath, boards, boardColumns, boardTasks } = get();
    flushBoards(vaultPath, boards, boardColumns, boardTasks);
    if (before) logTask("deleted", before);
  },

  addBoardTaskSubtask: (taskId, title) => {
    const sub: Subtask = { id: genId("bsub"), title, completed: false };
    set((s) => ({
      boardTasks: s.boardTasks.map((t) =>
        t.id === taskId ? { ...t, subtasks: [...t.subtasks, sub] } : t,
      ),
    }));
    const { vaultPath, boards, boardColumns, boardTasks } = get();
    flushBoards(vaultPath, boards, boardColumns, boardTasks);
    const task = boardTasks.find((t) => t.id === taskId);
    if (task) logTask("updated", task);
  },

  toggleBoardTaskSubtask: (taskId, subtaskId) => {
    set((s) => ({
      boardTasks: s.boardTasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              subtasks: t.subtasks.map((st) =>
                st.id === subtaskId ? { ...st, completed: !st.completed } : st,
              ),
            }
          : t,
      ),
    }));
    const { vaultPath, boards, boardColumns, boardTasks } = get();
    flushBoards(vaultPath, boards, boardColumns, boardTasks);
    const task = boardTasks.find((t) => t.id === taskId);
    if (task) logTask("updated", task);
  },

  deleteBoardTaskSubtask: (taskId, subtaskId) => {
    set((s) => ({
      boardTasks: s.boardTasks.map((t) =>
        t.id === taskId ? { ...t, subtasks: t.subtasks.filter((st) => st.id !== subtaskId) } : t,
      ),
    }));
    const { vaultPath, boards, boardColumns, boardTasks } = get();
    flushBoards(vaultPath, boards, boardColumns, boardTasks);
    const task = boardTasks.find((t) => t.id === taskId);
    if (task) logTask("updated", task);
  },

  addBoardTaskComment: (taskId, content) => {
    const comment: BoardComment = {
      id: genId("bcmt"),
      author: "You",
      avatar: "Y",
      content,
      createdAt: new Date().toISOString(),
    };
    set((s) => ({
      boardTasks: s.boardTasks.map((t) =>
        t.id === taskId ? { ...t, comments: [...(t.comments ?? []), comment] } : t,
      ),
    }));
    const { vaultPath, boards, boardColumns, boardTasks } = get();
    flushBoards(vaultPath, boards, boardColumns, boardTasks);
    const task = boardTasks.find((t) => t.id === taskId);
    if (task) logTask("commented", task);
  },

  moveBoardTask: (taskId, toColumnId, beforeTaskId = null) => {
    const before = get().boardTasks.find((t) => t.id === taskId);
    set((s) => {
      const task = s.boardTasks.find((t) => t.id === taskId);
      if (!task) return {};
      const fromColumnId = task.columnId;
      const columns = s.boardColumns.map((c) => {
        if (c.id === fromColumnId && c.id !== toColumnId) {
          return { ...c, taskIds: c.taskIds.filter((id) => id !== taskId) };
        }
        if (c.id === toColumnId) {
          const filtered = c.taskIds.filter((id) => id !== taskId);
          if (beforeTaskId === null) return { ...c, taskIds: [...filtered, taskId] };
          const idx = filtered.indexOf(beforeTaskId);
          const inserted =
            idx === -1
              ? [...filtered, taskId]
              : [...filtered.slice(0, idx), taskId, ...filtered.slice(idx)];
          return { ...c, taskIds: inserted };
        }
        return c;
      });
      return {
        boardColumns: columns,
        boardTasks: s.boardTasks.map((t) => (t.id === taskId ? { ...t, columnId: toColumnId } : t)),
      };
    });
    const { vaultPath, boards, boardColumns, boardTasks } = get();
    flushBoards(vaultPath, boards, boardColumns, boardTasks);
    if (before) logTaskMove(before, toColumnId, before.title);
  },

  setSharedVault: (shared) =>
    set((s) => ({
      sharedVault: shared,
      syncStatus: shared ? (s.sharedVault ? s.syncStatus : "syncing") : "idle",
    })),
  setSyncStatus: (status) => set({ syncStatus: status }),
  setPeers: (peers) => set({ peers }),
  setSyncProgress: (rows) => set({ syncProgress: rows }),
  setCollabNotice: (notice) => set({ collabNotice: notice }),

  applyRemoteBoardsUpdate: (boards, boardColumns, boardTasks) => {
    set({ boards, boardColumns, boardTasks });
    const { vaultPath } = get();
    flushBoards(vaultPath, boards, boardColumns, boardTasks);
  },

  // ─── Git sync ───────────────────────────────────────────────────────────────

  refreshVaultFromDisk: async (opts) => {
    const { vaultPath } = get();
    if (!vaultPath) return;
    const read = await readVaultFS(vaultPath);
    if (!read || get().vaultPath !== vaultPath) return;

    set((s) => {
      let data = read;
      // External files are listed in app.json, which can lag behind the store
      // (e.g. the window-focus rescan fires while the Open File dialog is still
      // closing, before the new entry is written). Don't let a rescan drop a
      // file that's currently open in memory.
      const missingExternal = s.notes.filter(
        (n) => n.external && !read.notes.some((m) => m.id === n.id),
      );
      if (missingExternal.length) data = { ...data, notes: [...data.notes, ...missingExternal] };
      const adopt = opts?.adoptContentFor;
      if (adopt) {
        // Keep in-memory bodies for notes whose file wasn't named as changed —
        // disk may lag the store by an in-flight write, and in a shared vault
        // note bodies arrive through the sync session, not the filesystem.
        const current = new Map(s.notes.map((n) => [n.id, n]));
        const keep = (n: Note): Note => {
          const cur = current.get(n.id);
          if (!cur || adopt.has(n.path)) return n;
          return {
            ...n,
            content: cur.content,
            title: cur.title,
            wordCount: cur.wordCount,
            updatedAt: cur.updatedAt,
          };
        };
        const remap = (fs: Folder[]): Folder[] =>
          fs.map((f) => ({ ...f, notes: f.notes.map(keep), children: remap(f.children) }));
        data = { ...data, notes: data.notes.map(keep), folders: remap(read.folders) };
      }

      // A rescan reads every folder as collapsed; carry over what the user has open.
      const expanded = new Map<string, boolean>();
      const collect = (fs: Folder[]) =>
        fs.forEach((f) => {
          expanded.set(f.id, f.expanded);
          collect(f.children);
        });
      collect(s.folders);
      const restoreExpanded = (fs: Folder[]): Folder[] =>
        fs.map((f) => ({
          ...f,
          expanded: expanded.get(f.id) ?? f.expanded,
          children: restoreExpanded(f.children),
        }));
      data = { ...data, folders: restoreExpanded(data.folders) };

      const primaryId = s.lastSelectedNoteId ?? s.selectedNoteIds[0] ?? null;
      const currentPrimary = primaryId ? s.notes.find((n) => n.id === primaryId) : undefined;
      const incomingPrimary = primaryId ? data.notes.find((n) => n.id === primaryId) : undefined;

      // The note currently open in the editor is the one place an external
      // change landing mid-edit would be visible/surprising — don't silently
      // overwrite it. Everything else is safe to fold in as-is.
      if (currentPrimary && incomingPrimary && incomingPrimary.content !== currentPrimary.content) {
        return {
          folders: data.folders,
          notes: data.notes.map((n) => (n.id === primaryId ? currentPrimary : n)),
          tasks: data.tasks,
          boards: data.boards,
          boardColumns: data.boardColumns,
          boardTasks: data.boardTasks,
          conflictNoteId: primaryId,
          conflictDiskContent: incomingPrimary.content,
        };
      }

      return {
        folders: data.folders,
        notes: data.notes,
        tasks: data.tasks,
        boards: data.boards,
        boardColumns: data.boardColumns,
        boardTasks: data.boardTasks,
      };
    });
  },

  resolveConflictKeepMine: () => {
    const { conflictNoteId, notes } = get();
    if (!conflictNoteId) return;
    const note = notes.find((n) => n.id === conflictNoteId);
    if (note) writeNoteFile(note).catch(console.error);
    set({ conflictNoteId: null, conflictDiskContent: null });
  },

  resolveConflictReloadFromDisk: () => {
    const { conflictNoteId, conflictDiskContent, applyRemoteNoteUpdate } = get();
    if (!conflictNoteId || conflictDiskContent == null) return;
    applyRemoteNoteUpdate(conflictNoteId, conflictDiskContent);
    set({ conflictNoteId: null, conflictDiskContent: null });
  },

  setGitSyncEnabled: async (enabled, remoteUrl) => {
    const { vaultPath } = get();
    if (!vaultPath) return;
    set({ gitSyncEnabled: enabled, gitSyncError: null });
    try {
      if (enabled) {
        if (!(await isGitRepo(vaultPath))) {
          await gitInit(vaultPath);
        }
        // Independent of whether init just ran — a repo that already existed
        // (e.g. from an earlier attempt) may still be missing a remote, or
        // have the wrong one.
        if (remoteUrl && remoteUrl.trim()) {
          await setGitRemote(vaultPath, remoteUrl);
        }
      }
      const existing = (await readAppData(vaultPath)) ?? {
        version: 1,
        tasks: [],
        boards: [],
        boardColumns: [],
        boardTasks: [],
        noteMeta: {},
      };
      await writeAppData(vaultPath, { ...existing, gitSyncEnabled: enabled });
    } catch (e) {
      console.error("[inkwell] git sync enable failed:", e);
      set({ gitSyncEnabled: false, gitSyncStatus: "error", gitSyncError: describeError(e) });
      return;
    }
    // Flipping the toggle on is the one moment sync should fire immediately,
    // rather than waiting for the next focus-regain/vault-open/manual click —
    // otherwise "enable + add a remote" visibly does nothing until some other
    // trigger happens to fire.
    if (enabled) get().syncNow().catch(console.error);
  },

  updateGitRemote: async (remoteUrl) => {
    const { vaultPath } = get();
    if (!vaultPath || !remoteUrl.trim()) return;
    set({ gitSyncError: null });
    try {
      if (!(await isGitRepo(vaultPath))) await gitInit(vaultPath);
      await setGitRemote(vaultPath, remoteUrl);
    } catch (e) {
      console.error("[inkwell] setting git remote failed:", e);
      set({ gitSyncStatus: "error", gitSyncError: describeError(e) });
      return;
    }
    get().syncNow().catch(console.error);
  },

  setGitAutoCommit: (enabled) => {
    const { vaultPath } = get();
    set({ gitAutoCommit: enabled });
    if (!vaultPath) return;
    readAppData(vaultPath)
      .then((existing) => {
        const base = existing ?? {
          version: 1,
          tasks: [],
          boards: [],
          boardColumns: [],
          boardTasks: [],
          noteMeta: {},
        };
        writeAppData(vaultPath, { ...base, gitAutoCommit: enabled }).catch(console.error);
      })
      .catch(console.error);
  },

  syncNow: async () => {
    const { vaultPath, gitSyncEnabled } = get();
    if (!vaultPath || !gitSyncEnabled) return;
    set({ gitSyncStatus: "syncing", gitSyncError: null });
    try {
      if (!(await isGitRepo(vaultPath))) {
        set({ gitSyncStatus: "error", gitSyncError: tr("store.notAGitRepositoryYet") });
        return;
      }

      const dirty = (await gitStatus(vaultPath)).trim().length > 0;
      console.log("[inkwell:git] sync: dirty =", dirty);
      if (dirty) {
        await gitAddAll(vaultPath);
        await gitCommit(vaultPath, `inkwell: sync — ${new Date().toLocaleString()}`);
      }

      const remote = await gitRemoteUrl(vaultPath);
      console.log("[inkwell:git] sync: remote =", remote);
      if (!remote) {
        // Local-only repo (no remote configured yet) — commits are enough.
        set({ gitSyncStatus: "idle", lastSyncedAt: new Date() });
        return;
      }

      const branch = await gitCurrentBranch(vaultPath);
      console.log("[inkwell:git] sync: branch =", branch);
      if (!branch) {
        // No commits yet — nothing to push, and nothing to pull onto.
        set({ gitSyncStatus: "idle", lastSyncedAt: new Date() });
        return;
      }

      // Pull only if the branch already exists on the remote — a brand-new
      // repo (or the first sync after adding a remote) has nothing to pull
      // yet, and `git pull` would fail since no upstream tracking is set
      // until the first push.
      const remoteHasBranch = await gitHasRemoteBranch(vaultPath, branch);
      console.log("[inkwell:git] sync: remote has branch =", remoteHasBranch, "— about to push");
      if (remoteHasBranch) {
        const { conflict } = await gitPull(vaultPath, branch);
        if (conflict) {
          set({ gitSyncStatus: "conflict" });
          return;
        }
        await get().refreshVaultFromDisk();
      }
      await gitPush(vaultPath, branch);
      set({ gitSyncStatus: "idle", lastSyncedAt: new Date() });
    } catch (e) {
      console.error("[inkwell] git sync failed:", e);
      set({ gitSyncStatus: "error", gitSyncError: describeError(e) });
    }
  },

  autoCommitIfDue: async () => {
    const { vaultPath, gitSyncEnabled, gitAutoCommit } = get();
    if (!vaultPath || !gitSyncEnabled || !gitAutoCommit) return;
    try {
      if (!(await isGitRepo(vaultPath))) return;
      const dirty = (await gitStatus(vaultPath)).trim().length > 0;
      if (!dirty) return;
      await gitAddAll(vaultPath);
      await gitCommit(vaultPath, `inkwell: auto-commit — ${new Date().toLocaleString()}`);
      set({ gitSyncStatus: "dirty" });
    } catch (e) {
      console.error("[inkwell] auto-commit failed:", e);
    }
  },
}));

// Keep older navigation entry points (file tree, links, search, external files) pane-aware.
useAppStore.subscribe((state, previous) => {
  const patch = reconcileNoteWorkspace(state, previous) ?? {};
  const panes = patch.notePanes ?? state.notePanes;
  const owns = (target: EditorTarget) =>
    panes.some((p) => p.id === target.paneId && p.activeNoteId === target.noteId);
  if (state.chartInsertRequest && !owns(state.chartInsertRequest)) patch.chartInsertRequest = null;
  if (state.boardRefRequest && !owns(state.boardRefRequest)) patch.boardRefRequest = null;
  if (state.brainstormRefRequest && !owns(state.brainstormRefRequest))
    patch.brainstormRefRequest = null;
  if (Object.keys(patch).length) useAppStore.setState(patch);
});
