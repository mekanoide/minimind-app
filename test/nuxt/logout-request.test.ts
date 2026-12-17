import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { computed, ref } from 'vue'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { useLogout } from '../../app/composables/useLogout'
import {
  activateAccountDatabase,
  activateLocalDatabase,
  deleteAccountDatabase,
  getDatabaseScope
} from '../../app/services/db'

const USER_ID = 'user-logout-scope'

const hoisted = vi.hoisted(() => {
  const state = {
    signOut: vi.fn(),
    setMode: vi.fn(),
    answered: true,
    isShared: true,
    user: { sub: 'user-logout-scope' } as { sub?: string } | null,
    pendingCount: vi.fn(async () => 0),
    syncAll: vi.fn(async () => ({
      success: true,
      pushed: 0,
      applied: 0
    }))
  }
  // The real composable persists the answer and the flow reads it right after.
  state.setMode.mockImplementation((mode: 'personal' | 'shared') => {
    state.answered = true
    state.isShared = mode === 'shared'
  })
  return state
})

mockNuxtImport('useSupabaseUser', () => () => ref(hoisted.user))
mockNuxtImport('useDeviceMode', () => () => ({
  isShared: computed(() => hoisted.isShared),
  hasAnswered: computed(() => hoisted.answered),
  setMode: hoisted.setMode
}))
mockNuxtImport('useAuth', () => () => ({ signOut: hoisted.signOut }))
mockNuxtImport('useSpaceContentSync', () => () => ({
  pendingCount: hoisted.pendingCount,
  syncAll: hoisted.syncAll
}))

beforeEach(async () => {
  hoisted.signOut.mockClear()
  hoisted.setMode.mockClear()
  hoisted.pendingCount.mockReset()
  hoisted.pendingCount.mockResolvedValue(0)
  hoisted.syncAll.mockReset()
  hoisted.syncAll.mockResolvedValue({ success: true, pushed: 0, applied: 0 })
  hoisted.answered = true
  hoisted.isShared = true
  hoisted.user = { sub: USER_ID }
  await activateLocalDatabase()
  await deleteAccountDatabase(USER_ID)
  useLogout().cancel()
  useLogout().cancelDeviceMode()
})

afterEach(async () => {
  await activateLocalDatabase()
  await deleteAccountDatabase(USER_ID)
})

describe('useLogout requestSignOut', () => {
  it('counts pending content of the signed-in account even when the anonymous DB is active', async () => {
    hoisted.pendingCount.mockImplementation(async () =>
      getDatabaseScope() === USER_ID ? 2 : 0
    )
    await activateAccountDatabase(USER_ID)
    await activateLocalDatabase()

    const logout = useLogout()
    await logout.requestSignOut()

    // The guard reads the account that is being signed out, not whichever DB
    // happened to be active in the headerless migration layout.
    expect(getDatabaseScope()).toBe(USER_ID)
    expect(logout.open.value).toBe(true)
    expect(logout.pending.value).toBe(2)
    expect(hoisted.signOut).not.toHaveBeenCalled()
  })

  it('ignores pending changes in the anonymous DB', async () => {
    hoisted.pendingCount.mockResolvedValue(0)
    await activateAccountDatabase(USER_ID)
    await activateLocalDatabase()

    const logout = useLogout()
    await logout.requestSignOut()

    expect(logout.open.value).toBe(false)
    expect(hoisted.signOut).toHaveBeenCalledTimes(1)
  })

  it('signs out directly on a personal device', async () => {
    hoisted.isShared = false
    hoisted.pendingCount.mockResolvedValue(3)
    await activateAccountDatabase(USER_ID)

    const logout = useLogout()
    await logout.requestSignOut()

    expect(logout.open.value).toBe(false)
    expect(hoisted.signOut).toHaveBeenCalledTimes(1)
  })
})

describe('useLogout syncAndSignOut', () => {
  it('syncs, rechecks pending work and signs out when everything is flushed', async () => {
    hoisted.pendingCount.mockResolvedValueOnce(1).mockResolvedValueOnce(0)
    await activateAccountDatabase(USER_ID)

    const logout = useLogout()
    await logout.requestSignOut()
    await logout.syncAndSignOut()

    expect(hoisted.syncAll).toHaveBeenCalledTimes(1)
    expect(hoisted.pendingCount).toHaveBeenCalledTimes(2)
    expect(logout.open.value).toBe(false)
    expect(hoisted.signOut).toHaveBeenCalledTimes(1)
  })

  it('reports sync_failed when the sync pass fails', async () => {
    hoisted.pendingCount.mockResolvedValue(1)
    hoisted.syncAll.mockResolvedValue({
      success: false,
      pushed: 0,
      applied: 0,
      error: 'offline'
    })
    await activateAccountDatabase(USER_ID)

    const logout = useLogout()
    await logout.requestSignOut()
    await logout.syncAndSignOut()

    expect(logout.error.value).toBe('sync_failed')
    expect(logout.open.value).toBe(true)
    expect(hoisted.signOut).not.toHaveBeenCalled()
  })

  it('reports changes_remaining when pending work survives the sync', async () => {
    hoisted.pendingCount.mockResolvedValue(1)
    await activateAccountDatabase(USER_ID)

    const logout = useLogout()
    await logout.requestSignOut()
    await logout.syncAndSignOut()

    expect(logout.error.value).toBe('changes_remaining')
    expect(logout.open.value).toBe(true)
    expect(hoisted.signOut).not.toHaveBeenCalled()
  })
})

describe('useLogout device question', () => {
  it('asks before signing out when the device was never answered', async () => {
    hoisted.answered = false

    const logout = useLogout()
    await logout.requestSignOut()

    expect(logout.modeQuestionOpen.value).toBe(true)
    expect(hoisted.signOut).not.toHaveBeenCalled()
    expect(hoisted.setMode).not.toHaveBeenCalled()
  })

  it('signs out on a private answer without asking about pending changes', async () => {
    hoisted.answered = false
    hoisted.isShared = true
    hoisted.pendingCount.mockResolvedValue(1)
    await activateAccountDatabase(USER_ID)

    const logout = useLogout()
    await logout.requestSignOut()
    await logout.answerDeviceMode('personal')

    expect(hoisted.setMode).toHaveBeenCalledWith('personal')
    expect(logout.modeQuestionOpen.value).toBe(false)
    expect(logout.open.value).toBe(false)
    expect(hoisted.signOut).toHaveBeenCalledTimes(1)
  })

  it('asks about pending changes when the answer is a shared device', async () => {
    hoisted.answered = false
    hoisted.isShared = false
    hoisted.pendingCount.mockResolvedValue(1)
    await activateAccountDatabase(USER_ID)

    const logout = useLogout()
    await logout.requestSignOut()
    await logout.answerDeviceMode('shared')

    expect(hoisted.setMode).toHaveBeenCalledWith('shared')
    expect(hoisted.signOut).not.toHaveBeenCalled()
    expect(logout.open.value).toBe(true)
    expect(logout.pending.value).toBe(1)
  })

  it('leaves the session alone when the question is dismissed', async () => {
    hoisted.answered = false

    const logout = useLogout()
    await logout.requestSignOut()
    logout.cancelDeviceMode()

    expect(logout.modeQuestionOpen.value).toBe(false)
    expect(hoisted.signOut).not.toHaveBeenCalled()
    expect(hoisted.setMode).not.toHaveBeenCalled()
  })
})
