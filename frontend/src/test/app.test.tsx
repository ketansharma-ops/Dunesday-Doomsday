import { describe, expect, it } from 'vitest'
import { formatBytes, severityStyle } from '@/lib/utils'
import {
  ONBOARDING_MUTED_KEY,
  ONBOARDING_SEEN_KEY,
  RETURN_THRESHOLD_MS,
  recordOnboardingDismiss,
  shouldShowOnboarding,
} from '@/lib/onboarding'

function createMemStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v)
    },
    removeItem: (k: string) => {
      map.delete(k)
    },
  }
}

describe('DOOMSDAY frontend utilities', () => {
  it('formats byte counts cleanly', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(1048576)).toBe('1.0 MB')
  })

  it('maps severity tokens deterministically', () => {
    expect(severityStyle('critical').label).toBe('CRITICAL')
    expect(severityStyle('isolated').text).toContain('#22D3EE')
    expect(severityStyle('low').text).toContain('#67E8F9')
    expect(severityStyle('normal').label).toBe('NORMAL')
  })

  it('shows onboarding guide on first visit and after 7+ days, respecting mute', () => {
    const store = createMemStorage()
    const t0 = 1_700_000_000_000

    expect(shouldShowOnboarding(store, t0)).toBe(true)
    recordOnboardingDismiss(store, false, t0)
    expect(store.getItem(ONBOARDING_SEEN_KEY)).toBe(String(t0))
    expect(shouldShowOnboarding(store, t0 + 1000)).toBe(false)
    expect(shouldShowOnboarding(store, t0 + RETURN_THRESHOLD_MS + 1)).toBe(true)

    recordOnboardingDismiss(store, true, t0)
    expect(store.getItem(ONBOARDING_MUTED_KEY)).toBe('1')
    expect(shouldShowOnboarding(store, t0 + RETURN_THRESHOLD_MS * 10)).toBe(false)
  })
})
