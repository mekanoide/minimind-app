import { describe, it, expect, beforeEach } from 'vite-plus/test'
import { setActivePinia, createPinia } from 'pinia'
import { useAppStore } from '../../app/stores/app'

// The app store uses localStorage — happy-dom provides it in the test env.
// We clear it before each test to ensure isolation.
beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
})

describe('useAppStore', () => {
  describe('initializeApp', () => {
    it('activates onboarding when it has never been completed', async () => {
      const store = useAppStore()
      await store.initializeApp()
      expect(store.isOnBoardingActive).toBe(true)
    })

    it('does not activate onboarding when already completed', async () => {
      localStorage.setItem('minimind_onboarding_completed', 'true')
      const store = useAppStore()
      await store.initializeApp()
      expect(store.isOnBoardingActive).toBe(false)
    })
  })

  describe('startOnboarding / finishOnboarding', () => {
    it('startOnboarding sets isOnBoardingActive to true', async () => {
      const store = useAppStore()
      await store.startOnboarding()
      expect(store.isOnBoardingActive).toBe(true)
    })

    it('finishOnboarding sets isOnBoardingActive to false and persists to localStorage', () => {
      const store = useAppStore()
      store.finishOnboarding()
      expect(store.isOnBoardingActive).toBe(false)
      expect(localStorage.getItem('minimind_onboarding_completed')).toBe('true')
    })
  })

  describe('setPwaPrompt', () => {
    it('marks the app as PWA-installable', () => {
      const store = useAppStore()
      store.setPwaPrompt()
      expect(store.isPwaInstallable).toBe(true)
    })
  })

  describe('startupError', () => {
    it('stores and clears the key of the startup failure', () => {
      const store = useAppStore()
      store.setStartupError('onboarding.sync_error')
      expect(store.startupError).toBe('onboarding.sync_error')
      store.setStartupError(null)
      expect(store.startupError).toBeNull()
    })
  })
})
