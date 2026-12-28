import { defineStore } from 'pinia'
import { ref } from 'vue'

/** What the last pass over one shared Space did. */
export type SpaceSyncPhase =
  | 'idle'
  | 'syncing'
  | 'offline'
  | 'error'
  | 'unreadable'
  | 'subscription'

export type SpaceSyncStatus = {
  phase: SpaceSyncPhase
  /** When the last readable pass finished, for diagnostics and debugging. */
  lastSyncedAt: number | null
  /** Documents of the Space sealed with a key this device does not hold. */
  unreadable: number
  /** i18n key of the failure, so the badge and the dialog share the wording. */
  errorKey: string | null
}

const DEFAULT_STATUS: SpaceSyncStatus = Object.freeze({
  phase: 'idle',
  lastSyncedAt: null,
  unreadable: 0,
  errorKey: null
})

/**
 * Sync state of every shared Space, written by the content-sync passes and read
 * by the Space badge. Ephemeral on purpose: a reload starts from `idle` and the
 * first pass repopulates it, so nothing stale is persisted.
 */
export const useSpaceSyncStatusStore = defineStore('spaceSyncStatus', () => {
  const statuses = ref<Record<string, SpaceSyncStatus>>({})

  /** State of one Space; never creates a row for it. */
  function statusFor(spaceId: string): SpaceSyncStatus {
    return statuses.value[spaceId] ?? DEFAULT_STATUS
  }

  function current(spaceId: string): SpaceSyncStatus {
    return statuses.value[spaceId] ?? { ...DEFAULT_STATUS }
  }

  function write(spaceId: string, next: SpaceSyncStatus): void {
    statuses.value = { ...statuses.value, [spaceId]: next }
  }

  function setSyncing(spaceId: string): void {
    write(spaceId, { ...current(spaceId), phase: 'syncing', errorKey: null })
  }

  function setSynced(spaceId: string, unreadable: number): void {
    write(spaceId, {
      ...current(spaceId),
      phase: unreadable > 0 ? 'unreadable' : 'idle',
      unreadable,
      lastSyncedAt: Date.now(),
      errorKey: null
    })
  }

  /**
   * The Space holds content this device cannot read. Without a `count` the
   * whole Space key is missing, which is not a per-document count.
   */
  function markUnreadable(spaceId: string, count?: number): void {
    write(spaceId, {
      ...current(spaceId),
      phase: 'unreadable',
      errorKey: null,
      ...(count === undefined ? {} : { unreadable: count })
    })
  }

  function setError(spaceId: string, errorKey: string): void {
    write(spaceId, { ...current(spaceId), phase: 'error', errorKey })
  }

  /** No connection: keep what the last readable pass reported. */
  function setOffline(spaceIds: string[]): void {
    for (const spaceId of spaceIds) {
      write(spaceId, { ...current(spaceId), phase: 'offline', errorKey: null })
    }
  }

  /** Owned Spaces are local-only until the Account has Sync access. */
  function setNeedsSubscription(spaceIds: string[]): void {
    for (const spaceId of spaceIds) {
      write(spaceId, {
        ...current(spaceId),
        phase: 'subscription',
        errorKey: null
      })
    }
  }

  function clear(spaceId?: string): void {
    if (spaceId === undefined) {
      statuses.value = {}
      return
    }
    const next = { ...statuses.value }
    delete next[spaceId]
    statuses.value = next
  }

  return {
    statuses,
    statusFor,
    setSyncing,
    setSynced,
    markUnreadable,
    setError,
    setOffline,
    setNeedsSubscription,
    clear
  }
})
