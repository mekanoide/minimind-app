import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { useSubscription } from '../../app/composables/useSubscription'
import { useSubscriptionStore } from '../../app/stores/subscription'

const hoisted = vi.hoisted(() => ({
  user: { sub: 'user-1' } as { sub?: string } | null,
  subscription: {
    status: 'active',
    current_period_end: '2027-12-28T00:00:00.000Z',
    cancel_at_period_end: false,
    canceled_at: null
  } as Record<string, unknown> | null,
  grandfathered: null as Record<string, unknown> | null,
  reads: 0
}))

mockNuxtImport('useSupabaseUser', () => () => ref(hoisted.user))
mockNuxtImport('useSupabaseClient', () => () => ({
  from: (table: string) => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => {
          hoisted.reads++
          const data =
            table === 'grandfathered_accounts' ? hoisted.grandfathered : hoisted.subscription
          return { data, error: null }
        }
      })
    })
  })
}))

beforeEach(() => {
  setActivePinia(createPinia())
  hoisted.user = { sub: 'user-1' }
  hoisted.subscription = {
    status: 'active',
    current_period_end: '2027-12-28T00:00:00.000Z',
    cancel_at_period_end: false,
    canceled_at: null
  }
  hoisted.grandfathered = null
  hoisted.reads = 0
})

afterEach(() => {
  window.dispatchEvent(new Event('blur'))
})

describe('useSubscription lifecycle', () => {
  it('loads entitlement on start and resets on stop', async () => {
    const subscription = useSubscription()

    await subscription.start()
    const store = useSubscriptionStore()

    expect(store.loaded).toBe(true)
    expect(store.status).toBe('active')
    expect(store.hasSyncAccess).toBe(true)

    subscription.stop()
    expect(store.loaded).toBe(false)
    expect(store.error).toBeNull()
  })

  it('refreshes on window focus and online', async () => {
    const subscription = useSubscription()
    await subscription.start()
    hoisted.subscription = {
      ...hoisted.subscription,
      cancel_at_period_end: true
    }
    const readsBefore = hoisted.reads

    window.dispatchEvent(new Event('focus'))
    await vi.waitFor(() => {
      expect(useSubscriptionStore().status).toBe('cancel_scheduled')
    })
    expect(hoisted.reads).toBeGreaterThan(readsBefore)

    hoisted.subscription = {
      ...hoisted.subscription,
      status: 'canceled'
    }
    window.dispatchEvent(new Event('online'))
    await vi.waitFor(() => {
      expect(useSubscriptionStore().status).toBe('free')
    })
    subscription.stop()
  })

  it('treats a missing user as free and does not read the server', async () => {
    hoisted.user = null
    const subscription = useSubscription()

    await subscription.start()

    expect(useSubscriptionStore().loaded).toBe(false)
    expect(useSubscriptionStore().hasSyncAccess).toBe(false)
    expect(hoisted.reads).toBe(0)
    subscription.stop()
  })
})
