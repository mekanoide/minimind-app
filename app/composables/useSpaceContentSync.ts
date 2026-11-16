import { dbLiveQuery } from '../services/dbLiveQuery'
import type { SharingRealtimeClient } from '../services/sharing-realtime'
import { watchSpaceDocuments } from '../services/sharing-realtime'
import { loadSpaceContentKeys, syncSpaceContent } from '../services/space-content-sync'
import { syncSpaceLabels } from '../services/space-label-sync'
import type {
  SpaceContentContext,
  SpaceContentResult
} from '../services/space-content-sync'
import {
  listOwnMemberships,
  unlockSharingIdentity
} from '../services/sharing'
import type { SharingSupabaseClient } from '../services/sharing'
import { bootstrapSharedSpaces } from '../services/shared-spaces'
import { loadSpaceShare } from '../services/space-sharing'
import { loadPassphraseKey } from '../utils/passphrase-cache'
import { supabaseUserId } from '../utils/auth'
import { useContextsStore } from '../stores/contexts'
import { useSpaceSyncStatusStore } from '../stores/spaceSyncStatus'
import { useDatabase } from './useDatabase'

/** Realtime is best effort; this keeps an idle device converging anyway. */
const PERIODIC_SYNC_MS = 60_000

/**
 * Outcome of one Space's pass, for the status store: a Space that is not
 * shared, one this device cannot read, or one that synced.
 */
type SpaceSyncOutcome =
  | { kind: 'synced'; result: SpaceContentResult }
  | { kind: 'unreadable' }
  | { kind: 'not_shared' }

/**
 * Keeps the content of shared Spaces in step.
 *
 * Pull/push passes run when the shell starts, when a note changes locally (any
 * page, any action), when the Space changes or connectivity returns, and when
 * Realtime reports a document change. Each pass is per Space: the same Space
 * DEK seals the metadata and the body, so a Space the account does not share
 * never gets a network call.
 */
