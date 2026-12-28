import type { SharingSupabaseClient } from './sharing'

/**
 * Client-side view of the Account's billing entitlement.
 *
 * Reads the caller's own server-written rows through RLS and maps them to the
 * state the UI and the sync gate use. The server remains authoritative; this is
 * only for UX and to avoid pointless sync attempts.
 */

export type EntitlementStatus =
  | 'grandfathered'
  | 'active'
  | 'cancel_scheduled'
  | 'past_due'
  | 'free'

export type Entitlement = {
  status: EntitlementStatus
  hasSyncAccess: boolean
  currentPeriodEnd: string | null
  cancelAtPeriodEnd: boolean
  canceledAt: string | null
}

export type SubscriptionRow = {
  status?: string | null
  current_period_end?: string | null
  cancel_at_period_end?: boolean | null
  canceled_at?: string | null
}

export const FREE_ENTITLEMENT: Entitlement = {
  status: 'free',
  hasSyncAccess: false,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  canceledAt: null
}

export function mapEntitlement(input: {
  grandfathered: boolean
  subscription: SubscriptionRow | null
}): Entitlement {
  if (input.grandfathered) {
    return {
      status: 'grandfathered',
      hasSyncAccess: true,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      canceledAt: null
    }
  }

  const subscription = input.subscription
  if (!subscription) return { ...FREE_ENTITLEMENT }

  const currentPeriodEnd = subscription.current_period_end ?? null
  const cancelAtPeriodEnd = subscription.cancel_at_period_end === true
  const canceledAt = subscription.canceled_at ?? null
  const status = subscription.status

  if (status === 'past_due') {
    return {
      status: 'past_due',
      hasSyncAccess: true,
      currentPeriodEnd,
      cancelAtPeriodEnd,
      canceledAt
    }
  }

  if (status === 'active') {
    return {
      status: cancelAtPeriodEnd ? 'cancel_scheduled' : 'active',
      hasSyncAccess: true,
      currentPeriodEnd,
      cancelAtPeriodEnd,
      canceledAt
    }
  }

  // canceled, paused, inactive, trialing (no trial in this plan) or unknown.
  return {
    status: 'free',
    hasSyncAccess: false,
    currentPeriodEnd,
    cancelAtPeriodEnd: false,
    canceledAt
  }
}

/**
 * A Free Account whose Subscription ended (rather than one that never had
 * one): the UI says "resubscribe" instead of "upgrade".
 */
export function isLapsedEntitlement(entitlement: Entitlement): boolean {
  return (
    entitlement.status === 'free' &&
    !entitlement.hasSyncAccess &&
    (entitlement.currentPeriodEnd !== null || entitlement.canceledAt !== null)
  )
}

export async function fetchEntitlement(
  client: SharingSupabaseClient,
  userId: string
): Promise<Entitlement> {
  const [grandfathered, subscription] = await Promise.all([
    client.from('grandfathered_accounts').select('user_id').eq('user_id', userId).maybeSingle(),
    client
      .from('subscriptions')
      .select('status, current_period_end, cancel_at_period_end, canceled_at')
      .eq('user_id', userId)
      .maybeSingle()
  ])

  if (grandfathered.error || subscription.error) {
    throw new Error('subscription_load_failed')
  }

  return mapEntitlement({
    grandfathered: grandfathered.data !== null,
    subscription: (subscription.data as SubscriptionRow | null) ?? null
  })
}
