// The images a note contains, and how to turn a reference to one into a URL.
// Shared by the editor widget and the image viewer.

import { uint8ToBase64 } from './utils'

export interface NoteImage {
  /** Path or URL as written in the note (percent-decoded). */
  ref: string
  name: string
}

/** `![alt](src)` and `![alt](src "title")`; the src may contain spaces. */
export const MARKDOWN_IMAGE_RE = /!\[([^\]\n]*)\]\(\s*(<[^>\n]+>|[^)\n]+?)(?:\s+"[^"\n]*")?\s*\)/g

const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i
const REMOTE_RE = /^(https?:|data:|blob:)/

export function imageRef(src: string): string {
  const bare = src.replace(/^<|>$/g, '')
  try {
    return decodeURIComponent(bare)
  } catch {
    return bare // a literal "%" in a file name
  }
}

const fileName = (ref: string) => (ref.startsWith('data:') ? 'Image' : ref.split('/').pop() || ref)

/** Every image in the note, in reading order. Code blocks and inline code are skipped. */
export function listNoteImages(content: string): NoteImage[] {
  const prose = content.replace(/^(```|~~~)[\s\S]*?^\1/gm, '').replace(/`[^`\n]*`/g, '')
  const either = new RegExp(`!\\[\\[([^\\]|]+)(?:\\|([^\\]|]*))?[^\\]]*\\]\\]|${MARKDOWN_IMAGE_RE.source}`, 'g')
  const images: NoteImage[] = []
  for (const [, embed, embedName, alt, src] of prose.matchAll(either)) {
    if (embed) {
      if (IMAGE_EXT_RE.test(embed)) images.push({ ref: embed, name: embedName || fileName(embed) })
    } else {
      const ref = imageRef(src)
      images.push({ ref, name: alt || fileName(ref) })
    }
  }
  return images
}

const cache = new Map<string, string>()

/**
 * A URL an <img> can show. Local files are looked up at the literal path first,
 * then by file name anywhere in the vault (or the note's own source vault).
 */
export async function loadNoteImage(ref: string, vaultPath: string | null, searchRoot?: string): Promise<string> {
  if (REMOTE_RE.test(ref)) return ref
  const path = ref.startsWith('/') || !vaultPath ? ref : `${vaultPath}/${ref}`
  const cached = cache.get(path)
  if (cached) return cached

  const { readFile } = await import('@tauri-apps/plugin-fs')
  const bytes = await readFile(path).catch(async () => {
    const { findFileInVault } = await import('./vault')
    for (const root of [vaultPath, searchRoot]) {
      if (!root) continue
      const found = await findFileInVault(root, fileName(ref))
      if (found) return readFile(found)
    }
    throw new Error(`Image not found: ${ref}`)
  })
  const ext = ref.split('.').pop()?.toLowerCase() ?? ''
  const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'jpg' ? 'image/jpeg' : `image/${ext || 'png'}`
  const url = `data:${mime};base64,${uint8ToBase64(new Uint8Array(bytes))}`
  cache.set(path, url)
  return url
}
