import { ref, watch } from 'vue'
import type { Ref } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import type { MinimindDB } from '../../types/database'
import { watchTableMutations } from './dbMutations'
import type { SharingRealtimeClient } from './sharing-realtime'
import { watchSpaceDocuments } from './sharing-realtime'
import {
  countPendingDocuments,
  syncSpaceContent
} from './space-content-sync'
import type {
  SpaceContentContext,
  SpaceContentResult
} from './space-content-sync'
import { countPendingLabels, syncSpaceLabels } from './space-label-sync'
import {
  getSpaceEpoch,
  getSpaceSyncAccess,
  isMissingRpcError,
  listOwnMemberships,
  purgeDeletedSpaces
} from './sharing'
import type { SharingSupabaseClient } from './sharing'
import { createSpaceKeyCache } from './space-key-cache'
import { bootstrapSharedSpaces } from './shared-spaces'
import {
  loadSharingPreferences,
  loadSpaceShare,
  markSpaceAccessLost
} from './space-sharing'
import {
  publishedSpaceIds,
  publishLocalSpaces,
  pullSpaceTombstones
} from './space-publication'
import { syncSpaceMetadata } from './space-metadata-sync'

/** Realtime is best effort; this keeps an idle device converging anyway. */
const PERIODIC_SYNC_MS = 60_000
/** A real debounce: a burst of edits syncs once, after the user goes quiet. */
const SYNC_DEBOUNCE_MS = 1_500

export type SpaceSyncRunResult = {
  success: boolean
  pushed: number
  applied: number
  error?: string
}

export type SpaceSyncStatusSink = {
  setSyncing(spaceId: string): void
  setSynced(spaceId: string, unreadable: number): void
  markUnreadable(spaceId: string, count?: number): void
  setError(spaceId: string, errorKey: string): void
  setOffline(spaceIds: string[]): void
  setNeedsSubscription(spaceIds: string[]): void
  clear(spaceId?: string): void
}

export type SpaceSyncDeps = {
  client: SharingSupabaseClient
  realtime: SharingRealtimeClient
  database: MinimindDB
  status: SpaceSyncStatusSink
  getUserId: () => string | null
  /** False for a Free/lapsed Account: owned Spaces stay local-only. */
  getHasSyncAccess: () => boolean
  isAuthFlowActive: () => boolean
  getCurrentSpaceId: () => string | undefined
  refreshSpaces: () => Promise<void>
  loadWrappingKey: () => Promise<CryptoKey | null>
}

export type SpaceSync = {
  readonly isSyncing: Ref<boolean>
  readonly isBootstrapping: Ref<boolean>
  start: () => void
  stop: () => void
  syncAll: (options?: { announce?: boolean }) => Promise<SpaceSyncRunResult>
  pendingCount: () => Promise<number>
  hasPendingChanges: () => Promise<boolean>
  contextFor: (spaceId: string) => Promise<SpaceContentContext | null>
  /** Drops cached wrapping key / identity / Space keys after a passphrase change. */
  resetKeys: () => void
}

/**
 * Outcome of one Space's pass, for the status store: a Space that is not
 * shared, one this device cannot read, or one that synced.
 */
type SpaceSyncOutcome =
  | { kind: 'synced'; result: SpaceContentResult }
  | { kind: 'unreadable' }
  | { kind: 'not_shared' }

function failure(error: string): SpaceSyncRunResult {
  return { success: false, pushed: 0, applied: 0, error }
}

/**
 * Keeps the content of published Spaces in step. This is the account's only
 * content channel: every personal Space is published on the first pass, and
 * pull/push passes run when the shell starts, when a Document, label or Space
 * changes locally, when the Space changes or connectivity returns, and when
 * Realtime reports a document change.
 *
 * Dependencies are injected so the module can be driven without Nuxt: the
 * composable supplies the live client, database, stores and session sources.
 */
