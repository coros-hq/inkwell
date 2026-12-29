import { MARKDOWN_IMAGE_RE, imageRef, loadNoteImage } from './noteImages'
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { autocompletion, startCompletion } from '@codemirror/autocomplete'
import type { CompletionContext, CompletionResult } from '@codemirror/autocomplete'
import { ViewPlugin, Decoration, WidgetType, EditorView } from '@codemirror/view'
import type { DecorationSet, ViewUpdate } from '@codemirror/view'
import { StateField } from '@codemirror/state'
import type { Range, EditorState } from '@codemirror/state'
import katex from 'katex'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  LayoutTemplate, Tag,
  Bold, ChartColumn, Info, MessageSquareWarning, OctagonAlert, TriangleAlert, CircleCheck, Code, Heading1, Heading2, Heading3, Highlighter, Italic, Lightbulb,
  List, ListOrdered, Minus, PanelTop, Play, Quote, SquareCheck, SquareKanban, Table, Table2, type LucideIcon,
} from 'lucide-react'
import { createRoot, type Root } from 'react-dom/client'
import { useAppStore } from '../store/useAppStore'
import { MarkdownChart } from '../components/editor/MarkdownChart'
import { MermaidBlock } from '../components/editor/MermaidBlock'
import { TabsBlock } from '../components/editor/TabsBlock'
import { tabsBlock, defaultTabsSpec } from './tabsBlock'
import { DataTable } from '../components/editor/DataTable'
import { BoardEmbed, TaskEmbed } from '../components/editor/BoardEmbeds'
import { BrainstormEmbed } from '../components/editor/BrainstormEmbed'
import { defaultTableSpec, tableBlock } from './dataTable'
import { WIKILINK_RE, NOTE_REF_RE } from './noteReferences'
import { ALERT_META, ALERT_TYPES, parseAlertType, ensureAlertStyles, type AlertType } from './alerts'
import { t as tr } from '../i18n'
import { formatBytes } from '../i18n/format'

// ─── Syntax Highlight Style ──────────────────────────────────────────────────

export const inkwellHighlightStyle = HighlightStyle.define([
  // One rule per level: a tag only keeps the LAST rule that names it, so a
  // shared weight/colour rule plus a per-level size rule loses the former.
  { tag: tags.heading1, fontWeight: '700', color: 'hsl(var(--accent))', fontSize: '1.5em' },
  { tag: tags.heading2, fontWeight: '700', color: 'hsl(var(--accent))', fontSize: '1.25em' },
  { tag: tags.heading3, fontWeight: '700', color: 'hsl(var(--accent))', fontSize: '1.1em' },
  { tag: [tags.heading4, tags.heading5, tags.heading6], fontWeight: '700', color: 'hsl(var(--accent))' },
  { tag: tags.strong, fontWeight: '700', color: 'hsl(var(--foreground))' },
  { tag: tags.emphasis, fontStyle: 'italic', color: 'hsl(var(--foreground))' },
  { tag: tags.strikethrough, textDecoration: 'line-through', color: 'hsl(var(--muted-foreground))' },
  { tag: tags.link, color: 'hsl(var(--accent))', textDecoration: 'underline' },
  { tag: tags.url, color: 'hsl(var(--accent))' },
  { tag: tags.monospace, fontFamily: 'monospace', color: 'hsl(var(--accent))', fontSize: '0.9em' },
  // Heading `##`, list `-`/`1.` and quote `>` markers pick up the accent.
  { tag: tags.processingInstruction, color: 'hsl(var(--accent))', opacity: '0.75' },
  { tag: tags.punctuation, color: 'hsl(var(--muted-foreground))', opacity: '0.6' },
  // Styled in globals.css (.cm-quote-text) so alert lines can override it.
  { tag: tags.quote, class: 'cm-quote-text' },
  { tag: tags.list, color: 'hsl(var(--foreground))' },
  { tag: tags.meta, color: 'hsl(var(--muted-foreground))' },
])

export const markdownHighlighting = syntaxHighlighting(inkwellHighlightStyle)

// Fenced code blocks embed a real language grammar (see `codeLanguages` on the
// markdown() extension in MarkdownEditor) whose tokens — keywords, strings,
// numbers, comments — aren't covered by inkwellHighlightStyle above. Both
// styles run as active (non-fallback) highlighters; CodeMirror emits the union
// of their classes, so this only adds colour for tags inkwellHighlightStyle
// leaves unstyled (keywords, strings, numbers, function/type names, …). It
// must NOT be registered with `{ fallback: true }` — a fallback highlighter is
// ignored entirely whenever any non-fallback one (markdownHighlighting) exists.
//
// Colours resolve from the shared --code-* CSS variables (see globals.css),
// which carry per-theme light/dark values. The previous One Dark palette was
// hard-coded for a dark editor and washed out to near-invisible on the app's
// light themes.
const codeTokenHighlightStyle = HighlightStyle.define([
  {
    tag: [
      tags.keyword, tags.controlKeyword, tags.moduleKeyword,
      tags.operatorKeyword, tags.definitionKeyword, tags.self,
    ],
    color: 'hsl(var(--code-kw))',
    fontWeight: '500',
  },
  {
    tag: [tags.string, tags.special(tags.string), tags.regexp, tags.character],
    color: 'hsl(var(--code-str))',
  },
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment],
    color: 'hsl(var(--code-cmt))',
    fontStyle: 'italic',
  },
  {
    tag: [
      tags.number, tags.integer, tags.float,
      tags.bool, tags.null, tags.atom,
    ],
    color: 'hsl(var(--code-num))',
  },
  {
    tag: [
      tags.function(tags.variableName), tags.function(tags.propertyName),
      tags.macroName,
    ],
    color: 'hsl(var(--code-fn))',
  },
  { tag: [tags.typeName, tags.className, tags.namespace], color: 'hsl(var(--code-type))' },
  { tag: [tags.meta, tags.annotation], color: 'hsl(var(--code-meta))' },
  { tag: [tags.propertyName, tags.attributeName], color: 'hsl(var(--foreground))' },
  { tag: tags.variableName, color: 'hsl(var(--foreground) / 0.9)' },
  {
    tag: [
      tags.operator, tags.punctuation, tags.bracket,
      tags.separator, tags.derefOperator,
    ],
    color: 'hsl(var(--code-op))',
  },
  { tag: tags.escape, color: 'hsl(var(--code-meta))' },
  { tag: tags.invalid, color: 'hsl(var(--destructive))' },
])

export const codeHighlighting = syntaxHighlighting(codeTokenHighlightStyle)

// ─── Shell fences ─────────────────────────────────────────────────────────────
// CodeMirror's legacy shell mode leaves most commands uncoloured (`bunx biome init`
// is plain text), so shell fences get their own tokenizer: command, subcommand,
// flags, strings, variables, operators and comments.

const SHELL_LANGS = new Set(['sh', 'shell', 'bash', 'zsh', 'terminal', 'console', 'shellsession'])
const SHELL_TOKEN_RE = /(#.*$)|("(?:[^"\\]|\\.)*"?|'[^']*'?)|(\$\{?[\w@#?*-]+\}?)|(&&|\|\||[|;<>&]+)|(--?[\w][\w=.:/-]*)|([^\s|;<>&"'$#]+)/g

function decorateShellLine(text: string, offset: number, decos: Range<Decoration>[]) {
  let expectCmd = true
  let sawSub = false
  let m: RegExpExecArray | null
  SHELL_TOKEN_RE.lastIndex = 0
  const mark = (cls: string, start: number, len: number) =>
    decos.push(Decoration.mark({ class: cls }).range(offset + start, offset + start + len))
  // A leading `$ ` or `> ` is a prompt, not part of the command.
  const prompt = text.match(/^\s*[$>]\s/)
  if (prompt) SHELL_TOKEN_RE.lastIndex = prompt[0].length
  while ((m = SHELL_TOKEN_RE.exec(text))) {
    const [tok, comment, str, variable, op, flag, word] = m
    if (!tok) { SHELL_TOKEN_RE.lastIndex++; continue }
    if (comment) { mark('cm-sh-cmt', m.index, tok.length); break }
    if (str) { mark('cm-sh-str', m.index, tok.length); expectCmd = false; continue }
    if (variable) { mark('cm-sh-var', m.index, tok.length); expectCmd = false; continue }
    if (op) { mark('cm-sh-op', m.index, tok.length); expectCmd = true; sawSub = false; continue }
    if (flag) { mark('cm-sh-flag', m.index, tok.length); expectCmd = false; continue }
    if (word) {
      if (expectCmd) { mark('cm-sh-cmd', m.index, tok.length); expectCmd = false; sawSub = false }
      else if (!sawSub && !/[/.=]/.test(word)) { mark('cm-sh-sub', m.index, tok.length); sawSub = true }
    }
  }
}

function buildShellDecorations(view: EditorView): DecorationSet {
  const decos: Range<Decoration>[] = []
  const doc = view.state.doc
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter: (node) => {
        if (node.name !== 'FencedCode') return
        const first = doc.lineAt(node.from)
        const lang = first.text.replace(/^\s*(`{3,}|~{3,})/, '').trim().split(/\s+/)[0].toLowerCase()
        if (!SHELL_LANGS.has(lang)) return false
        const last = doc.lineAt(node.to)
        for (let n = first.number + 1; n <= last.number; n++) {
          const line = doc.line(n)
          if (n === last.number && /^\s*(`{3,}|~{3,})\s*$/.test(line.text)) break
          decorateShellLine(line.text, line.from, decos)
        }
        return false
      },
    })
  }
  return Decoration.set(decos, true)
}

export const shellHighlightPlugin = [
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      constructor(view: EditorView) { this.decorations = buildShellDecorations(view) }
      update(u: ViewUpdate) {
        if (u.docChanged || u.viewportChanged || syntaxTree(u.startState) !== syntaxTree(u.state)) {
          this.decorations = buildShellDecorations(u.view)
        }
      }
    },
    { decorations: (v) => v.decorations },
  ),
  EditorView.baseTheme({
    '.cm-sh-cmd': { color: 'hsl(var(--code-fn))', fontWeight: '500' },
    '.cm-sh-sub': { color: 'hsl(var(--code-num))' },
    '.cm-sh-flag': { color: 'hsl(var(--code-meta))' },
    '.cm-sh-str': { color: 'hsl(var(--code-str))' },
    '.cm-sh-var': { color: 'hsl(var(--code-kw))' },
    '.cm-sh-op': { color: 'hsl(var(--code-op))' },
    '.cm-sh-cmt': { color: 'hsl(var(--code-cmt))', fontStyle: 'italic' },
  }),
]

// ─── Autocomplete popup theme ──────────────────────────────────────────────────
// Shared by both the slash-command and @-mention popups (MarkdownEditor and
// QuickNoteEditor both wire this in). Icons are CodeMirror's own mechanism:
// each completion's `type` picks a `.cm-completionIcon-<type>` class, which we
// style with a `content` glyph below — see SLASH_COMMANDS' `type` field and the
// 'iknote' type used for @-mentions.

// Slash-menu icons are Lucide icons, rendered once to SVG and painted via a CSS mask so
// they pick up the popup's accent colour. Types without one (e.g. the @-mention
// 'iknote') fall back to a text glyph.
const ICON_GLYPH: Record<string, string> = { iknote: '📄' }

const ICON_COMPONENTS: Record<string, LucideIcon> = {
  ikheading1: Heading1, ikheading2: Heading2, ikheading3: Heading3,
  ikbullet: List, iknumbered: ListOrdered, iktodo: SquareCheck, ikquote: Quote,
  ikcode: Code, iktable: Table2, ikmdtable: Table, iktabs: PanelTop,
  ikhighlight: Highlighter, ikdivider: Minus, ikbold: Bold, ikitalic: Italic,
  ikvideo: Play, ikboard: SquareKanban, iktask: CircleCheck, ikbrainstorm: Lightbulb,
  ikchart: ChartColumn, iktemplate: LayoutTemplate, ikbadge: Tag,
  ikalertnote: Info, ikalerttip: Lightbulb, ikalertimportant: MessageSquareWarning,
  ikalertwarning: TriangleAlert, ikalertcaution: OctagonAlert,
}

function iconRules(): Record<string, unknown> {
  const rules: Record<string, unknown> = {}
  for (const [type, glyph] of Object.entries(ICON_GLYPH)) {
    rules[`.cm-completionIcon-${type}`] = { '&:after': { content: `'${glyph}'` } }
  }
  for (const [type, Icon] of Object.entries(ICON_COMPONENTS)) {
    const svg = renderToStaticMarkup(createElement(Icon, { size: 14, strokeWidth: 2, color: '#000' }))
    const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
    rules[`.cm-completionIcon-${type}`] = {
      '&:after': {
        content: '""',
        width: '14px',
        height: '14px',
        backgroundColor: 'currentColor',
        '-webkit-mask': `${url} center / contain no-repeat`,
        mask: `${url} center / contain no-repeat`,
      },
    }
  }
  return rules
}