export function useSpaceContentSync() {
  const supabase = useSupabaseClient()
  const user = useSupabaseUser()
  const database = useDatabase().db
  const contextsStore = useContextsStore()
  const status = useSpaceSyncStatusStore()

  const client = supabase as unknown as SharingSupabaseClient
  const realtime = supabase as unknown as SharingRealtimeClient

  let stopRealtime: (() => void) | null = null
  let contentWatches: Array<{ unsubscribe: () => void }> = []
  let stopSpaceWatch: (() => void) | null = null
  let syncTimer: ReturnType<typeof setTimeout> | null = null
  let periodicTimer: ReturnType<typeof setInterval> | null = null
  let isSyncing = false

  function scheduleSync(): void {
    if (syncTimer) return
    syncTimer = setTimeout(() => {
      syncTimer = null
      void syncAll()
    }, 800)
  }

  /** Every Space this device shares, whether owned or joined. */
  async function sharedSpaceIds(): Promise<string[]> {
    const rows = await database.preferences.toArray()
    const ids = new Set<string>()
    for (const row of rows) {
      if (row.key.startsWith('space_role:')) {
        ids.add(row.key.slice('space_role:'.length))
      }
    }
    return [...ids]
  }

  async function syncSpace(
    spaceId: string,
    session: { userId: string; wrappingKey: CryptoKey; privateKey: CryptoKey }
  ): Promise<SpaceSyncOutcome> {
    const share = await loadSpaceShare(database, spaceId)
    if (!share) return { kind: 'not_shared' }

    let keys = await loadSpaceContentKeys(client, spaceId, session.privateKey)
    if (!keys.keyring.has(keys.epoch)) {
      // A rotation happened since this device last looked: refresh the share
      // record and the keyring once, then retry. Only a rotation pays for it.
      await bootstrapSharedSpaces({
        client,
        database,
        userId: session.userId,
        wrappingKey: session.wrappingKey
      })
      keys = await loadSpaceContentKeys(client, spaceId, session.privateKey)
      if (!keys.keyring.has(keys.epoch)) {
        console.warn('[sharing] No key for the current epoch of', spaceId)
        return { kind: 'unreadable' }
      }
    }

    // Labels first: the documents that reference them become resolvable in the
    // same pass, so a shared row never renders an empty chip in between.
    const labels = await syncSpaceLabels({
      client,
      database,
      spaceId,
      keyring: keys.keyring,
      epoch: keys.epoch
    })
    if (labels.skipped > 0) {
      console.warn(
        `[sharing] ${labels.skipped} label(s) sealed with an epoch this device cannot read in ${spaceId}`
      )
    }

    const content = await syncSpaceContent({
      client,
      database,
      spaceId,
      keyring: keys.keyring,
      epoch: keys.epoch
    })

    return {
      kind: 'synced',
      result: {
        pushed: content.pushed + labels.pushed,
        applied: content.applied + labels.applied,
        unreadable: content.unreadable + labels.skipped
      }
    }
  }

  /**
   * Everything one Space's content needs, for callers that work on a single
   * document (the note editor). Null when the Space does not sync on this
   * device: not shared, locked, no identity or no key for the current epoch.
   */
  async function contextFor(
    spaceId: string
  ): Promise<SpaceContentContext | null> {
    const userId = supabaseUserId(user.value)
    if (!userId) return null
    const wrappingKey = await loadPassphraseKey()
    if (!wrappingKey) {
      status.setError(spaceId, 'sharing.errors.locked')
      return null
    }
    if (!(await loadSpaceShare(database, spaceId))) return null

    try {
      const identity = await unlockSharingIdentity(client, userId, wrappingKey)
      const keys = await loadSpaceContentKeys(client, spaceId, identity.privateKey)
      if (!keys.keyring.has(keys.epoch)) {
        // The Space rotated its key and this device has not caught up: its
        // content is unreadable until the next bootstrap refreshes the record.
        status.markUnreadable(spaceId)
        return null
      }
      return {
        client,
        database,
        spaceId,
        keyring: keys.keyring,
        epoch: keys.epoch
      }
    } catch (cause) {
      console.warn('[sharing] Could not resolve the Space keys:', cause)
      status.setError(spaceId, 'sharing.errors.locked')
      return null
    }
  }

  /** One pass over every shared Space. Safe to call concurrently. */
  async function syncAll(): Promise<void> {
    if (isSyncing || !import.meta.client) return
    const spaceIds = await sharedSpaceIds()
    if (spaceIds.length === 0) {
      status.clear()
      return
    }
    if (!navigator.onLine) {
      status.setOffline(spaceIds)
      return
    }
    const userId = supabaseUserId(user.value)
    if (!userId) return
    const wrappingKey = await loadPassphraseKey()
    if (!wrappingKey) {
      for (const spaceId of spaceIds) {
        status.setError(spaceId, 'sharing.errors.locked')
      }
      return
    }

    isSyncing = true
    try {
      const identity = await unlockSharingIdentity(
        client,
        userId,
        wrappingKey
      )
      const memberships = new Set(
        (await listOwnMemberships(client)).map((row) => row.spaceId)
      )

      for (const spaceId of spaceIds) {
        // Access lost: the copy is read-only, there is nothing to sync.
        if (!memberships.has(spaceId)) {
          status.clear(spaceId)
          continue
        }
        status.setSyncing(spaceId)
        try {
          const outcome = await syncSpace(spaceId, {
            userId,
            wrappingKey,
            privateKey: identity.privateKey
          })
          if (outcome.kind === 'not_shared') {
            status.clear(spaceId)
            continue
          }
          if (outcome.kind === 'unreadable') {
            status.markUnreadable(spaceId)
            continue
          }
          const { result } = outcome
          status.setSynced(spaceId, result.unreadable)
          if (result.pushed > 0 || result.applied > 0) {
            console.info(
              `[sharing] Space ${spaceId}: pushed ${result.pushed}, applied ${result.applied}`
            )
          }
        } catch (cause) {
          status.setError(spaceId, 'sharing.errors.failed')
          console.warn('[sharing] Sync failed for Space', spaceId, cause)
        }
      }
    } catch (cause) {
      for (const spaceId of spaceIds) {
        status.setError(spaceId, 'sharing.errors.failed')
      }
      console.warn('[sharing] Could not sync Space content:', cause)
    } finally {
      isSyncing = false
    }
  }

  /** Losing the connection is known now, not at the next pass. */
  const handleOffline = (): void => {
    void sharedSpaceIds().then((ids) => status.setOffline(ids))
  }

  function start(): void {
    if (stopRealtime) return
    void syncAll()

    stopRealtime = watchSpaceDocuments(realtime, scheduleSync)
    // Any local write to Space-synced content (create, edit, delete, favourite)
    // is a push candidate; the markers decide whether the server has it.
    contentWatches = [
      dbLiveQuery(() => database.notes.toArray()),
      dbLiveQuery(() => database.tasks.toArray()),
      dbLiveQuery(() => database.lists.toArray()),
      dbLiveQuery(() => database.entries.toArray())
    ].map((observable) =>
      observable.subscribe({ next: scheduleSync, error: () => {} })
    )
    // Switching Space is a natural refresh point, and the periodic pass covers
    // a missing or dropped Realtime publication.
    stopSpaceWatch = watch(
      () => contextsStore.currentContext?.id,
      () => scheduleSync()
    )
    periodicTimer = setInterval(() => void syncAll(), PERIODIC_SYNC_MS)
    // `online` is handled by the shell, which syncs straight away.
    window.addEventListener('offline', handleOffline)
  }

  function stop(): void {
    if (syncTimer) {
      clearTimeout(syncTimer)
      syncTimer = null
    }
    stopRealtime?.()
    stopRealtime = null
    for (const watch of contentWatches) watch.unsubscribe()
    contentWatches = []
    stopSpaceWatch?.()
    stopSpaceWatch = null
    if (periodicTimer) {
      clearInterval(periodicTimer)
      periodicTimer = null
    }
    window.removeEventListener('offline', handleOffline)
    status.clear()
  }

  return { start, stop, syncAll, contextFor }
}
