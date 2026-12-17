import {
  activateAccountDatabase,
  getDatabaseScope
} from '../services/db'
import { supabaseUserId } from '../utils/auth'
import { needsLogoutGuard } from '../utils/logout'
import type { DeviceMode } from './useDeviceMode'

/**
 * Sign-out flow with the shared-device guard (ticket 13).
 *
 * The device question is part of the sign-out, not of the session: its answer
 * decides whether this browser keeps the account copy, so it is asked at the
 * moment the consequence is about to happen, and never again afterwards
 * (Settings owns the stored answer from then on).
 *
 * On a personal device, sign-out keeps the account DB, so it proceeds
 * directly. On a shared device the account DB is deleted, so pending queued
 * changes open a second dialog offering sync, export or an explicit discard.
 *
 * State is shared through `useState` because the entry points (sidebar, mobile
 * sync menu) and the dialogs live in different components.
 */
export function useLogout() {
  const open = useState<boolean>('logoutGuardOpen', () => false)
  const pending = useState<number>('logoutGuardPending', () => 0)
  const error = useState<string | null>('logoutGuardError', () => null)
  const syncing = useState<boolean>('logoutGuardSyncing', () => false)
  const modeQuestionOpen = useState<boolean>('logoutModeQuestionOpen', () => false)

  const { hasAnswered, isShared, setMode } = useDeviceMode()
  const { signOut } = useAuth()
  const user = useSupabaseUser()
  const spaceSync = useSpaceContentSync()

  /**
   * Entry point for every sign-out. A device that was never answered stops
   * here: the answer is what decides whether the account copy survives, so it
   * cannot be guessed.
   */
  async function requestSignOut(): Promise<void> {
    error.value = null

    if (!hasAnswered.value) {
      modeQuestionOpen.value = true
      return
    }

    await signOutWithDevicePolicy()
  }

  /** Stores the answer and carries on with the sign-out it interrupted. */
  async function answerDeviceMode(mode: DeviceMode): Promise<void> {
    setMode(mode)
    modeQuestionOpen.value = false
    await signOutWithDevicePolicy()
  }

  function cancelDeviceMode(): void {
    modeQuestionOpen.value = false
    error.value = null
  }

  async function signOutWithDevicePolicy(): Promise<void> {
    // Count pending content of the account being signed out, not whichever DB
    // is active: the headerless migrate layout reaches this before the account
    // DB is active, and the guard would then read the anonymous tier and let a
    // shared-device logout delete unsynced edits without asking.
    const accountId = getDatabaseScope() ?? supabaseUserId(user.value)
    if (accountId && getDatabaseScope() !== accountId) {
      await activateAccountDatabase(accountId)
    }
    const count = accountId ? await spaceSync.pendingCount() : 0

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
      const result = await spaceSync.syncAll()
      if (!result.success) {
        error.value = 'sync_failed'
        return
      }

      const remaining = await spaceSync.pendingCount()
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
    modeQuestionOpen,
    requestSignOut,
    answerDeviceMode,
    cancelDeviceMode,
    syncAndSignOut,
    exportPendingData,
    discardAndSignOut,
    cancel
  }
}
