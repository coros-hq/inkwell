import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { t } from '../i18n'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDate(date: Date): string {
  const now = new Date()
  const diff = now.getTime() - date.getTime()
  const days = Math.floor(diff / (1000 * 60 * 60 * 24))

  if (days === 0) {
    return t('utils.todayAt', { digit: date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) })
  }
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function formatWordCount(count: number): string {
  return count.toLocaleString() + ' words'
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .map(n => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

/** Number of whitespace-separated words, without allocating a word array (hot path on every keystroke). */
export function countWords(text: string): number {
  let count = 0
  let inWord = false
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    // Same set as the regex class \s
    const space = c === 32 || (c >= 9 && c <= 13) || c === 0xa0 || c === 0x1680 || (c >= 0x2000 && c <= 0x200a)
      || c === 0x2028 || c === 0x2029 || c === 0x202f || c === 0x205f || c === 0x3000 || c === 0xfeff
    if (space) inWord = false
    else if (!inWord) { inWord = true; count++ }
  }
  return count
}

export function extractTitleFromContent(content: string): string {
  const match = content.match(/^#\s+(.+)$/m)
  if (match) {
    const title = match[1].trim()
    return title || 'Untitled'
  }
  return 'Untitled'
}

// createNote names files `<slug>-<13-digit ms timestamp>.md`. That suffix marks a
// name the app picked; renaming a note by hand (renameNote) drops it, so the
// user's own filename is never touched.
const AUTO_NAMED = /^(.*)-(\d{13})\.md$/

/**
 * Where an app-named note should move so its filename follows its `# ` heading,
 * or null when it should stay put (user-named, external, no heading, or already
 * in step). The timestamp suffix is kept so the note stays "app-named" and keeps
 * following later heading edits.
 */
export function autoNamedPath(path: string, title: string): string | null {
  if (!title || title === 'Untitled') return null
  const slash = path.lastIndexOf('/')
  const match = path.slice(slash + 1).match(AUTO_NAMED)
  if (!match) return null
  const next = `${path.slice(0, slash + 1)}${slugifyTitle(title)}-${match[2]}.md`
  return next === path ? null : next
}

/** Convert Uint8Array → base64 string without stack-overflowing on large files. */
export function uint8ToBase64(bytes: Uint8Array): string {
  let str = ''
  const chunk = 8192
  for (let i = 0; i < bytes.length; i += chunk) {
    str += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(str)
}

export function slugifyTitle(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return slug || 'untitled'
}

export function setContentTitle(content: string, title: string): string {
  const trimmed = title.trim() || 'Untitled'
  if (/^#\s+/m.test(content)) {
    return content.replace(/^#\s+.*$/m, `# ${trimmed}`)
  }
  if (!content.trim()) {
    return `# ${trimmed}\n\n`
  }
  return `# ${trimmed}\n\n${content}`
}

// Glass/vibrancy backgrounds need a continuous, user-adjustable opacity — Tailwind's
// bg-x/NN opacity utilities are generated at build time from static class strings, so
// they can't represent an arbitrary runtime slider value. Use an inline style instead;
// the CSS variables (--sidebar, --background, --panel, ...) are always raw "h s l"
// triplets (see globals.css), so wrapping in hsl(var(--x) / alpha) is always valid.
//
// `intensityPercent` is the glass strength: 0 = solid, 100 = most see-through.
// The tint always keeps some of the theme's colour, and the editor card, where
// long text lives, stays denser than the side panes.
export function glassAlpha(intensityPercent: number, floor: number): number {
  const strength = Math.min(100, Math.max(0, intensityPercent)) / 100
  return Number((1 - strength * (1 - floor)).toFixed(3))
}

/**
 * A see-through theme colour. The system blur underneath is grey and lets the
 * wallpaper through, which washes the theme out, so the more transparent the
 * tint, the harder it pushes back on dark themes. Light themes retain their
 * original colour instead of adding a white veil. At alpha 1 it's the exact theme colour.
 */
export function glassTint(cssVar: string, alpha: number, theme: 'light' | 'dark'): string {
  const seeThrough = 1 - alpha
  const [saturation, lightness] =
    theme === 'dark'
      ? [`calc(s * ${(1 + seeThrough * 3).toFixed(3)})`, `calc(l * ${(1 - seeThrough * 0.35).toFixed(3)})`]
      : ['s', 'l']
  return `hsl(from hsl(var(--${cssVar})) h ${saturation} ${lightness} / ${alpha})`
}

export function glassBg(
  cssVar: string,
  intensityPercent: number,
  theme: 'light' | 'dark' = 'dark',
  role: 'pane' | 'card' = 'pane',
): { backgroundColor: string } {
  const floor = role === 'card' ? (theme === 'light' ? 0.35 : 0.55) : theme === 'light' ? 0.2 : 0.4
  const alpha = glassAlpha(intensityPercent, floor)
  return { backgroundColor: glassTint(cssVar, alpha, theme) }
}
