import { test, expect } from './fixtures'

test('elements are available immediately and insertions follow the current view', async ({ app }) => {
  await app.evaluate(() => localStorage.setItem('inkwell-canvas-enabled', 'true'))
  await app.reload()
  await app.getByText('Draw', { exact: true }).first().click()
  const canvas = app.locator('canvas').first()
  await expect(canvas).toBeVisible()
  const box = (await canvas.boundingBox())!
  await canvas.dispatchEvent('wheel', { deltaX: 1200, deltaY: 900 })

  await app.getByTitle('Elements', { exact: true }).click()
  await app.getByTitle('SQL / NoSQL database', { exact: true }).click()

  async function bounds() {
    return app.evaluate(async () => {
      const path = '/src/components/canvas/canvasTypes.ts'
      const { shapeBounds } = await import(path)
      const disk = (window as any).__e2e
      for (const dir of ['/home/e2e/Documents/.inkwell/drawings', '/home/e2e/vault/.inkwell/drawings']) {
        for (const name of disk.list(dir)) {
          const data = JSON.parse(disk.read(`${dir}/${name}`) ?? '{}')
          if (!data.shapes?.length) continue
          const bs = data.shapes.map(shapeBounds)
          const x = Math.min(...bs.map((b: any) => b.x))
          const y = Math.min(...bs.map((b: any) => b.y))
          return {
            count: bs.length,
            x: (x + Math.max(...bs.map((b: any) => b.x + b.w))) / 2,
            y: (y + Math.max(...bs.map((b: any) => b.y + b.h))) / 2,
          }
        }
      }
      return { count: 0, x: 0, y: 0 }
    })
  }
  const center = { x: box.width / 2 + 1200, y: box.height / 2 + 900 }
  await expect.poll(async () => (await bounds()).count).toBe(1)
  let b = await bounds()
  expect(b.x).toBeCloseTo(center.x, 0)
  expect(b.y).toBeCloseTo(center.y, 0)

  await app.getByTitle('Templates', { exact: true }).click()
  await app.getByRole('button').filter({ hasText: 'Flowchart' }).click()
  await expect.poll(async () => (await bounds()).count).toBeGreaterThan(1)
  b = await bounds()
  expect(b.x).toBeCloseTo(center.x, 0)
  expect(b.y).toBeCloseTo(center.y, 0)
})
