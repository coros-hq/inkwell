// One-time "how's Inkwell going?" prompt. Answering it either way — sharing
// feedback or declining — sets a flag that is never cleared, so it is only
// ever asked once per machine.

const FEEDBACK_ASKED_KEY = 'inkwell-feedback-asked'

// The website's feedback form (a dialog that opens on #feedback). It posts to
// the team's Google Sheet, so there's no form to maintain inside the app.
export const FEEDBACK_URL = 'https://inkwell-website-five.vercel.app/#feedback'

export function shouldShowFeedbackPrompt(): boolean {
  try {
    // Review hook: http://localhost:1420/?feedback forces it for anyone.
    if (new URLSearchParams(window.location.search).has('feedback')) return true
    return !localStorage.getItem(FEEDBACK_ASKED_KEY)
  } catch {
    // Storage unavailable: we couldn't remember the answer, so don't ask.
    return false
  }
}

export function markFeedbackAsked() {
  try { localStorage.setItem(FEEDBACK_ASKED_KEY, 'true') } catch { /* storage unavailable */ }
}
