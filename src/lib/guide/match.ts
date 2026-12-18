import type { GuideEntry } from './catalog'

// A small, dependency-free fuzzy matcher. Not AI: it scores word overlap with a bit of typo tolerance.

const STOP = new Set([
  'where', 'is', 'the', 'how', 'do', 'i', 'to', 'a', 'an', 'my', 'can', 'find', 'open', 'show', 'me', 'for', 'of',
  'in', 'on', 'it', 'and', 'or', 'what', 'about', 'get', 'go', 'use', 'make', 'want', 'need', 'please', 'with',
])
// Word families so "whiteboard" finds Draw and "dark" finds Themes.
const SYNONYMS: Record<string, string[]> = {
  draw: ['canvas', 'sketch', 'diagram', 'whiteboard'],
  drawing: ['canvas', 'sketch'],
  whiteboard: ['canvas', 'draw'],
  diagram: ['canvas', 'draw'],
  kanban: ['board'],
  todo: ['board', 'tasks'],
  night: ['dark'],
  theme: ['themes', 'dark', 'light'],
  colour: ['color'],
  hotkey: ['shortcut', 'shortcuts'],
  keybinding: ['shortcut', 'shortcuts'],
  save: ['backup'],
  export: ['backup'],
  ai: ['claude'],
  assistant: ['claude'],
  git: ['github'],
  delete: ['trash'],
  deleted: ['trash'],
  preferences: ['settings'],
  options: ['settings'],
}

export function tokenize(q: string): string[] {
  return q.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((t) => t && !STOP.has(t))
}

/** Levenshtein distance, early-out above `max`. */
function within(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let cur = [i]
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    for (let j = 0; j <= b.length; j++) prev[j] = cur[j]
    cur = []
  }
  return prev[b.length] <= max
}

function scoreToken(t: string, words: string[], weight: number): number {
  let best = 0
  for (const w of words) {
    if (w === t) best = Math.max(best, weight)
    else if (t.length >= 2 && w.startsWith(t)) best = Math.max(best, weight * 0.7)
    else if (t.length >= 4 && w.length >= 4 && within(t, w, 1)) best = Math.max(best, weight * 0.45)
  }
  return best
}

export function scoreEntry(tokens: string[], e: GuideEntry): number {
  const title = tokenize(e.title)
  const kw = e.keywords.flatMap(tokenize)
  const desc = tokenize(e.description ?? '')
  let total = 0
  let hit = 0
  for (const t of tokens) {
    const variants = [t, ...(SYNONYMS[t] ?? [])]
    let s = 0
    variants.forEach((v, i) => {
      const k = i === 0 ? 1 : 0.8
      s = Math.max(s, k * Math.max(scoreToken(v, title, 10), scoreToken(v, kw, 6), scoreToken(v, desc, 2)))
    })
    if (s > 0) hit++
    total += s
  }
  if (!hit) return 0
  // Prefer entries that explain every word the user typed.
  // Tours show the whole way, so they win ties with a plain answer.
  return total + (hit === tokens.length ? 2 : 0) + (e.tour ? 3 : 0)
}

export function search(query: string, entries: GuideEntry[], limit = 4): GuideEntry[] {
  const tokens = tokenize(query)
  if (!tokens.length) return []
  return entries
    .map((e) => ({ e, s: scoreEntry(tokens, e) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.e)
}
