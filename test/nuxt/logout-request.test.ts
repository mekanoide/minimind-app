import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { computed, ref } from 'vue'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { useLogout } from '../../app/composables/useLogout'
import {
  activateAccountDatabase,
  activateLocalDatabase,
  db,
  deleteAccountDatabase,
  getDatabaseScope,
  getLocalDatabase
} from '../../app/services/db'

const USER_ID = 'user-logout-scope'

const hoisted = vi.hoisted(() => {
  const state = {
    signOut: vi.fn(),
    setMode: vi.fn(),
    answered: true,
    isShared: true,
    user: { sub: 'user-logout-scope' } as { sub?: string } | null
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

async function seedChange(database: { changes: typeof db.changes }) {
  await database.changes.add({
    id: crypto.randomUUID(),
    table: 'notes',
    itemId: 'note-1',
    timestamp: Date.now()
  })
}

beforeEach(async () => {
  hoisted.signOut.mockClear()
  hoisted.setMode.mockClear()
  hoisted.answered = true
  hoisted.isShared = true
  hoisted.user = { sub: USER_ID }
  await activateLocalDatabase()
  await getLocalDatabase().changes.clear()
  await deleteAccountDatabase(USER_ID)
  useLogout().cancel()
  useLogout().cancelDeviceMode()
})

afterEach(async () => {
  await activateLocalDatabase()
  await deleteAccountDatabase(USER_ID)
})

describe('useLogout requestSignOut', () => {
  it('counts the signed-in account outbox even when the anonymous DB is active', async () => {
    await activateAccountDatabase(USER_ID)
    await seedChange(db)
    await activateLocalDatabase()

    const logout = useLogout()
    await logout.requestSignOut()

    // The guard reads the account that is being signed out, not whichever DB
    // happened to be active in the headerless migration layout.
    expect(getDatabaseScope()).toBe(USER_ID)
    expect(logout.open.value).toBe(true)
    expect(logout.pending.value).toBe(1)
    expect(hoisted.signOut).not.toHaveBeenCalled()
  })

  it('ignores pending changes in the anonymous DB', async () => {
    await seedChange(getLocalDatabase() as unknown as { changes: typeof db.changes })
    await activateAccountDatabase(USER_ID)
    await activateLocalDatabase()

    const logout = useLogout()
    await logout.requestSignOut()

    expect(logout.open.value).toBe(false)
    expect(hoisted.signOut).toHaveBeenCalledTimes(1)
  })

  it('signs out directly on a personal device', async () => {
    hoisted.isShared = false
    await activateAccountDatabase(USER_ID)
    await seedChange(db)

    const logout = useLogout()
    await logout.requestSignOut()

    expect(logout.open.value).toBe(false)
    expect(hoisted.signOut).toHaveBeenCalledTimes(1)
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
    await activateAccountDatabase(USER_ID)
    // Pending changes only matter when the account copy is about to be deleted.
    await seedChange(db)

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
    await activateAccountDatabase(USER_ID)
    await seedChange(db)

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
