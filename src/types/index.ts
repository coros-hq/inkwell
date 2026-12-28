export interface LinkedItem {
  type: 'note' | 'board'
  id: string
}

export interface Note {
  id: string
  title: string
  content: string
  path: string
  folder: string | null
  tags: string[]
  pinned: boolean
  /** Id of the parent note when this note is nested under another; null/undefined for top-level notes. */
  parentId?: string | null
  createdAt: Date
  updatedAt: Date
  /** The file has no `created:` date, so `createdAt` is only when it was loaded. */
  undated?: boolean
  wordCount: number
  attachments: Attachment[]
  linkedItems: LinkedItem[]
  /** True for a standalone .md file opened from outside the vault tree (see vault.ts "External files"). */
  external?: boolean
  /** For external notes: extra directory to search when resolving embeds/images that live in the note's own source vault, not this one. */
  searchRoot?: string
}

export interface Folder {
  id: string
  name: string
  path: string
  parentId: string | null
  children: Folder[]
  notes: Note[]
  expanded: boolean
}

export interface Attachment {
  id: string
  name: string
  path: string
  size: number
  type: 'pdf' | 'image' | 'video' | 'other'
}

export interface Task {
  id: string
  title: string
  description: string
  status: 'todo' | 'in-progress' | 'in-review' | 'done'
  priority: 'low' | 'medium' | 'high'
  tags: string[]
  assignee?: string
  assigneeAvatar?: string
  dueDate?: Date
  subtasks: Subtask[]
  comments: Comment[]
}

export interface Subtask {
  id: string
  title: string
  completed: boolean
}

export interface Comment {
  id: string
  author: string
  avatar: string
  content: string
  createdAt: Date
}

/** Normal = single-pane WYSIWYG editor. Markdown = resizable raw-source + preview split. */
/** `view` is a read-only rendered view; it is never saved as a note's remembered mode. */
export type EditorMode = 'normal' | 'markdown' | 'view'
export type ActiveView = 'notes' | 'board' | 'canvas' | 'brainstorm' | 'calendar' | 'trash'

// ─── Board system ─────────────────────────────────────────────────────────────

/** Wallpaper behind a board. `image.path` is relative to the vault root. */
export type BoardBackground =
  | { type: 'color'; value: string }
  | { type: 'gradient'; value: string }
  | { type: 'image'; path: string }

export interface Board {
  id: string
  name: string
  columnIds: string[]  // ordered
  background?: BoardBackground
}

export interface BoardColumn {
  id: string
  boardId: string
  name: string
  color: string  // 'blue' | 'amber' | 'green' | 'red' | 'purple' | 'gray'
  taskIds: string[]  // ordered
}

export interface BoardComment {
  id: string
  author: string
  avatar: string
  content: string
  createdAt: string  // ISO date string
}

export interface BoardTask {
  id: string
  boardId: string
  columnId: string
  title: string
  description: string
  priority: 'low' | 'medium' | 'high'
  tags: string[]
  assignee?: string
  dueDate?: string  // ISO date string
  subtasks: Subtask[]
  comments: BoardComment[]
  createdAt: string  // ISO date string
}

// ─── Brainstorm (personal outliner) ───────────────────────────────────────────

export interface BrainstormNode {
  id: string
  text: string
  collapsed?: boolean
  children: BrainstormNode[]
}

/** A cross-link between two nodes that aren't (necessarily) parent and child, like an XMind relationship. */
export interface BrainstormRelation {
  id: string
  from: string
  to: string
  label?: string
}

export interface Brainstorm {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  root: BrainstormNode[]
  relations?: BrainstormRelation[]
}

// ─── Calendar (personal weekly planner) ───────────────────────────────────────

export interface CalendarEvent {
  id: string
  title: string
  date: string        // local calendar day, YYYY-MM-DD
  endDate?: string    // last day (inclusive) of a multi-day event; omitted for single-day
  startTime?: string  // HH:MM, omitted for all-day items
  endTime?: string    // HH:MM
  color?: string      // key into the calendar palette
  notes?: string
  done: boolean
  order?: number      // position among a day's all-day cards (lower first)
  mac?: MacLink       // set when the event is mirrored in the macOS Calendar app
}

/** Link between a CalendarEvent and its EventKit counterpart. */
export interface MacLink {
  id: string          // EventKit identifier
  calendarId: string
  sig: string         // content at the last sync; tells which side changed since
  readOnly?: boolean  // recurring / spans midnight / read-only calendar: never written back
}
