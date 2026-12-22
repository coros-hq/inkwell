import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { cn } from '../../lib/utils'
import { loadNoteImage, type NoteImage } from '../../lib/noteImages'
import { t, logicalKey } from '../../i18n'

const MIN_ZOOM = 0.25
const MAX_ZOOM = 5
const ZOOM_PRESETS = [0.5, 1, 1.5, 2, 3]

const clamp = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))

const roundButton =
  'flex items-center justify-center rounded-full bg-black/50 border border-white/15 text-white/80 hover:text-white hover:bg-black/70 transition-colors'

function useImageUrl(ref: string, vaultPath: string | null, searchRoot?: string) {
  const [state, setState] = useState<{ ref: string; url: string | null; failed: boolean }>({ ref, url: null, failed: false })
  useEffect(() => {
    let cancelled = false
    loadNoteImage(ref, vaultPath, searchRoot)
      .then((url) => !cancelled && setState({ ref, url, failed: false }))
      .catch(() => !cancelled && setState({ ref, url: null, failed: true }))
    return () => { cancelled = true }
  }, [ref, vaultPath, searchRoot])
  // Never show the previous image while the next one loads.
  return state.ref === ref ? state : { ref, url: null, failed: false }
}

interface Props {
  images: NoteImage[]
  index: number
  onIndexChange: (index: number) => void
  onClose: () => void
  vaultPath: string | null
  searchRoot?: string
}

