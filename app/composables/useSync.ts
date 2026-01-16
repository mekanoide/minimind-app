import { useDebounceFn } from '@vueuse/core'
import type { SyncableEntity, TableKey } from '../../types/database'
import { db } from '../services/db'
import type { Note } from '../../types/content'

/**
 * Sync interval in milliseconds (30 seconds)
 */
const SYNC_INTERVAL = 5000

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

  async function performFullSync() {
    console.log('Performing full sync...')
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
      console.log(`   📤 Subiendo ${tables.contexts.size} contextos...`)
      const result = await uploadContexts(Array.from(tables.contexts))
      totalUploaded += result.uploaded
    }

    if (tables.notes.size > 0) {
      console.log(`   📤 Subiendo ${tables.notes.size} notas...`)
      const result = await uploadNotes(Array.from(tables.notes))
      totalUploaded += result.uploaded
    }

    if (tables.tasks.size > 0) {
      console.log(`   📤 Subiendo ${tables.tasks.size} tareas...`)
      const result = await uploadTasks(Array.from(tables.tasks))
      totalUploaded += result.uploaded
    }

    if (tables.lists.size > 0) {
      console.log(`   📤 Subiendo ${tables.lists.size} listas...`)
      const result = await uploadLists(Array.from(tables.lists))
      totalUploaded += result.uploaded
    }

    if (tables.labels.size > 0) {
      console.log(`   📤 Subiendo ${tables.labels.size} etiquetas...`)
      const result = await uploadLabels(Array.from(tables.labels))
      totalUploaded += result.uploaded
    }

    // Limpiar cola después de sync exitoso
    await db.changes.clear()

    console.log(`✅ Cambios locales sincronizados: ${totalUploaded} items`)

    return { success: true, uploaded: totalUploaded }
  }

  // ==================== Helpers ====================

  async function uploadContexts(ids: string[]) {
    // TODO: Implementar
    console.log(`TODO: Subir contextos ${ids.join(', ')}`)
    return { uploaded: 0 }
  }

  async function uploadNotes(ids: string[]) {
    console.log('Uploading notes...')

    let uploaded = 0

    for (const id of ids) {
      const localNote = (await dbOps.getItemById('notes', id)) as Note

      if (!localNote) {
        console.log(`note not found: ${id}`)
        continue
      }

      const { data: remoteNote, error: fetchError } = await supabase
        .from('notes')
        .select('*')
        .eq('id', id)
        .maybeSingle()

      // 3a. Si fue soft-deleted localmente
      if (localNote.deletedAt !== null) {
        if (remoteNote) {
          const { error: deleteError } = await supabase
            .from('notes')
            .delete()
            .eq('id', id)

          uploaded++
        } else {
          // No existe en remoto, nada que hacer
          console.log(`Note already deleted remotely`)
        }
      }

      // 3b. Preparar datos para Supabase
      const remoteData = {
        id: localNote.id,
        title: localNote.title,
        content: localNote.content,
        context_slot: localNote.contextSlot,
        created_at: new Date(localNote.createdAt).toISOString(),
        updated_at: new Date(localNote.updatedAt).toISOString()
      }

      // 3c. Si NO existe en remoto → INSERT
      if (!remoteNote) {
        const { error: insertError } = await supabase
          .from('notes')
          .upsert(remoteData)

        uploaded++

        // Actualizar syncedAt local
        await dbOps.updateItem('notes', {
          id: localNote.id,
          syncedAt: Date.now()
        })
      }

      // 3d. Si existe en remoto → Comparar timestamps y UPDATE si es más nuevo
      else {
        const remoteUpdatedAt = new Date(remoteNote.updated_at).getTime()

        // Local es más nuevo → actualizar remoto
        if (localNote.updatedAt > remoteUpdatedAt) {
          const { error: updateError } = await supabase
            .from('notes')
            .update(remoteData)
            .eq('id', id)

          uploaded++

          // Actualizar syncedAt local
          await dbOps.updateItem('notes', {
            id: localNote.id,
            syncedAt: Date.now()
          })
        }

        // Remoto es más nuevo o igual → no hacer nada
        else {
          // Actualizar syncedAt local aunque no subamos (ya está sincronizado)
          await dbOps.updateItem('notes', {
            id: localNote.id,
            syncedAt: Date.now()
          })
        }
      }
    }

    console.log(`✅ Notes uploaded: ${uploaded}/${ids.length}`)

    return { uploaded }
  }

  async function uploadTasks(ids: string[]) {
    console.log(`TODO: Subir tareas ${ids.join(', ')}`)
    return { uploaded: 0 }
  }

  async function uploadLists(ids: string[]) {
    console.log(`TODO: Subir listas ${ids.join(', ')}`)
    return { uploaded: 0 }
  }

  async function uploadLabels(ids: string[]) {
    console.log(`TODO: Subir etiquetas ${ids.join(', ')}`)
    return { uploaded: 0 }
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
