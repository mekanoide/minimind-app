import { useDebounceFn } from '@vueuse/core'
import type { SyncableEntity, TableKey } from '../../types/database'
import { db } from '../services/db'
import type { Note } from '../../types/content'

/**
 * Sync interval in milliseconds (30 seconds)
 */
const SYNC_INTERVAL = 30000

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
  const isSyncing = ref(false)
  const syncError = ref(null)
  const lastSyncTime = ref(0)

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

    lastSyncTime.value = Date.now()
    isSyncing.value = false

    return {
      success: true,
      uploaded: uploadResult.uploaded || 0,
      downloaded: downloadResult.downloaded || 0,
      updated: downloadResult.updated || 0
    }
    console.error('Error in sync:', error)
    syncError.value = error.message
    isSyncing.value = false

    return { success: false, error: error.message }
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

    let uploaded = 0
    let errors = 0

    for (const id of ids) {
      const localContext = await dbOps.getItemById('contexts', id)

      if (!localContext) {
        console.log(`Context not found: ${id}`)
        continue
      }

      // Buscar en remoto por SLOT, no por ID
      const { data: remoteContext, error: fetchError } = await supabase
        .from('contexts')
        .select('*')
        .eq('slot', localContext.slot)
        .maybeSingle()

      if (fetchError) {
        console.error(fetchError)
        errors++
        continue
      }

      // Soft delete local → DELETE remoto (si existe)
      if (localContext.deletedAt !== null) {
        if (remoteContext) {
          await supabase.from('contexts').delete().eq('slot', localContext.slot)
          uploaded++
        }
        continue
      }

      const remoteData = transformToSupabase('contexts', localContext)

      if (!remoteContext) {
        // No existe en remoto → INSERT
        const { error: insertError } = await supabase
          .from('contexts')
          .insert(remoteData)

        if (insertError) {
          console.error(insertError)
          errors++
        } else {
          uploaded++
        }

        await dbOps.updateItem('contexts', { id, syncedAt: Date.now() })
      } else {
        // Existe en remoto → comparar timestamps (LWW)
        const remoteUpdatedAt = new Date(remoteContext.updated_at).getTime()

        if (localContext.updatedAt > remoteUpdatedAt) {
          // Local más nuevo → UPDATE remoto
          await supabase
            .from('contexts')
            .update(remoteData)
            .eq('slot', localContext.slot)

          uploaded++
        }
        // Si remoto es más nuevo → no hacer nada, downloadContexts() lo traerá

        await dbOps.updateItem('contexts', { id, syncedAt: Date.now() })
      }
    }

    console.log(`✅ Contexts uploaded: ${uploaded}/${ids.length}`)
    return { uploaded, errors }
  }

  async function uploadItems(table: TableKey, ids: string[]) {
    console.log(`Uploading ${table}...`)

    let uploaded = 0
    let errors = 0

    for (const id of ids) {
      const localItem = (await dbOps.getItemById(table, id)) as Note

      if (!localItem) {
        console.log(`item not found: ${id}`)
        continue
      }

      const { data: remoteItem, error: fetchError } = await supabase
        .from(table)
        .select('*')
        .eq('id', id)
        .maybeSingle()

      if (fetchError) {
        console.error(fetchError)
      }

      // 3a. If note is deleted in local → DELETE
      if (localItem.deletedAt !== null) {
        if (remoteItem) {
          const { error: deleteError } = await supabase
            .from(table)
            .delete()
            .eq('id', id)

          uploaded++
        } else {
          // No existe en remoto, nada que hacer
          console.log(`Item already deleted remotely`)
        }
      }

      // 3b. Preparar datos para Supabase
      const remoteData = transformToSupabase(table, localItem)

      // 3c. Si NO existe en remoto → INSERT
      if (!remoteItem) {
        const { error: insertError } = await supabase
          .from(table)
          .upsert(remoteData)

        if (insertError) {
          console.error(insertError)
          errors++
        } else {
          console.log(`Item inserted: ${localItem.id}`)
          uploaded++
        }

        // Actualizar syncedAt local
        await dbOps.updateItem(table, {
          id: localItem.id,
          syncedAt: Date.now()
        })
      }

      // 3d. Si existe en remoto → Comparar timestamps y UPDATE si es más nuevo
      else {
        const remoteUpdatedAt = new Date(remoteItem.updated_at).getTime()

        // Local es más nuevo → actualizar remoto
        if (localItem.updatedAt > remoteUpdatedAt) {
          const { error: updateError } = await supabase
            .from(table)
            .update(remoteData)
            .eq('id', id)

          uploaded++

          // Actualizar syncedAt local
          await dbOps.updateItem(table, {
            id: localItem.id,
            syncedAt: Date.now()
          })
        }

        // Remoto es más nuevo o igual → no hacer nada
        else {
          // Actualizar syncedAt local aunque no subamos (ya está sincronizado)
          await dbOps.updateItem(table, {
            id: localItem.id,
            syncedAt: Date.now()
          })
        }
      }
    }

    console.log(`✅ Items uploaded: ${uploaded}/${ids.length}`)

    return { uploaded, errors }
  }

  async function downloadContexts() {
    let downloaded = 0
    let updated = 0

    const { data: remoteContexts, error } = await supabase
      .from('contexts')
      .select('*')

    if (error) {
      console.error('Error fetching contexts:', error)
      return { downloaded: 0, updated: 0 }
    }

    if (!remoteContexts?.length) {
      console.log('   No hay contextos remotos')
      return { downloaded: 0, updated: 0 }
    }

    for (const remoteContext of remoteContexts) {
      const localContext = await db.contexts
        .where('slot')
        .equals(remoteContext.slot)
        .first()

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
    console.log(`Downloading ${table}...`)

    let downloaded = 0
    let updated = 0

    // 1. Obtener el último sync time para esta tabla
    //    (podrías usar el max de syncedAt de los items locales, o un registro global)

    // 2. Fetch items remotos modificados después de lastSyncTime
    let query = supabase.from(table).select('*')

    if (lastSyncTime.value > 0) {
      query = query.gt('updated_at', new Date(lastSyncTime.value).toISOString())
    }

    const { data: remoteItems, error } = await query

    if (error) {
      console.error(`Error fetching ${table}:`, error)
      return { downloaded: 0, updated: 0 }
    }

    if (!remoteItems || remoteItems.length === 0) {
      console.log(`   No hay cambios remotos en ${table}`)
      return { downloaded: 0, updated: 0 }
    }

    console.log(`   Encontrados ${remoteItems.length} items remotos`)

    // 3. Procesar cada item remoto
    for (const remoteItem of remoteItems) {
      const localItem = await dbOps.getItemById(table, remoteItem.id)
      const transformedItem = transformFromSupabase(table, remoteItem)

      // 3a. No existe localmente → INSERT
      if (!localItem) {
        await db[table].add({
          ...transformedItem,
          syncedAt: Date.now()
        })
        downloaded++
        console.log(`   ✅ Nuevo: ${remoteItem.id}`)
        continue
      }

      // 3b. Existe localmente → comparar timestamps
      const remoteUpdatedAt = new Date(remoteItem.updated_at).getTime()

      // Remoto es más nuevo → actualizar local
      if (remoteUpdatedAt > localItem.updatedAt) {
        await db[table].update(remoteItem.id, {
          ...transformedItem,
          syncedAt: Date.now()
        })
        updated++
        console.log(`   🔄 Actualizado: ${remoteItem.id}`)
      }
      // Local es más nuevo o igual → no hacer nada (ya se subirá en el próximo sync)
    }

    return { downloaded, updated }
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
  }, SYNC_INTERVAL)

  // ==================== Sync Hooks Setup ====================

  function handleCreate(table: TableKey, primKey: string) {
    console.log(`${table} created: ${primKey}`)
    queueChange(table, primKey)
    debouncedSync()
  }

  function handleUpdate(table: TableKey, primKey: string) {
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

  // Watch for user authentication changes
  watch(user, async (newUser, oldUser) => {
    if (newUser && !oldUser) {
      console.log('👤 User detected, starting sync...')
      await performFullSync()
      setupSyncHooks()
    }

    if (newUser && oldUser) {
      console.log('👤 User detected, resuming sync...')
      setupSyncHooks()
    }

    if (!newUser && oldUser) {
      console.log('🚫 No user, pausing sync')
      cleanupSyncHooks()
    }
  })

  return {
    isSyncing
  }
}
