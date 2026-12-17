// Recurring "how's Inkwell going?" prompt. Answering it either way — sharing
// feedback or declining — stores the time of the answer, and it is asked again
// once FEEDBACK_INTERVAL_MS has passed, so newer users get asked too.

const FEEDBACK_ASKED_KEY = 'inkwell-feedback-asked'
// Set when the user agrees to give feedback. Never cleared: we stop asking.
const FEEDBACK_GIVEN_KEY = 'inkwell-feedback-given'
export const FEEDBACK_INTERVAL_MS = 24 * 60 * 60 * 1000

// The website's feedback form (a dialog that opens on #feedback). It posts to
// the team's Google Sheet, so there's no form to maintain inside the app.
export const FEEDBACK_URL = 'https://inkwell-website-five.vercel.app/#feedback'

export function shouldShowFeedbackPrompt(): boolean {
  try {
    // Review hook: http://localhost:1420/?feedback forces it for anyone.
    if (new URLSearchParams(window.location.search).has('feedback')) return true
    if (localStorage.getItem(FEEDBACK_GIVEN_KEY)) return false
    const stored = localStorage.getItem(FEEDBACK_ASKED_KEY)
    if (!stored) return true
    const askedAt = Number(stored)
    if (!Number.isFinite(askedAt)) {
      // Older versions stored 'true' (asked once, time unknown). Start the
      // clock now rather than prompting everyone on the first launch after updating.
      markFeedbackAsked()
      return false
    }
    // A timestamp in the future (clock change) would silence it indefinitely.
    const elapsed = Date.now() - askedAt
    return elapsed >= FEEDBACK_INTERVAL_MS || elapsed < 0
  } catch {
    // Storage unavailable: we couldn't remember the answer, so don't ask.
    return false
  }
}

export function markFeedbackAsked() {
  try { localStorage.setItem(FEEDBACK_ASKED_KEY, String(Date.now())) } catch { /* storage unavailable */ }
}

/** The user chose to share feedback: never show the prompt again. */
export function markFeedbackGiven() {
  try { localStorage.setItem(FEEDBACK_GIVEN_KEY, 'true') } catch { /* storage unavailable */ }
}
