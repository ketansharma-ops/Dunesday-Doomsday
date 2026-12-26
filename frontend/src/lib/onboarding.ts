export const ONBOARDING_SEEN_KEY = 'doomsday_onboarding_last_seen_v1'
export const ONBOARDING_MUTED_KEY = 'doomsday_onboarding_muted_v1'
export const RETURN_THRESHOLD_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

/**
 * Determines whether the Help & Onboarding Guide pop-up should open automatically.
 * Shows for first-time visitors, or returning visitors after 7+ days of inactivity,
 * unless the user explicitly muted auto-show.
 */
export function shouldShowOnboarding(storage: Pick<Storage, 'getItem'>, nowMs: number = Date.now()): boolean {
  try {
    if (storage.getItem(ONBOARDING_MUTED_KEY) === '1') {
      return false
    }
    const lastSeenRaw = storage.getItem(ONBOARDING_SEEN_KEY)
    if (!lastSeenRaw) {
      return true
    }
    const lastSeen = Number(lastSeenRaw)
    if (!Number.isFinite(lastSeen)) {
      return true
    }
    return nowMs - lastSeen >= RETURN_THRESHOLD_MS
  } catch {
    return false
  }
}

export function recordOnboardingDismiss(
  storage: Pick<Storage, 'setItem' | 'removeItem'>,
  dontAutoShow: boolean,
  nowMs: number = Date.now()
): void {
  try {
    storage.setItem(ONBOARDING_SEEN_KEY, String(nowMs))
    if (dontAutoShow) {
      storage.setItem(ONBOARDING_MUTED_KEY, '1')
    }
  } catch {
    // ignore storage quota/privacy mode errors
  }
}