export const autocompleteTheme = EditorView.theme({
  '.cm-tooltip-autocomplete': {
    backgroundColor: 'hsl(var(--surface))',
    border: '1px solid hsl(var(--border))',
    borderRadius: '12px',
    boxShadow: '0 12px 32px rgba(0,0,0,0.20), 0 2px 8px rgba(0,0,0,0.10)',
    overflow: 'hidden',
    padding: '6px',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': {
    fontFamily: 'var(--font-app)',
    maxHeight: '320px',
    minWidth: '260px',
  },
  '.cm-tooltip-autocomplete ul li': {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    padding: '7px 9px',
    margin: '1px 0',
    borderRadius: '8px',
    transition: 'background-color 0.1s ease',
  },
  '.cm-tooltip-autocomplete ul li:hover': {
    backgroundColor: 'hsl(var(--accent) / 0.08)',
  },
  '.cm-tooltip-autocomplete ul li[aria-selected]': {
    backgroundColor: 'hsl(var(--accent) / 0.14)',
  },
  '.cm-tooltip-autocomplete ul li[aria-selected] .cm-completionLabel': {
    color: 'hsl(var(--accent))',
  },
  '.cm-tooltip-autocomplete ul li[aria-selected] .cm-completionIcon': {
    backgroundColor: 'hsl(var(--accent) / 0.2)',
  },
  '.cm-completionIcon': {
    flexShrink: '0',
    width: '24px',
    height: '24px',
    marginInlineEnd: '10px',
    borderRadius: '7px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '9.5px',
    fontWeight: '700',
    letterSpacing: '-0.02em',
    backgroundColor: 'hsl(var(--accent) / 0.12)',
    color: 'hsl(var(--accent))',
    opacity: '1',
    padding: '0',
    boxSizing: 'border-box',
    transition: 'background-color 0.1s ease',
  },
  '.cm-completionLabel': {
    fontSize: '13px',
    fontWeight: '600',
    color: 'hsl(var(--foreground))',
  },
  '.cm-completionDetail': {
    flexBasis: '100%',
    marginInlineStart: '34px',
    marginTop: '2px',
    fontSize: '11.5px',
    fontStyle: 'normal',
    opacity: '0.75',
    color: 'hsl(var(--muted-foreground))',
  },
  ...iconRules(),
})

// ─── Slash Command Autocomplete ───────────────────────────────────────────────

const SLASH_COMMANDS = [
  { label: '/badge', get displayLabel() { return tr('editorExtensions.badge') }, get detail() { return tr('editorExtensions.coloredLabelOrStatusPill') }, apply: '__BADGE_MENU__', type: 'ikbadge' },
  { label: '/heading1', get displayLabel() { return tr('editorExtensions.heading', { level: 1 }) }, get detail() { return tr('editorExtensions.headingDetail1', { marks: '#' }) }, apply: '# ', type: 'ikheading1' },
  { label: '/heading2', get displayLabel() { return tr('editorExtensions.heading', { level: 2 }) }, get detail() { return tr('editorExtensions.headingDetail2', { marks: '##' }) }, apply: '## ', type: 'ikheading2' },
  { label: '/heading3', get displayLabel() { return tr('editorExtensions.heading', { level: 3 }) }, get detail() { return tr('editorExtensions.headingDetail3', { marks: '###' }) }, apply: '### ', type: 'ikheading3' },
  { label: '/bullet', get displayLabel() { return tr('editorExtensions.bulletList') }, get detail() { return tr('editorExtensions.unorderedList') }, apply: '- ', type: 'ikbullet' },
  { label: '/numbered', get displayLabel() { return tr('editorExtensions.numberedList') }, get detail() { return tr('editorExtensions.1OrderedList') }, apply: '1. ', type: 'iknumbered' },
  { label: '/todo', get displayLabel() { return tr('editorExtensions.name.todo') }, get detail() { return tr('editorExtensions.checkboxItem') }, apply: '- [ ] ', type: 'iktodo' },
  { label: '/quote', get displayLabel() { return tr('editorExtensions.name.quote') }, get detail() { return tr('editorExtensions.blockquote') }, apply: '> ', type: 'ikquote' },
  { label: '/alert', get displayLabel() { return tr('editorExtensions.alert') }, get detail() { return tr('editorExtensions.noteTipImportantWarningOr') }, apply: '__ALERT_MENU__', type: 'ikalertnote' },
  { label: '/code', get displayLabel() { return tr('editorExtensions.codeBlock') }, get detail() { return tr('editorExtensions.fencedCodeBlock') }, apply: '```\n\n```', type: 'ikcode' },
  { label: '/table', get displayLabel() { return tr('editorExtensions.name.table') }, get detail() { return tr('editorExtensions.customColumnsDataLikeNotion') }, apply: '__DATA_TABLE__', type: 'iktable' },
  { label: '/tabs', get displayLabel() { return tr('editorExtensions.name.tabs') }, get detail() { return tr('editorExtensions.tabGroupEachTabHolds') }, apply: '__TABS__', type: 'iktabs' },
  { label: '/mdtable', get displayLabel() { return tr('editorExtensions.markdownTable') }, get detail() { return tr('editorExtensions.plain3ColumnPipeTable') }, apply: '| Column 1 | Column 2 | Column 3 |\n| -------- | -------- | -------- |\n| Cell     | Cell     | Cell     |\n', type: 'ikmdtable' },
  { label: '/highlight', get displayLabel() { return tr('editorExtensions.name.highlight') }, get detail() { return tr('editorExtensions.highlightedText') }, apply: '====', boost: -1, type: 'ikhighlight' },
  { label: '/divider', get displayLabel() { return tr('editorExtensions.name.divider') }, get detail() { return tr('editorExtensions.horizontalRule') }, apply: '---\n', type: 'ikdivider' },
  { label: '/bold', get displayLabel() { return tr('editorExtensions.name.bold') }, get detail() { return tr('editorExtensions.boldText') }, apply: '****', boost: -1, type: 'ikbold' },
  { label: '/italic', get displayLabel() { return tr('editorExtensions.name.italic') }, get detail() { return tr('editorExtensions.italicText') }, apply: '**', boost: -1, type: 'ikitalic' },
  { label: '/video', get displayLabel() { return tr('editorExtensions.videoEmbed') }, get detail() { return tr('editorExtensions.youtubeVimeoLoom') }, apply: '__VIDEO_URL__', type: 'ikvideo' },
  { label: '/board', get displayLabel() { return tr('editorExtensions.name.board') }, get detail() { return tr('editorExtensions.embedAKanbanBoardFrom') }, apply: '__BOARD_REF__', type: 'ikboard' },
  { label: '/task', get displayLabel() { return tr('editorExtensions.name.task') }, get detail() { return tr('editorExtensions.linkATaskFromA') }, apply: '__TASK_REF__', type: 'iktask' },
  { label: '/brainstorm', get displayLabel() { return tr('editorExtensions.name.brainstorm') }, get detail() { return tr('editorExtensions.embedOneOfYourPrivate') }, apply: '__BRAINSTORM_REF__', type: 'ikbrainstorm' },
  { label: '/template', get displayLabel() { return tr('editorExtensions.name.template') }, get detail() { return tr('editorExtensions.meetingNotesToDoList') }, apply: '__TEMPLATE__', type: 'iktemplate' },
  { label: '/chart', get displayLabel() { return tr('editorExtensions.name.chart') }, get detail() { return tr('editorExtensions.barLinePieMorePick') }, apply: '__CHART_DIALOG__', type: 'ikchart' },
]

// `/chart` opens a dialog that only the main note editor (MarkdownEditor,
// via EditorPane's <ChartInsertDialog>) mounts — omit it from the smaller
// slash menus (task descriptions, quick capture) that have nowhere to route
// openChartInsertDialog()'s request to.
// Typed text that opens the Alert sub-menu: picking "Alert" in the slash menu
// turns "/alert" into "/alert/" and reopens completion on it. Backspacing the
// trailing "/" lands back in the main menu.
const ALERT_SUBMENU_PREFIX = '/alert/'

const BADGE_COLORS = ['gray', 'blue', 'green', 'yellow', 'red', 'purple'] as const

function badgeSubmenu(from: number): CompletionResult {
  return {
    from,
    validFor: /^\/badge\/\w*$/,
    options: BADGE_COLORS.map((color, i) => ({
      label: `/badge/${color}`,
      displayLabel: tr(`editorExtensions.color.${color}`),
      detail: tr('editorExtensions.badgeWithAnEditableLabel'),
      type: 'ikbadge',
      boost: -i,
      apply: (view: EditorView, _c: unknown, a: number, b: number) => {
        const prefix = `<span class="badge-${color}">`
        view.dispatch({
          changes: { from: a, to: b, insert: `${prefix}Badge</span> ` },
          selection: { anchor: a + prefix.length, head: a + prefix.length + 5 },
        })
      },
    })),
  }
}

function alertSubmenu(from: number): CompletionResult {
  return {
    from,
    validFor: /^\/alert\/\w*$/,
    options: ALERT_TYPES.map((type, i) => ({
      label: `${ALERT_SUBMENU_PREFIX}${type}`,
      displayLabel: ALERT_META[type].label,
      detail: ALERT_META[type].hint,
      type: `ikalert${type}`,
      boost: -i, // keep the Note → Caution order
      apply: (view: EditorView, _c: unknown, a: number, b: number) => {
        const line = view.state.doc.lineAt(a)
        const needsLeading = a !== line.from || line.text.slice(b - line.from).trim().length > 0
        const insert = `${needsLeading ? '\n' : ''}> [!${type.toUpperCase()}]\n> `
        view.dispatch({ changes: { from: a, to: b, insert }, selection: { anchor: a + insert.length } })
      },
    })),
  }
}

function slashCompletion(context: CompletionContext, allowChart: boolean): CompletionResult | null {
  const line = context.state.doc.lineAt(context.pos)
  const before = context.state.sliceDoc(line.from, context.pos)

  const badge = before.match(/\/badge\/\w*$/)
  if (badge) return badgeSubmenu(context.pos - badge[0].length)

  const sub = before.match(/\/alert\/\w*$/)
  if (sub) return alertSubmenu(context.pos - sub[0].length)

  // Match at the cursor, regardless of the text preceding the command.
  const match = before.match(/\/\w*$/)
  if (!match) return null

  const from = context.pos - match[0].length
  const brainstormOn = useAppStore.getState().brainstormEnabled
  const base = brainstormOn ? SLASH_COMMANDS : SLASH_COMMANDS.filter(cmd => cmd.apply !== '__BRAINSTORM_REF__')
  const commands = allowChart ? base : base.filter(cmd => !['__CHART_DIALOG__', '__TEMPLATE__', '__TABS__', '__BOARD_REF__', '__TASK_REF__', '__BRAINSTORM_REF__'].includes(cmd.apply))

  return {
    from,
    validFor: /^\/\w*$/,
    options: commands.map(cmd => ({
      label: cmd.label,
      displayLabel: cmd.displayLabel,
      detail: cmd.detail,
      boost: (cmd as any).boost,
      type: cmd.type,
      apply: (view: EditorView, _completion: unknown, slashFrom: number, slashTo: number) => {
        if (cmd.apply === '__BADGE_MENU__') {
          view.dispatch({
            changes: { from: slashFrom, to: slashTo, insert: '/badge/' },
            selection: { anchor: slashFrom + 7 },
          })
          startCompletion(view)
          return
        }
        if (cmd.apply === '__ALERT_MENU__') {
          view.dispatch({
            changes: { from: slashFrom, to: slashTo, insert: ALERT_SUBMENU_PREFIX },
            selection: { anchor: slashFrom + ALERT_SUBMENU_PREFIX.length },
          })
          startCompletion(view)
          return
        }
        if (cmd.apply === '__TEMPLATE__') {
          view.dispatch({ changes: { from: slashFrom, to: slashTo, insert: '' }, selection: { anchor: slashFrom } })
          useAppStore.getState().setTemplatePickerOpen(true)
          return
        }
        if (cmd.apply === '__CHART_DIALOG__') {
          // Clear the "/chart" text now; the dialog inserts the finished
          // ```chart block at this position once the user confirms it.
          view.dispatch({ changes: { from: slashFrom, to: slashTo, insert: '' } })
          useAppStore.getState().openChartInsertDialog(slashFrom)
          return
        }
        if (cmd.apply === '__BRAINSTORM_REF__') {
          view.dispatch({ changes: { from: slashFrom, to: slashTo, insert: '' } })
          useAppStore.getState().openBrainstormRefDialog(slashFrom)
          return
        }
        if (cmd.apply === '__BOARD_REF__' || cmd.apply === '__TASK_REF__') {
          view.dispatch({ changes: { from: slashFrom, to: slashTo, insert: '' } })
          useAppStore.getState().openBoardRefDialog(slashFrom, cmd.apply === '__TASK_REF__' ? 'task' : 'board')
          return
        }
        if (cmd.apply === '__DATA_TABLE__') {
          const line = view.state.doc.lineAt(slashFrom)
          const needsLeading = slashFrom !== line.from || line.text.trim().length > 0
          const block = (needsLeading ? '\n' : '') + tableBlock(defaultTableSpec()) + '\n'
          view.dispatch({
            changes: { from: slashFrom, to: slashTo, insert: block },
            selection: { anchor: slashFrom + block.length },
          })
          return
        }
        if (cmd.apply === '__TABS__') {
          const line = view.state.doc.lineAt(slashFrom)
          const needsLeading = slashFrom !== line.from || line.text.trim().length > 0
          const block = (needsLeading ? '\n' : '') + tabsBlock(defaultTabsSpec()) + '\n'
          view.dispatch({
            changes: { from: slashFrom, to: slashTo, insert: block },
            selection: { anchor: slashFrom + block.length },
          })
          return
        }
        if (cmd.apply === '__VIDEO_URL__') {
          // Insert on its own line, select "URL" so the user can paste immediately
          const line = view.state.doc.lineAt(slashFrom)
          const needsLeading = slashFrom !== line.from || line.text.trim().length > 0
          const prefix = needsLeading ? '\n' : ''
          const placeholder = 'https://'
          view.dispatch({
            changes: { from: slashFrom, to: slashTo, insert: prefix + placeholder + '\n' },
            selection: { anchor: slashFrom + prefix.length, head: slashFrom + prefix.length + placeholder.length },
          })
          return
        }
        view.dispatch({ changes: { from: slashFrom, to: slashTo, insert: cmd.apply } })
        if (cmd.apply === '```\n\n```') {
          view.dispatch({ selection: { anchor: slashFrom + 4 } })
        }
        if (cmd.apply === '====') {
          view.dispatch({ selection: { anchor: slashFrom + 2 } })
        }
        if (cmd.apply === '****') {
          view.dispatch({ selection: { anchor: slashFrom + 2 } })
        }
      },
    })),
  }
}

