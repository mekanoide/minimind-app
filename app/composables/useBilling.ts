import {
  BillingError,
  cancelSubscription as cancelBillingSubscription,
  createCheckoutSession,
  reactivateSubscription as reactivateBillingSubscription
} from '../services/billing'
import type { BillingRequestContext } from '../services/billing'

/**
 * Thin Nuxt wrapper around the billing service: reads the current session JWT
 * and the configured billing API base URL, then exposes checkout, cancel and
 * reactivate with no UI state.
 */
export function useBilling() {
  const supabase = useSupabaseClient()
  const config = useRuntimeConfig()

  async function context(): Promise<BillingRequestContext> {
    const { data } = await supabase.auth.getSession()
    const accessToken = data.session?.access_token
    if (!accessToken) throw new BillingError('unauthorized', 401)

    return {
      baseUrl: String(config.public.billingApiUrl ?? ''),
      accessToken
    }
  }

  return {
    async startCheckout(): Promise<{ url: string }> {
      return createCheckoutSession(await context())
    },
    async cancelSubscription(): Promise<{ endsAt: string | null }> {
      return cancelBillingSubscription(await context())
    },
    async reactivateSubscription(): Promise<{ success: true }> {
      return reactivateBillingSubscription(await context())
    }
  }
}
