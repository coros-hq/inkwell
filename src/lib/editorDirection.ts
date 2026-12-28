import { syntaxTree } from '@codemirror/language'
import type { Extension, Range } from '@codemirror/state'
import { Decoration, type DecorationSet, Direction, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { isRtl } from '../i18n'

// Per-line text direction. Each line takes the direction of its first letter, so an Arabic or
// Hebrew line starts at the right edge (with its list marker, quote bar and checkbox) while the
// English lines around it are untouched. Code stays left to right, and URLs, inline code and
// inline math inside a right-to-left line are kept as left-to-right runs so they do not scramble
// the sentence. In a left-to-right interface, a document with no right-to-left letters gets no
// extra decorations; in a right-to-left one, English lines have to be marked left to right.

const RTL_CHARS = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/
const CODE_NODES = new Set(['FencedCode', 'CodeBlock'])
const ISOLATE_NODES = new Set(['InlineCode', 'URL', 'Autolink'])
const URL_RE = /(?:https?:\/\/|www\.)[^\s<>()\]]+/gi
// No lookbehind: it is a SyntaxError on WebKit < 16.4 (macOS 12) and stops the app from starting.
// Group 1 is the character before the opening `$`, which is not part of the math.
const INLINE_MATH_RE = /(^|[^\\$])\$(?!\s)[^$\n]*?[^$\s]\$(?!\$)/g

const ltrLine = Decoration.line({ attributes: { dir: 'ltr' } })
const rtlLine = Decoration.line({ attributes: { dir: 'rtl' } })
const isolate = Decoration.mark({ class: 'cm-ltr-isolate', bidiIsolate: Direction.LTR })

// What a line starts with before its words: quote marks, list and task markers, heading marks.
const MARKUP_PREFIX = /^[\s>]*(?:[-*+]|\d{1,9}[.)])?\s*(?:\[[ xX]\]\s)?\s*(?:#{1,6}\s)?/

/** Direction from the first letter after the markdown marks; null when the line has no letter. */
export function lineDirectionOf(text: string): 'ltr' | 'rtl' | null {
  const letter = /\p{L}/u.exec(text.slice(MARKUP_PREFIX.exec(text)![0].length))
  return letter ? (RTL_CHARS.test(letter[0]) ? 'rtl' : 'ltr') : null
}

function codeLineNumbers(view: EditorView) {
  const { state } = view
  const lines = new Set<number>()
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from, to,
      enter: (node) => {
        if (!CODE_NODES.has(node.name)) return
        const last = state.doc.lineAt(Math.min(node.to, state.doc.length)).number
        for (let n = state.doc.lineAt(node.from).number; n <= last; n++) lines.add(n)
        return false
      },
    })
  }
  return lines
}

function lineDecorations(view: EditorView): DecorationSet {
  const { state } = view
  const decos: Range<Decoration>[] = []
  const code = codeLineNumbers(view)
  for (const { from, to } of view.visibleRanges) {
    let pos = from
    while (pos <= to) {
      const line = state.doc.lineAt(pos)
      pos = line.to + 1
      // Plain left-to-right lines are the default direction already: no decoration, no cost.
      if (!RTL_CHARS.test(line.text) && !isRtl()) { if (code.has(line.number)) decos.push(ltrLine.range(line.from)); continue }
      const dir = code.has(line.number) ? 'ltr' : lineDirectionOf(line.text)
      if (dir) decos.push((dir === 'ltr' ? ltrLine : rtlLine).range(line.from))
    }
  }
  return Decoration.set(decos, true)
}

function isolateRanges(view: EditorView): DecorationSet {
  const { state } = view
  const found: [number, number][] = []
  const inCode: [number, number][] = []
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from, to,
      enter: (node) => {
        if (CODE_NODES.has(node.name)) { inCode.push([node.from, node.to]); return false }
        if (ISOLATE_NODES.has(node.name)) { found.push([node.from, node.to]); return false }
      },
    })
    let pos = from
    while (pos <= to) {
      const line = state.doc.lineAt(pos)
      pos = line.to + 1
      if (!/[:./\\$]/.test(line.text) || !RTL_CHARS.test(line.text)) continue
      for (const re of [URL_RE, INLINE_MATH_RE]) {
        re.lastIndex = 0
        for (let m = re.exec(line.text); m; m = re.exec(line.text)) {
          // A trailing full stop or comma belongs to the sentence, not the URL.
          const lead = re === INLINE_MATH_RE ? m[1].length : 0
          const text = re === URL_RE ? m[0].replace(/[.,;:!?'"،؛؟]+$/, '') : m[0].slice(lead)
          const start = line.from + m.index + lead
          found.push([start, start + text.length])
        }
      }
    }
  }
  // Isolates must nest: sort, then drop any range that starts inside the previous one or inside code.
  found.sort((a, b) => a[0] - b[0] || b[1] - a[1])
  const decos: Range<Decoration>[] = []
  let end = -1
  for (const [from, to] of found) {
    if (from < end || to <= from || inCode.some(([a, b]) => from < b && to > a)) continue
    if (!isRtl() && !RTL_CHARS.test(state.doc.lineAt(from).text)) continue // English lines stay untouched
    decos.push(isolate.range(from, to))
    end = to
  }
  return Decoration.set(decos, true)
}

const lineDirection = ViewPlugin.fromClass(class {
  decorations: DecorationSet
  constructor(view: EditorView) { this.decorations = lineDecorations(view) }
  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged) this.decorations = lineDecorations(update.view)
  }
}, { decorations: (plugin) => plugin.decorations })

const isolates = ViewPlugin.fromClass(class {
  decorations: DecorationSet
  constructor(view: EditorView) { this.decorations = isolateRanges(view) }
  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged) this.decorations = isolateRanges(update.view)
  }
}, {
  decorations: (plugin) => plugin.decorations,
  provide: (plugin) => EditorView.bidiIsolatedRanges.of((view) => view.plugin(plugin)?.decorations ?? Decoration.none),
})

export const editorDirection: Extension = [EditorView.perLineTextDirection.of(true), lineDirection, isolates]
