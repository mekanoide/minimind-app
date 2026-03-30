import { useDebounceFn } from '@vueuse/core'
import type { SyncableContent, TableKey } from '../../types/database'
import type { RemoteChangePayload } from '../../types/supabase'
import { db } from '../services/db'
import type { Context } from '../../types/content'
import { tryCatch } from '../utils/result'
import { resolveUploadAction } from '../utils/syncDecisions'

/** Delay before uploading local changes after the last edit (ms). */
const DEBOUNCE_INTERVAL = 5000
/** Delay before processing batched realtime remote change notifications (ms). */
const CHECK_REMOTE_INTERVAL = 30000

/**
 * Fields that contain user-generated content and must be encrypted before upload.
 * During `transformToSupabase`, these fields are packed into a single
 * `encrypted_data` column and their cleartext columns are set to null,
 * so the server never sees the actual content.
 */
const SENSITIVE_FIELDS: Record<TableKey, string[]> = {
  notes: ['title', 'content', 'preview'],
  tasks: ['title', 'description'],
  lists: ['title', 'items'],
  contexts: ['name'],
  labels: ['name'],
  entries: ['content']
}

/**
 * Composable for bidirectional sync between local IndexedDB and Supabase.
 *
 * Lifecycle:
 * - When a user logs in, a watcher detects the auth state change, waits for
 *   the encryption key to be available, queues all pre-existing local items,
 *   runs a full sync (upload then download), and starts listening for changes.
 * - Local changes (create/update/delete via Dexie hooks) are debounced and
 *   uploaded to Supabase every {@link DEBOUNCE_INTERVAL} ms.
 * - Remote changes are received via Supabase Realtime and debounced with
 *   {@link CHECK_REMOTE_INTERVAL} ms before downloading.
 * - When the user logs out, hooks and realtime subscriptions are cleaned up.
 *
 * Conflict resolution: last-write-wins based on `updatedAt` timestamps.
 *
 * All sensitive fields are encrypted client-side before upload (via
 * `useEncryption`) and decrypted on download. The server only stores opaque
 * ciphertext in the `encrypted_data` column.
 */
