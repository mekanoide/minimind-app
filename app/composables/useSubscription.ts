import { computed } from 'vue'
import { fetchEntitlement } from '../services/subscription'
import type { Entitlement } from '../services/subscription'
import type { SharingSupabaseClient } from '../services/sharing'
import { useSubscriptionStore } from '../stores/subscription'
import { supabaseUserId } from '../utils/auth'
import { useAuthFlow } from './useAuthFlow'

/**
 * Loads the signed-in Account's entitlement and keeps it fresh while the shell
 * is active: sign-in/account switch (the shell calls start/stop), window focus,
 * returning online, and checkout return (the shell calls refresh after the
 * route query changes). The store state is shared with the sync gate and the
 * sharing UI.
 */
export function useSubscription() {
  const store = useSubscriptionStore()
  const supabase = useSupabaseClient()
  const user = useSupabaseUser()
  const { active: authFlowActive } = useAuthFlow()

  let started = false
  let refreshSequence = 0

  async function refresh(): Promise<Entitlement> {
    const userId = supabaseUserId(user.value)
    if (!userId || authFlowActive.value) {
      refreshSequence++
      store.reset()
      return store.entitlement
    }

    const sequence = ++refreshSequence
    store.setLoading(true)
    try {
      const next = await fetchEntitlement(supabase as unknown as SharingSupabaseClient, userId)
      if (sequence === refreshSequence && userId === supabaseUserId(user.value)) {
        store.setEntitlement(next)
      }
      return next
    } catch (cause) {
      if (sequence === refreshSequence) {
        console.warn('[subscription] Could not load the Account entitlement:', cause)
        store.setError('subscription.errors.load_failed')
      }
      return store.entitlement
    }
  }

  function handleFocus(): void {
    if (supabaseUserId(user.value)) void refresh()
  }

  function handleOnline(): void {
    if (supabaseUserId(user.value)) void refresh()
  }

  async function start(): Promise<Entitlement> {
    if (!started) {
      started = true
      if (typeof window !== 'undefined') {
        window.addEventListener('focus', handleFocus)
        window.addEventListener('online', handleOnline)
      }
    }
    return refresh()
  }

  function stop(): void {
    if (started) {
      started = false
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleFocus)
        window.removeEventListener('online', handleOnline)
      }
    }
    refreshSequence++
    store.reset()
  }

  return {
    entitlement: computed(() => store.entitlement),
    status: computed(() => store.status),
    hasSyncAccess: computed(() => store.hasSyncAccess),
    loading: computed(() => store.loading),
    loaded: computed(() => store.loaded),
    error: computed(() => store.error),
    refresh,
    start,
    stop
  }
}