// ─── @ Note Mention Autocomplete ───────────────────────────────────────────────

function noteMentionCompletion(context: CompletionContext): CompletionResult | null {
  const line = context.state.doc.lineAt(context.pos)
  const before = context.state.sliceDoc(line.from, context.pos)

  const match = before.match(/(^|\s)(@(\w*))$/)
  if (!match) return null

  const prefixLen = match[1].length
  const atIndex = match.index! + prefixLen
  const query = match[3] || ''

  const { notes } = useAppStore.getState()
  const lower = query.toLowerCase()
  const filtered = notes
    .filter(n => !query || n.title.toLowerCase().includes(lower))
    .slice(0, 20)

  if (filtered.length === 0) return null

  return {
    from: line.from + atIndex,
    validFor: /^@\w*$/,
    options: filtered.map(note => ({
      label: `@${note.title}`,
      detail: note.folder ?? undefined,
      type: 'iknote',
      apply: (view, _completion, from, to) => {
        view.dispatch({ changes: { from, to, insert: `[@${note.title}](note://${note.id})` } })
        const { addNoteLink } = useAppStore.getState()
        const currentId = view.dom.closest<HTMLElement>('[data-note-editor]')?.dataset.noteEditor
        if (currentId && currentId !== note.id) {
          addNoteLink(currentId, { type: 'note', id: note.id })
        }
      },
    })),
  }
}


// Local calendar date, so the date matches the user's clock around midnight
// (toISOString() would give the UTC date).
function localISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// One month ahead, clamped to the end of the next month (Jan 31 -> Feb 28/29, not Mar 3).
function nextMonthDate(): Date {
  const d = new Date()
  const day = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + 1)
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  return d
}

const BUILT_IN_ABBREVIATIONS: Record<string, () => string> = {
  today: () => localISODate(new Date()),
  tomorrow: () => { const d = new Date(); d.setDate(d.getDate() + 1); return localISODate(d) },
  nextweek: () => { const d = new Date(); d.setDate(d.getDate() + 7); return localISODate(d) },
  nextmonth: () => localISODate(nextMonthDate()),
  now: () => new Date().toTimeString().split(' ')[0].substring(0, 5),
}

function abbreviationCompletion(context: CompletionContext): CompletionResult | null {
  const { abbreviationTrigger, abbreviations } = useAppStore.getState()
  const trigger = abbreviationTrigger || ':'
  const esc = trigger.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  const line = context.state.doc.lineAt(context.pos)
  const before = context.state.sliceDoc(line.from, context.pos)
  const match = before.match(new RegExp(`(^|\\s)(${esc}(\\w*))$`))
  if (!match) return null

  const word = match[2]
  const prefixLen = match[1].length
  const from = line.from + match.index! + prefixLen

  const all = [
    ...Object.entries(BUILT_IN_ABBREVIATIONS).map(([k, fn]) => ({ key: `${trigger}${k}`, value: fn() })),
    ...abbreviations.map(a => ({ key: `${trigger}${a.key}`, value: a.value })),
  ].filter(a => a.key.startsWith(word))

  if (all.length === 0) return null

  return {
    from,
    validFor: new RegExp(`^${esc}\\w*$`),
    options: all.map(({ key, value }) => ({
      label: key,
      detail: value,
      apply: (view, _completion, _from, _to) => {
        view.dispatch({ changes: { from, to: context.pos, insert: value } })
      },
    })),
  }
}


export function tryAbbreviationReplace(view: EditorView, pending: string): boolean {
  const pos = view.state.selection.main.head
  const line = view.state.doc.lineAt(pos)
  const before = view.state.sliceDoc(line.from, pos) + pending

  const { abbreviationTrigger, abbreviations } = useAppStore.getState()
  const trigger = abbreviationTrigger || ':'
  const esc = trigger.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  const match = before.match(new RegExp(`(^|\\s)(${esc}(\\w*))$`))
  if (!match) return false

  const key = match[3]
  if (!key) return false

  const builtIn = BUILT_IN_ABBREVIATIONS[key]
  const custom = builtIn !== undefined ? undefined : abbreviations.find(a => a.key === key)
  const value = builtIn ? builtIn() : custom?.value
  if (!value) return false

  const from = line.from + match.index! + match[1].length
  view.dispatch({ changes: { from, to: pos, insert: value } })
  return true
}

export const slashCommandCompletion = autocompletion({
  override: [(ctx) => slashCompletion(ctx, true), noteMentionCompletion, abbreviationCompletion],
  activateOnTyping: true,
  closeOnBlur: true,
})

// Used by contexts with no <ChartInsertDialog> mounted (task descriptions,
// quick capture) — same menu, minus "/chart".
export const slashCommandCompletionBasic = autocompletion({
  override: [(ctx) => slashCompletion(ctx, false), noteMentionCompletion, abbreviationCompletion],
  activateOnTyping: true,
  closeOnBlur: true,
})

// ─── Todo Checkbox Widget ─────────────────────────────────────────────────────

class CheckboxWidget extends WidgetType {
  constructor(readonly checked: boolean, readonly from: number, readonly to: number) { super() }

  toDOM(view: EditorView) {
    const wrap = document.createElement('span')
    wrap.style.cssText = 'display:inline-flex;align-items:center;gap:4px;'

    const cb = document.createElement('input')
    cb.type = 'checkbox'
    cb.checked = this.checked
    cb.style.cssText = 'width:14px;height:14px;cursor:pointer;accent-color:hsl(var(--accent));vertical-align:middle;'

    cb.addEventListener('mousedown', e => {
      e.preventDefault()
      const newText = this.checked ? '[ ]' : '[x]'
      view.dispatch({ changes: { from: this.from, to: this.to, insert: newText } })
    })

    wrap.appendChild(cb)
    return wrap
  }

  eq(other: CheckboxWidget) {
    return other.checked === this.checked && other.from === this.from
  }

  ignoreEvent() { return false }
}

export const todoCheckboxPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet

    constructor(view: EditorView) {
      this.decorations = buildCheckboxDecorations(view)
    }

    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildCheckboxDecorations(update.view)
      }
    }
  },
  { decorations: v => v.decorations }
)

function buildCheckboxDecorations(view: EditorView): DecorationSet {
  const widgets: Range<Decoration>[] = []
  const re = /(\[[ x]\])/g

  for (const { from, to } of view.visibleRanges) {
    const text = view.state.doc.sliceString(from, to)
    let match
    re.lastIndex = 0
    while ((match = re.exec(text)) !== null) {
      const matchFrom = from + match.index
      const matchTo = matchFrom + 3

      // Only decorate task list items (preceded by "- " or "* ")
      const lineStart = view.state.doc.lineAt(matchFrom).from
      const linePrefix = view.state.doc.sliceString(lineStart, matchFrom)
      if (!/^\s*[-*]\s$/.test(linePrefix)) continue

      const checked = match[1] === '[x]'
      widgets.push(
        Decoration.replace({
          widget: new CheckboxWidget(checked, matchFrom, matchTo),
          inclusive: false,
        }).range(matchFrom, matchTo)
      )
    }
  }

  return Decoration.set(widgets, true)
}

// ─── Obsidian [[wikilinks]] ───────────────────────────────────────────────────
// Styles `[[Target|alias]]` as a link. Off the active line the brackets and
// target are concealed so only the alias/target text shows; clicks are handled
// in MarkdownEditor (navigateToWikiLink).

function buildWikiLinkDecorations(view: EditorView): DecorationSet {
  const decos: Range<Decoration>[] = []
  const active = activeLineSet(view)
  const tree = syntaxTree(view.state)
  for (const { from, to } of view.visibleRanges) {
    let pos = from
    while (pos <= to) {
      const line = view.state.doc.lineAt(pos)
      // Inkwell `[@Title](note://id)` references: already styled as links by
      // the highlighter; just add the pointer cursor (clickable off the active line).
      if (!active.has(line.number)) {
        const nre = new RegExp(NOTE_REF_RE.source, 'g')
        let nm: RegExpExecArray | null
        while ((nm = nre.exec(line.text))) {
          decos.push(Decoration.mark({ class: 'cm-noteref-link' }).range(line.from + nm.index, line.from + nm.index + nm[0].length))
        }
      }
      const re = new RegExp(WIKILINK_RE.source, 'g')
      let m: RegExpExecArray | null
      while ((m = re.exec(line.text))) {
        const start = line.from + m.index
        const end = start + m[0].length
        const inCode = ['InlineCode', 'FencedCode', 'CodeText', 'CodeBlock'].some(n => {
          for (let node: any = tree.resolveInner(start, 1); node; node = node.parent) if (node.name === n) return true
          return false
        })
        if (inCode) continue
        if (active.has(line.number)) {
          decos.push(Decoration.mark({ class: 'cm-wikilink' }).range(start, end))
        } else {
          const textStart = m[2] != null ? end - 2 - m[2].length : start + 2
          decos.push(Decoration.replace({}).range(start, textStart))
          decos.push(Decoration.mark({ class: 'cm-wikilink' }).range(textStart, end - 2))
          decos.push(Decoration.replace({}).range(end - 2, end))
        }
      }
      pos = line.to + 1
    }
  }
  return Decoration.set(decos, true)
}

export const wikiLinkPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    constructor(view: EditorView) { this.decorations = buildWikiLinkDecorations(view) }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged || update.selectionSet) {
        this.decorations = buildWikiLinkDecorations(update.view)
      }
    }
  },
  { decorations: v => v.decorations }
)

// ─── Live markdown preview (Normal mode WYSIWYG) ─────────────────────────────
// Conceals the raw delimiter characters (#, **, ~~, `, >, [](url), list marks)
// so the note reads as formatted text with no visible markdown — the styling
// itself comes from inkwellHighlightStyle above, which already tags the
// remaining text as heading/strong/emphasis/etc. Marks on the line the cursor
// is currently on are revealed so they stay editable, matching the standard
// "live preview" pattern (Obsidian, Typora).

// Delimiters hidden outright wherever they appear (inline marks only — the
// fenced-code ``` fence reuses the "CodeMark" node name but is handled as a
// block below, so it's excluded here rather than added to this set).
const CONCEALED_MARK_NODES = new Set([
  'HeaderMark',
  'EmphasisMark',
  'StrikethroughMark',
  'QuoteMark',
])

class BulletWidget extends WidgetType {
  constructor(readonly color: string = '') { super() }
  eq(other: BulletWidget) { return other.color === this.color }
  toDOM() {
    const span = document.createElement('span')
    span.className = 'cm-bullet-dot' + (this.color ? ` bc-${this.color}` : '')
    span.textContent = '•'
    return span
  }
  ignoreEvent() { return false }
}

// Renders an ordered-list number ("1.", "2)") in the body text colour instead
// of the muted syntax-mark style it would otherwise inherit.
class OrderedMarkWidget extends WidgetType {
  constructor(readonly text: string, readonly color: string = '') { super() }
  eq(other: OrderedMarkWidget) { return other.text === this.text && other.color === this.color }
  toDOM() {
    const span = document.createElement('span')
    span.className = 'cm-ordered-mark' + (this.color ? ` bc-${this.color}` : '')
    span.textContent = this.text
    return span
  }
  ignoreEvent() { return false }
}

// Replaces a `---` / `***` / `___` thematic-break line with a rendered rule.
// Revealed as raw text on the active line, like every other conceal here.
// `> [!NOTE]` → the alert's icon + label, standing in for the raw marker on
// the alert's first line (shown again while the caret is on that line).
const ALERT_LINE_RE = /^([ \t]*>[ \t]?)(\[!(note|tip|important|warning|caution)\])([ \t]*)(.*)$/i

class AlertTitleWidget extends WidgetType {
  constructor(readonly type: AlertType, readonly showLabel: boolean) { super() }
  eq(other: AlertTitleWidget) { return other.type === this.type && other.showLabel === this.showLabel }
  toDOM() {
    const { label, icon } = ALERT_META[this.type]
    const span = document.createElement('span')
    span.className = 'cm-alert-title'
    span.innerHTML = renderToStaticMarkup(createElement(icon, { size: 16, strokeWidth: 2 }))
    if (this.showLabel) span.append(label)
    else span.style.marginInlineEnd = '0.45rem'
    return span
  }
  ignoreEvent() { return false }
}

