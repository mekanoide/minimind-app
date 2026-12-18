import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { computed, ref } from 'vue'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import Dexie from 'dexie'
import { useAuth } from '../../app/composables/useAuth'
import {
  cachePassphraseKey,
  clearPassphraseKey,
  loadPassphraseKey
} from '../../app/utils/passphrase-cache'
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
import {
  cacheWrappedKey,
  getCachedWrappedKey,
  getLegacyKey,
  getSessionKey,
  storeLegacyKey,
  storeSessionKey
} from '../../app/services/key-session'

const USER_ID = 'user-signout-private'

const hoisted = vi.hoisted(() => ({
  shared: false,
  user: { sub: 'user-signout-private' } as { sub?: string } | null,
  signOut: vi.fn(async () => ({ error: null })),
  assign: vi.fn()
}))

mockNuxtImport('useSupabaseClient', () => () => ({
  auth: { signOut: hoisted.signOut }
}))
mockNuxtImport('useSupabaseUser', () => () => ref(hoisted.user))
mockNuxtImport('useDeviceMode', () => () => ({
  isShared: computed(() => hoisted.shared)
}))

async function seedKeyMaterial(): Promise<void> {
  await storeSessionKey(
    await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
      'encrypt',
      'decrypt'
    ])
  )
  await storeLegacyKey(
    await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
      'encrypt',
      'decrypt'
    ])
  )
  cacheWrappedKey('wrapped-seed-key')
  await cachePassphraseKey(
    await crypto.subtle.generateKey({ name: 'AES-KW', length: 256 }, false, [
      'wrapKey',
      'unwrapKey'
    ])
  )
}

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
  await clearPassphraseKey()
  await activateLocalDatabase()
  await deleteAccountDatabase(USER_ID)
  forgetLastAccount()
})

describe('useAuth signOut by device mode', () => {
  it('keeps the account copy, passphrase cache and remembers it on a private device', async () => {
    await seedKeyMaterial()
    await useAuth().signOut()

    expect(await Dexie.exists(accountDatabaseName(USER_ID))).toBe(true)
    expect(getLastAccount()).toBe(USER_ID)
    expect(getDatabaseScope()).toBeNull()
    expect(getCachedWrappedKey()).toBeNull()
    expect(await getSessionKey()).toBeNull()
    expect(await getLegacyKey()).toBeNull()
    expect(await loadPassphraseKey()).not.toBeNull()
  })

  it('deletes the account copy and passphrase cache on a shared device', async () => {
    hoisted.shared = true
    await seedKeyMaterial()

    await useAuth().signOut()

    expect(await Dexie.exists(accountDatabaseName(USER_ID))).toBe(false)
    expect(getLastAccount()).toBeNull()
    expect(getDatabaseScope()).toBeNull()
    expect(await loadPassphraseKey()).toBeNull()
  })
})
