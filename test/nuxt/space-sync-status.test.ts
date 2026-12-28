import { beforeEach, describe, expect, it } from 'vite-plus/test'
import { createPinia, setActivePinia } from 'pinia'
import { useSpaceSyncStatusStore } from '../../app/stores/spaceSyncStatus'

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('useSpaceSyncStatusStore', () => {
  it('reports idle for an unknown Space without creating a row', () => {
    const store = useSpaceSyncStatusStore()

    expect(store.statusFor('space-1')).toEqual({
      phase: 'idle',
      lastSyncedAt: null,
      unreadable: 0,
      errorKey: null
    })
    expect(store.statuses).toEqual({})
  })

  it('moves through syncing, then idle when everything was readable', () => {
    const store = useSpaceSyncStatusStore()

    store.setSyncing('space-1')
    expect(store.statusFor('space-1').phase).toBe('syncing')

    store.setSynced('space-1', 0)
    const status = store.statusFor('space-1')
    expect(status.phase).toBe('idle')
    expect(status.lastSyncedAt).toBeGreaterThan(0)
    expect(status.errorKey).toBeNull()
  })

  it('reports unreadable documents with the count of the last pass', () => {
    const store = useSpaceSyncStatusStore()

    store.setSynced('space-1', 2)

    expect(store.statusFor('space-1')).toMatchObject({
      phase: 'unreadable',
      unreadable: 2
    })
  })

  it('leaves the count alone when the whole Space key is missing', () => {
    const store = useSpaceSyncStatusStore()
    store.setSynced('space-1', 3)

    store.markUnreadable('space-1')

    expect(store.statusFor('space-1')).toMatchObject({
      phase: 'unreadable',
      unreadable: 3
    })

    store.markUnreadable('space-2', 1)
    expect(store.statusFor('space-2')).toMatchObject({
      phase: 'unreadable',
      unreadable: 1
    })
  })

  it('keeps the failure key so the UI can show the shared wording', () => {
    const store = useSpaceSyncStatusStore()

    store.setError('space-1', 'sharing.errors.locked')

    expect(store.statusFor('space-1')).toMatchObject({
      phase: 'error',
      errorKey: 'sharing.errors.locked'
    })
  })

  it('goes offline without losing the last readable pass', () => {
    const store = useSpaceSyncStatusStore()
    store.setSynced('space-1', 2)
    const syncedAt = store.statusFor('space-1').lastSyncedAt

    store.setOffline(['space-1', 'space-2'])

    expect(store.statusFor('space-1')).toMatchObject({
      phase: 'offline',
      lastSyncedAt: syncedAt,
      unreadable: 2,
      errorKey: null
    })
    expect(store.statusFor('space-2').phase).toBe('offline')
  })

  it('exposes a needs-Subscription state for owned Spaces', () => {
    const store = useSpaceSyncStatusStore()

    store.setNeedsSubscription(['space-1', 'space-2'])

    expect(store.statusFor('space-1').phase).toBe('subscription')
    expect(store.statusFor('space-2').phase).toBe('subscription')
  })

  it('clears one Space or all of them', () => {
    const store = useSpaceSyncStatusStore()
    store.setSynced('space-1', 0)
    store.setSynced('space-2', 0)

    store.clear('space-1')
    expect(store.statuses['space-1']).toBeUndefined()
    expect(store.statuses['space-2']).toBeDefined()

    store.clear()
    expect(store.statuses).toEqual({})
  })
})
