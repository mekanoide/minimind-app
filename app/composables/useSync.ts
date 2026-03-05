import { useDebounceFn } from '@vueuse/core'
import type { SyncableContent, TableKey } from '../../types/database'
import type {
  RemoteChangePayload,
  RemoteContext,
  RemoteContent
} from '../../types/supabase'
import { db } from '../services/db'
import type { Context } from '../../types/content'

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
  labels: ['name']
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
    console.log('Starting full sync...')
    syncError.value = null

    // 1. Upload local changes
    const uploadResult = await syncLocalChanges()

    // 2. Then download remote changes
    const downloadResult = await syncRemoteChanges()

    console.log(`\nFull sync result:`)
    console.log(`   Uploaded: ${uploadResult.uploaded || 0}`)
    console.log(`   Downloaded: ${downloadResult.downloaded || 0}`)
    console.log(`   Updated: ${downloadResult.updated || 0}`)

    return {
      success: true,
      uploaded: uploadResult.uploaded || 0,
      downloaded: downloadResult.downloaded || 0,
      updated: downloadResult.updated || 0
    }
  }

  /**
   * Uploads all pending local changes to Supabase.
   * Reads the change queue, groups changes by table, uploads each group,
   * then clears only the processed change IDs (new changes queued during
   * the sync are preserved for the next run).
   */
  async function syncLocalChanges() {
    console.log('⚡ Syncing now...')
    isSyncing.value = true

    if (!hasEncryptionKey()) {
      syncError.value = 'encryption_key_missing'
      console.error('Sync blocked: encryption key not available')
      isSyncing.value = false
      return { success: false, uploaded: 0 }
    }

    const pendingChanges = await dbOps.getChanges()

    if (pendingChanges.length === 0) {
      console.log(`✅ There's no pending changes`)
      isSyncing.value = false
      return { success: true, synced: 0 }
    }

    const processedChangeIds = pendingChanges.map((c) => c.id)

    const tables = {
      contexts: new Set<string>(),
      notes: new Set<string>(),
      tasks: new Set<string>(),
      lists: new Set<string>(),
      labels: new Set<string>()
    }

    for (const change of pendingChanges) {
      tables[change.table].add(change.itemId)
    }

    let totalUploaded = 0

    if (tables.contexts.size > 0) {
      console.log(`   📤 Uploading ${tables.contexts.size} contexts...`)
      const result = await uploadContexts(Array.from(tables.contexts))
      totalUploaded += result.uploaded
    }

    if (tables.notes.size > 0) {
      console.log(`   📤 Uploading ${tables.notes.size} notes...`)
      const result = await uploadItems('notes', Array.from(tables.notes))
      totalUploaded += result.uploaded
    }

    if (tables.tasks.size > 0) {
      console.log(`   📤 Uploading ${tables.tasks.size} tasks...`)
      const result = await uploadItems('tasks', Array.from(tables.tasks))
      totalUploaded += result.uploaded
    }

    if (tables.lists.size > 0) {
      console.log(`   📤 Uploading ${tables.lists.size} lists...`)
      const result = await uploadItems('lists', Array.from(tables.lists))
      totalUploaded += result.uploaded
    }

    if (tables.labels.size > 0) {
      console.log(`   📤 Uploading ${tables.labels.size} labels...`)
      const result = await uploadItems('labels', Array.from(tables.labels))
      totalUploaded += result.uploaded
    }

    // Clear only the changes we processed (new ones queued during sync are preserved)
    await dbOps.deleteChangesByIds(processedChangeIds)
    isSyncing.value = false
    return { success: true, uploaded: totalUploaded }
  }

  /**
   * Downloads all remote data from Supabase and reconciles with local state.
   * For each table: new remote items are inserted locally, items with a newer
   * remote `updated_at` overwrite local versions, and synced local items that
   * no longer exist remotely are deleted locally.
   */
  async function syncRemoteChanges() {
    console.log('⚡ Checking remote changes...')
    isSyncingFromRemote.value = true
    isSyncing.value = true

    if (!hasEncryptionKey()) {
      syncError.value = 'encryption_key_missing'
      console.error('Sync blocked: encryption key not available')
      isSyncingFromRemote.value = false
      isSyncing.value = false
      return { success: false, downloaded: 0, updated: 0 }
    }

    let totalDownloaded = 0
    let totalUpdated = 0

    // Sync each table
    console.log('   📥 Checking contexts...')
    const contextsResult = await downloadContexts()
    totalDownloaded += contextsResult.downloaded
    totalUpdated += contextsResult.updated

    console.log('   📥 Checking notes...')
    const notesResult = await downloadItems('notes')
    totalDownloaded += notesResult.downloaded
    totalUpdated += notesResult.updated

    console.log('   📥 Checking tasks...')
    const tasksResult = await downloadItems('tasks')
    totalDownloaded += tasksResult.downloaded
    totalUpdated += tasksResult.updated

    console.log('   📥 Checking lists...')
    const listsResult = await downloadItems('lists')
    totalDownloaded += listsResult.downloaded
    totalUpdated += listsResult.updated

    console.log('   📥 Checking labels...')
    const labelsResult = await downloadItems('labels')
    totalDownloaded += labelsResult.downloaded
    totalUpdated += labelsResult.updated

    console.log(`✅ Remote changes synced:`)
    console.log(`   New: ${totalDownloaded}`)
    console.log(`   Updated: ${totalUpdated}`)

    isSyncingFromRemote.value = false
    isSyncing.value = false
    return {
      success: true,
      downloaded: totalDownloaded,
      updated: totalUpdated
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
    console.log(`Transforming ${table}...`)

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
      console.log('🔐 Encrypting sensitive data...')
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

  async function uploadContexts(ids: string[]) {
    console.log('Uploading contexts...')

    const results = await Promise.all(ids.map(processContextUpload))

    const uploaded = results.filter((r) => r === 'uploaded').length
    const errors = results.filter((r) => r === 'error').length

    console.log(`✅ Contexts uploaded: ${uploaded}/${ids.length}`)
    return { uploaded, errors }
  }

  /**
   * Processes the upload of a single context.
   *
   * It first fetches the local context by its ID. If the context is not found,
   * it returns 'skipped'. If the context is deleted, it deletes the remote
   * context and returns 'uploaded'. If the context does not exist remotely, it creates
   * it and returns 'uploaded'. If the local context is newer than the remote
   * context, it updates the remote context and returns 'uploaded'. If the remote
   * context is newer or the same as the local context, it updates the local
   * context's syncedAt timestamp and returns 'skipped'.
   *
   * @param id The ID of the context to process.
   * @returns A promise that resolves to either 'uploaded', 'skipped', or 'error'.
   */
  async function processContextUpload(
    id: string
  ): Promise<'uploaded' | 'skipped' | 'error'> {
    const localContext = (await dbOps.getItemById('contexts', id)) as Context

    if (!localContext) {
      console.log(`Context not found: ${id}`)
      return 'skipped'
    }

    const { data: remoteContext, error: fetchError } = (await supabase
      .from('contexts')
      .select('*')
      .eq('slot', localContext.slot)
      .maybeSingle()) as { data: RemoteContext | null; error: Error | null }

    if (fetchError) {
      console.error(fetchError)
      return 'error'
    }

    if (localContext.deletedAt !== null) {
      console.log(
        `Context ${id} is soft-deleted, deletedAt:`,
        localContext.deletedAt
      )
      if (remoteContext) {
        console.log(`Deleting remote context slot ${localContext.slot}`)
        const { error } = await supabase
          .from('contexts')
          .delete()
          .eq('slot', localContext.slot)

        if (error) {
          console.error(error)
          return 'error'
        }
        return 'uploaded'
      }
      console.log(
        `No remote context found for slot ${localContext.slot}, skipping`
      )
      return 'skipped'
    }

    // Never-synced local context should not overwrite existing remote data
    // (e.g. auto-created default context on a new device)
    if (localContext.syncedAt === null && remoteContext) {
      console.log(
        `Context slot ${localContext.slot} never synced, remote exists. Skipping upload.`
      )
      return 'skipped'
    }

    if (!remoteContext) {
      const remoteData = await transformToSupabase('contexts', localContext)
      const { error } = await supabase
        .from('contexts')
        .insert(remoteData as never)

      if (error) {
        console.error(error)
        return 'error'
      }

      await dbOps.markSynced('contexts', id)
      return 'uploaded'
    }

    const remoteUpdatedAt = new Date(remoteContext.updated_at).getTime()

    if (localContext.updatedAt > remoteUpdatedAt) {
      const remoteData = await transformToSupabase('contexts', localContext)
      await supabase
        .from('contexts')
        .update(remoteData as never)
        .eq('slot', localContext.slot)
      await dbOps.markSynced('contexts', id)
      return 'uploaded'
    }

    await dbOps.markSynced('contexts', id)
    return 'skipped'
  }

  async function uploadItems(table: TableKey, ids: string[]) {
    console.log(`Uploading ${table}...`)

    const results = await Promise.all(
      ids.map((id) => processItemUpload(table, id))
    )

    console.log(`Results: ${results}`)

    const uploaded = results.filter((r) => r === 'uploaded').length
    const errors = results.filter((r) => r === 'error').length

    console.log(`✅ Items uploaded: ${uploaded}/${ids.length}`)
    return { uploaded, errors }
  }

  async function processItemUpload(
    table: TableKey,
    id: string
  ): Promise<'uploaded' | 'skipped' | 'error'> {
    console.log('Processing item upload...')
    const localItem = await dbOps.getItemById(table, id)

    if (!localItem) {
      console.log(`Item not found: ${id}`)
      return 'skipped'
    }

    const { data: remoteItem, error: fetchError } = (await supabase
      .from(table)
      .select('*')
      .eq('id', id)
      .maybeSingle()) as { data: RemoteContent | null; error: Error | null }

    if (fetchError) {
      console.error(fetchError)
      return 'error'
    }

    if (localItem.deletedAt !== null) {
      if (remoteItem) {
        await supabase.from(table).delete().eq('id', id)
        return 'uploaded'
      }
      console.log(`Local item deleted: ${id}, skipping`)
      return 'skipped'
    }

    if (!remoteItem) {
      const remoteData = await transformToSupabase(table, localItem)
      const { error } = await supabase.from(table).insert(remoteData as never)

      if (error) {
        console.error(error)
        return 'error'
      }

      await dbOps.markSynced(table, id)
      return 'uploaded'
    }

    const remoteUpdatedAt = new Date(remoteItem.updated_at).getTime()

    if (localItem.updatedAt > remoteUpdatedAt) {
      const remoteData = await transformToSupabase(table, localItem)
      await supabase
        .from(table)
        .update(remoteData as never)
        .eq('id', id)
      await dbOps.markSynced(table, id)
      return 'uploaded'
    }

    await dbOps.markSynced(table, id)
    return 'skipped'
  }

  async function downloadContexts() {
    let downloaded = 0
    let updated = 0
    let deleted = 0

    const { data: remoteContexts, error } = (await supabase
      .from('contexts')
      .select('*')) as { data: RemoteContext[]; error: Error | null }

    if (error) {
      console.error('Error fetching contexts:', error)
      return { downloaded: 0, updated: 0, deleted: 0 }
    }

    const remoteSlots = new Set(remoteContexts?.map((c) => c.slot) ?? [])

    // 1. Process remote contexts (create or update)
    for (const remoteContext of remoteContexts ?? []) {
      const localContext = (await dbOps.getContext(
        remoteContext.slot
      )) as Context
      const transformedContext = await transformFromSupabase(
        'contexts',
        remoteContext
      )

      if (!localContext) {
        await dbOps.addItemWithId('contexts', {
          ...transformedContext,
          id: crypto.randomUUID(),
          deletedAt: null,
          syncedAt: Date.now()
        } as Context)
        downloaded++
        console.log(`   ✅ New context in slot ${remoteContext.slot}`)
      } else if (
        new Date(remoteContext.updated_at).getTime() > localContext.updatedAt ||
        localContext.syncedAt === null
      ) {
        await dbOps.syncUpdate('contexts', {
          ...transformedContext,
          id: localContext.id,
          syncedAt: Date.now()
        })
        updated++
        console.log(`   🔄 Context updated in slot ${remoteContext.slot}`)
      }
    }

    // 2. Delete synced local contexts that don't exist in remote
    const localContexts = await db.contexts
      .filter((c) => !c.deletedAt && c.syncedAt !== null)
      .toArray()

    for (const localContext of localContexts) {
      if (!remoteSlots.has(localContext.slot)) {
        await dbOps.deleteItem('contexts', localContext.id)
        deleted++
        console.log(
          `   🗑️ Context deleted (doesn't exist in remote): slot ${localContext.slot}`
        )
      }
    }

    return { downloaded, updated, deleted }
  }

  async function downloadItems(table: TableKey) {
    let downloaded = 0
    let updated = 0
    let deleted = 0

    const { data: remoteItems, error } = (await supabase
      .from(table)
      .select('*')) as {
      data: RemoteContent[]
      error: Error | null
    }

    if (error) {
      console.error(`Error fetching ${table}:`, error)
      return { downloaded: 0, updated: 0 }
    }

    const remoteIds = new Set(remoteItems?.map((item) => item.id) ?? [])

    // 1. Process remote items (create or update)
    for (const remoteItem of remoteItems ?? []) {
      const localItem = (await dbOps.getItemById(
        table,
        remoteItem.id
      )) as SyncableContent
      const transformedItem = await transformFromSupabase(table, remoteItem)

      // contextId is a local-only stable UUID — it never travels over the wire.
      // Each device resolves its own contextId by looking up the local context
      // that owns the contextSlot received from the remote item.
      const itemSlot = (
        transformedItem as SyncableContent & { contextSlot?: number }
      ).contextSlot
      const localContextForItem =
        itemSlot !== undefined ? await dbOps.getContext(itemSlot) : null
      const resolvedContextId =
        (localContextForItem as Context | null)?.id ?? ''

      if (!localItem) {
        await dbOps.addItemWithId(table, {
          ...transformedItem,
          contextId: resolvedContextId,
          deletedAt: null,
          syncedAt: Date.now()
        })
        downloaded++
      } else if (
        new Date(remoteItem.updated_at).getTime() > localItem.updatedAt
      ) {
        await dbOps.syncUpdate(table, {
          ...transformedItem,
          id: remoteItem.id,
          contextId: resolvedContextId,
          syncedAt: Date.now()
        })
        updated++
      }
    }

    // 2. Delete synced local items that don't exist in remote
    const localItems = await db[table]
      .filter((item) => !item.deletedAt && item.syncedAt !== null)
      .toArray()

    for (const localItem of localItems) {
      if (!remoteIds.has(localItem.id)) {
        await dbOps.deleteItem(table, localItem.id)
        deleted++
        console.log(`   🗑️ Deleted (doesn't exist in remote): ${localItem.id}`)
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
        console.log(`Item ${itemId} already in queue, updating timestamp...`)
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
  /*   async function queueChange(table: TableKey, itemId: string) {
    const existing = await dbOps.getChange(table, itemId)
    if (existing) {
      console.log(`Item ${itemId} ya en cola, actualizando timestamp...`)
      await dbOps.updateChange(existing.id!)
    } else {
      await dbOps.addChange({
        id: crypto.randomUUID(),
        table,
        itemId,
        timestamp: Date.now()
      })
    }
  } */

  /**
   * Queues all existing local items for upload.
   * Called before the first fullSync after login to ensure pre-existing
   * local content gets uploaded before the remote download can delete it.
   */
  async function queueAllLocalItems() {
    const tables: TableKey[] = ['contexts', 'notes', 'tasks', 'lists', 'labels']
    for (const table of tables) {
      const items = await db[table].filter((item) => !item.deletedAt).toArray()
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

  const debouncedSync = useDebounceFn(() => {
    console.log('⚡ Syncing now...')
    syncLocalChanges()
  }, DEBOUNCE_INTERVAL)

  // ==================== Sync Hooks Setup ====================

  /**
   * Subscribes to Dexie CRUD hooks so every local create/update/delete
   * is automatically queued for upload and triggers a debounced sync.
   * Ignores changes that originate from a remote download to avoid loops.
   */
  function setupSyncHooks() {
    console.log('Setting up sync hooks...')

    dbOps.subscribeToChanges(
      (table, primKey) => {
        if (isSyncingFromRemote.value) return
        console.log(`${table} created: ${primKey}`)
        queueChange(table, primKey)
        debouncedSync()
      },
      (table, primKey) => {
        if (isSyncingFromRemote.value) return
        console.log(`${table} updated: ${primKey}`)
        queueChange(table, primKey)
        debouncedSync()
      },
      (table, primKey) => {
        if (isSyncingFromRemote.value) return
        console.log(`${table} deleted: ${primKey}`)
        queueChange(table, primKey)
        debouncedSync()
      }
    )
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
      .subscribe((status) => {
        console.log('📡 Realtime status:', status)
      })
  }

  function unsubscribeFromRemoteChanges() {
    if (realtimeChannel) {
      supabase.removeChannel(realtimeChannel)
      realtimeChannel = null
    }
  }

  const debouncedRemoteSync = useDebounceFn(async () => {
    console.log('📡 Processing remote changes...')
    await syncRemoteChanges()
  }, CHECK_REMOTE_INTERVAL)

  function handleRemoteChange(payload: RemoteChangePayload) {
    console.log('📡 Remote change:', payload.table, payload.eventType)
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
      console.log('👤 User detected, waiting for encryption key...')

      const keyReady = await waitForEncryptionKey(5000)
      if (!keyReady) {
        syncError.value = 'encryption_key_missing'
        console.error('Sync blocked: encryption key not ready after login')
        return
      }

      console.log('👤 Encryption key ready, starting sync...')
      await queueAllLocalItems()
      await performFullSync()
      setupSyncHooks()
      subscribeToRemoteChanges()
    }

    if (newUser && oldUser) {
      console.log('👤 User detected, resuming sync...')
      setupSyncHooks()
      subscribeToRemoteChanges()
    }

    if (!newUser && oldUser) {
      console.log('🚫 No user, pausing sync')
      cleanupSyncHooks()
      unsubscribeFromRemoteChanges()
    }
  })

  return {
    isSyncing,
    syncError
  }
}
