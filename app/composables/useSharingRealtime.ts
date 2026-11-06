import type { SharingSupabaseClient } from '../services/sharing'
import { listPendingJoinRequestCounts, watchJoinRequests } from '../services/sharing-realtime'
import type { SharingRealtimeClient } from '../services/sharing-realtime'
import { useContextsStore } from '../stores/contexts'

/**
 * Live pending-request counts for the Spaces the account owns.
 *
 * The count is recomputed from the server on every change instead of being
 * patched from the Realtime payload: RLS already scopes the rows, and a recount
 * is one cheap query that stays right after a burst of approvals or revokes.
 * Realtime is best effort — a failed subscription leaves the last counts and
 * the next start refreshes them.
 */
export function useSharingRealtime() {
  const supabase = useSupabaseClient()
  const contextsStore = useContextsStore()

  let stopWatching: (() => void) | null = null
  let refreshTimer: ReturnType<typeof setTimeout> | null = null

  async function refreshPendingRequests(): Promise<void> {
    try {
      const counts = await listPendingJoinRequestCounts(
        supabase as unknown as SharingSupabaseClient
      )
      contextsStore.setPendingRequestCounts(counts)
    } catch (cause) {
      console.warn('[sharing] Could not read pending requests:', cause)
    }
  }

  /** Coalesces a burst of changes into one recount. */
  function scheduleRefresh(): void {
    if (refreshTimer) return
    refreshTimer = setTimeout(() => {
      refreshTimer = null
      void refreshPendingRequests()
    }, 300)
  }

  function start(): void {
    if (stopWatching) return
    void refreshPendingRequests()
    stopWatching = watchJoinRequests(
      supabase as unknown as SharingRealtimeClient,
      scheduleRefresh
    )
  }

  function stop(): void {
    if (refreshTimer) {
      clearTimeout(refreshTimer)
      refreshTimer = null
    }
    stopWatching?.()
    stopWatching = null
  }

  return { start, stop, refreshPendingRequests }
}