class HorizontalRuleWidget extends WidgetType {
  eq() { return true }
  toDOM() {
    const span = document.createElement('span')
    span.className = 'cm-hr'
    return span
  }
  ignoreEvent() { return false }
}

// "Copy" button pinned to the top-right of a fenced code block. Reads the code
// from the document at click time (fence lines excluded) so it never goes stale.
class CodeCopyWidget extends WidgetType {
  constructor(readonly from: number, readonly to: number) { super() }
  eq(other: CodeCopyWidget) { return other.from === this.from && other.to === this.to }
  toDOM(view: EditorView) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'cm-code-copy'
    btn.textContent = 'Copy'
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault()
      e.stopPropagation()
      const doc = view.state.doc
      const first = doc.lineAt(this.from).number
      const last = doc.lineAt(Math.min(this.to, doc.length)).number
      const lines: string[] = []
      for (let l = first + 1; l <= last; l++) {
        const text = doc.line(l).text
        if (l === last && /^\s*(`{3,}|~{3,})\s*$/.test(text)) break
        lines.push(text)
      }
      navigator.clipboard.writeText(lines.join('\n'))
      btn.textContent = 'Copied!'
      setTimeout(() => { btn.textContent = 'Copy' }, 2000)
    })
    return btn
  }
  ignoreEvent() { return true }
}

function activeLineSet(view: EditorView): Set<number> {
  const lines = new Set<number>()
  for (const range of view.state.selection.ranges) {
    const fromLine = view.state.doc.lineAt(range.from).number
    const toLine = view.state.doc.lineAt(range.to).number
    for (let l = fromLine; l <= toLine; l++) lines.add(l)
  }
  return lines
}

// Applies a class to every line spanned by a block node (fenced code,
// blockquote) so it reads as a distinct block rather than plain paragraph
// text — mirrors what the rendered preview already does for the same nodes.
function decorateBlockLines(
  view: EditorView,
  decos: Range<Decoration>[],
  from: number,
  to: number,
  className: string,
  firstClass?: string,
  lastClass?: string,
) {
  const startLine = view.state.doc.lineAt(from).number
  const endLine = view.state.doc.lineAt(to).number
  for (let l = startLine; l <= endLine; l++) {
    const line = view.state.doc.line(l)
    const extra = l === startLine ? firstClass : l === endLine ? lastClass : undefined
    const cls = extra ? `${className} ${extra}` : className
    decos.push(Decoration.line({ attributes: { class: cls } }).range(line.from))
  }
}

function buildLiveMarkdownDecorations(view: EditorView): DecorationSet {
  const decos: Range<Decoration>[] = []
  const alertMarkers: [number, number][] = []
  const activeLines = activeLineSet(view)

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter: (node) => {
        // Block-level styling applies regardless of the active line — a code
        // block or quote shouldn't lose its box just because you're typing in it.
        if (node.name === 'FencedCode') {
          decorateBlockLines(view, decos, node.from, node.to, 'cm-line-codeblock', 'cm-line-codeblock-first', 'cm-line-codeblock-last')
          const firstLine = view.state.doc.lineAt(node.from)
          decos.push(Decoration.widget({ widget: new CodeCopyWidget(node.from, node.to), side: 1 }).range(firstLine.to))
          return
        }
        if (node.name === 'Blockquote') {
          const firstLine = view.state.doc.lineAt(node.from)
          const m = node.node.parent?.name === 'Blockquote' ? null : firstLine.text.match(ALERT_LINE_RE)
          if (!m || !(ALERT_TYPES as readonly string[]).includes(m[3].toLowerCase())) {
            decorateBlockLines(view, decos, node.from, node.to, 'cm-line-blockquote')
          } else {
            const type = parseAlertType(m[3])
            ensureAlertStyles()
            decorateBlockLines(view, decos, node.from, node.to, `cm-line-alert md-alert-${type}`, 'cm-line-alert-first', 'cm-line-alert-last')
            if (!activeLines.has(firstLine.number)) {
              const markerFrom = firstLine.from + m[1].length
              const markerTo = markerFrom + m[2].length + m[4].length
              const title = m[5].trim()
              decos.push(Decoration.replace({ widget: new AlertTitleWidget(type, !title) }).range(markerFrom, markerTo))
              if (title) decos.push(Decoration.mark({ class: 'cm-alert-custom-title' }).range(markerTo, firstLine.to))
              // The parser reads `[!NOTE]` as a link; don't also conceal its brackets.
              alertMarkers.push([markerFrom, markerTo])
            }
          }
        }

        // `- [ ]` / `- [x]` task items render as a clickable checkbox, even on
        // the active line (the widget's mousedown doesn't move the caret).
        if (node.name === 'TaskMarker') {
          const checked = /x/i.test(view.state.sliceDoc(node.from, node.to))
          decos.push(Decoration.replace({ widget: new CheckboxWidget(checked, node.from, node.to) }).range(node.from, node.to))
          const lineEnd = view.state.doc.lineAt(node.to).to
          if (checked && lineEnd > node.to) {
            decos.push(Decoration.mark({ class: 'cm-task-done' }).range(node.to, lineEnd))
          }
          return
        }

        const lineNo = view.state.doc.lineAt(node.from).number
        if (activeLines.has(lineNo)) return

        if (node.name === 'HorizontalRule') {
          decos.push(
            Decoration.replace({ widget: new HorizontalRuleWidget() }).range(node.from, node.to),
          )
          return
        }

        if (CONCEALED_MARK_NODES.has(node.name)) {
          let end = node.to
          // ATX heading marks ("#", "##", ...) and blockquote's ">" are each
          // followed by a single space that reads oddly once the mark itself
          // disappears — swallow it along with the mark.
          if (
            (node.name === 'HeaderMark' || node.name === 'QuoteMark') &&
            view.state.sliceDoc(node.to, node.to + 1) === ' '
          ) {
            end = node.to + 1
          }
          decos.push(Decoration.replace({}).range(node.from, end))
          return
        }

        if (
          node.name === 'CodeMark' &&
          (node.node.parent?.name === 'InlineCode' || node.node.parent?.name === 'FencedCode')
        ) {
          decos.push(Decoration.replace({}).range(node.from, node.to))
          return
        }

        if (alertMarkers.some(([f, t]) => node.from >= f && node.to <= t)) return

        if (node.name === 'LinkMark' || (node.name === 'URL' && node.node.parent?.name === 'Link')) {
          decos.push(Decoration.replace({}).range(node.from, node.to))
          return
        }

        if (node.name === 'ListMark') {
          const kind = node.node.parent?.parent?.name
          if (kind !== 'BulletList' && kind !== 'OrderedList') return
          const line = view.state.doc.lineAt(node.from)
          const tag = line.text.slice(node.to - line.from).match(/^[ \t]+<i class="bc-([a-z]+)"><\/i>/)
          const color = tag?.[1] ?? ''
          if (tag) {
            // Hide the color tag unless the cursor is on this line.
            const onLine = view.state.selection.ranges.some(r => r.from <= line.to && r.to >= line.from)
            if (!onLine) {
              const tagFrom = node.to + tag[0].indexOf('<')
              decos.push(Decoration.replace({}).range(tagFrom, node.to + tag[0].length))
            }
          }
          const isTask = /^[ \t]+\[[ xX]\]/.test(line.text.slice(node.to - line.from))
          if (isTask) {
            // The checkbox stands in for the bullet.
            decos.push(Decoration.replace({}).range(node.from, node.to))
          } else if (kind === 'BulletList') {
            decos.push(Decoration.replace({ widget: new BulletWidget(color) }).range(node.from, node.to))
          } else {
            const text = view.state.doc.sliceString(node.from, node.to)
            decos.push(Decoration.replace({ widget: new OrderedMarkWidget(text, color) }).range(node.from, node.to))
          }
        }
      },
    })

    // <mark class="hl-red">…</mark> / <span class="tc-red">…</span>: hide the tags so only the
    // coloured text shows. A tag reappears only while the selection actually overlaps it (not
    // merely touches its edge), so selecting the coloured text to recolour it keeps them hidden.
    const text = view.state.doc.sliceString(from, to)
    COLOR_TAG_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = COLOR_TAG_RE.exec(text)) !== null) {
      const start = from + m.index
      const openEnd = start + m[1].length
      const closeStart = start + m[0].length - m[4].length
      const end = start + m[0].length
      // Leave literal examples inside code untouched.
      let inCode = false
      for (let n = syntaxTree(view.state).resolveInner(start, 1) as SyntaxNodeLike | null; n; n = n.parent) {
        if (n.name === 'FencedCode' || n.name === 'InlineCode' || n.name === 'CodeBlock') { inCode = true; break }
      }
      if (inCode) continue
      const touched = (a: number, b: number) =>
        view.state.selection.ranges.some(r => (r.empty ? r.from > a && r.from < b : r.from < b && r.to > a))
      if (!touched(start, openEnd)) decos.push(Decoration.replace({}).range(start, openEnd))
      if (!touched(closeStart, end)) decos.push(Decoration.replace({}).range(closeStart, end))
    }
  }

  return Decoration.set(decos, true)
}

export const liveMarkdownPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    constructor(view: EditorView) {
      this.decorations = buildLiveMarkdownDecorations(view)
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged || update.selectionSet) {
        this.decorations = buildLiveMarkdownDecorations(update.view)
      }
    }
  },
  { decorations: v => v.decorations },
)

// ─── Markdown Table Plugin ────────────────────────────────────────────────────

function isTableRow(text: string): boolean {
  const t = text.trim()
  // Must start AND end with '|' and have at least one more '|' in between
  return t.startsWith('|') && t.endsWith('|') && t.length > 1
}

function isSeparatorRow(text: string): boolean {
  // Matches lines like: | --- | :--: | ---: |
  return /^\s*\|[\s|:\-]+\|\s*$/.test(text) && text.includes('-')
}

type TableLineType = 'header' | 'separator' | 'row-even' | 'row-odd'

// Lines that fall inside a fenced/indented code block — ASCII art in a code
// sample (box-drawing with "|" columns) reads as a table by pure regex, but
// it's literal code content and must be left alone.
type SyntaxNodeLike = { name: string; parent: SyntaxNodeLike | null }

function isInCodeBlock(state: EditorState, pos: number): boolean {
  for (let n = syntaxTree(state).resolveInner(pos, 1) as SyntaxNodeLike | null; n; n = n.parent) {
    if (n.name === 'FencedCode' || n.name === 'CodeBlock') return true
  }
  return false
}

// Only the viewport is classified (plus whole table blocks that straddle its
// edges, so header/separator/zebra parity is computed from the block's real
// start). Scanning the entire document on every edit made large notes lag.
function buildTableDecorations(view: EditorView): DecorationSet {
  const decs: Range<Decoration>[] = []
  const { state } = view
  const doc = state.doc
  const totalLines = doc.lines
  const emitted = new Set<number>()

  const isRow = (n: number) => {
    const line = doc.line(n)
    // Resolve at the first non-blank char: an indented code block's node starts after its indent.
    return isTableRow(line.text) && !isInCodeBlock(state, line.from + line.text.length - line.text.trimStart().length)
  }

  const emit = (lineNum: number, type: TableLineType) => {
    const line = doc.line(lineNum)
    // Line-level background decoration
    const cls =
      type === 'header' ? 'cm-table-header' :
        type === 'separator' ? 'cm-table-separator' :
          type === 'row-even' ? 'cm-table-row-even' :
            'cm-table-row-odd'
    decs.push(Decoration.line({ attributes: { class: cls } }).range(line.from))

    // Color each '|' pipe character (skip separator rows — dashes are the content)
    if (type !== 'separator') {
      const text = line.text
      const pipeMark = Decoration.mark({ class: 'cm-table-pipe' })
      for (let ci = 0; ci < text.length; ci++) {
        if (text[ci] === '|') {
          decs.push(pipeMark.range(line.from + ci, line.from + ci + 1))
        }
      }
    }
  }

  for (const { from, to } of view.visibleRanges) {
    const first = doc.lineAt(from).number
    const last = doc.lineAt(to).number
    const visible = (ln: number) => ln >= first && ln <= last && !emitted.has(ln)

    let i = first
    if (isRow(first)) while (i > 1 && isRow(i - 1)) i--

    while (i <= last) {
      if (!isRow(i)) { i++; continue }

      // Collect consecutive table-row lines as a block
      const blockLines: number[] = [i]
      i++
      while (i <= totalLines && isRow(i)) {
        blockLines.push(i)
        i++
      }

      // Find the first separator row within the block
      let sepIdx = -1
      for (let j = 0; j < blockLines.length; j++) {
        if (isSeparatorRow(doc.line(blockLines[j]).text)) { sepIdx = j; break }
      }

      const types = new Map<number, TableLineType>()
      const zebra = (fromIdx: number) => {
        let bodyIdx = 0
        for (let j = fromIdx; j < blockLines.length; j++) {
          types.set(blockLines[j], bodyIdx % 2 === 0 ? 'row-even' : 'row-odd')
          bodyIdx++
        }
      }
      if (sepIdx > 0) {
        // Standard GFM table: header(s) | separator | body rows
        for (let j = 0; j < sepIdx; j++) types.set(blockLines[j], 'header')
        types.set(blockLines[sepIdx], 'separator')
        zebra(sepIdx + 1)
      } else if (sepIdx === 0) {
        // Separator is the very first line (unusual)
        types.set(blockLines[0], 'separator')
        zebra(1)
      } else {
        // No separator — treat all as body rows
        zebra(0)
      }

      for (const [ln, type] of types) {
        if (visible(ln)) { emitted.add(ln); emit(ln, type) }
      }
    }
  }

  return Decoration.set(decs, true) // true = sort the array
}

export const tablePlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    constructor(view: EditorView) { this.decorations = buildTableDecorations(view) }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildTableDecorations(update.view)
      }
    }
  },
  { decorations: v => v.decorations }
)

// ─── Table Live Preview (GFM tables) ──────────────────────────────────────────
// Same reveal model as math/chart: a GFM table renders as a real <table> in
// "Normal" mode and reverts to raw pipe source whenever the selection touches
// it. Clicking a cell drops the cursor into that cell's source text.

type TableAlign = 'left' | 'center' | 'right' | null

interface TableCell { text: string; from: number }
interface TableRow { cells: TableCell[] }

// Split a table row on unescaped '|' (outer pipes optional), keeping each
// cell's absolute doc offset so a click can map back to the source.
function splitTableRow(text: string, lineFrom: number): TableCell[] {
  const cells: TableCell[] = []
  let start = 0
  let end = text.length
  const lead = text.match(/^\s*\|/)
  if (lead) start = lead[0].length
  const trail = text.match(/\|\s*$/)
  if (trail && trail.index! >= start) end = trail.index!

  let cellStart = start
  for (let i = start; i <= end; i++) {
    if (i === end || (text[i] === '|' && text[i - 1] !== '\\')) {
      const raw = text.slice(cellStart, i)
      const leading = raw.length - raw.trimStart().length
      cells.push({ text: raw.trim(), from: lineFrom + cellStart + leading })
      cellStart = i + 1
    }
  }
  return cells
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// Minimal inline markdown for cell content: code, bold, italic, strike, links.
function renderInlineCell(src: string): string {
  const codes: string[] = []
  let s = src.replace(/\\\|/g, '|').replace(/`([^`]+)`/g, (_, c) => {
    codes.push(`<code>${escapeHtml(c)}</code>`)
    return `\u0000${codes.length - 1}\u0000`
  })
  s = escapeHtml(s)
    .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (_, a, b) => `<strong>${a ?? b}</strong>`)
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/(^|[^\w_])_([^_\s][^_]*)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<span class="cm-md-table-link">$1</span>')
  return s.replace(/\u0000(\d+)\u0000/g, (_, n) => codes[Number(n)])
}

class TableWidget extends WidgetType {
  constructor(
    readonly source: string,
    readonly header: TableRow,
    readonly aligns: TableAlign[],
    readonly body: TableRow[],
  ) { super() }

  eq(other: TableWidget) {
    return other.source === this.source &&
      other.header.cells[0]?.from === this.header.cells[0]?.from
  }

  toDOM(view: EditorView) {
    const wrap = document.createElement('div')
    wrap.className = 'cm-md-table-wrap'
    wrap.dir = 'auto' // an Arabic table reads from the right; English tables are unchanged
    const table = document.createElement('table')
    table.className = 'cm-md-table'
    const cols = Math.max(this.header.cells.length, this.aligns.length)

    const makeRow = (row: TableRow, tag: 'th' | 'td') => {
      const tr = document.createElement('tr')
      for (let c = 0; c < cols; c++) {
        const cell = row.cells[c]
        const el = document.createElement(tag)
        const align = this.aligns[c]
        if (align) el.style.textAlign = align
        el.innerHTML = cell ? renderInlineCell(cell.text) : ''
        if (cell) {
          el.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return
            e.preventDefault()
            view.dispatch({ selection: { anchor: cell.from + cell.text.length } })
            view.focus()
          })
        }
        tr.appendChild(el)
      }
      return tr
    }

    const thead = document.createElement('thead')
    thead.appendChild(makeRow(this.header, 'th'))
    table.appendChild(thead)
    if (this.body.length) {
      const tbody = document.createElement('tbody')
      for (const row of this.body) tbody.appendChild(makeRow(row, 'td'))
      table.appendChild(tbody)
    }
    wrap.appendChild(table)
    return wrap
  }

  // Cells own their mousedown (mapping to exact source offsets).
  ignoreEvent() { return true }
}

function buildTablePreviewDecorations(state: EditorState, spans: SelectionSpan[]): DecorationSet {
  const doc = state.doc
  const decos: Range<Decoration>[] = []

  syntaxTree(state).iterate({
    enter: (node) => {
      if (node.name !== 'Table') return
      const firstLine = doc.lineAt(node.from)
      const lastLine = doc.lineAt(node.to)
      const from = firstLine.from
      const to = lastLine.to
      if (lastLine.number - firstLine.number < 1) return false
      spans.push([from, to])
      if (overlapsSelection(state, from, to)) return false

      const lines = []
      for (let n = firstLine.number; n <= lastLine.number; n++) lines.push(doc.line(n))
      // Lezer's GFM Table node guarantees line 2 is the delimiter row.
      const sepLine = lines[1]

      const aligns: TableAlign[] = splitTableRow(sepLine.text, sepLine.from).map(({ text }) => {
        const l = text.startsWith(':')
        const r = text.endsWith(':')
        return l && r ? 'center' : r ? 'right' : l ? 'left' : null
      })
      const header: TableRow = { cells: splitTableRow(lines[0].text, lines[0].from) }
      const body: TableRow[] = lines.slice(2)
        .filter(l => l.text.trim())
        .map(l => ({ cells: splitTableRow(l.text, l.from) }))

      decos.push(
        Decoration.replace({
          widget: new TableWidget(doc.sliceString(from, to), header, aligns, body),
          block: true,
        }).range(from, to),
      )
      return false
    },
  })

  return Decoration.set(decos, true)
}

export const tablePreviewField = selectionAwareField(buildTablePreviewDecorations)

// ─── ==Highlight== Mark Decoration ───────────────────────────────────────────

export const highlightMarkPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet

