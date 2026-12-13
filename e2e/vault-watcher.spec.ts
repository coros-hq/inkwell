import { test, expect } from './fixtures'

// Replay Linux inotify access events through the real Tauri watch channel.
// Reading during a refresh must not schedule another refresh.
for (const target of ['vault', 'calendar'] as const) {
  test(`${target} watcher settles after a change instead of reacting to its own reads`, async ({ app }) => {
    const result = await app.evaluate(async (target) => {
      const internals = (window as any).__TAURI_INTERNALS__
      const original = internals.invoke
      let channel: any
      internals.invoke = async (command: string, args: any, options: any) => {
        if (command === 'plugin:fs|watch') {
          channel = args.onEvent
          return 9999
        }
        return original(command, args, options)
      }
      let refreshes = 0
      let path = '/home/e2e/vault/Welcome.md'
      const refresh = () => {
        refreshes++
        // Cap the replay so the broken implementation fails without hanging.
        if (refreshes < 10) channel.onmessage({ type: { access: { kind: 'open', mode: 'any' } }, paths: [path] })
      }
      let stop: () => void
      if (target === 'vault') {
        const modulePath = '/src/lib/vaultWatcher.ts'
        const { startVaultWatcher } = await import(/* @vite-ignore */ modulePath)
        stop = (await startVaultWatcher('/home/e2e/vault', refresh)).stop
      } else {
        const modulePath = '/src/lib/vault.ts'
        const { watchCalendarFile } = await import(/* @vite-ignore */ modulePath)
        path = '/home/e2e/.inkwell/calendar.json'
        stop = await watchCalendarFile(refresh)
      }
      try {
        channel.onmessage({ type: { modify: { kind: 'data', mode: 'content' } }, paths: [path] })
        return refreshes
      } finally {
        stop()
        internals.invoke = original
      }
    }, target)
    expect(result).toBe(1)
  })
}

for (const target of ['vault', 'calendar'] as const) {
  test(`${target} watcher ignores read-only events but preserves external changes`, async ({ app }) => {
    const counts = await app.evaluate(async (target) => {
      const internals = (window as any).__TAURI_INTERNALS__
      const original = internals.invoke
      let channel: any
      internals.invoke = async (command: string, args: any, options: any) => {
        if (command === 'plugin:fs|watch') { channel = args.onEvent; return 9999 }
        return original(command, args, options)
      }
      let count = 0
      let path = '/home/e2e/vault/Welcome.md'
      let stop: () => void
      if (target === 'vault') {
        const modulePath = '/src/lib/vaultWatcher.ts'
        const { startVaultWatcher } = await import(/* @vite-ignore */ modulePath)
        stop = (await startVaultWatcher('/home/e2e/vault', () => count++)).stop
      } else {
        const modulePath = '/src/lib/vault.ts'
        const { watchCalendarFile } = await import(/* @vite-ignore */ modulePath)
        path = '/home/e2e/.inkwell/calendar.json'
        stop = await watchCalendarFile(() => count++)
      }
      try {
        const ignored = [
          { access: { kind: 'open', mode: 'any' } },
          { access: { kind: 'open', mode: 'read' } },
          { access: { kind: 'close', mode: 'read' } },
          { modify: { kind: 'metadata', mode: 'access-time' } },
        ]
        for (let i = 0; i < 100; i++) {
          for (const type of ignored) channel.onmessage({ type, paths: [path] })
        }
        const afterReads = count
        const changes = [
          { create: { kind: 'file' } },
          { remove: { kind: 'file' } },
          { modify: { kind: 'data', mode: 'content' } },
          { modify: { kind: 'rename', mode: 'both' } },
          { modify: { kind: 'metadata', mode: 'write-time' } },
          { access: { kind: 'close', mode: 'write' } },
          'any',
        ]
        for (const type of changes) channel.onmessage({ type, paths: [path] })
        const afterChanges = count
        const modulePath = '/src/lib/selfWriteRegistry.ts'
        const { markSelfWrite } = await import(/* @vite-ignore */ modulePath)
        markSelfWrite(path)
        channel.onmessage({ type: { modify: { kind: 'data', mode: 'content' } }, paths: [path] })
        return { afterReads, afterChanges, afterSelfWrite: count }
      } finally {
        stop()
        internals.invoke = original
      }
    }, target)
    expect(counts).toEqual({ afterReads: 0, afterChanges: 7, afterSelfWrite: 7 })
  })
}

test('a real vault rescan does not feed Linux open events back into another rescan', async ({ app }) => {
  await expect(app.getByText('Welcome', { exact: true }).first()).toBeVisible()
  const refreshes = await app.evaluate(async () => {
    const watcherPath = '/src/lib/vaultWatcher.ts'
    const storePath = '/src/store/useAppStore.ts'
    const { startVaultWatcher } = await import(/* @vite-ignore */ watcherPath)
    const { useAppStore } = await import(/* @vite-ignore */ storePath)
    const internals = (window as any).__TAURI_INTERNALS__
    const original = internals.invoke
    let channel: any
    let emittedReads = 0
    let refreshes = 0
    const pending: Promise<void>[] = []
    internals.invoke = async (command: string, args: any, options: any) => {
      if (command === 'plugin:fs|watch') { channel = args.onEvent; return 9999 }
      const value = await original(command, args, options)
      if (channel && ['plugin:fs|read_dir', 'plugin:fs|read_text_file'].includes(command) && emittedReads < 10) {
        emittedReads++
        channel.onmessage({ type: { access: { kind: 'open', mode: 'any' } }, paths: [args.path] })
      }
      return value
    }
    const handle = await startVaultWatcher('/home/e2e/vault', (paths: string[]) => {
      refreshes++
      pending.push(useAppStore.getState().refreshVaultFromDisk({ adoptContentFor: new Set(paths) }))
    })
    try {
      channel.onmessage({ type: { modify: { kind: 'data', mode: 'content' } }, paths: ['/home/e2e/vault/Welcome.md'] })
      while (pending.length) await Promise.all(pending.splice(0))
      return { refreshes, emittedReads }
    } finally {
      handle.stop()
      internals.invoke = original
    }
  })
  expect(refreshes.emittedReads).toBeGreaterThan(0)
  expect(refreshes.refreshes).toBe(1)
})
