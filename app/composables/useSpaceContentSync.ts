import { useDebounceFn } from '@vueuse/core'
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
  isMissingRpcError,
  listOwnMemberships,
  purgeDeletedSpaces,
  unlockSharingIdentity
} from '../services/sharing'
import type { SharingSupabaseClient } from '../services/sharing'
import { bootstrapSharedSpaces } from '../services/shared-spaces'
import { loadSpaceShare } from '../services/space-sharing'
import {
  publishedSpaceIds,
  publishLocalSpaces,
  pullSpaceTombstones
} from '../services/space-publication'
import { loadPassphraseKey } from '../utils/passphrase-cache'
import { supabaseUserId } from '../utils/auth'
import { useSpacesStore } from '../stores/spaces'
import { useSpaceSyncStatusStore } from '../stores/spaceSyncStatus'
import { useDatabase } from './useDatabase'

/** Realtime is best effort; this keeps an idle device converging anyway. */
const PERIODIC_SYNC_MS = 60_000
/** A real debounce: a burst of edits syncs once, after the user goes quiet. */
const SYNC_DEBOUNCE_MS = 1_500

/**
 * Outcome of one Space's pass, for the status store: a Space that is not
 * shared, one this device cannot read, or one that synced.
 */
type SpaceSyncOutcome =
  | { kind: 'synced'; result: SpaceContentResult }
  | { kind: 'unreadable' }
  | { kind: 'not_shared' }

/**
 * Keeps the content of published Spaces in step.
 *
 * Every personal Space is published on the first pass (ticket 08 phase 1), so
 * this composable is the account's content channel, not only the sharing one:
 * pull/push passes run when the shell starts, when a Document, label or Space
 * changes locally, when the Space changes or connectivity returns, and when
 * Realtime reports a document change. Each pass is per Space: the Space DEK
 * seals the metadata and the body, and a Space that could not be published is
 * skipped until the next pass.
 */
