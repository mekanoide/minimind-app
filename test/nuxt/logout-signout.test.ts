import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { computed, ref } from 'vue'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import Dexie from 'dexie'
import { useAuth } from '../../app/composables/useAuth'
import {
  accountDatabaseName,
  activateAccountDatabase,
  activateLocalDatabase,
  db,
  deleteAccountDatabase,
  forgetLastAccount,
  getDatabaseScope,
  getLastAccount
} from '../../app/services/db'

const USER_ID = 'user-signout-private'

const hoisted = vi.hoisted(() => ({
  shared: false,
  user: { sub: 'user-signout-private' } as { sub?: string } | null,
  signOut: vi.fn(async () => ({ error: null })),
  clearEncryptionKey: vi.fn(),
  clearLegacyKey: vi.fn(),
  clearCachedWrappedKey: vi.fn(),
  assign: vi.fn()
}))

mockNuxtImport('useSupabaseClient', () => () => ({
  auth: { signOut: hoisted.signOut }
}))
mockNuxtImport('useSupabaseUser', () => () => ref(hoisted.user))
mockNuxtImport('useDeviceMode', () => () => ({
  isShared: computed(() => hoisted.shared)
}))
mockNuxtImport('useEncryption', () => () => ({
  clearEncryptionKey: hoisted.clearEncryptionKey,
  clearLegacyKey: hoisted.clearLegacyKey
}))
mockNuxtImport('useKeyWrapping', () => () => ({
  clearCachedWrappedKey: hoisted.clearCachedWrappedKey
}))

beforeEach(async () => {
  hoisted.shared = false
  hoisted.user = { sub: USER_ID }
  hoisted.signOut.mockClear()
  vi.spyOn(window.location, 'assign').mockImplementation(() => {})

  await activateLocalDatabase()
  await deleteAccountDatabase(USER_ID)
  forgetLastAccount()

  await activateAccountDatabase(USER_ID)
  await db.spaces.add({
    id: 'space-1',
    name: 'Private space',
    color: '01',
    isDefault: true,
    position: 0,
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
    syncedAt: null
  })
})

afterEach(async () => {
  vi.restoreAllMocks()
  await activateLocalDatabase()
  await deleteAccountDatabase(USER_ID)
  forgetLastAccount()
})

describe('useAuth signOut by device mode', () => {
  it('keeps the account copy and remembers it on a private device', async () => {
    await useAuth().signOut()

    expect(await Dexie.exists(accountDatabaseName(USER_ID))).toBe(true)
    expect(getLastAccount()).toBe(USER_ID)
    expect(getDatabaseScope()).toBeNull()
    expect(hoisted.clearCachedWrappedKey).toHaveBeenCalled()
  })

  it('deletes the account copy and forgets it on a shared device', async () => {
    hoisted.shared = true

    await useAuth().signOut()

    expect(await Dexie.exists(accountDatabaseName(USER_ID))).toBe(false)
    expect(getLastAccount()).toBeNull()
    expect(getDatabaseScope()).toBeNull()
  })
})
