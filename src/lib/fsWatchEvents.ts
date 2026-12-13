import type { WatchEvent } from '@tauri-apps/plugin-fs'

/** Reads must not feed back into watchers that reload files in their callback. */
export function isFileChange(event: Pick<WatchEvent, 'type'>): boolean {
  const kind = event.type
  if (typeof kind !== 'object' || kind === null) return true
  if ('access' in kind) {
    // A writer closing a file can be a useful save signal. Opening or reading
    // it is not: Linux inotify emits open events during our own vault scans.
    return kind.access.kind === 'close' && kind.access.mode === 'write'
  }
  if ('modify' in kind && kind.modify.kind === 'metadata') {
    return kind.modify.mode !== 'access-time'
  }
  // Keep creates, removals, renames, content changes and unknown/rescan events.
  return true
}
