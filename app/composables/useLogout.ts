import { db } from '../services/db'
import { needsLogoutGuard } from '../utils/logout'
import { syncNow } from './useSync'

/**
 * Sign-out flow with the shared-device guard (ticket 13).
 *
 * On a personal device, sign-out keeps the account DB, so it proceeds
 * directly. On a shared device the account DB is deleted, so pending queued
 * changes open a dialog offering sync, export or an explicit discard.
 *
 * State is shared through `useState` because the entry points (sidebar, mobile
 * sync menu) and the dialog live in different components.
 */
export function useLogout() {
  const open = useState<boolean>('logoutGuardOpen', () => false)
  const pending = useState<number>('logoutGuardPending', () => 0)
  const error = useState<string | null>('logoutGuardError', () => null)
  const syncing = useState<boolean>('logoutGuardSyncing', () => false)

  const { isShared } = useDeviceMode()
  const { signOut } = useAuth()

  async function requestSignOut(): Promise<void> {
    error.value = null
    const count = await db.changes.count()

    if (!needsLogoutGuard(isShared.value, count)) {
      await signOut()
      return
    }

    pending.value = count
    open.value = true
  }

  async function syncAndSignOut(): Promise<void> {
    if (syncing.value) return
    syncing.value = true
    error.value = null

    try {
      const result = await syncNow()
      if (!result.success) {
        error.value = 'sync_failed'
        return
      }

      const remaining = await db.changes.count()
      if (remaining > 0) {
        error.value = 'changes_remaining'
        return
      }

      open.value = false
      await signOut()
    } finally {
      syncing.value = false
    }
  }

  async function exportPendingData(): Promise<void> {
    const { exportAllData } = useExportData()
    await exportAllData()
  }

  async function discardAndSignOut(): Promise<void> {
    open.value = false
    await signOut()
  }

  function cancel(): void {
    open.value = false
    error.value = null
  }

  return {
    open,
    pending: readonly(pending),
    error: readonly(error),
    syncing: readonly(syncing),
    requestSignOut,
    syncAndSignOut,
    exportPendingData,
    discardAndSignOut,
    cancel
  }
}