    constructor(view: EditorView) {
      this.decorations = buildHighlightDecorations(view)
    }

    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildHighlightDecorations(update.view)
      }
    }
  },
  { decorations: v => v.decorations }
)

const COLOR_TAG_RE = /(<(mark|span) class="((?:hl|tc)-[a-z]+|badge-(?:gray|blue|green|yellow|red|purple))">)[^<\n]*(<\/\2>)/g

function buildHighlightDecorations(view: EditorView): DecorationSet {
  const marks: Range<Decoration>[] = []
  const re = /==([^=\n]+)==/g

  for (const { from, to } of view.visibleRanges) {
    const text = view.state.doc.sliceString(from, to)
    let match
    re.lastIndex = 0
    while ((match = re.exec(text)) !== null) {
      const start = from + match.index
      const end = start + match[0].length
      marks.push(Decoration.mark({ class: 'cm-highlight-mark' }).range(start, end))
    }

    // <mark class="hl-red">…</mark> / <span class="tc-red">…</span>: tint the
    // inner text with the same class the preview uses, dim the tags.
    COLOR_TAG_RE.lastIndex = 0
    while ((match = COLOR_TAG_RE.exec(text)) !== null) {
      const start = from + match.index
      if (match[3].startsWith('badge-')) {
        let inCode = false
        for (let n = syntaxTree(view.state).resolveInner(start, 1) as SyntaxNodeLike | null; n; n = n.parent) {
          if (['FencedCode', 'InlineCode', 'CodeBlock'].includes(n.name)) { inCode = true; break }
        }
        if (inCode) continue
      }
      const openEnd = start + match[1].length
      const closeStart = start + match[0].length - match[4].length
      if (closeStart > openEnd) marks.push(Decoration.mark({ class: match[3] }).range(openEnd, closeStart))
      marks.push(Decoration.mark({ class: 'cm-color-tag' }).range(start, openEnd))
      marks.push(Decoration.mark({ class: 'cm-color-tag' }).range(closeStart, start + match[0].length))
    }
  }

  return Decoration.set(marks, true)
}

// ─── LaTeX / KaTeX Live Preview ──────────────────────────────────────────────
// Renders math in-place while editing, Obsidian-style:
//   • inline   $E = mc^2$
//   • block    $$ ... $$   (may span multiple lines)
//   • fenced   ```math / ```latex / ```tex / ```katex
// The raw source is revealed (widget removed) whenever the selection touches
// that span, so it stays directly editable.
//
// This is a StateField, not a ViewPlugin: replacing a line break is only
// allowed for editor-state decorations, and block math / fenced blocks span
// multiple lines.

const MATH_FENCE_LANGS = new Set(['math', 'latex', 'tex', 'katex'])

class KatexWidget extends WidgetType {
  constructor(readonly tex: string, readonly display: boolean) { super() }

  eq(other: KatexWidget) {
    return other.tex === this.tex && other.display === this.display
  }

  toDOM() {
    const el = document.createElement(this.display ? 'div' : 'span')
    el.className = this.display ? 'cm-math cm-math-block' : 'cm-math cm-math-inline'
    el.setAttribute('aria-label', this.tex)
    try {
      katex.render(this.tex, el, {
        displayMode: this.display,
        throwOnError: false,
        output: 'htmlAndMathml',
        errorColor: 'currentColor',
      })
    } catch {
      el.textContent = this.tex
    }
    return el
  }

  // Let clicks through so the user can place the cursor inside and edit.
  ignoreEvent() { return false }
}

function overlapsSelection(state: EditorState, from: number, to: number): boolean {
  return state.selection.ranges.some(r => r.from <= to && r.to >= from)
}

/** Ranges are sorted and non-overlapping (document order), so a binary search finds an overlap. */
function overlapsAny(ranges: Array<[number, number]>, from: number, to: number): boolean {
  let lo = 0, hi = ranges.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (ranges[mid][1] <= from) lo = mid + 1
    else hi = mid
  }
  return lo < ranges.length && ranges[lo][0] < to
}

// ─── Selection-aware live-preview fields ──────────────────────────────────────
// Live-preview widgets (math, charts, tables, …) swap back to source while the
// selection touches them. Rebuilding every field over the whole document on each
// cursor move is O(document) and made large notes sluggish, so each builder also
// reports the spans whose appearance depends on the selection, and a pure cursor
// move only rebuilds when the old or new selection touches one of them.

type SelectionSpan = [number, number]

function selectionTouches(state: EditorState, spans: SelectionSpan[]): boolean {
  for (const r of state.selection.ranges) {
    if (overlapsAny(spans, r.from, r.to + 1) || overlapsAny(spans, r.from - 1, r.to)) return true
  }
  return false
}

interface SelectionAwareValue { set: DecorationSet; spans: SelectionSpan[] }

function selectionAwareField(build: (state: EditorState, spans: SelectionSpan[]) => DecorationSet) {
  const run = (state: EditorState): SelectionAwareValue => {
    const spans: SelectionSpan[] = []
    const set = build(state, spans)
    return { set, spans: spans.sort((a, b) => a[0] - b[0]) }
  }
  return StateField.define<SelectionAwareValue>({
    create: run,
    update: (value, tr) => {
      if (tr.docChanged) return run(tr.state)
      if (tr.selection && (selectionTouches(tr.startState, value.spans) || selectionTouches(tr.state, value.spans))) {
        return run(tr.state)
      }
      return value
    },
    provide: (f) => EditorView.decorations.from(f, v => v.set),
  })
}