/** Full-screen viewer for a note's images: zoom, pan, and step through them. */
export function ImageViewer({ images, index, onIndexChange, onClose, vaultPath, searchRoot }: Props) {
  const image = images[index]
  const { url, failed } = useImageUrl(image.ref, vaultPath, searchRoot)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [menuOpen, setMenuOpen] = useState(false)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const [stage, setStage] = useState<HTMLDivElement | null>(null)

  const zoomTo = (next: number) => {
    const z = clamp(next)
    setZoom(z)
    if (z <= 1) setOffset({ x: 0, y: 0 })
  }
  const step = (by: number) => onIndexChange((index + by + images.length) % images.length)

  useEffect(() => {
    setZoom(1)
    setOffset({ x: 0, y: 0 })
  }, [index])

  // Wheel and trackpad pinch zoom. Added by hand because React's onWheel is
  // passive, so it couldn't stop the webview from zooming the whole page.
  useEffect(() => {
    if (!stage) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      // A pinch arrives as ctrl+wheel with much smaller deltas.
      const speed = e.ctrlKey ? 0.01 : 0.002
      setZoom((z) => {
        const next = clamp(z * Math.exp(-e.deltaY * speed))
        if (next <= 1) setOffset({ x: 0, y: 0 })
        return next
      })
    }
    stage.addEventListener('wheel', onWheel, { passive: false })
    return () => stage.removeEventListener('wheel', onWheel)
  }, [stage])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (logicalKey(e.key) === 'ArrowLeft') step(-1)
    else if (logicalKey(e.key) === 'ArrowRight') step(1)
    else if (e.key === '+' || e.key === '=') zoomTo(zoom * 1.25)
    else if (e.key === '-') zoomTo(zoom / 1.25)
    else if (e.key === '0') zoomTo(1)
    else return
    e.preventDefault()
  }

  /** Clicking the empty space around the picture closes the viewer. */
  const closeOnBackdrop = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) onClose()
  }

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-md" />
        <Dialog.Content
          className="fixed inset-0 z-[100] flex flex-col outline-none select-none"
          aria-describedby={undefined}
          onKeyDown={onKeyDown}
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            ;(e.currentTarget as HTMLElement).focus()
          }}
        >
          <Dialog.Title className="sr-only">{image.name}</Dialog.Title>

          <div
            ref={setStage}
            className="flex-1 min-h-0 relative overflow-hidden flex items-center justify-center px-20 pt-14 pb-3"
            onClick={closeOnBackdrop}
          >
            {url ? (
              <img
                src={url}
                alt={image.name}
                draggable={false}
                className={cn('max-w-full max-h-full rounded-lg', zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in')}
                style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})` }}
                onDoubleClick={() => zoomTo(zoom === 1 ? 2 : 1)}
                onPointerDown={(e) => {
                  if (zoom <= 1) return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  drag.current = { x: e.clientX - offset.x, y: e.clientY - offset.y }
                }}
                onPointerMove={(e) => {
                  if (drag.current) setOffset({ x: e.clientX - drag.current.x, y: e.clientY - drag.current.y })
                }}
                onPointerUp={() => { drag.current = null }}
                onPointerCancel={() => { drag.current = null }}
              />
            ) : (
              <span className="text-sm text-white/60">{failed ? t('editor.imageNotFound', { name: image.name }) : t('editor.loading')}</span>
            )}
          </div>

          <div className="absolute top-3.5 end-3.5 flex items-center gap-2">
            <div className="relative">
              <button
                className={cn(roundButton, 'h-7 gap-1 px-3 text-xs font-medium tabular-nums')}
                onClick={() => setMenuOpen((v) => !v)}
                aria-label={t('editor.zoomLevel')}
                aria-expanded={menuOpen}
              >
                {Math.round(zoom * 100)}%
                <ChevronDown className="w-3 h-3" />
              </button>
              {menuOpen && (
                <div className="absolute end-0 top-full mt-1 w-24 rounded-lg border border-white/15 bg-neutral-900 py-1">
                  {ZOOM_PRESETS.map((z) => (
                    <button
                      key={z}
                      className="w-full px-3 py-1 text-start text-xs text-white/80 hover:bg-white/10 hover:text-white tabular-nums"
                      onClick={() => { zoomTo(z); setMenuOpen(false) }}
                    >
                      {z * 100}%
                    </button>
                  ))}
                </div>
              )}
            </div>
            <Dialog.Close className={cn(roundButton, 'w-7 h-7')} aria-label={t('editor.close')}>
              <X className="w-3.5 h-3.5" />
            </Dialog.Close>
          </div>

          {images.length > 1 && (
            <>
              <button className={cn(roundButton, 'absolute start-3.5 top-1/2 -translate-y-1/2 w-7 h-7')} onClick={() => step(-1)} aria-label={t('editor.previousImage')}>
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button className={cn(roundButton, 'absolute end-3.5 top-1/2 -translate-y-1/2 w-7 h-7')} onClick={() => step(1)} aria-label={t('editor.nextImage')}>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <div className="shrink-0 relative flex flex-col items-center gap-2.5 pb-5">
            <span className="max-w-[60%] truncate rounded-full border border-white/15 bg-black/50 px-3 py-1 text-xs text-white/80">
              {image.name}
            </span>
            {images.length > 1 && (
              <div className="max-w-full overflow-x-auto px-4 py-1">
                <div className="flex items-center gap-1.5">
                  {images.map((item, i) => (
                    <Thumbnail
                      key={`${i}:${item.ref}`}
                      image={item}
                      active={i === index}
                      onSelect={() => onIndexChange(i)}
                      vaultPath={vaultPath}
                      searchRoot={searchRoot}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Thumbnail({ image, active, onSelect, vaultPath, searchRoot }: {
  image: NoteImage
  active: boolean
  onSelect: () => void
  vaultPath: string | null
  searchRoot?: string
}) {
  const { url } = useImageUrl(image.ref, vaultPath, searchRoot)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (active) button.current?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [active])

  return (
    <button
      ref={button}
      onClick={onSelect}
      aria-label={t('editor.show', { name: image.name })}
      aria-current={active}
      className={cn(
        'shrink-0 overflow-hidden rounded-lg bg-white/10 transition-all',
        active ? 'w-12 h-12' : 'w-11 h-11 opacity-55 hover:opacity-90',
      )}
    >
      {url && <img src={url} alt="" className="w-full h-full object-cover" draggable={false} />}
    </button>
  )
}
