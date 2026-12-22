import { isRtl } from '../i18n'

/** Drag handler for a column's edge. `direction` is -1 when dragging left should widen it. */
export function startColumnResize(
  e: React.MouseEvent,
  { width, min, max, direction, onResize }: { width: number; min: number; max: number; direction: 1 | -1; onResize: (width: number) => void },
) {
  e.preventDefault()
  const startX = e.clientX
  const onMove = (ev: MouseEvent) => {
    onResize(Math.min(max, Math.max(min, width + (ev.clientX - startX) * direction * (isRtl() ? -1 : 1))))
  }
  const onUp = () => {
    window.removeEventListener('mousemove', onMove)
    window.removeEventListener('mouseup', onUp)
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }
  document.body.style.cursor = 'col-resize'
  document.body.style.userSelect = 'none'
  window.addEventListener('mousemove', onMove)
  window.addEventListener('mouseup', onUp)
}
