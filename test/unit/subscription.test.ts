import { beforeEach, describe, expect, it } from 'vite-plus/test'
import { createPinia, setActivePinia } from 'pinia'
import {
  fetchEntitlement,
  isLapsedEntitlement,
  mapEntitlement
} from '../../app/services/subscription'
import { useSubscriptionStore } from '../../app/stores/subscription'
import { FakeSharingSupabase } from '../helpers/fakeSharingSupabase'

const USER_ID = 'user-1'

describe('mapEntitlement', () => {
  it('maps a grandfathered Account to lifetime access', () => {
    const entitlement = mapEntitlement({
      grandfathered: true,
      subscription: null
    })

    expect(entitlement).toEqual({
      status: 'grandfathered',
      hasSyncAccess: true,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      canceledAt: null
    })
  })

  it('maps active and cancel-scheduled Subscriptions to access', () => {
    const active = mapEntitlement({
      grandfathered: false,
      subscription: {
        status: 'active',
        current_period_end: '2027-12-28T00:00:00.000Z',
        cancel_at_period_end: false,
        canceled_at: null
      }
    })
    expect(active).toEqual({
      status: 'active',
      hasSyncAccess: true,
      currentPeriodEnd: '2027-12-28T00:00:00.000Z',
      cancelAtPeriodEnd: false,
      canceledAt: null
    })

    const scheduled = mapEntitlement({
      grandfathered: false,
      subscription: {
        status: 'active',
        current_period_end: '2027-12-28T00:00:00.000Z',
        cancel_at_period_end: true,
        canceled_at: null
      }
    })
    expect(scheduled).toMatchObject({
      status: 'cancel_scheduled',
      hasSyncAccess: true,
      cancelAtPeriodEnd: true
    })
  })

  it('keeps access while past_due', () => {
    const entitlement = mapEntitlement({
      grandfathered: false,
      subscription: {
        status: 'past_due',
        current_period_end: '2027-12-28T00:00:00.000Z',
        cancel_at_period_end: false,
        canceled_at: null
      }
    })

    expect(entitlement).toMatchObject({
      status: 'past_due',
      hasSyncAccess: true
    })
  })

  it('maps canceled, paused, inactive and missing rows to free', () => {
    for (const status of ['canceled', 'paused', 'inactive', 'trialing']) {
      const entitlement = mapEntitlement({
        grandfathered: false,
        subscription: {
          status,
          current_period_end: '2026-12-01T00:00:00.000Z',
          cancel_at_period_end: false,
          canceled_at: '2026-12-01T00:00:00.000Z'
        }
      })
      expect(entitlement).toMatchObject({
        status: 'free',
        hasSyncAccess: false
      })
    }

    expect(mapEntitlement({ grandfathered: false, subscription: null })).toMatchObject({
      status: 'free',
      hasSyncAccess: false
    })
  })
})

describe('isLapsedEntitlement', () => {
  it('distinguishes a lapsed Subscription from an Account that never subscribed', () => {
    expect(
      isLapsedEntitlement(
        mapEntitlement({
          grandfathered: false,
          subscription: {
            status: 'canceled',
            current_period_end: '2026-12-01T00:00:00.000Z',
            cancel_at_period_end: false,
            canceled_at: '2026-11-01T00:00:00.000Z'
          }
        })
      )
    ).toBe(true)
    expect(isLapsedEntitlement(mapEntitlement({ grandfathered: false, subscription: null }))).toBe(
      false
    )
    expect(
      isLapsedEntitlement(
        mapEntitlement({
          grandfathered: false,
          subscription: {
            status: 'active',
            current_period_end: '2027-12-28T00:00:00.000Z',
            cancel_at_period_end: true,
            canceled_at: null
          }
        })
      )
    ).toBe(false)
  })
})

describe('fetchEntitlement', () => {
  it('reads the caller rows through RLS and maps them', async () => {
    const fake = new FakeSharingSupabase()
    fake.tables.set(
      'subscriptions',
      new Map([
        [
          USER_ID,
          {
            user_id: USER_ID,
            status: 'active',
            current_period_end: '2027-12-28T00:00:00.000Z',
            cancel_at_period_end: true,
            canceled_at: null
          }
        ]
      ])
    )

    const entitlement = await fetchEntitlement(fake, USER_ID)

    expect(entitlement).toMatchObject({
      status: 'cancel_scheduled',
      hasSyncAccess: true
    })
    expect(fake.selectCalls.map((call) => call.table).sort()).toEqual([
      'grandfathered_accounts',
      'subscriptions'
    ])
  })

  it('returns free when neither row exists and grandfathered when present', async () => {
    const fake = new FakeSharingSupabase()
    expect(await fetchEntitlement(fake, USER_ID)).toMatchObject({
      status: 'free',
      hasSyncAccess: false
    })

    fake.tables.set(
      'grandfathered_accounts',
      new Map([[USER_ID, { user_id: USER_ID, created_at: '2026-12-26' }]])
    )
    expect(await fetchEntitlement(fake, USER_ID)).toMatchObject({
      status: 'grandfathered',
      hasSyncAccess: true
    })
  })
})

describe('subscription store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('tracks loading, loaded entitlement and reset', () => {
    const store = useSubscriptionStore()
    expect(store.loaded).toBe(false)
    expect(store.hasSyncAccess).toBe(false)

    store.setLoading(true)
    expect(store.loading).toBe(true)
    store.setEntitlement({
      status: 'active',
      hasSyncAccess: true,
      currentPeriodEnd: '2027-12-28T00:00:00.000Z',
      cancelAtPeriodEnd: false,
      canceledAt: null
    })
    expect(store.loaded).toBe(true)
    expect(store.loading).toBe(false)
    expect(store.status).toBe('active')
    expect(store.hasSyncAccess).toBe(true)

    store.setError('subscription.errors.load_failed')
    expect(store.error).toBe('subscription.errors.load_failed')

    store.reset()
    expect(store.loaded).toBe(false)
    expect(store.hasSyncAccess).toBe(false)
    expect(store.error).toBeNull()
  })
})
