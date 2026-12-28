import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { FREE_ENTITLEMENT } from '../services/subscription'
import type { Entitlement } from '../services/subscription'

/**
 * Account billing state for UX and client-side sync gating. Ephemeral: the
 * Account's subscription and grandfathering rows are the source of truth and
 * are re-read on sign-in, focus, online and after checkout.
 */
export const useSubscriptionStore = defineStore('subscription', () => {
  const entitlement = ref<Entitlement>({ ...FREE_ENTITLEMENT })
  const loading = ref(false)
  const loaded = ref(false)
  const error = ref<string | null>(null)

  const status = computed(() => entitlement.value.status)
  const hasSyncAccess = computed(() => entitlement.value.hasSyncAccess)

  function setLoading(value: boolean): void {
    loading.value = value
    if (value) error.value = null
  }

  function setEntitlement(next: Entitlement): void {
    entitlement.value = next
    loaded.value = true
    loading.value = false
    error.value = null
  }

  function setError(key: string): void {
    error.value = key
    loading.value = false
  }

  function reset(): void {
    entitlement.value = { ...FREE_ENTITLEMENT }
    loaded.value = false
    loading.value = false
    error.value = null
  }

  return {
    entitlement,
    loading,
    loaded,
    error,
    status,
    hasSyncAccess,
    setLoading,
    setEntitlement,
    setError,
    reset
  }
})
