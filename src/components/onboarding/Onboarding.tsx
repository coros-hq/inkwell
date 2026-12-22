import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { Stage } from './Stage'
import { Intro } from './Intro'
import { Progress } from './Progress'
import { AnimatedText } from './AnimatedText'
import { NotesHero } from './steps/NotesHero'
import { BoardHero } from './steps/BoardHero'
import { CanvasHero } from './steps/CanvasHero'
import { VaultHero } from './steps/VaultHero'
import { EASE, SPRING, SPRING_SOFT } from './presets'
import { getRecentVaults, getLastVaultPath } from '../../lib/vault'
import { t as tr, logicalKey } from '../../i18n'

const ONBOARDED_KEY = 'inkwell-onboarded'

/** True only for someone who has never used Inkwell on this machine. */
export function shouldShowOnboarding(): boolean {
  try {
    // Review hook: http://localhost:1420/?onboarding forces it for anyone.
    if (new URLSearchParams(window.location.search).has('onboarding')) return true
    if (localStorage.getItem(ONBOARDED_KEY)) return false
    // Existing users (upgrading from a version without onboarding) never see it.
    if (getLastVaultPath() || getRecentVaults().length > 0) return false
    return true
  } catch {
    return false
  }
}

export function markOnboarded() {
  try { localStorage.setItem(ONBOARDED_KEY, 'true') } catch { /* storage unavailable */ }
}


interface Slide { title: string; body: string; hero: () => ReactNode }

const SLIDES: Slide[] = [
  { get title() { return tr('onboarding.writeInPlainMarkdown') }, get body() { return tr('onboarding.livePreviewMermaidMathAnd') }, hero: () => <NotesHero /> },
  { get title() { return tr('onboarding.planWithBoards') }, get body() { return tr('onboarding.kanbanBoardsAndACalendar') }, hero: () => <BoardHero /> },
  { get title() { return tr('onboarding.thinkOnTheCanvas') }, get body() { return tr('onboarding.sketchDiagramsAndGroupIdeas') }, hero: () => <CanvasHero /> },
  { get title() { return tr('onboarding.yourNotesYourFolder') }, get body() { return tr('onboarding.everythingLivesOnYourOwn') }, hero: () => <VaultHero /> },
]

const INTRO_MS = 5400
const SWIPE = 70

/** index -1 is the intro beat; 0..n-1 are the steps. */
export function Onboarding({ onDone }: { onDone: () => void }) {
  const [index, setIndex] = useState(-1)
  const [dir, setDir] = useState<1 | -1>(1)
  const [leaving, setLeaving] = useState(false)
  const intro = index === -1
  const last = index === SLIDES.length - 1
  const slide = SLIDES[index]

  const finish = useCallback(() => {
    markOnboarded()
    setLeaving(true) // plays the exit, then onExitComplete hands over to the vault picker
  }, [])

  const go = useCallback((to: number) => {
    if (to < 0 || to >= SLIDES.length) return
    setDir(to >= index ? 1 : -1)
    setIndex(to)
  }, [index])

  const next = useCallback(() => (last ? finish() : go(index + 1)), [last, finish, go, index])
  const back = useCallback(() => go(index - 1), [go, index])

  useEffect(() => {
    if (!intro || leaving) return
    const t = setTimeout(() => go(0), INTRO_MS)
    return () => clearTimeout(t)
  }, [intro, leaving, go])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (logicalKey(e.key) === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); next() }
      else if (logicalKey(e.key) === 'ArrowLeft') { e.preventDefault(); back() }
      else if (e.key === 'Escape') finish()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [next, back, finish])

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence onExitComplete={onDone}>
        {!leaving && (
          <motion.div
            key="onboarding"
            data-testid="onboarding"
            className="h-full w-full"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.6 } }}
            exit={{ opacity: 0, scale: 1.04, filter: 'blur(10px)', transition: { duration: 0.5, ease: 'easeIn' } }}
          >
            <Stage index={index}>
              <button
                className="absolute end-6 top-5 z-40 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
                onClick={finish}
              >
                {tr('onboarding.skip')}
              </button>

              <div className="relative z-10 flex w-full max-w-[760px] flex-col items-center px-8">
                <AnimatePresence mode="wait" custom={dir}>
                  {intro ? (
                    <motion.div key="intro" exit={{ opacity: 0, scale: 0.96, filter: 'blur(8px)', transition: { duration: 0.3 } }} onClick={() => go(0)} className="cursor-pointer">
                      <Intro />
                    </motion.div>
                  ) : (
                    <motion.div key="steps" className="flex w-full flex-col items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }}>
                      {/* Hero: swipe to navigate */}
                      <motion.div
                        className="h-[min(44vh,360px)] w-full touch-pan-y"
                        drag="x"
                        dragConstraints={{ left: 0, right: 0 }}
                        dragElastic={0.18}
                        onDragEnd={(_, info) => {
                          if (info.offset.x < -SWIPE) next()
                          else if (info.offset.x > SWIPE) back()
                        }}
                      >
                        <AnimatePresence mode="wait" custom={dir}>
                          <motion.div
                            key={index}
                            className="h-full w-full"
                            custom={dir}
                            variants={{
                              enter: (d: number) => ({ opacity: 0, x: 60 * d, scale: 0.96, filter: 'blur(8px)' }),
                              center: { opacity: 1, x: 0, scale: 1, filter: 'blur(0px)', transition: SPRING_SOFT },
                              exit: (d: number) => ({ opacity: 0, x: -40 * d, scale: 0.94, filter: 'blur(8px)', transition: { duration: 0.22 } }),
                            }}
                            initial="enter" animate="center" exit="exit"
                          >
                            {slide.hero()}
                          </motion.div>
                        </AnimatePresence>
                      </motion.div>

                      {/* Headline + copy */}
                      <div className="mt-10 min-h-[8rem] w-full max-w-xl text-center">
                        <AnimatePresence mode="wait">
                          <motion.div key={index} exit={{ opacity: 0, y: -8, transition: { duration: 0.15 } }}>
                            <h1 className="text-[38px] font-semibold leading-tight tracking-tight text-foreground">
                              <AnimatedText text={slide.title} delay={0.1} />
                            </h1>
                            <motion.p
                              className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-muted-foreground"
                              initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE, delay: 0.35 }}
                            >
                              {slide.body}
                            </motion.p>
                          </motion.div>
                        </AnimatePresence>
                      </div>

                      <Progress count={SLIDES.length} index={index} onSelect={go} />

                      {/* CTA */}
                      <motion.button
                        autoFocus
                        layout
                        transition={SPRING}
                        onClick={next}
                        whileHover={{ scale: 1.04 }}
                        whileTap={{ scale: 0.96 }}
                        className="mt-6 flex h-11 items-center gap-2 rounded-full bg-foreground px-8 text-sm font-medium text-background shadow-[0_8px_30px_-8px_hsl(var(--accent)/0.6)]"
                      >
                        <AnimatePresence mode="wait" initial={false}>
                          <motion.span
                            key={last ? 'start' : 'cont'}
                            className="flex items-center gap-2"
                            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}
                          >
                            {last ? <>{tr('onboarding.getStarted')} {' '}<Check className="h-4 w-4" /></> : tr('onboarding.continue')}
                          </motion.span>
                        </AnimatePresence>
                      </motion.button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </Stage>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  )
}
