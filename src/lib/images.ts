import type { Attachment } from '../types'
import { runUploads } from './uploads'
import { t } from '../i18n'

const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
}

/** Writes pasted clipboard images into {vaultPath}/assets/ and returns an
 *  Attachment for each — same shape `pickAndCopyAttachments` returns, so it
 *  can be registered on the note and rendered via the `![[path|name|size]]`
 *  embed widget (plain `![image](url)` markdown is not rendered inline). */
export async function saveClipboardImages(vaultPath: string, files: File[]): Promise<Attachment[]> {
  if (!isTauri) return []
  return runUploads(files, (file) => file.name || t('images.pastedImage'), (file, halfway) => saveImage(vaultPath, file, halfway))
}

async function saveImage(vaultPath: string, file: File, halfway: () => void): Promise<Attachment> {
  const { writeFile, mkdir, exists } = await import('@tauri-apps/plugin-fs')

  const assetsDir = `${vaultPath}/assets`
  if (!(await exists(assetsDir))) {
    await mkdir(assetsDir, { recursive: true })
  }

  const ext = MIME_EXT[file.type] ?? 'png'
  const filename = `pasted-image-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`
  const bytes = new Uint8Array(await file.arrayBuffer())
  halfway()
  const size = bytes.byteLength
  await writeFile(`${assetsDir}/${filename}`, bytes)

  return {
    id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: filename,
    path: `assets/${filename}`,
    size,
    type: 'image',
  }
}