export function useSpaceContentSync() {
  const supabase = useSupabaseClient()
  const user = useSupabaseUser()
  const database = useDatabase().db
  const spacesStore = useSpacesStore()
  const status = useSpaceSyncStatusStore()
  const { active: authFlowActive } = useAuthFlow()

  const client = supabase as unknown as SharingSupabaseClient
  const realtime = supabase as unknown as SharingRealtimeClient

  let stopRealtime: (() => void) | null = null
  let contentWatches: Array<{ unsubscribe: () => void }> = []
  let stopSpaceWatch: (() => void) | null = null
  let periodicTimer: ReturnType<typeof setInterval> | null = null
  /** UI flag: only announced passes show progress. */
  const isSyncing = ref(false)
  /** Concurrency guard: background passes count too. */
  let isRunning = false
  /** A change arrived while a pass was running; run again when it ends. */
  let rerunRequested = false

  const scheduleSync = useDebounceFn(() => {
    void syncAll()
  }, SYNC_DEBOUNCE_MS)

  /** Every active Space of this database, published or not. */
  async function activeSpaceIds(): Promise<string[]> {
    return (await database.spaces.toArray())
      .filter((space) => space.deletedAt === null)
      .map((space) => space.id)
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

  /** One pass over every published Space, publishing new personal ones first. */
  async function syncAll({ announce = true }: { announce?: boolean } = {}): Promise<void> {
    if (!import.meta.client) return
    if (isRunning) {
      if (announce) rerunRequested = true
      return
    }
    // The sign-in form has not activated the account DB yet: a pass now would
    // read the previous database and publish its content into the new account.
    if (authFlowActive.value) return
    const userId = supabaseUserId(user.value)
    let active = await activeSpaceIds()

    // A fresh device has nothing local: the account's server memberships are
    // the only source of Spaces. `init.client` materialises them before the
    // shell reads them, but a locked boot or a transient failure must not leave
    // the device empty for good, so retry here before declaring nothing to do.
    if (active.length === 0) {
      const wrappingKey = userId ? await loadPassphraseKey() : null
      if (!userId || !wrappingKey || !navigator.onLine) {
        status.clear()
        return
      }
      try {
        const { materialized } = await bootstrapSharedSpaces({
          client,
          database,
          userId,
          wrappingKey
        })
        if (materialized > 0) {
          console.info('[sharing] Materialised', materialized, 'Space(s)')
        }
        await spacesStore.initializeSpaces()
      } catch (cause) {
        console.warn('[sharing] Could not materialise shared Spaces:', cause)
      }
      active = await activeSpaceIds()
      if (active.length === 0) {
        status.clear()
        return
      }
    }

    if (!navigator.onLine) {
      status.setOffline(active)
      return
    }
    if (!userId) return
    const wrappingKey = await loadPassphraseKey()
    if (!wrappingKey) {
      for (const spaceId of active) {
        status.setError(spaceId, 'sharing.errors.locked')
      }
      return
    }

    isRunning = true
    isSyncing.value = announce
    let trackedSpaceIds = active
    try {
      // Tombstones first: a delete made on another device hides the Space here
      // before this pass touches its content, and an undo revives it.
      const tombstoned = await pullSpaceTombstones({ client, database })
      if (tombstoned > 0) {
        console.info('[sharing] Applied', tombstoned, 'Space tombstone(s)')
        await spacesStore.initializeSpaces()
      }

      // Phase 1: every personal Space gets a server row before its content is
      // pushed. A failure is reported and retried on the next pass; it never
      // blocks the Spaces that are already published.
      const publication = await publishLocalSpaces({
        client,
        database,
        userId,
        wrappingKey
      })
      if (publication.published > 0) {
        console.info('[migration] Published', publication.published, 'Space(s)')
      }
      if (publication.failed.length > 0) {
        console.warn(
          '[migration] Spaces pending publication:',
          publication.failed
        )
      }

      // Same retention as the local purge: the server drops the Spaces whose
      // tombstone is old enough, cascading their content and memberships.
      try {
        const purged = await purgeDeletedSpaces(client)
        if (purged > 0) console.info('[sharing] Purged', purged, 'deleted Space(s)')
      } catch (cause) {
        if (!isMissingRpcError(cause)) {
          console.warn('[sharing] Could not purge deleted Spaces:', cause)
        }
      }

      const spaceIds = await publishedSpaceIds(database)
      if (spaceIds.length === 0) {
        status.clear()
        return
      }
      trackedSpaceIds = spaceIds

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
      for (const spaceId of trackedSpaceIds) {
        status.setError(spaceId, 'sharing.errors.failed')
      }
      console.warn('[sharing] Could not sync Space content:', cause)
    } finally {
      isRunning = false
      isSyncing.value = false
      if (rerunRequested) {
        rerunRequested = false
        scheduleSync()
      }
    }
  }

  /** Losing the connection is known now, not at the next pass. */
  const handleOffline = (): void => {
    void activeSpaceIds().then((ids) => status.setOffline(ids))
  }

  function start(): void {
    if (stopRealtime) return
    void syncAll({ announce: false })

    stopRealtime = watchSpaceDocuments(realtime, scheduleSync)
    // Any local write to Space-synced content (create, edit, delete, favourite)
    // is a push candidate; the markers decide whether the server has it.
    contentWatches = [
      dbLiveQuery(() => database.documents.toArray()),
      dbLiveQuery(() => database.space_labels.toArray()),
      dbLiveQuery(() => database.spaces.toArray())
    ].map((observable) =>
      observable.subscribe({ next: scheduleSync, error: () => {} })
    )
    // Switching Space is a natural refresh point, and the periodic pass covers
    // a missing or dropped Realtime publication.
    stopSpaceWatch = watch(
      () => spacesStore.currentSpace?.id,
      () => scheduleSync()
    )
    periodicTimer = setInterval(() => void syncAll({ announce: false }), PERIODIC_SYNC_MS)
    // `online` is handled by the shell, which syncs straight away.
    window.addEventListener('offline', handleOffline)
  }

  function stop(): void {
    scheduleSync.cancel()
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

  return { start, stop, syncAll, contextFor, isSyncing }
}