export function createSpaceSync(deps: SpaceSyncDeps): SpaceSync {
  const {
    client,
    realtime,
    database,
    status,
    getUserId,
    getHasSyncAccess,
    isAuthFlowActive,
    getCurrentSpaceId,
    refreshSpaces,
    loadWrappingKey
  } = deps

  let started = false
  let stopRealtime: (() => void) | null = null
  let stopContentWatch: (() => void) | null = null
  let stopSpaceWatch: (() => void) | null = null
  let periodicTimer: ReturnType<typeof setInterval> | null = null
  /** UI flag: only announced passes show progress. */
  const isSyncing = ref(false)
  /** Initial pass after start, until the shell has something to show. */
  const isBootstrapping = ref(false)

  /** Serialises passes: a logout or local edit arriving mid-pass runs next. */
  let queue: Promise<SpaceSyncRunResult> = Promise.resolve({
    success: true,
    pushed: 0,
    applied: 0
  })

  const keyCache = createSpaceKeyCache({ client, loadWrappingKey })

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

    let epoch = await getSpaceEpoch(client, spaceId)
    let keyring = await keyCache.getKeyring(spaceId, epoch, session.privateKey)
    if (!keyring.has(epoch)) {
      // A rotation happened since this device last looked: refresh the share
      // record and the keyring once, then retry. Only a rotation pays for it.
      await bootstrapSharedSpaces({
        client,
        database,
        userId: session.userId,
        wrappingKey: session.wrappingKey
      })
      keyCache.invalidate(spaceId)
      epoch = await getSpaceEpoch(client, spaceId)
      keyring = await keyCache.getKeyring(spaceId, epoch, session.privateKey)
      if (!keyring.has(epoch)) {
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
      keyring,
      epoch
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
      keyring,
      epoch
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
    const userId = getUserId()
    if (!userId) return null
    const wrappingKey = await keyCache.getWrappingKey()
    if (!wrappingKey) {
      status.setError(spaceId, 'sharing.errors.locked')
      return null
    }
    if (!(await loadSpaceShare(database, spaceId))) return null
    if (!getHasSyncAccess()) {
      const roles = (await loadSharingPreferences(database)).roles
      if (roles[spaceId] !== 'member') return null
    }

    try {
      const identity = await keyCache.getIdentity(userId, wrappingKey)
      const epoch = await getSpaceEpoch(client, spaceId)
      const keyring = await keyCache.getKeyring(
        spaceId,
        epoch,
        identity.privateKey
      )
      if (!keyring.has(epoch)) {
        // The Space rotated its key and this device has not caught up: its
        // content is unreadable until the next bootstrap refreshes the record.
        status.markUnreadable(spaceId)
        return null
      }
      return {
        client,
        database,
        spaceId,
        keyring,
        epoch
      }
    } catch (cause) {
      console.warn('[sharing] Could not resolve the Space keys:', cause)
      status.setError(spaceId, 'sharing.errors.locked')
      return null
    }
  }

  /** One pass over every published Space, publishing new personal ones first. */
  async function runPass({
    announce
  }: {
    announce: boolean
  }): Promise<SpaceSyncRunResult> {
    // The sign-in form has not activated the account DB yet: a pass now would
    // read the previous database and publish its content into the new account.
    if (isAuthFlowActive()) return failure('auth_flow')
    const userId = getUserId()
    if (!userId) {
      status.clear()
      return failure('no_session')
    }
    let active = await activeSpaceIds()

    // A fresh device has nothing local: the account's server memberships are
    // the only source of Spaces. `init.client` materialises them before the
    // shell reads them, but a locked boot or a transient failure must not leave
    // the device empty for good, so retry here before declaring nothing to do.
    if (active.length === 0) {
      const wrappingKey = await keyCache.getWrappingKey()
      if (!wrappingKey) {
        status.clear()
        return failure('locked')
      }
      if (!navigator.onLine) {
        status.clear()
        return failure('offline')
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
        await refreshSpaces()
      } catch (cause) {
        console.warn('[sharing] Could not materialise shared Spaces:', cause)
        status.clear()
        return failure('bootstrap_failed')
      }
      active = await activeSpaceIds()
      if (active.length === 0) {
        status.clear()
        return { success: true, pushed: 0, applied: 0 }
      }
    }

    const hasSyncAccess = getHasSyncAccess()
    const roles = (await loadSharingPreferences(database)).roles
    const isMemberSpace = (spaceId: string): boolean => roles[spaceId] === 'member'
    const ownedSpaceIds = active.filter((spaceId) => !isMemberSpace(spaceId))
    if (!hasSyncAccess) {
      // Free/lapsed Accounts keep owned Spaces local; show the Sync state
      // instead of failing requests against the server paywall.
      status.setNeedsSubscription(ownedSpaceIds)
    }

    if (!navigator.onLine) {
      status.setOffline(active)
      return failure('offline')
    }
    const wrappingKey = await keyCache.getWrappingKey()
    if (!wrappingKey) {
      for (const spaceId of active) {
        status.setError(spaceId, 'sharing.errors.locked')
      }
      return failure('locked')
    }

    isSyncing.value = announce
    let pushed = 0
    let applied = 0
    let hadError = false
    let trackedSpaceIds = hasSyncAccess
      ? active
      : active.filter((spaceId) => isMemberSpace(spaceId))
    try {
      // Tombstones first: a delete made on another device hides the Space here
      // before this pass touches its content, and an undo revives it.
      const tombstoned = await pullSpaceTombstones({
        client,
        database,
        ...(hasSyncAccess ? {} : { includeSpace: isMemberSpace })
      })
      if (tombstoned > 0) {
        console.info('[sharing] Applied', tombstoned, 'Space tombstone(s)')
        await refreshSpaces()
      }

      if (hasSyncAccess) {
        // Phase 1: every personal Space gets a server row before its content is
        // pushed. A failure is reported and retried on the next pass; it never
        // blocks the Spaces that are already published.
        const publication = await publishLocalSpaces({
          client,
          database,
          userId,
          wrappingKey,
          hasSyncAccess: true
        })
        if (publication.published > 0) {
          console.info('[migration] Published', publication.published, 'Space(s)')
        }
        if (publication.failed.length > 0) {
          hadError = true
          console.warn(
            '[migration] Spaces pending publication:',
            publication.failed
          )
        }
      }

      // Names and colours travel in the sealed Space metadata: push local
      // edits from the owner and apply remote edits on this device.
      const metadata = await syncSpaceMetadata({
        client,
        database,
        wrappingKey,
        ...(hasSyncAccess ? {} : { includeSpace: isMemberSpace })
      })
      pushed += metadata.pushed
      applied += metadata.applied
      if (metadata.failed.length > 0) {
        hadError = true
        console.warn('[sharing] Spaces pending metadata sync:', metadata.failed)
      }
      if (metadata.applied > 0) await refreshSpaces()

      if (hasSyncAccess) {
        // Same retention as the local purge: the server drops the Spaces whose
        // tombstone is old enough, cascading their content and memberships.
        try {
          const purged = await purgeDeletedSpaces(client)
          if (purged > 0) console.info('[sharing] Purged', purged, 'deleted Space(s)')
        } catch (cause) {
          if (!isMissingRpcError(cause)) {
            hadError = true
            console.warn('[sharing] Could not purge deleted Spaces:', cause)
          }
        }
      }

      const published = await publishedSpaceIds(database)
      const spaceIds = hasSyncAccess
        ? published
        : published.filter((spaceId) => isMemberSpace(spaceId))
      if (spaceIds.length === 0) {
        if (hasSyncAccess) status.clear()
        return { success: !hadError, pushed, applied }
      }
      trackedSpaceIds = spaceIds

      const identity = await keyCache.getIdentity(userId, wrappingKey)
      const memberships = new Set(
        (await listOwnMemberships(client)).map((row) => row.spaceId)
      )

      for (const spaceId of spaceIds) {
        if (isMemberSpace(spaceId)) {
          let ownerHasAccess = memberships.has(spaceId)
          if (ownerHasAccess) {
            try {
              ownerHasAccess = await getSpaceSyncAccess(client, spaceId)
            } catch (cause) {
              hadError = true
              status.setError(spaceId, 'sharing.errors.failed')
              console.warn('[sharing] Could not check Space access:', spaceId, cause)
              continue
            }
          }
          if (!ownerHasAccess) {
            // The owner lapsed or removed this member: freeze the local copy
            // instead of retrying a sync the server will refuse.
            await markSpaceAccessLost(database, spaceId)
            status.clear(spaceId)
            continue
          }
        } else if (!memberships.has(spaceId)) {
          // Owned Space no longer returned by the server: nothing to sync.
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
          pushed += result.pushed
          applied += result.applied
          status.setSynced(spaceId, result.unreadable)
          if (result.pushed > 0 || result.applied > 0) {
            console.info(
              `[sharing] Space ${spaceId}: pushed ${result.pushed}, applied ${result.applied}`
            )
          }
        } catch (cause) {
          hadError = true
          status.setError(spaceId, 'sharing.errors.failed')
          console.warn('[sharing] Sync failed for Space', spaceId, cause)
        }
      }
    } catch (cause) {
      hadError = true
      for (const spaceId of trackedSpaceIds) {
        status.setError(spaceId, 'sharing.errors.failed')
      }
      console.warn('[sharing] Could not sync Space content:', cause)
    } finally {
      isSyncing.value = false
    }

    return {
      success: !hadError,
      pushed,
      applied,
      ...(hadError ? { error: 'sync_failed' } : {})
    }
  }

  /**
   * Runs one pass, or joins the queue behind a pass already in flight. Callers
   * that need a fresh pass (logout) await the result and re-read pending work.
   */
  function syncAll({
    announce = true
  }: { announce?: boolean } = {}): Promise<SpaceSyncRunResult> {
    const run = queue.then(
      () => runPass({ announce }),
      () => runPass({ announce })
    )
    queue = run.then(
      () => ({ success: true, pushed: 0, applied: 0 }),
      () => ({ success: true, pushed: 0, applied: 0 })
    )
    return run
  }

  /** Documents and labels of active Spaces that have not reached the server yet. */
  async function pendingCount(): Promise<number> {
    const spaceIds = await activeSpaceIds()
    let pending = 0
    for (const spaceId of spaceIds) {
      pending += await countPendingDocuments(database, spaceId)
      pending += await countPendingLabels(database, spaceId)
    }
    return pending
  }

  async function hasPendingChanges(): Promise<boolean> {
    return (await pendingCount()) > 0
  }

  /** Losing the connection is known now, not at the next pass. */
  const handleOffline = (): void => {
    void activeSpaceIds().then((ids) => status.setOffline(ids))
  }

  function subscribeRealtime(): void {
    if (!stopRealtime) {
      stopRealtime = watchSpaceDocuments(realtime, scheduleSync)
    }
  }

  // A socket opened offline only retries and fails; subscribe once online.
  const handleOnline = (): void => {
    subscribeRealtime()
  }

  function start(): void {
    if (started) return
    started = true
    isBootstrapping.value = true
    void syncAll({ announce: false }).finally(() => {
      isBootstrapping.value = false
    })

    if (typeof navigator === 'undefined' || navigator.onLine) {
      subscribeRealtime()
    }
    // Any local write to Space-synced content (create, edit, delete, favourite)
    // is a push candidate; the markers decide whether the server has it.
    stopContentWatch = watchTableMutations(
      database,
      ['documents', 'space_labels', 'spaces'],
      scheduleSync
    )
    // Switching Space is a natural refresh point, and the periodic pass covers
    // a missing or dropped Realtime publication.
    stopSpaceWatch = watch(
      () => getCurrentSpaceId(),
      () => scheduleSync()
    )
    periodicTimer = setInterval(
      () => void syncAll({ announce: false }),
      PERIODIC_SYNC_MS
    )
    // `online` is handled by the shell, which syncs straight away.
    if (typeof window !== 'undefined') {
      window.addEventListener('offline', handleOffline)
      window.addEventListener('online', handleOnline)
    }
  }

  function stop(): void {
    started = false
    scheduleSync.cancel()
    stopRealtime?.()
    stopRealtime = null
    stopContentWatch?.()
    stopContentWatch = null
    stopSpaceWatch?.()
    stopSpaceWatch = null
    if (periodicTimer) {
      clearInterval(periodicTimer)
      periodicTimer = null
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('online', handleOnline)
    }
    isSyncing.value = false
    isBootstrapping.value = false
    keyCache.clear()
    status.clear()
  }

  function resetKeys(): void {
    keyCache.clear()
  }

  return {
    isSyncing,
    isBootstrapping,
    start,
    stop,
    syncAll,
    pendingCount,
    hasPendingChanges,
    contextFor,
    resetKeys
  }
}
