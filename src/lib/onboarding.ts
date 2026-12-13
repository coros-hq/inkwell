export const SHOW_ONBOARDING_EVENT = 'inkwell:show-onboarding'

/** Replays the onboarding screen in this window (also `showOnboarding()` in the console). */
export function showOnboarding() {
  window.dispatchEvent(new Event(SHOW_ONBOARDING_EVENT))
}

if (typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).showOnboarding = showOnboarding
}
