// composables/useSync.ts
import { useDebounceFn, useIntervalFn } from '@vueuse/core'
import type { SyncableEntity, TableKey } from '../../types/database'
import type {
  Content,
  Context,
  Entity,
  List,
  ListItem,
  Note,
  Task
} from '../../types/content'
import type {
  RemoteContent,
  RemoteContext,
  RemoteEntity,
  RemoteList,
  RemoteNote,
  RemoteTask
} from '../../types/supabase'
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
export const useSync = () => {
  const user = useSupabaseUser()
  const client = useSupabaseClient()
  const db = useDatabase()

  // State
  const isSyncing = ref(false)
  const lastSyncTime = ref<number | null>(null)
  const syncError = ref<string | null>(null)
  const syncStats = ref({
    contextsPending: 0,
    notesPending: 0,
    tasksPending: 0,
    listsPending: 0,
    totalPending: 0
  })

  // ==================== Helper Functions ====================

  /**
   * Checks if an item needs synchronization.
   * Items with syncedAt === null or updatedAt > syncedAt need sync.
   *
   * @param item - The item to check
   * @returns True if item needs sync, false otherwise
   */
  function localItemNeedsSync(item: SyncableEntity): boolean {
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
    const pending = items.filter(localItemNeedsSync)
    return pending
  }

  /**
   * Fetches remote data from Supabase for a specific table.
   *
   * @param supabaseTable - The Supabase table name
   * @returns Promise resolving to remote data array
   */
  async function fetchRemoteData(supabaseTable: string) {
    const { data, error } = await client.from(supabaseTable).select('*')

    if (error) throw error
    return data || []
  }

  /**
   * Compares local and remote timestamps.
   *
   * @param localTimestamp - Local updatedAt timestamp
   * @param remoteTimestamp - Remote updated_at ISO string
   * @returns Comparison result: 'local-newer' | 'remote-newer' | 'equal'
   */
  function compareIfRemoteNewer(
    localTimestamp: number,
    remoteTimestamp: string
  ): boolean {
    const remoteTime = new Date(remoteTimestamp).getTime()

    return localTimestamp > remoteTime
  }

  /**
   * Checks if a local item exists.
   *
   * @param tableName - The table to check
   * @param id - The item ID
   * @returns Promise resolving to the item or null
   */
  async function getLocalItem(
    tableName: TableKey,
    id: string
  ): Promise<SyncableEntity | null> {
    const item = await db.getItemById(tableName, id)

    if (!item || item.deletedAt !== null) return null
    return item
  }

  /**
   * Marks an item as synced by updating its syncedAt timestamp.
   *
   * @param tableName - The table containing the item
   * @param id - The item ID
   * @param syncedAt - The sync timestamp
   */
  async function markAsSynced(
    tableName: TableKey,
    id: string,
    syncedAt: number
  ): Promise<void> {
    await db.updateItem(tableName, { id, syncedAt })
  }

  /**
   * Bulk updates multiple items with syncedAt timestamp.
   *
   * @param tableName - The table containing the items
   * @param ids - Array of item IDs to update
   * @param syncedAt - The sync timestamp
   */
  async function markMultipleAsSynced(
    tableName: TableKey,
    ids: string[],
    syncedAt: number
  ): Promise<void> {
    for (const id of ids) {
      await db.updateItem(tableName, { id, syncedAt })
    }
  }

  /**
   * Saves remote items to local IndexedDB.
   *
   * @param tableName - The table to save to
   * @param items - Array of items to save
   * @param syncedAt - The sync timestamp to mark items with
   */
  async function saveToLocal(
    tableName: TableKey,
    items: SyncableEntity[],
    syncedAt: number
  ): Promise<void> {
    if (items.length === 0) return

    const itemsWithSyncedAt = items.map((item) => ({ ...item, syncedAt }))
    await db.updateInBulk(tableName, itemsWithSyncedAt)
  }

  // ==================== Transformation Functions ====================

  /**
   * Transforms local item to Supabase format.
   * Converts camelCase to snake_case and Date objects to ISO strings.
   * user_id is automatically added by Supabase RLS.
   *
   * @param localItem - The local item to transform
   * @param tableName - The table the item belongs to
   * @returns Object formatted for Supabase
   */
  function transformToRemote(
    tableName: TableKey,
    localItem: Entity
  ): Record<string, unknown> {
    const baseEntity = {
      id: localItem.id,
      created_at: new Date(localItem.createdAt).toISOString(),
      updated_at: new Date(localItem.updatedAt).toISOString()
    }

    console.log('Table name', tableName)

    // Handle contexts table
    if (tableName === 'contexts') {
      return {
        ...baseEntity,
        name: (localItem as Context).name,
        color: (localItem as Context).color
      }
    }

    // All content items have context_slot
    const withContext = {
      ...baseEntity,
      context_slot: (localItem as Content).contextSlot
    }

    // Handle notes table
    if (tableName === 'notes') {
      const localNote = localItem as Note
      return {
        ...withContext,
        title: localNote.title,
        content: localNote.content
      }
    }

    // Handle tasks table
    if (tableName === 'tasks') {
      const localTask = localItem as Task
      return {
        ...withContext,
        title: localTask.title,
        description: localTask.description,
        completed: localTask.completed,
        due_date: localTask.dueDate
          ? new Date(localTask.dueDate).toISOString()
          : null
      }
    }

    // Handle lists table
    if (tableName === 'lists') {
      const localList = localItem as List
      return {
        ...withContext,
        title: localList.title,
        items: localList.items as ListItem[]
      }
    }

    return baseEntity
  }

  /**
   * Transforms remote Supabase item to local format.
   * Converts snake_case to camelCase and ISO strings to timestamps.
   * user_id is NOT included in local storage.
   *
   * @param remoteItem - The remote item from Supabase
   * @param tableName - The table the item belongs to
   * @returns Local formatted entity
   */
  function transformFromRemote(
    tableName: TableKey,
    remoteItem: RemoteEntity
  ): Entity {
    const baseEntity = {
      id: remoteItem.id,
      createdAt: new Date(remoteItem.created_at).getTime(),
      updatedAt: new Date(remoteItem.updated_at).getTime(),
      syncedAt: new Date(remoteItem.synced_at).getTime(),
      deletedAt: null
    }
    console.log('table name', tableName)
    // Handle contexts table
    if (tableName === 'contexts') {
      const remoteContext = remoteItem as RemoteContext
      return {
        ...baseEntity,
        name: remoteContext.name,
        color: remoteContext.color
      } as Context
    }

    // Content items with context
    const withContext = {
      ...baseEntity,
      contextSlot: (remoteItem as RemoteContent).context_slot
    }

    // Handle notes table
    if (tableName === 'notes') {
      const remoteNote = remoteItem as RemoteNote
      return {
        ...withContext,
        title: remoteNote.title,
        content: remoteNote.content
      } as Note
    }

    // Handle tasks table
    if (tableName === 'tasks') {
      const remoteTask = remoteItem as RemoteTask
      return {
        ...withContext,
        title: remoteTask.title,
        description: remoteTask.description || '',
        completed: remoteTask.completed,
        dueDate: remoteTask.due_date
          ? new Date(remoteTask.due_date).getTime()
          : undefined
      } as Task
    }

    // Handle lists table
    if (tableName === 'lists') {
      const remoteList = remoteItem as RemoteList
      return {
        ...withContext,
        title: remoteList.title,
        items: remoteList.items || []
      } as List
    }

    return baseEntity as SyncableEntity
  }

  // ==================== Sync Resolution Functions ====================

  /**
   * Categorizes local items based on comparison with remote data.
   * Determines which items need to be uploaded, downloaded, or just marked as synced.
   *
   * @param pendingLocal - Array of local items pending sync
   * @param remoteMap - Map of remote items by ID
   * @returns Object containing categorized items
   */
  async function categorizeItems(
    pendingLocal: SyncableEntity[],
    remoteMap: Map<string, unknown>,
    tableName: TableKey
  ) {
    const toUpload: SyncableEntity[] = []
    const toDownload: SyncableEntity[] = []
    const toMarkSynced: string[] = []

    for (const localItem of pendingLocal) {
      const remoteItem = remoteMap.get(localItem.id)

      if (!remoteItem) {
        // Item doesn't exist remotely, upload it
        toUpload.push(localItem)
      } else {
        // Item exists in both, compare timestamps
        const isRemoteNewer = compareIfRemoteNewer(
          localItem.updatedAt,
          remoteItem.synced_at
        )

        if (isRemoteNewer) {
          toDownload.push(
            transformFromRemote(tableName, remoteItem as RemoteEntity)
          )
        } else {
          toUpload.push(localItem)
        }
      }

      // Remove from map to track processed items
      remoteMap.delete(localItem.id)
    }

    return { toUpload, toDownload, toMarkSynced }
  }

  /**
   * Finds remote items that don't exist locally or are outdated.
   *
   * @param tableName - The table to check
   * @param remoteMap - Map of remaining unprocessed remote items
   * @returns Array of items to download
   */
  async function findMissingLocalItems(
    tableName: TableKey,
    remoteMap: Map<string, RemoteEntity>
  ): Promise<SyncableEntity[]> {
    const toDownload: SyncableEntity[] = []

    for (const [id, remoteItem] of remoteMap) {
      const localItem = await getLocalItem(tableName, id)

      if (!localItem) {
        // Doesn't exist locally
        toDownload.push(transformFromRemote(tableName, remoteItem))
      } else {
        // Exists but might be outdated
        const isRemoteNewer = compareIfRemoteNewer(
          localItem.updatedAt,
          remoteItem.updated_at
        )

        if (isRemoteNewer) {
          toDownload.push(transformFromRemote(tableName, remoteItem))
        }
      }
    }

    return toDownload
  }

  /**
   * Uploads local items to Supabase.
   *
   * @param supabaseTable - The Supabase table name
   * @param items - Array of items to upload
   * @returns Promise that resolves when upload completes
   */
  async function uploadToRemote(
    tableName: TableKey,
    items: SyncableEntity[]
  ): Promise<void> {
    if (items.length === 0) return

    const dataToUpload = items.map((item) => transformToRemote(tableName, item))
    const { error } = await client
      .from(tableName)
      .upsert(dataToUpload, { onConflict: 'id' })

    if (error) throw error
  }

  /**
   * Logs sync results for debugging.
   *
   * @param tableName - The table that was synced
   * @param uploaded - Number of items uploaded
   * @param downloaded - Number of items downloaded
   * @param synced - Number of items marked as synced
   */
  function logSyncResults(
    tableName: string,
    uploaded: number,
    downloaded: number,
    synced: number
  ): void {
    const total = uploaded + downloaded + synced
    console.log(`✅ ${tableName}:`, {
      uploaded,
      downloaded,
      synced,
      total
    })
  }

  // ==================== Main Sync Functions ====================

  /**
   * Syncs contexts using slot for conflict resolution
   */
  async function syncContextsTable(): Promise<{
    uploaded: number
    downloaded: number
    synced: number
  }> {
    if (!user.value) {
      return { uploaded: 0, downloaded: 0, synced: 0 }
    }

    // Get local contexts
    const unfilteredLocalContexts = (await db.get('contexts')) as Context[]
    const localContexts = unfilteredLocalContexts.filter(
      (c: Context) => !c.deletedAt
    )

    // Get remote contexts
    const { data: remoteData, error } = await client
      .from('contexts')
      .select('*')

    if (error) throw error

    const remoteContexts = remoteData || []

    // Create maps by slot
    const localMapBySlot = new Map(
      localContexts.map((c: Context) => [c.slot, c])
    )
    const remoteMapBySlot = new Map(
      remoteContexts.map((c: Context) => [c.slot, c])
    )

    let uploaded = 0
    let downloaded = 0
    let synced = 0

    // Process each possible slot (1-6)
    for (let slot = 1; slot <= 6; slot++) {
      const localContext = localMapBySlot.get(slot)
      const remoteContext = remoteMapBySlot.get(slot) as
        | RemoteContext
        | undefined

      /**
       *  Case 1: Contexts exist in both local and remote
       */
      if (localContext && remoteContext) {
        const localUpdateTime = localContext.updatedAt
        const remoteSyncTime = new Date(remoteContext.synced_at).getTime()

        if (localUpdateTime > remoteSyncTime) {
          // Local is newer, upload
          const dataToUpload = transformToRemote('contexts', localContext)

          const { data, error } = await client
            .from('contexts')
            .update(dataToUpload)
            .eq('id', remoteContext.id)
            .select('synced_at')
            .single()

          if (error || !data) {
            throw new Error(
              `Failed to sync context ${localContext.id}: ${error?.message || 'No data returned'}`
            )
          }

          // Mark local as synced
          const syncedAt = new Date(
            (data as { synced_at: string }).synced_at
          ).getTime()
          await db.updateItem('contexts', {
            id: localContext.id,
            syncedAt
          })
          uploaded++
        } else if (remoteSyncTime > localUpdateTime) {
          // Remote is newer, download
          const syncedAt = new Date(remoteContext.synced_at).getTime()
          await db.updateItem('contexts', {
            id: remoteContext.id,
            name: remoteContext.name,
            color: remoteContext.color,
            updatedAt: remoteSyncTime,
            syncedAt
          })
          downloaded++
        } else {
          // Same timestamp, just mark as synced
          const syncedAt = new Date(remoteContext.synced_at).getTime()
          await db.updateItem('contexts', { id: localContext.id, syncedAt })
          synced++
        }
      } else if (localContext && !remoteContext) {
        /**
         *  Case 2: Exists only locally
         */
        const dataToUpload = {
          id: localContext.id, // Use local UUID
          slot: slot,
          name: localContext.name,
          color: localContext.color,
          position: localContext.position,
          created_at: new Date(localContext.createdAt).toISOString(),
          updated_at: new Date(localContext.updatedAt).toISOString()
        }

        const { data, error } = await client
          .from('contexts')
          .insert(dataToUpload)
          .select('synced_at')
          .single()

        if (error || !data) {
          throw new Error(
            `Failed to insert context ${localContext.id}: ${error?.message || 'No data returned'}`
          )
        }

        const syncedAt = new Date(
          (data as { synced_at: string }).synced_at
        ).getTime()
        await db.updateItem('contexts', { id: localContext.id, syncedAt })
        uploaded++
      }
      // Case 3: Exists only remotely
      else if (!localContext && remoteContext) {
        const syncedAt = new Date(remoteContext.synced_at).getTime()
        const newContext: Context = {
          id: remoteContext.id, // Use remote UUID
          slot: slot,
          name: remoteContext.name,
          color: remoteContext.color,
          position: remoteContext.position,
          createdAt: new Date(remoteContext.created_at).getTime(),
          updatedAt: new Date(remoteContext.updated_at).getTime(),
          syncedAt,
          deletedAt: null
        }

        await db.addItem('contexts', newContext)
        downloaded++
      }
      // Case 4: Doesn't exist anywhere (skip)
    }

    console.log(`✅ Contexts synced:`, { uploaded, downloaded, synced })

    return { uploaded, downloaded, synced }
  }

  /**
   * Synchronizes a specific table between local and remote.
   *
   * @param tableName - The local table name
   * @param supabaseTable - The Supabase table name
   * @returns Promise with sync statistics
   */
  async function syncTable(
    tableName: TableKey
  ): Promise<{ uploaded: number; downloaded: number; synced: number }> {
    if (!user.value) {
      return { uploaded: 0, downloaded: 0, synced: 0 }
    }

    const syncedAt = Date.now()

    // Get local items that need sync
    const pendingLocal = await getPendingItems(tableName)
    console.log('Pending', tableName, pendingLocal.length)

    // Get remote data
    const remoteData = await fetchRemoteData(tableName)
    const remoteMap = new Map(
      remoteData.map((item: RemoteEntity) => [item.id, item])
    )
    console.log('Remote', tableName, remoteData.length)

    // Categorize items based on comparison
    const { toUpload, toDownload, toMarkSynced } = await categorizeItems(
      pendingLocal,
      remoteMap,
      tableName
    )

    // Find items that only exist remotely
    const missingLocal = await findMissingLocalItems(tableName, remoteMap)
    toDownload.push(...missingLocal)

    // Execute sync operations
    await uploadToRemote(tableName, toUpload)
    await saveToLocal(tableName, toDownload, syncedAt)
    await markMultipleAsSynced(tableName, toMarkSynced, syncedAt)

    // Mark uploaded items as synced
    for (const item of toUpload) {
      await markAsSynced(tableName, item.id, syncedAt)
    }

    // Log results
    logSyncResults(
      tableName,
      toUpload.length,
      toDownload.length,
      toMarkSynced.length
    )

    return {
      uploaded: toUpload.length,
      downloaded: toDownload.length,
      synced: toMarkSynced.length
    }
  }

  /**
   * Updates sync statistics for all tables.
   * Counts items that have not been synced or have been modified since last sync.
   */
  async function updateSyncStats(): Promise<void> {
    if (!user.value) return

    const [contextsPending, notesPending, tasksPending, listsPending] =
      await Promise.all([
        getPendingItems('contexts').then((items) => items.length),
        getPendingItems('notes').then((items) => items.length),
        getPendingItems('tasks').then((items) => items.length),
        getPendingItems('lists').then((items) => items.length)
      ])

    syncStats.value = {
      contextsPending,
      notesPending,
      tasksPending,
      listsPending,
      totalPending: contextsPending + notesPending + tasksPending + listsPending
    }
  }

  /**
   * Performs a full synchronization of all tables.
   * Syncs contexts first to maintain referential integrity.
   *
   * @returns Promise that resolves when sync completes
   */
  async function performFullSync(): Promise<void> {
    if (!user.value || isSyncing.value) return

    isSyncing.value = true
    syncError.value = null

    try {
      console.log('🔄 Starting full sync...')

      // Sync contexts first for referential integrity
      const contextsResult = await syncContextsTable()

      // Sync other tables in parallel
      const results = await Promise.allSettled([
        Promise.resolve(contextsResult),
        syncTable('notes'),
        syncTable('tasks'),
        syncTable('lists')
      ])

      // Check for errors
      const errors = results.filter((r) => r.status === 'rejected')
      if (errors.length > 0) {
        console.error('Sync errors:', errors)
        syncError.value = `Errors in ${errors.length} table(s)`
      }

      lastSyncTime.value = Date.now()
      await updateSyncStats()

      const successCount = results.filter(
        (r) => r.status === 'fulfilled'
      ).length
      console.log(`✅ Sync completed: ${successCount}/4 tables`)
    } catch (error: any) {
      syncError.value = error.message || 'Sync error'
      console.error('❌ Sync error:', error)
    } finally {
      isSyncing.value = false
    }
  }

  /**
   * Performs a quick sync only if there are pending items.
   * Checks sync stats first to avoid unnecessary sync operations.
   *
   * @returns Promise that resolves when sync completes or is skipped
   */
  async function performQuickSync(): Promise<void> {
    if (!user.value) return

    await updateSyncStats()

    if (syncStats.value.totalPending > 0) {
      console.log(
        `⚡ Quick sync: ${syncStats.value.totalPending} pending items`
      )
      await performFullSync()
    } else {
      console.log('✨ Everything synced, skipping...')
    }
  }

  // ==================== Automatic Sync Setup ====================

  const debouncedSync = useDebounceFn(performQuickSync, 2000)

  const { pause, resume, isActive } = useIntervalFn(
    debouncedSync,
    SYNC_INTERVAL,
    { immediate: false }
  )

  // Watch for user authentication changes
  watch(
    user,
    async (newUser) => {
      if (newUser) {
        console.log('👤 User detected, starting sync...')
        await updateSyncStats()
        await performFullSync()
        resume()
      } else {
        console.log('🚫 No user, pausing sync')
        pause()
        syncStats.value = {
          contextsPending: 0,
          notesPending: 0,
          tasksPending: 0,
          listsPending: 0,
          totalPending: 0
        }
      }
    },
    { immediate: true }
  )

  // Sync when window regains focus
  if (import.meta.client) {
    useEventListener(window, 'focus', () => {
      if (user.value) {
        console.log('👁️ Window focused, syncing...')
        debouncedSync()
      }
    })

    useEventListener(window, 'beforeunload', () => {
      if (user.value && syncStats.value.totalPending > 0) {
        performFullSync()
      }
    })
  }

  // Update stats after sync completes
  watch(isSyncing, async (syncing) => {
    if (!syncing && user.value) {
      await updateSyncStats()
    }
  })

  return {
    isSyncing: readonly(isSyncing),
    lastSyncTime: readonly(lastSyncTime),
    syncError: readonly(syncError),
    syncStats: readonly(syncStats),
    performFullSync,
    performQuickSync,
    updateSyncStats,
    pauseSync: pause,
    resumeSync: resume,
    isSyncActive: isActive
  }
}