export function useSync() {
  const user = useSupabaseUser()
  const supabase = useSupabaseClient()
  const dbOps = useDatabase()
  const { encryptPayload, decryptPayload, hasEncryptionKey } = useEncryption()

  // State
  const isSyncing = ref<boolean>(false)
  const syncError = ref<string | null>(null)
  const isSyncingFromRemote = ref<boolean>(false)

  /**
   * Performs a full sync between the local IndexedDB and the Supabase database.
   * This includes uploading local changes and downloading remote changes.
   *
   * @returns A promise that resolves to an object containing the sync result.
   * The object has the following properties:
   * - success: A boolean indicating whether the sync was successful.
   * - uploaded: The number of local changes uploaded to the Supabase database.
   * - downloaded: The number of remote changes downloaded from the Supabase database.
   * - updated: The number of local items updated as a result of the sync.
   * - error: A string containing the error message if the sync failed.
   */
  async function performFullSync() {
    syncError.value = null
    try {
      const uploadResult = await syncLocalChanges()
      const downloadResult = await syncRemoteChanges()
      return {
        success: true,
        uploaded: uploadResult.uploaded,
        downloaded: downloadResult.downloaded,
        updated: downloadResult.updated
      }
    } catch (e) {
      syncError.value = e instanceof Error ? e.message : 'sync_failed'
      return { success: false, uploaded: 0, downloaded: 0, updated: 0 }
    }
  }

  /**
   * Uploads all pending local changes to Supabase.
   * Reads the change queue, groups changes by table, uploads each group,
   * then clears only the processed change IDs (new changes queued during
   * the sync are preserved for the next run).
   */
  async function syncLocalChanges(): Promise<{ uploaded: number }> {
    isSyncing.value = true
    try {
      if (!hasEncryptionKey()) throw new Error('encryption_key_missing')

      const pendingChanges = await dbOps.getChanges()
      if (pendingChanges.length === 0) return { uploaded: 0 }

      const processedChangeIds = pendingChanges.map((c) => c.id)

      const tables = {
        contexts: new Set<string>(),
        notes: new Set<string>(),
        tasks: new Set<string>(),
        lists: new Set<string>(),
        labels: new Set<string>(),
        entries: new Set<string>()
      }

      for (const change of pendingChanges) {
        tables[change.table].add(change.itemId)
      }

      let totalUploaded = 0

      for (const table of Object.keys(tables) as TableKey[]) {
        if (tables[table].size > 0) {
          const result = await uploadEntities(table, Array.from(tables[table]))
          totalUploaded += result.uploaded
        }
      }

      // Clear only the changes we processed (new ones queued during sync are preserved)
      await dbOps.deleteChangesByIds(processedChangeIds)
      return { uploaded: totalUploaded }
    } finally {
      isSyncing.value = false
    }
  }

  /**
   * Downloads all remote data from Supabase and reconciles with local state.
   * For each table: new remote items are inserted locally, items with a newer
   * remote `updated_at` overwrite local versions, and synced local items that
   * no longer exist remotely are deleted locally.
   */
  async function syncRemoteChanges(): Promise<{
    downloaded: number
    updated: number
  }> {
    isSyncingFromRemote.value = true
    isSyncing.value = true
    try {
      if (!hasEncryptionKey()) throw new Error('encryption_key_missing')

      let totalDownloaded = 0
      let totalUpdated = 0

      const tables: TableKey[] = ['contexts', 'notes', 'tasks', 'lists', 'labels', 'entries']
      for (const table of tables) {
        const result = await downloadEntities(table)
        totalDownloaded += result.downloaded
        totalUpdated += result.updated
      }

      return { downloaded: totalDownloaded, updated: totalUpdated }
    } finally {
      isSyncingFromRemote.value = false
      isSyncing.value = false
    }
  }

  // ==================== Helpers ====================

  /**
   * Maps local camelCase field names to remote snake_case column names
   * for each syncable table. Used by `transformToSupabase` and `transformFromSupabase`.
   */
  const fieldMapping = {
    contexts: {
      id: 'id',
      slot: 'slot',
      name: 'name',
      position: 'position',
      color: 'color',
      createdAt: 'created_at',
      updatedAt: 'updated_at'
    },
    notes: {
      id: 'id',
      contextSlot: 'context_slot',
      contextId: 'context_id',
      title: 'title',
      content: 'content',
      preview: 'preview',
      favourite: 'favourite',
      createdAt: 'created_at',
      updatedAt: 'updated_at'
    },
    tasks: {
      id: 'id',
      contextSlot: 'context_slot',
      contextId: 'context_id',
      title: 'title',
      description: 'description',
      completed: 'completed',
      dueDate: 'due_date',
      position: 'position',
      createdAt: 'created_at',
      updatedAt: 'updated_at'
    },
    lists: {
      id: 'id',
      contextSlot: 'context_slot',
      contextId: 'context_id',
      title: 'title',
      items: 'items',
      createdAt: 'created_at',
      updatedAt: 'updated_at'
    },
    labels: {
      id: 'id',
      contextSlot: 'context_slot',
      contextId: 'context_id',
      name: 'name',
      createdAt: 'created_at',
      updatedAt: 'updated_at'
    },
    entries: {
      id: 'id',
      contextSlot: 'context_slot',
      contextId: 'context_id',
      content: 'content',
      createdAt: 'created_at',
      updatedAt: 'updated_at'
    }
  }

  /**
   * Transform a local item to a remote item for uploading to Supabase.
   * This function takes a local item and transforms it into a remote item
   * by mapping local fields to remote fields and encrypting sensitive fields.
   *
   * If the local item has a date field that is not null or undefined, the date
   * will be converted to an ISO string for uploading to Supabase.
   *
   * If the local item has sensitive fields, they will be encrypted and stored
   * in the 'encrypted_data' field of the remote item.
   *
   * @param {TableKey} table - The table key of the item
   * @param {SyncableContent} localItem - The local item to be transformed
   * @return {Promise<Record<string, unknown>>} - The transformed remote item
   */
  async function transformToSupabase(
    table: TableKey,
    localItem: SyncableContent
  ) {
    const mapping = fieldMapping[table]
    const sensitiveFields = SENSITIVE_FIELDS[table]
    const remoteItem: Record<string, unknown> = {}
    const sensitiveData: Record<string, unknown> = {}

    for (const [localField, remoteField] of Object.entries(mapping)) {
      const value = (localItem as SyncableContent)[localField]

      if (sensitiveFields.includes(localField)) {
        sensitiveData[remoteField] = value
        remoteItem[remoteField] = null
      } else if (
        isDateField(localField) &&
        value !== null &&
        value !== undefined
      ) {
        remoteItem[remoteField] = new Date(Number(value)).toISOString()
      } else {
        // Convert empty strings to null for UUID fields
        remoteItem[remoteField] =
          value === '' && remoteField.endsWith('_id') ? null : value
      }
    }

    if (Object.keys(sensitiveData).length > 0) {
      remoteItem['encrypted_data'] = await encryptPayload(sensitiveData)
    }

    return remoteItem
  }

  /**
   * Transforms a remote Supabase row back into a local item.
   * Decrypts `encrypted_data` if present, maps snake_case fields to camelCase,
   * and converts ISO date strings back to epoch timestamps.
   */
  async function transformFromSupabase(
    table: TableKey,
    remoteItem: Record<string, unknown>
  ): Promise<SyncableContent> {
    const mapping = fieldMapping[table]
    const sensitiveFields = SENSITIVE_FIELDS[table]
    const localItem: Record<string, unknown> = {}

    // Decrypt sensitive fields if encrypted_data is present
    let decryptedSensitive: Record<string, unknown> = {}
    if (
      remoteItem['encrypted_data'] &&
      typeof remoteItem['encrypted_data'] === 'string'
    ) {
      decryptedSensitive = await decryptPayload(
        remoteItem['encrypted_data'] as string
      )
    }

    for (const [localField, remoteField] of Object.entries(mapping)) {
      let value: unknown

      if (
        sensitiveFields.includes(localField) &&
        decryptedSensitive[remoteField] !== undefined
      ) {
        // Use decrypted value
        value = decryptedSensitive[remoteField]
      } else {
        // Use cleartext value (non-sensitive or legacy unencrypted data)
        value = remoteItem[remoteField]
      }

      if (isDateField(localField) && value !== null && value !== undefined) {
        localItem[localField] = new Date(value as string).getTime()
      } else {
        localItem[localField] = value
      }
    }

    return localItem as SyncableContent
  }

  function isDateField(field: string): boolean {
    return (
      field.endsWith('At') ||
      field.endsWith('_at') ||
      field.endsWith('Date') ||
      field.endsWith('_date')
    )
  }

  /**
   * Resolves the remote `context_id` for a non-context entity.
   * Local context UUIDs are device-specific; the remote DB uses a different
   * `contexts.id`. This looks up the remote context by `context_slot` and
   * replaces `context_id` in the payload so the FK constraint is satisfied.
   *
   * @returns `true` if the context was resolved (or not needed), `false` if
   *          the parent context doesn't exist remotely yet.
   */
  async function resolveRemoteContextId(
    remoteData: Record<string, unknown>
  ): Promise<boolean> {
    if (remoteData.context_slot === undefined || remoteData.context_slot === null) {
      return true
    }

    const { data: remoteContext } = (await supabase
      .from('contexts')
      .select('id')
      .eq('slot', remoteData.context_slot)
      .maybeSingle()) as { data: { id: string } | null; error: Error | null }

    if (!remoteContext) {
      return false
    }

    remoteData.context_id = remoteContext.id
    return true
  }

  /**
   * Uploads a batch of entities from a given table.
   * @param table - The table to upload from.
   * @param ids - The local IDs of the entities to upload.
   */
  async function uploadEntities(table: TableKey, ids: string[]) {
    const results = await Promise.all(
      ids.map((id) => processEntityUpload(table, id))
    )

    return {
      uploaded: results.filter((r) => r === 'uploaded').length,
      errors: results.filter((r) => r === 'error').length
    }
  }

  /**
   * Processes the upload of a single entity (context or content item).
   *
   * Fetches the local entity by ID, compares with the remote version, and
   * decides whether to insert, update, delete, or skip based on timestamps
   * and sync state via {@link resolveUploadAction}.
   *
   * Contexts are matched remotely by `slot`; all other tables by `id`.
   * Never-synced contexts are skipped when a remote version already exists
   * (e.g. auto-created default context on a new device).
   *
   * @param table - The table the entity belongs to.
   * @param id - The local ID of the entity.
   */
  async function processEntityUpload(
    table: TableKey,
    id: string
  ): Promise<'uploaded' | 'skipped' | 'error'> {
    const localItem = await dbOps.getItemById(table, id)
    if (!localItem) return 'skipped'

    // Contexts use `slot` as remote identity; everything else uses `id`
    const isContext = table === 'contexts'
    const remoteKey = isContext ? 'slot' : 'id'
    const remoteKeyValue = isContext ? (localItem as Context).slot : id

    const { data: remoteItem, error: fetchError } = (await supabase
      .from(table)
      .select('*')
      .eq(remoteKey, remoteKeyValue)
      .maybeSingle()) as { data: Record<string, unknown> | null; error: Error | null }

    if (fetchError) {
      console.error(fetchError)
      return 'error'
    }

    // Never-synced local context should not overwrite existing remote data
    if (isContext && localItem.syncedAt === null && remoteItem) {
      return 'skipped'
    }

    const remoteUpdatedAt = remoteItem
      ? new Date(remoteItem.updated_at as string).getTime()
      : null

    const action = resolveUploadAction(localItem, !!remoteItem, remoteUpdatedAt)

    switch (action) {
      case 'delete-remote': {
        const { error } = await supabase
          .from(table)
          .delete()
          .eq(remoteKey, remoteKeyValue)
        if (error) {
          console.error(error)
          return 'error'
        }
        return 'uploaded'
      }
      case 'delete-local': {
        await dbOps.deleteItem(table, id)
        return 'skipped'
      }
      case 'insert': {
        const remoteData = await transformToSupabase(table, localItem)
        if (!isContext && !(await resolveRemoteContextId(remoteData))) {
          console.error(`Skipping ${table}/${id}: parent context not found remotely`)
          return 'error'
        }
        const { error } = await supabase
          .from(table)
          .insert(remoteData as never)
        if (error) {
          console.error(error)
          return 'error'
        }
        await dbOps.markSynced(table, id)
        return 'uploaded'
      }
      case 'update': {
        const remoteData = await transformToSupabase(table, localItem)
        if (!isContext && !(await resolveRemoteContextId(remoteData))) {
          console.error(`Skipping ${table}/${id}: parent context not found remotely`)
          return 'error'
        }
        const { error } = await supabase
          .from(table)
          .update(remoteData as never)
          .eq(remoteKey, remoteKeyValue)
        if (error) {
          console.error(error)
          return 'error'
        }
        await dbOps.markSynced(table, id)
        return 'uploaded'
      }
      case 'mark-synced': {
        await dbOps.markSynced(table, id)
        return 'skipped'
      }
      case 'skip':
      default:
        return 'skipped'
    }
  }

  /**
   * Downloads all remote entities for a table and reconciles with local state.
   * New remote entities are inserted locally, entities with a newer remote
   * `updated_at` overwrite local versions, and synced local entities that
   * no longer exist remotely are deleted locally.
   *
   * Contexts are matched by `slot`; all other tables by `id`.
   * For non-context tables, `contextId` is resolved locally from `contextSlot`.
   */
  async function downloadEntities(table: TableKey) {
    let downloaded = 0
    let updated = 0
    let deleted = 0

    const isContext = table === 'contexts'
    const remoteKey = isContext ? 'slot' : 'id'

    const { data: remoteEntities, error } = (await supabase
      .from(table)
      .select('*')) as { data: Record<string, unknown>[]; error: Error | null }

    if (error) {
      console.error(`Error fetching ${table}:`, error)
      return { downloaded: 0, updated: 0, deleted: 0 }
    }

    const remoteKeys = new Set(
      remoteEntities?.map((e) => e[remoteKey]) ?? []
    )

    // 1. Process remote entities (create or update)
    for (const remoteEntity of remoteEntities ?? []) {
      const remoteKeyValue = remoteEntity[remoteKey]

      const localItem = isContext
        ? ((await dbOps.getContext(remoteKeyValue as number)) as SyncableContent | null)
        : ((await dbOps.getItemById(table, remoteKeyValue as string)) as SyncableContent | null)

      const transformed = await transformFromSupabase(table, remoteEntity)

      // contextId is a local-only stable UUID — it never travels over the wire.
      // Each device resolves its own contextId by looking up the local context
      // that owns the contextSlot received from the remote item.
      let extraFields: Record<string, unknown> = {}
      if (!isContext) {
        const itemSlot = (
          transformed as SyncableContent & { contextSlot?: number }
        ).contextSlot
        const localContext =
          itemSlot !== undefined ? await dbOps.getContext(itemSlot) : null
        extraFields = { contextId: (localContext as Context | null)?.id ?? '' }
      }

      const remoteUpdatedAt = new Date(
        remoteEntity.updated_at as string
      ).getTime()

      if (!localItem) {
        await dbOps.addItemWithId(table, {
          ...transformed,
          ...(isContext ? { id: crypto.randomUUID() } : {}),
          ...extraFields,
          deletedAt: null,
          syncedAt: Date.now()
        } as SyncableContent)
        downloaded++
      } else if (
        remoteUpdatedAt > localItem.updatedAt ||
        (isContext && localItem.syncedAt === null)
      ) {
        await dbOps.syncUpdate(table, {
          ...transformed,
          id: isContext ? localItem.id : (remoteEntity.id as string),
          ...extraFields,
          syncedAt: Date.now()
        })
        updated++
      }
    }

    // 2. Delete synced local entities that no longer exist remotely
    const localItems = await db[table]
      .filter((item) => !item.deletedAt && item.syncedAt !== null)
      .toArray()

    for (const localItem of localItems) {
      const localKey = isContext
        ? (localItem as Context).slot
        : localItem.id
      if (!remoteKeys.has(localKey)) {
        await dbOps.deleteItem(table, localItem.id)
        deleted++
      }
    }

    return { downloaded, updated, deleted }
  }

  /**
   * Adds a change to the sync queue or updates the timestamp of an existing item if it already exists.
   * @param table - The table of the item to be synced.
   * @param itemId - The ID of the item to be synced.
   */
  async function queueChange(table: TableKey, itemId: string) {
    // Verify if the item is already in the queue
    queueMicrotask(async () => {
      const existing = await dbOps.getChange(table, itemId)

      if (existing) {
        // If it's already in the queue, update the timestamp
        await dbOps.updateChange(existing.id!)
      } else {
        // Add new to queue
        await dbOps.addChange({
          id: crypto.randomUUID(),
          table,
          itemId,
          timestamp: Date.now()
        })
      }
    })
  }

  /**
   * Queues all existing local items for upload.
   * Called before the first fullSync after login to ensure pre-existing
   * local content gets uploaded before the remote download can delete it.
   * Includes soft-deleted items so that offline deletions are propagated.
   */
  async function queueAllLocalItems() {
    const tables: TableKey[] = ['contexts', 'notes', 'tasks', 'lists', 'labels', 'entries']
    for (const table of tables) {
      const items = await db[table].toArray()
      for (const item of items) {
        const existing = await dbOps.getChange(table, item.id)
        if (!existing) {
          await dbOps.addChange({
            id: crypto.randomUUID(),
            table,
            itemId: item.id,
            timestamp: Date.now()
          })
        }
      }
    }
  }

  const debouncedSync = useDebounceFn(async () => {
    const result = await tryCatch(() => syncLocalChanges())
    syncError.value = result.ok ? null : result.error.message
  }, DEBOUNCE_INTERVAL)

  // ==================== Sync Hooks Setup ====================

  /**
   * Subscribes to Dexie CRUD hooks so every local create/update/delete
   * is automatically queued for upload and triggers a debounced sync.
   * Ignores changes that originate from a remote download to avoid loops.
   */
  function setupSyncHooks() {
    dbOps.subscribeToChanges((table, primKey) => {
      if (isSyncingFromRemote.value) return
      queueChange(table, primKey)
      debouncedSync()
    })
  }

  function cleanupSyncHooks() {
    dbOps.unsubscribeFromChanges()
  }

  // ====== Realtime ======

  let realtimeChannel: ReturnType<typeof supabase.channel> | null = null

  /** Subscribes to Supabase Realtime on all syncable tables. */
  function subscribeToRemoteChanges() {
    realtimeChannel = supabase
      .channel('minimind-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'contexts' },
        handleRemoteChange
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notes' },
        handleRemoteChange
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tasks' },
        handleRemoteChange
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'lists' },
        handleRemoteChange
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'labels' },
        handleRemoteChange
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'entries' },
        handleRemoteChange
      )
      .subscribe()
  }

  function unsubscribeFromRemoteChanges() {
    if (realtimeChannel) {
      supabase.removeChannel(realtimeChannel)
      realtimeChannel = null
    }
  }

  const debouncedRemoteSync = useDebounceFn(async () => {
    const result = await tryCatch(() => syncRemoteChanges())
    syncError.value = result.ok ? null : result.error.message
  }, CHECK_REMOTE_INTERVAL)

  function handleRemoteChange(_payload: RemoteChangePayload) {
    debouncedRemoteSync()
  }

  // ==================== Encryption Key Readiness ====================

  /**
   * Waits for the encryption key to become available in session storage.
   * Used to avoid race conditions between auth flow and sync watcher.
   */
  function waitForEncryptionKey(timeoutMs: number): Promise<boolean> {
    return new Promise((resolve) => {
      if (hasEncryptionKey()) return resolve(true)

      const interval = 100
      let elapsed = 0
      const timer = setInterval(() => {
        elapsed += interval
        if (hasEncryptionKey()) {
          clearInterval(timer)
          return resolve(true)
        }
        if (elapsed >= timeoutMs) {
          clearInterval(timer)
          return resolve(false)
        }
      }, interval)
    })
  }

  // ==================== Auth-reactive Sync Lifecycle ====================

  // Reacts to auth state changes to start/stop the sync machinery.
  watch(user, async (newUser, oldUser) => {
    if (newUser && !oldUser) {
      const keyReady = await waitForEncryptionKey(5000)
      if (!keyReady) {
        // Expected when Supabase recovers a stale session (e.g. on the auth page)
        // but the encryption key hasn't been set yet. Sync will start after
        // the user fully authenticates.
        syncError.value = 'encryption_key_missing'
        return
      }

      await queueAllLocalItems()
      await performFullSync()
      setupSyncHooks()
      subscribeToRemoteChanges()
    }

    if (newUser && oldUser) {
      setupSyncHooks()
      subscribeToRemoteChanges()
    }

    if (!newUser && oldUser) {
      cleanupSyncHooks()
      unsubscribeFromRemoteChanges()
    }
  })

  return {
    isSyncing,
    syncError
  }
}
