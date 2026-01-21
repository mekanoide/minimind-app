import { useDebounceFn } from '@vueuse/core'
import type { SyncableEntity, TableKey } from '../../types/database'
import type { RemoteContext, RemoteEntity } from '../../types/supabase'
import { db } from '../services/db'
import type { Context } from '../../types/content'

/**
 * Sync intervals in milliseconds
 */
const DEBOUNCE_INTERVAL = 30000
const CHECK_REMOTE_INTERVAL = 60000

/**
 * Composable for syncing local IndexedDB data with Supabase.
 * Handles automatic background synchronization when user is authenticated.
 *
 * @returns Sync state and control methods
 */
export function useSync() {
  const user = useSupabaseUser()
  const supabase = useSupabaseClient()
  const dbOps = useDatabase()

  // State
  const isSyncing = ref<boolean>(false)
  const syncError = ref<string | null>(null)
  const isSyncFromRemote = ref<boolean>(false)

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
    isSyncing.value = true
    syncError.value = null

    // 1. Upload local changes
    const uploadResult = await syncLocalChanges()

    // 2. Luego descargar cambios remotos
    const downloadResult = await syncRemoteChanges()

    console.log(`\nFull sync result:`)
    console.log(`   Uploaded: ${uploadResult.uploaded || 0}`)
    console.log(`   Downloaded: ${downloadResult.downloaded || 0}`)
    console.log(`   Updated: ${downloadResult.updated || 0}`)
    isSyncing.value = false

    return {
      success: true,
      uploaded: uploadResult.uploaded || 0,
      downloaded: downloadResult.downloaded || 0,
      updated: downloadResult.updated || 0
    }
  }

  async function syncLocalChanges() {
    console.log('⚡ Syncing now...')
    const pendingChanges = await db.changes.toArray()

    if (pendingChanges.length === 0) {
      console.log(`✅ There's no pending changes`)
      isSyncing.value = false
      return { success: true, synced: 0 }
    }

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
      console.log(`   📤 Subiendo ${tables.notes.size} notas...`)
      const result = await uploadItems('notes', Array.from(tables.notes))
      totalUploaded += result.uploaded
    }

    if (tables.tasks.size > 0) {
      console.log(`   📤 Subiendo ${tables.tasks.size} tareas...`)
      const result = await uploadItems('tasks', Array.from(tables.tasks))
      totalUploaded += result.uploaded
    }

    if (tables.lists.size > 0) {
      console.log(`   📤 Subiendo ${tables.lists.size} listas...`)
      const result = await uploadItems('lists', Array.from(tables.lists))
      totalUploaded += result.uploaded
    }

    if (tables.labels.size > 0) {
      console.log(`   📤 Subiendo ${tables.labels.size} etiquetas...`)
      const result = await uploadItems('labels', Array.from(tables.labels))
      totalUploaded += result.uploaded
    }

    // Clear sync queue after successful sync
    await db.changes.clear()

    return { success: true, uploaded: totalUploaded }
  }

  async function syncRemoteChanges() {
    console.log('⚡ Checking remote changes...')
    isSyncFromRemote.value = true
    let totalDownloaded = 0
    let totalUpdated = 0

    // Sincronizar cada tabla
    console.log('   📥 Verificando contextos...')
    const contextsResult = await downloadContexts()
    totalDownloaded += contextsResult.downloaded
    totalUpdated += contextsResult.updated

    console.log('   📥 Verificando notas...')
    const notesResult = await downloadItems('notes')
    totalDownloaded += notesResult.downloaded
    totalUpdated += notesResult.updated

    console.log('   📥 Verificando tareas...')
    const tasksResult = await downloadItems('tasks')
    totalDownloaded += tasksResult.downloaded
    totalUpdated += tasksResult.updated

    console.log('   📥 Verificando listas...')
    const listsResult = await downloadItems('lists')
    totalDownloaded += listsResult.downloaded
    totalUpdated += listsResult.updated

    console.log('   📥 Verificando etiquetas...')
    const labelsResult = await downloadItems('labels')
    totalDownloaded += labelsResult.downloaded
    totalUpdated += labelsResult.updated

    console.log(`✅ Cambios remotos sincronizados:`)
    console.log(`   Nuevos: ${totalDownloaded}`)
    console.log(`   Actualizados: ${totalUpdated}`)

    isSyncFromRemote.value = false
    return {
      success: true,
      downloaded: totalDownloaded,
      updated: totalUpdated
    }
  }

  // ==================== Helpers ====================

  const fieldMapping = {
    contexts: {
      id: 'id',
      slot: 'slot',
      name: 'name',
      color: 'color',
      createdAt: 'created_at',
      updatedAt: 'updated_at'
    },
    notes: {
      id: 'id',
      contextSlot: 'context_slot',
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
      title: 'title',
      description: 'description',
      completed: 'completed',
      deadline: 'deadline',
      createdAt: 'created_at',
      updatedAt: 'updated_at'
    },
    lists: {
      id: 'id',
      contextSlot: 'context_slot',
      title: 'title',
      items: 'items',
      createdAt: 'created_at',
      updatedAt: 'updated_at'
    },
    labels: {
      id: 'id',
      contextSlot: 'context_slot',
      name: 'name',
      color: 'color',
      createdAt: 'created_at',
      updatedAt: 'updated_at'
    }
  }

  function transformToSupabase(table: TableKey, localItem: SyncableEntity) {
    const mapping = fieldMapping[table]
    const remoteItem: Record<string, unknown> = {}
    for (const [localField, remoteField] of Object.entries(mapping)) {
      const value = (localItem as SyncableEntity)[localField]

      if (isDateField(localField) && value !== null) {
        remoteItem[remoteField] = new Date(Number(value)).toISOString()
      } else {
        remoteItem[remoteField] = value
      }
    }

    return remoteItem
  }

  function transformFromSupabase(
    table: TableKey,
    remoteItem: Record<string, unknown>
  ): SyncableEntity {
    const mapping = fieldMapping[table]
    const localItem: Record<string, unknown> = {}

    for (const [localField, remoteField] of Object.entries(mapping)) {
      const value = remoteItem[remoteField]

      if (isDateField(localField) && value !== null) {
        // Convertir ISO string a timestamp
        localItem[localField] = new Date(value as string).getTime()
      } else {
        localItem[localField] = value
      }
    }

    return localItem as SyncableEntity
  }

  function isDateField(field: string): boolean {
    return field.endsWith('At') || field === 'deadline'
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
      if (remoteContext) {
        await supabase.from('contexts').delete().eq('slot', localContext.slot)
        return 'uploaded'
      }
      return 'skipped'
    }

    if (!remoteContext) {
      const remoteData = transformToSupabase('contexts', localContext)
      const { error } = await supabase
        .from('contexts')
        .insert(remoteData as never)

      if (error) {
        console.error(error)
        return 'error'
      }

      await dbOps.updateItem('contexts', { id, syncedAt: Date.now() })
      return 'uploaded'
    }

    const remoteUpdatedAt = new Date(remoteContext.updated_at).getTime()

    if (localContext.updatedAt > remoteUpdatedAt) {
      const remoteData = transformToSupabase('contexts', localContext)
      await supabase
        .from('contexts')
        .update(remoteData as never)
        .eq('slot', localContext.slot)
      await dbOps.updateItem('contexts', { id, syncedAt: Date.now() })
      return 'uploaded'
    }

    await dbOps.updateItem('contexts', { id, syncedAt: Date.now() })
    return 'skipped'
  }

  async function uploadItems(table: TableKey, ids: string[]) {
    console.log(`Uploading ${table}...`)

    const results = await Promise.all(
      ids.map((id) => processItemUpload(table, id))
    )

    const uploaded = results.filter((r) => r === 'uploaded').length
    const errors = results.filter((r) => r === 'error').length

    console.log(`✅ Items uploaded: ${uploaded}/${ids.length}`)
    return { uploaded, errors }
  }

  async function processItemUpload(
    table: TableKey,
    id: string
  ): Promise<'uploaded' | 'skipped' | 'error'> {
    const localItem = await dbOps.getItemById(table, id)

    if (!localItem) {
      console.log(`Item not found: ${id}`)
      return 'skipped'
    }

    const { data: remoteItem, error: fetchError } = (await supabase
      .from(table)
      .select('*')
      .eq('id', id)
      .maybeSingle()) as { data: RemoteEntity | null; error: Error | null }

    if (fetchError) {
      console.error(fetchError)
      return 'error'
    }

    if (localItem.deletedAt !== null) {
      if (remoteItem) {
        await supabase.from(table).delete().eq('id', id)
        return 'uploaded'
      }
      return 'skipped'
    }

    if (!remoteItem) {
      const remoteData = transformToSupabase(table, localItem)
      const { error } = await supabase.from(table).insert(remoteData as never)

      if (error) {
        console.error(error)
        return 'error'
      }

      await dbOps.updateItem(table, { id, syncedAt: Date.now() })
      return 'uploaded'
    }

    const remoteUpdatedAt = new Date(remoteItem.updated_at).getTime()

    if (localItem.updatedAt > remoteUpdatedAt) {
      const remoteData = transformToSupabase(table, localItem)
      await supabase
        .from(table)
        .update(remoteData as never)
        .eq('id', id)
      await dbOps.updateItem(table, { id, syncedAt: Date.now() })
      return 'uploaded'
    }

    await dbOps.updateItem(table, { id, syncedAt: Date.now() })
    return 'skipped'
  }

  async function downloadContexts() {
    let downloaded = 0
    let updated = 0

    const { data: remoteContexts, error } = (await supabase
      .from('contexts')
      .select('*')) as { data: RemoteContext[]; error: Error | null }

    if (error) {
      console.error('Error fetching contexts:', error)
      return { downloaded: 0, updated: 0 }
    }

    if (!remoteContexts?.length) {
      console.log('   No hay contextos remotos')
      return { downloaded: 0, updated: 0 }
    }

    for (const remoteContext of remoteContexts) {
      const localContext = (await dbOps.getContext(
        remoteContext.slot
      )) as Context

      const transformedContext = transformFromSupabase(
        'contexts',
        remoteContext
      )

      if (!localContext) {
        await db.contexts.add({
          ...transformedContext,
          deletedAt: null,
          syncedAt: Date.now()
        })
        downloaded++
        console.log(`   ✅ Contexto nuevo en slot ${remoteContext.slot}`)
      } else if (
        new Date(remoteContext.updated_at).getTime() > localContext.updatedAt
      ) {
        await db.contexts.update(localContext.id, {
          name: transformedContext.name,
          color: transformedContext.color,
          updatedAt: transformedContext.updatedAt,
          syncedAt: Date.now()
        })
        updated++
        console.log(`   🔄 Contexto actualizado en slot ${remoteContext.slot}`)
      }
    }

    return { downloaded, updated }
  }

  async function downloadItems(table: TableKey) {
    let downloaded = 0
    let updated = 0
    let deleted = 0

    const { data: remoteItems, error } = (await supabase
      .from(table)
      .select('*')) as {
      data: RemoteEntity[]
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
      )) as SyncableEntity
      const transformedItem = transformFromSupabase(table, remoteItem)

      if (!localItem) {
        await dbOps.addItem(table, {
          ...transformedItem,
          deletedAt: null,
          syncedAt: Date.now()
        })
        downloaded++
      } else if (
        new Date(remoteItem.updated_at).getTime() > localItem.updatedAt
      ) {
        await dbOps.updateItem(table, {
          ...transformedItem,
          id: remoteItem.id,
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
        console.log(`   🗑️ Borrado (no existe en remoto): ${localItem.id}`)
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
      const existing = await db.changes.get({ table: table, itemId: itemId })

      if (existing) {
        // If it's already in the queue, update the timestamp
        console.log(`Item ${itemId} already in queue, updating timestamp...`)
        await db.changes.update(existing.id!, {
          timestamp: Date.now()
        })
      } else {
        // Añadir nuevo a la cola
        await db.changes.add({
          id: crypto.randomUUID(),
          table,
          itemId,
          timestamp: Date.now()
        })
      }
    })
  }

  const debouncedSync = useDebounceFn(() => {
    console.log('⚡ Syncing now...')
    syncLocalChanges()
  }, DEBOUNCE_INTERVAL)

  // ==================== Sync Hooks Setup ====================

  function handleCreate(table: TableKey, primKey: string) {
    if (isSyncFromRemote.value) return
    console.log(`${table} created: ${primKey}`)
    queueChange(table, primKey)
    debouncedSync()
  }

  function handleUpdate(table: TableKey, primKey: string) {
    if (isSyncFromRemote.value) return
    console.log(`${table} updated: ${primKey}`)
    queueChange(table, primKey)
    debouncedSync()
  }

  function handleDelete(table: TableKey, primKey: string) {
    console.log(`${table} deleted: ${primKey}`)
    queueChange(table, primKey)
    debouncedSync()
  }

  function onContextCreate(primKey: string) {
    handleCreate('contexts', primKey)
  }

  function onContextUpdate(modifications: object, primKey: string) {
    handleUpdate('contexts', primKey)
  }

  function onContextDelete(primKey: string) {
    handleDelete('contexts', primKey)
  }

  function onNoteCreate(primKey: string) {
    handleCreate('notes', primKey)
  }

  function onNoteUpdate(modifications: object, primKey: string) {
    handleUpdate('notes', primKey)
  }

  function onNoteDelete(primKey: string) {
    handleDelete('notes', primKey)
  }

  function onTaskCreate(primKey: string) {
    handleCreate('tasks', primKey)
  }

  function onTaskUpdate(modifications: object, primKey: string) {
    handleUpdate('tasks', primKey)
  }

  function onTaskDelete(primKey: string) {
    handleDelete('tasks', primKey)
  }

  function onListCreate(primKey: string) {
    handleCreate('lists', primKey)
  }

  function onListUpdate(modifications: object, primKey: string) {
    handleUpdate('lists', primKey)
  }

  function onListDelete(primKey: string) {
    handleDelete('lists', primKey)
  }

  function onLabelCreate(primKey: string) {
    handleCreate('labels', primKey)
  }

  function onLabelUpdate(modifications: object, primKey: string) {
    handleUpdate('labels', primKey)
  }

  function onLabelDelete(primKey: string) {
    handleDelete('labels', primKey)
  }

  function setupSyncHooks() {
    console.log('Setting up sync hooks...')
    db.contexts.hook('creating', onContextCreate)
    db.contexts.hook('updating', onContextUpdate)
    db.contexts.hook('deleting', onContextDelete)

    db.notes.hook('creating', onNoteCreate)
    db.notes.hook('updating', onNoteUpdate)
    db.notes.hook('deleting', onNoteDelete)

    db.tasks.hook('creating', onTaskCreate)
    db.tasks.hook('updating', onTaskUpdate)
    db.tasks.hook('deleting', onTaskDelete)

    db.lists.hook('creating', onListCreate)
    db.lists.hook('updating', onListUpdate)
    db.lists.hook('deleting', onListDelete)

    db.labels.hook('creating', onLabelCreate)
    db.labels.hook('updating', onLabelUpdate)
    db.labels.hook('deleting', onLabelDelete)
  }

  function cleanupSyncHooks() {
    db.contexts.hook('creating').unsubscribe(onContextCreate)
    db.contexts.hook('updating').unsubscribe(onContextUpdate)
    db.contexts.hook('deleting').unsubscribe(onContextDelete)
    db.notes.hook('creating').unsubscribe(onNoteCreate)
    db.notes.hook('updating').unsubscribe(onNoteUpdate)
    db.notes.hook('deleting').unsubscribe(onNoteDelete)
    db.tasks.hook('creating').unsubscribe(onTaskCreate)
    db.tasks.hook('updating').unsubscribe(onTaskUpdate)
    db.tasks.hook('deleting').unsubscribe(onTaskDelete)
    db.lists.hook('creating').unsubscribe(onListCreate)
    db.lists.hook('updating').unsubscribe(onListUpdate)
    db.lists.hook('deleting').unsubscribe(onListDelete)
    db.labels.hook('creating').unsubscribe(onLabelCreate)
    db.labels.hook('updating').unsubscribe(onLabelUpdate)
    db.labels.hook('deleting').unsubscribe(onLabelDelete)
  }

  // ====== Realtime ======

  let realtimeChannel: ReturnType<typeof supabase.channel> | null = null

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
    if (!isSyncing.value) {
      console.log('📡 Processing remote changes...')
      await syncRemoteChanges()
    }
  }, CHECK_REMOTE_INTERVAL)

  function handleRemoteChange(payload: any) {
    console.log('📡 Remote change:', payload.table, payload.eventType)
    debouncedRemoteSync()
  }

  // =========== Sync setup ==========

  // Watch for user authentication changes
  watch(user, async (newUser, oldUser) => {
    if (newUser && !oldUser) {
      console.log('👤 User detected, starting sync...')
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
    isSyncing
  }
}
