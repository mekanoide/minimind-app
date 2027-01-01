import type { SharingSupabaseClient } from '../services/sharing'
import { getJoinRequest } from '../services/sharing'
import {
  listPendingJoinRequestCounts,
  listSpaceMemberCounts,
  watchJoinRequests
} from '../services/sharing-realtime'
import type { SharingRealtimeClient } from '../services/sharing-realtime'
import { useJoinStore } from '../stores/join'
import { useSpacesStore } from '../stores/spaces'
import { readJoinRequestId } from '../utils/join'

/**
 * Live sharing notifications for the account: pending-request counts for the
 * Spaces it owns and the owner's answer to its own join request.
 *
 * Values are recomputed from the server on every change instead of being
 * patched from the Realtime payload: RLS already scopes the rows, and the reads
 * stay right after a burst of approvals or revokes. Realtime is best effort —
 * a failed subscription leaves the last state and the next start refreshes it.
 */
export function useSharingRealtime() {
  const supabase = useSupabaseClient()
  const spacesStore = useSpacesStore()
  const joinStore = useJoinStore()

  let stopWatching: (() => void) | null = null
  let refreshTimer: ReturnType<typeof setTimeout> | null = null

  async function refreshPendingRequests(): Promise<void> {
    try {
      const counts = await listPendingJoinRequestCounts(
        supabase as unknown as SharingSupabaseClient
      )
      spacesStore.setPendingRequestCounts(counts)
    } catch (cause) {
      console.warn('[sharing] Could not read pending requests:', cause)
    }
  }

  async function refreshMemberCounts(): Promise<void> {
    try {
      const counts = await listSpaceMemberCounts(
        supabase as unknown as SharingSupabaseClient
      )
      spacesStore.setMemberCounts(counts)
    } catch (cause) {
      console.warn('[sharing] Could not read member counts:', cause)
    }
  }

  async function refreshJoinRequestStatus(): Promise<void> {
    const requestId = readJoinRequestId()
    if (!requestId) {
      joinStore.setInvitationStatus(null)
      return
    }
    try {
      const request = await getJoinRequest(
        supabase as unknown as SharingSupabaseClient,
        requestId
      )
      // The join page may have cleared the request while this read was in flight.
      if (readJoinRequestId() !== requestId) return
      const status = request?.status
      joinStore.setInvitationStatus(
        status === 'approved' || status === 'rejected' ? status : null
      )
    } catch (cause) {
      console.warn('[sharing] Could not read the join request:', cause)
    }
  }

  /** Coalesces a burst of changes into one refresh. */
  function scheduleRefresh(): void {
    if (refreshTimer) return
    refreshTimer = setTimeout(() => {
      refreshTimer = null
      void refreshPendingRequests()
      void refreshMemberCounts()
      void refreshJoinRequestStatus()
    }, 300)
  }

  function start(): void {
    if (stopWatching) return
    // Offline-first: do not open a Realtime socket or query the server while
    // there is no connection. The shell restarts this when `online` fires.
    if (typeof navigator !== 'undefined' && !navigator.onLine) return
    void refreshPendingRequests()
    void refreshMemberCounts()
    void refreshJoinRequestStatus()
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
    joinStore.setInvitationStatus(null)
  }

  return {
    start,
    stop,
    refreshPendingRequests,
    refreshMemberCounts,
    refreshJoinRequestStatus
  }
}
