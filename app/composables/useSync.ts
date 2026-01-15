import { useDebounceFn } from '@vueuse/core'
import type { SyncableEntity, TableKey } from '../../types/database'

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
  const db = useDatabase()

  // State
  const isSyncing = ref(false)
  const lastSyncTime = ref<number | null>(null)
  const syncError = ref<string | null>(null)

  // ====================== Helper Methods =======================

  function needsSync(item: SyncableEntity): boolean {
    return item.syncedAt === null || item.updatedAt > item.syncedAt
  }

  /**
   * Gets pending sync items from a specific table.
   *
   * @param table - The table to query
   * @returns Promise resolving to array of pending items
   */
  async function getPendingItems(table: TableKey): Promise<SyncableEntity[]> {
    const items = await db.get(table)
    const pending = items.filter(needsSync)
    return pending
  }

  // ====================== Sync Methods =======================

  async function syncContexts() {
    if (!user.value) {
      console.log('🚫 No hay usuario, sync cancelado')
      return
    }

    console.log('🔄 Iniciando sincronización de contextos...')
    isSyncing.value = true
    syncError.value = null

    // TODO: Implementar lógica real
    console.log('  📥 Obteniendo contextos locales...')
    console.log('  ☁️  Obteniendo contextos remotos...')
    console.log('  🔍 Comparando contextos...')
    console.log('  📤 Subiendo cambios...')
    console.log('  📥 Descargando cambios...')

    console.log('✅ Sincronización completada')
    lastSyncTime.value = Date.now()
    isSyncing.value = false
  }

  async function performFullSync() {
    await syncContexts()
  }

  // ==================== Automatic Sync Setup ====================

  function triggerSync() {
    if (!user.value) {
      console.log('🚫 No user, synchronization turned off')
      return
    }

    console.log('🔔 Changes detected, activating debounce')
  }

  async function syncNow() {
    console.log('⚡ Syncing now...')
    await performFullSync()
  }

  const debouncedSync = useDebounceFn(() => {
    console.log('Syncing...')
  }, 1000)

  function setupSyncHooks() {
    db.contexts.hook('creating', () => {
      debouncedSync()
    })
    db.contexts.hook('updating', () => {
      debouncedSync()
    })
    db.contexts.hook('deleting', () => {
      debouncedSync()
    })
    db.notes.hook('creating', () => {
      debouncedSync()
    })
    db.notes.hook('updating', () => {
      debouncedSync()
    })
    db.notes.hook('deleting', () => {
      debouncedSync()
    })
    db.tasks.hook('creating', () => {
      debouncedSync()
    })
    db.tasks.hook('updating', () => {
      debouncedSync()
    })
    db.tasks.hook('deleting', () => {
      debouncedSync()
    })

    db.lists.hook('creating', () => {
      debouncedSync()
    })
    db.lists.hook('updating', () => {
      debouncedSync()
    })
    db.lists.hook('deleting', () => {
      debouncedSync()
    })

    db.labels.hook('creating', () => {
      debouncedSync()
    })
    db.labels.hook('updating', () => {
      debouncedSync()
    })
    db.labels.hook('deleting', () => {
      debouncedSync()
    })
  }

  function cleanupSyncHooks() {
    db.contexts.hook('creating').unsuscribe()
    db.contexts.hook('updating').unsuscribe()
    db.contexts.hook('deleting').unsuscribe()
    db.notes.hook('creating').unsuscribe()
    db.notes.hook('updating').unsuscribe()
    db.notes.hook('deleting').unsuscribe()
    db.tasks.hook('creating').unsuscribe()
    db.tasks.hook('updating').unsuscribe()
    db.tasks.hook('deleting').unsuscribe()
    db.lists.hook('creating').unsuscribe()
    db.lists.hook('updating').unsuscribe()
    db.lists.hook('deleting').unsuscribe()
    db.labels.hook('creating').unsuscribe()
    db.labels.hook('updating').unsuscribe()
    db.labels.hook('deleting').unsuscribe()
  }

  // Watch for user authentication changes
  watch(
    user,
    async (newUser) => {
      if (newUser) {
        console.log('👤 User detected, starting sync...')
        await performFullSync()
      } else {
        console.log('🚫 No user, pausing sync')
        unregisterSyncCallback()
      }
    },
    { immediate: true }
  )

  return {
    isSyncing,
    lastSyncTime,
    syncError,
    triggerSync,
    syncNow
  }
}
