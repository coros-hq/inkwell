// Progress of files being copied into the vault, shown by <UploadProgress />.

import { create } from 'zustand'

interface UploadState {
  total: number
  done: number
  /** Overall progress, 0–1. */
  progress: number
  current: string
  failed: string[]
}

const IDLE: UploadState = { total: 0, done: 0, progress: 0, current: '', failed: [] }

export const useUploads = create<UploadState>(() => IDLE)

let clearTimer: ReturnType<typeof setTimeout> | undefined

/**
 * Uploads the items one at a time, reporting progress, and returns the results
 * of those that worked. One file failing doesn't stop the rest. `upload` calls
 * `halfway()` once the file has been read and only the write is left.
 */
export async function runUploads<T, R>(
  items: T[],
  nameOf: (item: T) => string,
  upload: (item: T, halfway: () => void) => Promise<R>,
): Promise<R[]> {
  if (!items.length) return []
  clearTimeout(clearTimer)
  // A batch started while another is running joins it; a finished one is replaced.
  useUploads.setState((s) => {
    const base = s.done < s.total ? s : IDLE
    const total = base.total + items.length
    return { ...base, total, progress: base.done / total }
  })

  const results: R[] = []
  for (const item of items) {
    const name = nameOf(item)
    useUploads.setState({ current: name })
    try {
      results.push(await upload(item, () => {
        useUploads.setState((s) => ({ progress: (s.done + 0.5) / s.total }))
      }))
    } catch (e) {
      console.error('Failed to upload:', name, e)
      useUploads.setState((s) => ({ failed: [...s.failed, name] }))
    }
    useUploads.setState((s) => ({ done: s.done + 1, progress: (s.done + 1) / s.total }))
  }

  const { done, total, failed } = useUploads.getState()
  if (done === total) {
    // Leave the result on screen long enough to be read.
    clearTimer = setTimeout(() => useUploads.setState(IDLE), failed.length ? 5000 : 1500)
  }
  return results
}