function buildMathDecorations(state: EditorState, spans: SelectionSpan[]): DecorationSet {
  const doc = state.doc
  const text = doc.toString()
  const decos: Range<Decoration>[] = []

  // Spans that must never be treated as math: inline code, code blocks, and
  // the fenced math blocks themselves (handled separately below).
  const codeRanges: Array<[number, number]> = []
  const fenceRanges: Array<[number, number]> = []

  syntaxTree(state).iterate({
    enter: (node) => {
      // Children are skipped after recording a range so the lists stay sorted and
      // non-nested, which overlapsAny's binary search relies on.
      if (node.name === 'InlineCode' || node.name === 'CodeBlock' || node.name === 'CodeText') {
        codeRanges.push([node.from, node.to])
        return false
      }
      if (node.name !== 'FencedCode') return

      const firstLine = doc.lineAt(node.from)
      const info = firstLine.text.replace(/^\s*(`{3,}|~{3,})/, '').trim().toLowerCase()
      if (!MATH_FENCE_LANGS.has(info)) {
        codeRanges.push([node.from, node.to])
        return false
      }
      fenceRanges.push([node.from, node.to])
      spans.push([node.from, node.to])
      if (overlapsSelection(state, node.from, node.to)) return

      const lastLine = doc.lineAt(node.to)
      const innerFrom = firstLine.to + 1
      const innerTo = lastLine.number > firstLine.number ? lastLine.from - 1 : node.to
      const tex = innerFrom < innerTo ? doc.sliceString(innerFrom, innerTo).trim() : ''
      if (!tex) return
      decos.push(
        Decoration.replace({ widget: new KatexWidget(tex, true), block: true })
          .range(node.from, node.to),
      )
    },
  })

  const skip = (from: number, to: number) =>
    overlapsAny(codeRanges, from, to) || overlapsAny(fenceRanges, from, to)

  // ── Block:  $$ … $$  (non-greedy, may cross newlines) ──────────────────────
  const blockRanges: Array<[number, number]> = []
  const blockRe = /\$\$([^]+?)\$\$/g
  let m: RegExpExecArray | null
  const hasDollar = text.includes('$')
  while (hasDollar && (m = blockRe.exec(text)) !== null) {
    const from = m.index
    const to = from + m[0].length
    const tex = m[1].trim()
    if (!tex || skip(from, to)) continue
    blockRanges.push([from, to])
    spans.push([from, to])
    if (overlapsSelection(state, from, to)) continue
    decos.push(
      Decoration.replace({ widget: new KatexWidget(tex, true), block: true }).range(from, to),
    )
  }

  // ── Inline:  $ … $  (single line, not $$, not preceded by \) ───────────────
  // Built at runtime: lookbehind is a SyntaxError on WebKit < 16.4 and would break the whole bundle.
  let inlineRe: RegExp
  try {
    inlineRe = new RegExp('(?<![\\\\$])\\$(?!\\s)((?:\\\\\\$|[^$\\n])+?)(?<![\\s\\\\])\\$(?![\\d$])', 'g')
  } catch {
    inlineRe = new RegExp('\\$(?!\\s)((?:\\\\\\$|[^$\\n])+?)\\$(?![\\d$])', 'g')
  }
  while (hasDollar && (m = inlineRe.exec(text)) !== null) {
    const from = m.index
    const to = from + m[0].length
    const tex = m[1].trim()
    if (!tex || skip(from, to) || overlapsAny(blockRanges, from, to)) continue
    spans.push([from, to])
    if (overlapsSelection(state, from, to)) continue
    decos.push(
      Decoration.replace({ widget: new KatexWidget(tex, false) }).range(from, to),
    )
  }

  return Decoration.set(decos, true)
}

export const mathPreviewField = selectionAwareField(buildMathDecorations)

// ─── Chart Live Preview (```chart fenced blocks) ──────────────────────────────
// Mirrors the math widget above: a fenced ```chart block renders as the chart
// itself in "Normal" mode, and reverts to raw JSON source whenever the
// selection touches it, so it stays directly editable.

class ChartWidget extends WidgetType {
  private root: Root | null = null
  private resizeObserver: ResizeObserver | null = null

  constructor(readonly spec: string, readonly blockFrom: number, readonly blockTo: number) { super() }

  eq(other: ChartWidget) {
    return other.spec === this.spec && other.blockFrom === this.blockFrom && other.blockTo === this.blockTo
  }

  toDOM(view: EditorView) {
    const el = document.createElement('div')
    el.className = 'cm-chart-block'
    // MarkdownChart normally gives itself vertical spacing via its own
    // margin, but a child's CSS margin never counts toward *this* element's
    // own measured height (it only collapses through) — CodeMirror sizes its
    // block widgets off exactly that measurement, so the gap silently wasn't
    // part of it. That made CM's line-height accounting fall short by one
    // margin's worth for everything after the widget, misplacing clicks and
    // arrow-key navigation on every following line. `bare` suppresses the
    // component's own margin; padding here reproduces the same visual gap
    // while actually counting toward el's box that CM measures.
    el.style.padding = '1rem 0'
    this.root = createRoot(el)
    // Placing the cursor inside the block's own selection range is exactly
    // what makes buildChartDecorations skip re-rendering it as a widget on
    // the next update — reusing that reveal mechanism instead of a separate
    // view-mode flag.
    const onEditAsText = () => {
      view.dispatch({ selection: { anchor: this.blockFrom } })
      view.focus()
    }
    const onEditWithDialog = () => {
      useAppStore.getState().openChartEditDialog(this.blockFrom, this.blockTo, this.spec)
    }
    this.root.render(createElement(MarkdownChart, { spec: this.spec, onEditAsText, onEditWithDialog, bare: true }))

    // The chart's rendered height changes independently of any CodeMirror
    // transaction — SVG layout settling, the data-table toggle, hover
    // tooltips. Without telling CM to re-measure, its cached line/block
    // geometry goes stale, so clicks and arrow-key navigation anywhere past
    // this widget resolve to the wrong position until the next real edit
    // forces a remeasure.
    this.resizeObserver = new ResizeObserver(() => view.requestMeasure())
    this.resizeObserver.observe(el)

    return el
  }

  destroy() {
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    // Deferred: React forbids unmounting synchronously from within certain
    // CodeMirror update cycles (widget destroy can fire mid-render).
    const root = this.root
    this.root = null
    if (root) queueMicrotask(() => root.unmount())
  }

  // Unlike KatexWidget (whose only interaction is "click anywhere to edit"),
  // this widget owns real interactive controls — the edit-source menu, the
  // data-table toggle, hover tooltips. Letting CodeMirror also process clicks
  // here (ignoreEvent: false) raced with those handlers: a click on "Edit
  // with chart builder" would also land inside the block's own range, which
  // made the next decoration rebuild revert it to raw text out from under
  // the click before React's onClick ran. The widget fully owns its events
  // instead; onEditAsText already dispatches the selection-into-block change
  // itself when that's actually what the user picked.
  ignoreEvent() { return true }
}

function buildChartDecorations(state: EditorState, spans: SelectionSpan[]): DecorationSet {
  const doc = state.doc
  const decos: Range<Decoration>[] = []

  syntaxTree(state).iterate({
    enter: (node) => {
      if (node.name !== 'FencedCode') return

      const firstLine = doc.lineAt(node.from)
      const info = firstLine.text.replace(/^\s*(`{3,}|~{3,})/, '').trim().toLowerCase()
      if (info !== 'chart') return
      spans.push([node.from, node.to])
      if (overlapsSelection(state, node.from, node.to)) return

      const lastLine = doc.lineAt(node.to)
      const innerFrom = firstLine.to + 1
      const innerTo = lastLine.number > firstLine.number ? lastLine.from - 1 : node.to
      const spec = innerFrom < innerTo ? doc.sliceString(innerFrom, innerTo).trim() : ''
      if (!spec) return

      decos.push(
        Decoration.replace({ widget: new ChartWidget(spec, node.from, node.to), block: true })
          .range(node.from, node.to),
      )
    },
  })

  return Decoration.set(decos, true)
}

export const chartPreviewField = selectionAwareField(buildChartDecorations)

// ─── Mermaid Live Preview (```mermaid fenced blocks) ──────────────────────────
// Same reveal model as charts: renders as a diagram until the selection
// touches the block, then reverts to source.

class MermaidWidget extends WidgetType {
  private root: Root | null = null
  private resizeObserver: ResizeObserver | null = null

  constructor(readonly source: string, readonly blockFrom: number, readonly blockTo: number) { super() }

  eq(other: MermaidWidget) {
    return other.source === this.source && other.blockFrom === this.blockFrom && other.blockTo === this.blockTo
  }

  toDOM(view: EditorView) {
    const el = document.createElement('div')
    el.className = 'cm-mermaid-block'
    // Stop the browser's default caret placement (which would move the
    // selection into the block and flip it back to source); click still fires.
    el.addEventListener('mousedown', (e) => e.preventDefault())
    el.style.padding = '1rem 0'
    this.root = createRoot(el)
    const onEdit = () => {
      view.dispatch({ selection: { anchor: this.blockFrom } })
      view.focus()
    }
    this.root.render(createElement(MermaidBlock, { source: this.source, onEdit }))
    this.resizeObserver = new ResizeObserver(() => view.requestMeasure())
    this.resizeObserver.observe(el)
    return el
  }

  destroy() {
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    const root = this.root
    this.root = null
    if (root) queueMicrotask(() => root.unmount())
  }

  ignoreEvent() { return true }
}

function buildMermaidDecorations(state: EditorState, spans: SelectionSpan[]): DecorationSet {
  const doc = state.doc
  const decos: Range<Decoration>[] = []

  syntaxTree(state).iterate({
    enter: (node) => {
      if (node.name !== 'FencedCode') return
      const firstLine = doc.lineAt(node.from)
      const info = firstLine.text.replace(/^\s*(`{3,}|~{3,})/, '').trim().toLowerCase()
      if (info !== 'mermaid') return
      spans.push([node.from, node.to])
      if (overlapsSelection(state, node.from, node.to)) return

      const lastLine = doc.lineAt(node.to)
      const innerFrom = firstLine.to + 1
      const innerTo = lastLine.number > firstLine.number ? lastLine.from - 1 : node.to
      const source = innerFrom < innerTo ? doc.sliceString(innerFrom, innerTo).trim() : ''
      if (!source) return

      decos.push(
        Decoration.replace({ widget: new MermaidWidget(source, node.from, node.to), block: true })
          .range(node.from, node.to),
      )
    },
  })

  return Decoration.set(decos, true)
}

export const mermaidPreviewField = selectionAwareField(buildMermaidDecorations)

// ─── Data Table Live Preview (```table fenced blocks) ─────────────────────────
// Same reveal model as charts: the block renders as an interactive, editable
// table in "Normal" mode and reverts to raw JSON when the selection touches it.
// Edits are written straight back into the block's range.

class DataTableWidget extends WidgetType {
  private root: Root | null = null
  private resizeObserver: ResizeObserver | null = null

  constructor(readonly spec: string, readonly blockFrom: number, readonly blockTo: number) { super() }

  eq(other: DataTableWidget) {
    return other.spec === this.spec && other.blockFrom === this.blockFrom && other.blockTo === this.blockTo
  }

  toDOM(view: EditorView) {
    const el = document.createElement('div')
    el.className = 'cm-data-table-block'
    // Padding (not the component's margin) so the gap counts toward the
    // height CodeMirror measures — see ChartWidget for the full story.
    el.style.padding = '0.5rem 0'
    this.root = createRoot(el)

    const onEditAsText = () => {
      view.dispatch({ selection: { anchor: this.blockFrom } })
      view.focus()
    }
    const onChange = (next: string) => {
      const current = view.state.sliceDoc(this.blockFrom, this.blockTo)
      const m = current.match(/^(\s*(?:`{3,}|~{3,}))table[^\n]*\n/)
      const fence = m ? m[1].trim() : '```'
      // No explicit selection: it already sits outside the block (the widget
      // only exists then), and CodeMirror maps it through the change.
      view.dispatch({ changes: { from: this.blockFrom, to: this.blockTo, insert: fence + 'table\n' + next + '\n' + fence } })
    }
    this.root.render(createElement(DataTable, { spec: this.spec, onChange, onEditAsText }))

    this.resizeObserver = new ResizeObserver(() => view.requestMeasure())
    this.resizeObserver.observe(el)
    return el
  }

  destroy() {
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    const root = this.root
    this.root = null
    if (root) queueMicrotask(() => root.unmount())
  }

  // The table owns its own inputs and menus; CodeMirror must not also react.
  ignoreEvent() { return true }
}

function buildDataTableDecorations(state: EditorState, spans: SelectionSpan[]): DecorationSet {
  const doc = state.doc
  const decos: Range<Decoration>[] = []

  syntaxTree(state).iterate({
    enter: (node) => {
      if (node.name !== 'FencedCode') return

      const firstLine = doc.lineAt(node.from)
      const info = firstLine.text.replace(/^\s*(`{3,}|~{3,})/, '').trim().toLowerCase()
      if (info !== 'table') return
      spans.push([node.from, node.to])
      if (overlapsSelection(state, node.from, node.to)) return

      const lastLine = doc.lineAt(node.to)
      const innerFrom = firstLine.to + 1
      const innerTo = lastLine.number > firstLine.number ? lastLine.from - 1 : node.to
      const spec = innerFrom < innerTo ? doc.sliceString(innerFrom, innerTo).trim() : ''
      if (!spec) return

      decos.push(
        Decoration.replace({ widget: new DataTableWidget(spec, node.from, node.to), block: true })
          .range(node.from, node.to),
      )
    },
  })

  return Decoration.set(decos, true)
}

export const dataTablePreviewField = selectionAwareField(buildDataTableDecorations)

// ─── Tabs (```tabs fenced blocks) ─────────────────────────────────────────────
// Same reveal model as tables: an interactive tab group in "Normal" mode,
// raw JSON when the selection touches it. Edits are written back into the range.

interface TabsMount { root: Root; resizeObserver: ResizeObserver }
const tabsMounts = new WeakMap<HTMLElement, TabsMount>()

class TabsWidget extends WidgetType {
  constructor(readonly spec: string, readonly blockFrom: number, readonly blockTo: number) { super() }

  eq(other: TabsWidget) {
    return other.spec === this.spec && other.blockFrom === this.blockFrom && other.blockTo === this.blockTo
  }

  private render(root: Root, view: EditorView) {
    const onEditAsText = () => {
      view.dispatch({ selection: { anchor: this.blockFrom } })
      view.focus()
    }
    const onChange = (next: string) => {
      const current = view.state.sliceDoc(this.blockFrom, this.blockTo)
      const m = current.match(/^(\s*(?:`{3,}|~{3,}))tabs[^\n]*\n/)
      const fence = m ? m[1].trim() : '```'
      view.dispatch({ changes: { from: this.blockFrom, to: this.blockTo, insert: fence + 'tabs\n' + next + '\n' + fence } })
    }
    root.render(createElement(TabsBlock, { spec: this.spec, onChange, onEditAsText }))
  }

  toDOM(view: EditorView) {
    const el = document.createElement('div')
    el.className = 'cm-tabs-block'
    // Padding (not margin) so the gap counts toward the height CM measures.
    el.style.padding = '0.5rem 0'
    const root = createRoot(el)
    this.render(root, view)

    const resizeObserver = new ResizeObserver(() => view.requestMeasure())
    resizeObserver.observe(el)
    tabsMounts.set(el, { root, resizeObserver })
    return el
  }

  // Every keystroke in a tab rewrites the block's spec, so the widget changes
  // constantly. Re-render the existing React root instead of rebuilding the DOM,
  // otherwise the textarea is replaced and loses focus after each character.
  updateDOM(dom: HTMLElement, view: EditorView) {
    const mount = tabsMounts.get(dom)
    if (!mount) return false
    this.render(mount.root, view)
    return true
  }

  destroy(dom: HTMLElement) {
    const mount = tabsMounts.get(dom)
    if (!mount) return
    tabsMounts.delete(dom)
    mount.resizeObserver.disconnect()
    queueMicrotask(() => mount.root.unmount())
  }

  // The block owns its inputs; CodeMirror must not also react.
  ignoreEvent() { return true }
}

function buildTabsDecorations(state: EditorState, spans: SelectionSpan[]): DecorationSet {
  const doc = state.doc
  const decos: Range<Decoration>[] = []

  syntaxTree(state).iterate({
    enter: (node) => {
      if (node.name !== 'FencedCode') return

      const firstLine = doc.lineAt(node.from)
      const info = firstLine.text.replace(/^\s*(`{3,}|~{3,})/, '').trim().toLowerCase()
      if (info !== 'tabs') return
      spans.push([node.from, node.to])
      if (overlapsSelection(state, node.from, node.to)) return

      const lastLine = doc.lineAt(node.to)
      const innerFrom = firstLine.to + 1
      const innerTo = lastLine.number > firstLine.number ? lastLine.from - 1 : node.to
      const spec = innerFrom < innerTo ? doc.sliceString(innerFrom, innerTo).trim() : ''
      if (!spec) return

      decos.push(
        Decoration.replace({ widget: new TabsWidget(spec, node.from, node.to), block: true })
          .range(node.from, node.to),
      )
    },
  })

  return Decoration.set(decos, true)
}

export const tabsPreviewField = selectionAwareField(buildTabsDecorations)

// ─── Board / Task embeds (```board / ```task fenced blocks) ───────────────────
// The block body is just the board or task id; the card/kanban is rendered
// live from the store, so it always reflects the current board state.

class RefEmbedWidget extends WidgetType {
  private root: Root | null = null
  private resizeObserver: ResizeObserver | null = null

  constructor(readonly kind: 'board' | 'task' | 'brainstorm', readonly id: string, readonly blockFrom: number, readonly blockTo: number) { super() }

  eq(other: RefEmbedWidget) {
    return other.kind === this.kind && other.id === this.id && other.blockFrom === this.blockFrom && other.blockTo === this.blockTo
  }

  toDOM(view: EditorView) {
    const el = document.createElement('div')
    el.className = 'cm-ref-embed-block'
    el.style.padding = '0.5rem 0'
    this.root = createRoot(el)
    const onRemove = () => view.dispatch({ changes: { from: this.blockFrom, to: this.blockTo, insert: '' } })
    this.root.render(
      this.kind === 'board'
        ? createElement(BoardEmbed, { boardId: this.id, onRemove })
        : this.kind === 'brainstorm'
          ? createElement(BrainstormEmbed, { brainstormId: this.id, onRemove })
          : createElement(TaskEmbed, { taskId: this.id, onRemove }),
    )
    this.resizeObserver = new ResizeObserver(() => view.requestMeasure())
    this.resizeObserver.observe(el)
    return el
  }

  destroy() {
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    const root = this.root
    this.root = null
    if (root) queueMicrotask(() => root.unmount())
  }

  ignoreEvent() { return true }
}

function buildRefEmbedDecorations(state: EditorState, spans: SelectionSpan[]): DecorationSet {
  const doc = state.doc
  const decos: Range<Decoration>[] = []

  syntaxTree(state).iterate({
    enter: (node) => {
      if (node.name !== 'FencedCode') return
      const firstLine = doc.lineAt(node.from)
      const info = firstLine.text.replace(/^\s*(`{3,}|~{3,})/, '').trim().toLowerCase()
      if (info !== 'board' && info !== 'task' && info !== 'brainstorm') return
      spans.push([node.from, node.to])
      if (overlapsSelection(state, node.from, node.to)) return

      const lastLine = doc.lineAt(node.to)
      const innerFrom = firstLine.to + 1
      const innerTo = lastLine.number > firstLine.number ? lastLine.from - 1 : node.to
      const id = innerFrom < innerTo ? doc.sliceString(innerFrom, innerTo).trim() : ''
      if (!id) return

      decos.push(
        Decoration.replace({ widget: new RefEmbedWidget(info, id, node.from, node.to), block: true })
          .range(node.from, node.to),
      )
    },
  })

  return Decoration.set(decos, true)
}

export const refEmbedPreviewField = selectionAwareField(buildRefEmbedDecorations)

// ─── File Embed Plugin ────────────────────────────────────────────────────────
// Syntax inserted at cursor:  ![[attachments/file.pdf|Display Name|3300]]
// Renders as a collapsible accordion widget replacing that text in the editor.

const isTauriEnv = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

const EMBED_IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'bmp'])
const EMBED_VIDEO_EXTS = new Set(['mp4', 'mov', 'avi', 'mkv', 'webm'])

function embedFileType(ext: string): 'image' | 'pdf' | 'video' | 'other' {
  if (EMBED_IMAGE_EXTS.has(ext)) return 'image'
  if (ext === 'pdf') return 'pdf'
  if (EMBED_VIDEO_EXTS.has(ext)) return 'video'
  return 'other'
}

// Convert Uint8Array → base64 string without blowing the call stack on large files
function uint8ToBase64(bytes: Uint8Array): string {
  let str = ''
  const chunkSize = 8192
  for (let i = 0; i < bytes.length; i += chunkSize) {
    str += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(str)
}

// Matches ![[path|name|size]]  (name and size are optional parts after |)
const FILE_EMBED_RE = /!\[\[([^\]|]+?)(?:\|([^\]|]*))?(?:\|(\d+))?\]\]/g

/** Marks an <img> as openable in the image viewer (EditorPane handles the click). */
function openableImage(img: HTMLImageElement, ref: string) {
  img.dataset.noteImage = ref
  img.style.cursor = 'zoom-in'
  // Keep CodeMirror from moving the cursor onto the image on the way to the click.
  img.addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation() })
}

class FileEmbedWidget extends WidgetType {
  private expanded = false
  private previewEl: HTMLElement | null = null
  private resolvedPath: string | null = null

  constructor(
    readonly fullPath: string,
    readonly displayName: string,
    readonly sizeBytes: number,
    readonly type: 'image' | 'pdf' | 'video' | 'other',
    readonly relativePath: string,
    readonly vaultPath: string,
    readonly onRemove: (relativePath: string) => void,
    readonly searchRoot?: string,
  ) { super() }

  // Obsidian's `![[filename]]` embeds are bare filenames resolved by searching the
  // whole vault, since the file usually lives in an attachments folder, not next to
  // the note. Try the literal vault-relative path first, then a vault-wide search by
  // basename, then (for a note opened from outside this vault) the same two steps
  // rooted at the note's own source vault, so images from an externally-opened
  // Obsidian note still resolve even though that vault was never imported here.
  private async resolvePath(): Promise<string | null> {
    if (this.resolvedPath) return this.resolvedPath
    if (!isTauriEnv) return this.fullPath
    try {
      const { exists } = await import('@tauri-apps/plugin-fs')
      if (await exists(this.fullPath)) { this.resolvedPath = this.fullPath; return this.fullPath }
    } catch { /* fall through to searches below */ }

    const filename = this.relativePath.split('/').pop() || this.relativePath
    const { findFileInVault } = await import('./vault')
    for (const root of [this.vaultPath, this.searchRoot]) {
      if (!root) continue
      try {
        const found = await findFileInVault(root, filename)
        if (found) { this.resolvedPath = found; return found }
      } catch { /* try next root */ }
    }
    return null
  }

  eq(other: FileEmbedWidget) {
    return (
      other.fullPath === this.fullPath &&
      other.displayName === this.displayName &&
      other.sizeBytes === this.sizeBytes &&
      other.relativePath === this.relativePath &&
      other.vaultPath === this.vaultPath &&
      other.searchRoot === this.searchRoot
    )
  }

  // Images render directly — no accordion chrome, just the picture and a hover-only
  // remove button, matching how a normal markdown image looks.
  private buildImageDOM(view: EditorView): HTMLElement {
    const outer = document.createElement('div')
    outer.setAttribute('data-cm-embed', 'image')
    outer.style.cssText = [
      'display:inline-block',
      'position:relative',
      'max-width:100%',
      'margin:6px 0',
      'font-family:inherit',
      'user-select:none',
    ].join(';')

    const img = document.createElement('img')
    img.alt = this.displayName
    openableImage(img, this.relativePath)
    img.style.cssText = [
      'display:block',
      'max-width:100%',
      'border-radius:8px',
      'border:1px solid hsl(var(--border)/0.4)',
    ].join(';')

    const placeholder = document.createElement('div')
    placeholder.style.cssText = [
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'height:128px',
      'min-width:200px',
      'font-size:12px',
      'color:hsl(var(--muted-foreground))',
      'border:1px solid hsl(var(--border)/0.4)',
      'border-radius:8px',
    ].join(';')
    placeholder.textContent = tr('editorExtensions.loading')
    outer.appendChild(placeholder)

    const resolveUrl = async (): Promise<string | null> => {
      const path = await this.resolvePath()
      if (!path) return null
      if (isTauriEnv) {
        try {
          const { convertFileSrc } = await import('@tauri-apps/api/core')
          return convertFileSrc(path)
        } catch {
          return `asset://localhost/${encodeURIComponent(path)}`
        }
      }
      return `file://${path}`
    }
    const showNotFound = () => {
      placeholder.textContent = tr('editorExtensions.imageNotFound', { displayName: this.displayName })
    }
    resolveUrl().then(url => {
      if (!url) { showNotFound(); return }
      img.onerror = showNotFound
      img.src = url
      img.onload = () => {
        placeholder.replaceWith(img)
        // The widget's real height is now known and almost always differs from
        // `estimatedHeight` (a fixed guess used before the image loads) — tell
        // CodeMirror to remeasure, or the line stays sized to the stale
        // estimate and the image renders clipped/cut off.
        view.requestMeasure()
      }
    })

    const trashBtn = document.createElement('button')
    trashBtn.title = tr('editorExtensions.removeFromNoteAndList')
    trashBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`
    trashBtn.style.cssText = [
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'position:absolute',
      'top:8px',
      'right:8px',
      'background:hsl(var(--background)/0.8)',
      'border:1px solid hsl(var(--border)/0.4)',
      'cursor:pointer',
      'padding:4px',
      'border-radius:6px',
      'color:hsl(var(--muted-foreground))',
      'opacity:0',
      'transition:opacity 0.15s, color 0.15s',
      'line-height:1',
    ].join(';')
    trashBtn.addEventListener('mouseenter', () => { trashBtn.style.color = 'hsl(var(--destructive, 0 72% 51%))' })
    trashBtn.addEventListener('mouseleave', () => { trashBtn.style.color = 'hsl(var(--muted-foreground))' })
    outer.addEventListener('mouseenter', () => { trashBtn.style.opacity = '1' })
    outer.addEventListener('mouseleave', () => { trashBtn.style.opacity = '0' })
    trashBtn.addEventListener('mousedown', e => {
      e.preventDefault()
      e.stopPropagation()
      const escaped = this.relativePath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const re = new RegExp(`!\\[\\[${escaped}[^\\]]*\\]\\]`)
      const docText = view.state.doc.toString()
      const m = re.exec(docText)
      if (m) {
        view.dispatch({ changes: { from: m.index, to: m.index + m[0].length, insert: '' } })
      }
      this.onRemove(this.relativePath)
    })
    outer.appendChild(trashBtn)

    return outer
  }

  toDOM(view: EditorView) {
    if (this.type === 'image') return this.buildImageDOM(view)

    const outer = document.createElement('div')
    outer.setAttribute('data-cm-embed', 'file')
    outer.style.cssText = [
      'display:block',
      'border:1px solid hsl(var(--border))',
      'border-radius:8px',
      'overflow:hidden',
      'margin:6px 0',
      'background:hsl(var(--surface)/0.6)',
      'font-family:inherit',
      'user-select:none',
    ].join(';')

    // ── Header ──
    const header = document.createElement('div')
    header.style.cssText = [
      'display:flex',
      'align-items:center',
      'gap:8px',
      'padding:8px 12px',
      'cursor:pointer',
    ].join(';')

    const iconEl = document.createElement('span')
    iconEl.style.cssText = 'font-size:16px;line-height:1;flex-shrink:0'
    iconEl.textContent =
      this.type === 'pdf' ? '📄' :
        this.type === 'video' ? '🎬' : '📎'

    const nameEl = document.createElement('span')
    nameEl.style.cssText = [
      'flex:1',
      'font-size:13px',
      'color:hsl(var(--foreground))',
      'white-space:nowrap',
      'overflow:hidden',
      'text-overflow:ellipsis',
    ].join(';')
    nameEl.textContent = this.displayName

    const sizeEl = document.createElement('span')
    sizeEl.style.cssText = 'font-size:11px;color:hsl(var(--muted-foreground));flex-shrink:0'
    sizeEl.textContent = this.sizeBytes > 0 ? formatBytes(this.sizeBytes) : ''

    const chevronEl = document.createElement('span')
    chevronEl.style.cssText = [
      'font-size:10px',
      'color:hsl(var(--muted-foreground))',
      'flex-shrink:0',
      'transition:transform 0.15s',
    ].join(';')
    chevronEl.textContent = '▼'

    // ── Trash button ──
    const trashBtn = document.createElement('button')
    trashBtn.title = tr('editorExtensions.removeFromNoteAndList')
    trashBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`
    trashBtn.style.cssText = [
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'flex-shrink:0',
      'background:none',
      'border:none',
      'cursor:pointer',
      'padding:2px',
      'border-radius:3px',
      'color:hsl(var(--muted-foreground))',
      'opacity:0',
      'transition:opacity 0.15s, color 0.15s',
      'line-height:1',
    ].join(';')
    trashBtn.addEventListener('mouseenter', () => { trashBtn.style.color = 'hsl(var(--destructive, 0 72% 51%))' })
    trashBtn.addEventListener('mouseleave', () => { trashBtn.style.color = 'hsl(var(--muted-foreground))' })
    outer.addEventListener('mouseenter', () => { trashBtn.style.opacity = '1' })
    outer.addEventListener('mouseleave', () => { trashBtn.style.opacity = '0' })
    trashBtn.addEventListener('mousedown', e => {
      e.preventDefault()
      e.stopPropagation()
      // Remove the ![[...]] syntax from the document by searching for it
      const escaped = this.relativePath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const re = new RegExp(`!\\[\\[${escaped}[^\\]]*\\]\\]`)
      const docText = view.state.doc.toString()
      const m = re.exec(docText)
      if (m) {
        view.dispatch({ changes: { from: m.index, to: m.index + m[0].length, insert: '' } })
      }
      // Remove from attachment list + disk
      this.onRemove(this.relativePath)
    })

    header.append(iconEl, nameEl, sizeEl, trashBtn, chevronEl)
    outer.appendChild(header)

    // ── Preview area (created lazily on expand) ──

    // Returns the best URL for rendering this file inline.
    // PDFs use a data: URL because Tauri's WKWebView blocks asset:// inside iframes.
    const resolveUrl = async (mimeType?: string): Promise<string> => {
      const path = await this.resolvePath()
      if (!path) throw new Error(`File not found: ${this.displayName}`)
      if (isTauriEnv) {
        if (mimeType) {
          // Load as bytes → base64 data URL (works in any WKWebView context)
          try {
            const { readFile } = await import('@tauri-apps/plugin-fs')
            const bytes = await readFile(path)
            const b64 = uint8ToBase64(new Uint8Array(bytes))
            return `data:${mimeType};base64,${b64}`
          } catch {
            // fall through to asset URL
          }
        }
        try {
          const { convertFileSrc } = await import('@tauri-apps/api/core')
          return convertFileSrc(path)
        } catch {
          return `asset://localhost/${encodeURIComponent(path)}`
        }
      }
      return `file://${path}`
    }

    const openExternally = () => {
      if (isTauriEnv) {
        this.resolvePath().then(path => {
          if (!path) { console.error(`File not found: ${this.displayName}`); return }
          import('@tauri-apps/plugin-opener').then(({ openPath }) => openPath(path))
        })
      }
    }

    const toggle = () => {
      this.expanded = !this.expanded
      chevronEl.style.transform = this.expanded ? 'rotate(180deg)' : ''

      if (this.expanded) {
        this.previewEl = document.createElement('div')
        this.previewEl.style.cssText = 'border-top:1px solid hsl(var(--border))'

        if (this.type === 'pdf') {
          // Show a loading indicator while we read+encode the file
          const loader = document.createElement('div')
          loader.style.cssText = [
            'display:flex',
            'align-items:center',
            'justify-content:center',
            'height:60px',
            'font-size:12px',
            'color:hsl(var(--muted-foreground))',
          ].join(';')
          loader.textContent = tr('editorExtensions.loadingPdf')
          this.previewEl.appendChild(loader)

          // Read file as base64 data URL — bypasses asset:// iframe restriction in WKWebView
          resolveUrl('application/pdf').then(url => {
            if (!this.previewEl) return
            loader.remove()

            const frame = document.createElement('iframe')
            frame.src = url
            frame.style.cssText = 'display:block;width:100%;height:560px;border:none'
            this.previewEl.insertBefore(frame, this.previewEl.firstChild)

            // "Open in Preview" bar beneath the iframe
            const bar = document.createElement('div')
            bar.style.cssText = [
              'display:flex',
              'align-items:center',
              'justify-content:flex-end',
              'padding:5px 10px',
              'background:hsl(var(--surface)/0.8)',
              'border-top:1px solid hsl(var(--border))',
            ].join(';')
            const openBtn = document.createElement('button')
            openBtn.textContent = '↗ Open in Preview'
            openBtn.style.cssText = [
              'font-size:11px',
              'padding:3px 8px',
              'border-radius:4px',
              'border:1px solid hsl(var(--border))',
              'background:hsl(var(--surface))',
              'color:hsl(var(--foreground))',
              'cursor:pointer',
            ].join(';')
            openBtn.addEventListener('mousedown', e => { e.preventDefault(); openExternally() })
            bar.appendChild(openBtn)
            this.previewEl.appendChild(bar)
            view.requestMeasure()
          }).catch(() => {
            if (!this.previewEl) return
            loader.textContent = tr('editorExtensions.fileNotFound', { displayName: this.displayName })
            view.requestMeasure()
          })

        } else if (this.type === 'video') {
          const video = document.createElement('video')
          video.controls = true
          video.style.cssText = 'display:block;width:100%;max-height:400px;background:#000'
          this.previewEl.appendChild(video)
          // WKWebView blocks asset:// in <video> — use base64 data URL like PDF
          const ext = this.relativePath.split('.').pop()?.toLowerCase() ?? 'mp4'
          const videoMime =
            ext === 'webm' ? 'video/webm' :
              ext === 'mov' ? 'video/quicktime' :
                ext === 'avi' ? 'video/x-msvideo' :
                  'video/mp4'
          resolveUrl(videoMime)
            .then(url => { video.src = url })
            .catch(() => {
              const msg = document.createElement('p')
              msg.textContent = tr('editorExtensions.fileNotFound', { displayName: this.displayName })
              msg.style.cssText = 'font-size:13px;color:hsl(var(--muted-foreground));padding:24px;text-align:center;margin:0'
              video.replaceWith(msg)
              view.requestMeasure()
            })

        } else {
          // Generic: open externally
          const card = document.createElement('div')
          card.style.cssText = [
            'display:flex',
            'flex-direction:column',
            'align-items:center',
            'gap:10px',
            'padding:24px',
            'text-align:center',
          ].join(';')
          const label = document.createElement('p')
          label.textContent = tr('editorExtensions.noInlinePreviewForThis')
          label.style.cssText = 'font-size:13px;color:hsl(var(--muted-foreground));margin:0'
          const btn = document.createElement('button')
          btn.textContent = '↗ Open with system app'
          btn.style.cssText = [
            'font-size:12px',
            'padding:5px 12px',
            'border-radius:5px',
            'border:1px solid hsl(var(--border))',
            'background:hsl(var(--surface))',
            'color:hsl(var(--accent))',
            'cursor:pointer',
          ].join(';')
          btn.addEventListener('mousedown', e => { e.preventDefault(); openExternally() })
          card.append(label, btn)
          this.previewEl.appendChild(card)
        }

        outer.appendChild(this.previewEl)
      } else {
        this.previewEl?.remove()
        this.previewEl = null
      }
      // Same reasoning as the image widget's onload handler — the DOM just
      // changed size outside CodeMirror's own update cycle, so it needs to be
      // told to remeasure or the line stays sized to the stale estimate.
      view.requestMeasure()
    }

    header.addEventListener('mousedown', e => {
      e.preventDefault()
      e.stopPropagation()
      toggle()
    })

    // Double-click header to open with system app
    header.addEventListener('dblclick', e => { e.preventDefault(); openExternally() })

    return outer
  }

  get estimatedHeight() { return this.type === 'image' ? 280 : (this.expanded ? 580 : 44) }
  ignoreEvent() { return false }
}

function buildFileEmbedDecorations(
  view: EditorView,
  vaultPath: string,
  onRemove: (relativePath: string) => void = () => { },
  searchRoot?: string,
): DecorationSet {
  const widgets: Range<Decoration>[] = []
  const { doc } = view.state

  for (const { from, to } of view.visibleRanges) {
    const text = doc.sliceString(from, to)
    FILE_EMBED_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = FILE_EMBED_RE.exec(text)) !== null) {
      const matchFrom = from + m.index
      const matchTo = matchFrom + m[0].length

      const relativePath = m[1]                             // e.g. "attachments/doc.pdf"
      const namePart = m[2] ?? ''                      // display name
      const sizePart = m[3] ?? '0'                     // size in bytes

      const ext = relativePath.split('.').pop()?.toLowerCase() ?? ''
      const type = embedFileType(ext)
      const displayName = namePart || relativePath.split('/').pop() || relativePath
      const sizeBytes = parseInt(sizePart) || 0
      const fullPath = vaultPath ? `${vaultPath}/${relativePath}` : relativePath

      widgets.push(
        Decoration.replace({
          widget: new FileEmbedWidget(fullPath, displayName, sizeBytes, type, relativePath, vaultPath, onRemove, searchRoot),
          inclusive: false,
        }).range(matchFrom, matchTo)
      )
    }
  }

  return Decoration.set(widgets, true)
}

/** Factory — call once per EditorState with the current vaultPath. */
export function createFileEmbedPlugin(
  vaultPath: string,
  onRemove: (relativePath: string) => void = () => { },
  searchRoot?: string,
) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      constructor(view: EditorView) {
        this.decorations = buildFileEmbedDecorations(view, vaultPath, onRemove, searchRoot)
      }
      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged) {
          this.decorations = buildFileEmbedDecorations(update.view, vaultPath, onRemove, searchRoot)
        }
      }
    },
    { decorations: v => v.decorations }
  )
}

// ─── Markdown images ──────────────────────────────────────────────────────────
// ![alt](src) renders as the picture; moving the cursor into it shows the source.

class MarkdownImageWidget extends WidgetType {
  constructor(
    readonly ref: string,
    readonly alt: string,
    readonly vaultPath: string,
    readonly searchRoot?: string,
  ) { super() }

  eq(other: MarkdownImageWidget) {
    return other.ref === this.ref && other.alt === this.alt && other.vaultPath === this.vaultPath
  }

  toDOM(view: EditorView) {
    const img = document.createElement('img')
    img.alt = this.alt
    openableImage(img, this.ref)
    img.style.cssText += ';display:inline-block;max-width:100%;vertical-align:top;border-radius:8px;margin:6px 0'
    img.onload = () => view.requestMeasure()
    const showNotFound = () => {
      const missing = document.createElement('span')
      missing.textContent = tr('editorExtensions.imageNotFound2', { ref: this.alt || this.ref })
      missing.style.cssText = 'font-size:12px;color:hsl(var(--muted-foreground))'
      img.replaceWith(missing)
      view.requestMeasure()
    }
    img.onerror = showNotFound
    loadNoteImage(this.ref, this.vaultPath || null, this.searchRoot)
      .then(url => { img.src = url })
      .catch(showNotFound)
    return img
  }
}

export function createMarkdownImagePlugin(vaultPath: string, searchRoot?: string) {
  const build = (view: EditorView): DecorationSet => {
    const widgets: Range<Decoration>[] = []
    for (const { from, to } of view.visibleRanges) {
      for (const m of view.state.doc.sliceString(from, to).matchAll(MARKDOWN_IMAGE_RE)) {
        const start = from + (m.index ?? 0)
        const end = start + m[0].length
        if (view.state.selection.ranges.some(r => r.from <= end && r.to >= start)) continue
        if (/Code/.test(syntaxTree(view.state).resolveInner(start, 1).name)) continue
        widgets.push(
          Decoration.replace({
            widget: new MarkdownImageWidget(imageRef(m[2]), m[1], vaultPath, searchRoot),
          }).range(start, end)
        )
      }
    }
    return Decoration.set(widgets, true)
  }

  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      constructor(view: EditorView) {
        this.decorations = build(view)
      }
      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged || update.selectionSet) {
          this.decorations = build(update.view)
        }
      }
    },
    { decorations: v => v.decorations }
  )
}
