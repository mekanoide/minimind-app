import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { ref } from 'vue'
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

const hoisted = vi.hoisted(() => ({
  signOut: vi.fn(),
  isShared: true,
  user: { sub: 'user-logout-scope' } as { sub?: string } | null
}))

mockNuxtImport('useSupabaseUser', () => () => ref(hoisted.user))
mockNuxtImport('useDeviceMode', () => () => ({ isShared: ref(hoisted.isShared) }))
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
  hoisted.isShared = true
  hoisted.user = { sub: USER_ID }
  await activateLocalDatabase()
  await getLocalDatabase().changes.clear()
  await deleteAccountDatabase(USER_ID)
  useLogout().cancel()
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
