// composables/useSync.ts
import { useDebounceFn, useIntervalFn } from '@vueuse/core'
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
export function useSync() {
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

  // ====================== Sync Methods =======================

  async function syncContexts() {
    if (!user.value) {
      console.log('🚫 No user logged in')
      return { success: false, error: 'No user logged in' }
    }

    console.log('🔄 Starting context sync...')
    isSyncing.value = true
    syncError.value = null

    // Get local and remote contexts
    const localContexts = await db.get('contexts')
    const activeLocal = localContexts.filter((c) => !c.deletedAt)

    const { data: remoteContexts, error: fetchError } = await client
      .from('contexts')
      .select('*')

    if (fetchError) {
      console.error('❌ Error fetching remote contexts:', fetchError)
      syncError.value = fetchError.message
      isSyncing.value = false
      return { success: false, error: fetchError.message }
    }

    // Map local and remote contexts by slot
    const localBySlot: Map<string, Context> = new Map(
      activeLocal.map((c) => [c.slot, c])
    )
    const remoteBySlot: Map<string, RemoteContext> = new Map(
      (remoteContexts || []).map((c) => [c.slot, c])
    )

    // Get all contexts by slot, either local or remote
    const allSlots = new Set([...localBySlot.keys(), ...remoteBySlot.keys()])

    console.log(
      `📊 Slots to process: [${Array.from(allSlots).sort().join(', ')}]`
    )

    // Iterar solo sobre slots que existen
    for (const slot of allSlots) {
      const local = localBySlot.get(slot)
      const remote = remoteBySlot.get(slot)

      // CASE A: It only exists in local → UPLOAD
      if (local && !remote) {
        console.log(`📤 Slot ${slot}: Uploading "${local.name}"`)

        const { error: uploadError } = await client.from('contexts').insert({
          id: local.id,
          slot: slot,
          name: local.name,
          color: local.color,
          created_at: new Date(local.createdAt).toISOString(),
          updated_at: new Date(local.updatedAt).toISOString()
        })

        if (uploadError) {
          console.error(`❌ Error uploading slot ${slot}:`, uploadError)
          errors.push(`Upload slot ${slot}: ${uploadError.message}`)
        }
      }

      // CASE B: It only exists in remote → DOWNLOAD
      if (!local && remote) {
        console.log(`📥 Slot ${slot}: Downloading "${remote.name}"`)

        await db.addInBulk('contexts', [
          {
            id: remote.id,
            slot: slot,
            name: remote.name,
            color: remote.color,
            createdAt: new Date(remote.created_at).getTime(),
            updatedAt: new Date(remote.updated_at).getTime(),
            syncedAt: new Date(remote.synced_at).getTime(),
            deletedAt: null,
            contextId: null
          }
        ])
      }

      // CASE C: Both exist
      if (local && remote) {
        // SUBCASE C1: Local never synced → REPLACE
        if (shouldReplaceWithRemote(local, remote)) {
          console.log(
            `🔄 Slot ${slot}: Replacing local default with remote "${remote.name}"`
          )

          await db.removeItem('contexts', local.id)

          await db.addInBulk('contexts', [
            {
              id: remote.id,
              slot: slot,
              name: remote.name,
              color: remote.color,
              createdAt: new Date(remote.created_at).getTime(),
              updatedAt: new Date(remote.updated_at).getTime(),
              syncedAt: new Date(remote.synced_at).getTime(),
              deletedAt: null,
              contextId: null
            }
          ])
        }
        // SUBCASE C2: Both have history → COMPARE
        else {
          console.log(`🔄 Slot ${slot}: Both exist, comparing...`)
          // TODO: Implement comparison
        }
      }
    }

    console.log('✅ Sync complete')

    if (errors.length > 0) {
      console.log(`   ⚠️  Errors: ${errors.length}`)
      syncError.value = errors.join('; ')
    }

    lastSyncTime.value = Date.now()
    isSyncing.value = false
  }

  async function performQuickSync() {}

  async function performFullSync() {}

  // ===================== Sync Control =======================

  function shouldReplaceWithRemote(local, remote) {
    return remote !== null && local.syncedAt === null
  }

  async function updateSyncStats() {}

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
    syncContexts,
    performFullSync,
    performQuickSync,
    updateSyncStats,
    pauseSync: pause,
    resumeSync: resume,
    isSyncActive: isActive
  }
}
