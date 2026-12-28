import { supabaseUserId } from '../utils/auth'
import { loadPassphraseKey } from '../utils/passphrase-cache'
import type { SharingRealtimeClient } from '../services/sharing-realtime'
import type { SharingSupabaseClient } from '../services/sharing'
import { createSpaceSync } from '../services/space-sync'
import type { SpaceSync } from '../services/space-sync'
import { useSpacesStore } from '../stores/spaces'
import { useSpaceSyncStatusStore } from '../stores/spaceSyncStatus'
import { useSubscriptionStore } from '../stores/subscription'
import { useDatabase } from './useDatabase'

/**
 * The single live Space content sync instance. The service owns cursors, keys
 * and lifecycle internals; this composable only injects the Nuxt/Pinia runtime
 * so `app.vue`, the editor and the logout guard share the same instance.
 */
let sharedSpaceSync: SpaceSync | null = null

export function useSpaceContentSync(): SpaceSync {
  if (sharedSpaceSync) return sharedSpaceSync

  const supabase = useSupabaseClient()
  const user = useSupabaseUser()
  const database = useDatabase().db
  const spacesStore = useSpacesStore()
  const status = useSpaceSyncStatusStore()
  const subscription = useSubscriptionStore()
  const { active: authFlowActive } = useAuthFlow()

  sharedSpaceSync = createSpaceSync({
    client: supabase as unknown as SharingSupabaseClient,
    realtime: supabase as unknown as SharingRealtimeClient,
    database,
    status,
    getUserId: () => supabaseUserId(user.value),
    // Unknown entitlement (not loaded / older backend) lets the server enforce
    // access; once loaded, a Free Account skips owned-Space publication.
    getHasSyncAccess: () =>
      subscription.loaded ? subscription.hasSyncAccess : true,
    isAuthFlowActive: () => authFlowActive.value,
    getCurrentSpaceId: () => spacesStore.currentSpace?.id,
    refreshSpaces: async () => {
      await spacesStore.initializeSpaces()
    },
    loadWrappingKey: loadPassphraseKey
  })
  return sharedSpaceSync
}
