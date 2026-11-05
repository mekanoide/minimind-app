import { describe, it, expect, beforeEach } from 'vite-plus/test'

const STORAGE_KEY = 'minimind_cookie_consent'

/** Simple in-memory localStorage mock for Node environment. */
const store = new Map<string, string>()
const localStorageMock = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => store.set(key, value),
  removeItem: (key: string) => store.delete(key),
  clear: () => store.clear(),
}
Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock })

/**
 * Mirrors the core logic of useCookieConsent for unit testing
 * without requiring the Vue reactivity system.
 */
function createCookieConsent() {
  const stored = localStorage.getItem(STORAGE_KEY)
  let status: string | null =
    stored === 'accepted' || stored === 'declined' ? stored : null

  return {
    get consentStatus() {
      return status
    },
    get showBanner() {
      return status === null
    },
    get hasAccepted() {
      return status === 'accepted'
    },
    acceptCookies() {
      status = 'accepted'
      localStorage.setItem(STORAGE_KEY, 'accepted')
    },
    declineCookies() {
      status = 'declined'
      localStorage.setItem(STORAGE_KEY, 'declined')
    },
  }
}

describe('useCookieConsent', () => {
  beforeEach(() => {
    store.clear()
  })

  it('shows banner when no consent has been stored', () => {
    const consent = createCookieConsent()

    expect(consent.showBanner).toBe(true)
    expect(consent.consentStatus).toBeNull()
    expect(consent.hasAccepted).toBe(false)
  })

  it('hides banner and stores preference after accepting', () => {
    const consent = createCookieConsent()
    consent.acceptCookies()

    expect(consent.showBanner).toBe(false)
    expect(consent.hasAccepted).toBe(true)
    expect(localStorage.getItem(STORAGE_KEY)).toBe('accepted')
  })

  it('hides banner and stores preference after declining', () => {
    const consent = createCookieConsent()
    consent.declineCookies()

    expect(consent.showBanner).toBe(false)
    expect(consent.hasAccepted).toBe(false)
    expect(consent.consentStatus).toBe('declined')
    expect(localStorage.getItem(STORAGE_KEY)).toBe('declined')
  })

  it('restores accepted consent from localStorage', () => {
    localStorage.setItem(STORAGE_KEY, 'accepted')
    const consent = createCookieConsent()

    expect(consent.showBanner).toBe(false)
    expect(consent.hasAccepted).toBe(true)
  })

  it('restores declined consent from localStorage', () => {
    localStorage.setItem(STORAGE_KEY, 'declined')
    const consent = createCookieConsent()

    expect(consent.showBanner).toBe(false)
    expect(consent.hasAccepted).toBe(false)
    expect(consent.consentStatus).toBe('declined')
  })

  it('ignores invalid values in localStorage', () => {
    localStorage.setItem(STORAGE_KEY, 'invalid_value')
    const consent = createCookieConsent()

    expect(consent.showBanner).toBe(true)
    expect(consent.consentStatus).toBeNull()
  })
})
