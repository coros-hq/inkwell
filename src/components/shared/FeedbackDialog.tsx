import { useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { cn } from '../../lib/utils'
import { openExternalUrl } from '../../lib/openExternal'
import { FEEDBACK_URL, markFeedbackAsked, markFeedbackGiven, shouldShowFeedbackPrompt } from '../../lib/feedbackPrompt'

/**
 * Blocking feedback prompt, shown at most once every 24 hours until the user agrees to share feedback,
 * after which it never returns. It can only be
 * closed through one of its two buttons (no Escape / click-outside). "No thanks"
 * is remembered for 24 hours.
 */
export function FeedbackDialog() {
  const [open, setOpen] = useState(shouldShowFeedbackPrompt)

  const answer = (giveFeedback: boolean) => {
    if (giveFeedback) markFeedbackGiven()
    markFeedbackAsked()
    setOpen(false)
    if (giveFeedback) openExternalUrl(FEEDBACK_URL)
  }

  return (
    <Dialog.Root open={open}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/50 z-50" />
        <Dialog.Content
          data-testid="feedback-dialog"
          onEscapeKeyDown={e => e.preventDefault()}
          onPointerDownOutside={e => e.preventDefault()}
          onInteractOutside={e => e.preventDefault()}
          className={cn(
            'fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50',
            'w-full max-w-sm bg-panel border border-border rounded-lg shadow-lg p-5',
            'focus:outline-none',
          )}
        >
          <Dialog.Title className="text-sm font-semibold text-foreground mb-1">
            How is Inkwell working for you?
          </Dialog.Title>
          <Dialog.Description className="text-xs text-muted-foreground mb-5 leading-relaxed">
            Inkwell is built in the open, and your feedback shapes what comes next. Tell us what
            you like, what's missing, or what got in your way. We'll check in again tomorrow.
          </Dialog.Description>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => answer(false)}
              className="px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              No thanks
            </button>
            <button
              type="button"
              autoFocus
              onClick={() => answer(true)}
              className="px-3 py-1.5 text-xs font-medium rounded-md bg-accent text-accent-foreground transition-opacity hover:opacity-90"
            >
              Share feedback
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
