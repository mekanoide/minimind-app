import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { ref } from 'vue'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { useAuthFlow } from '../../app/composables/useAuthFlow'
import { ensureAccountDatabase } from '../../app/composables/useAccountDatabase'
import {
  activateLocalDatabase,
  deleteAccountDatabase,
  getDatabaseScope
} from '../../app/services/db'

const USER_ID = 'user-auth-flow'

const userRef = ref<{ sub: string; email: string } | null>(null)

mockNuxtImport('useSupabaseUser', () => () => userRef)

describe('ensureAccountDatabase', () => {
  let reloadSpy: ReturnType<typeof vi.spyOn>

  beforeEach(async () => {
    userRef.value = null
    sessionStorage.clear()
    useAuthFlow().end()
    await activateLocalDatabase()
    await deleteAccountDatabase(USER_ID)
    reloadSpy = vi.spyOn(window.location, 'reload').mockImplementation(() => {})
  })

  afterEach(async () => {
    reloadSpy.mockRestore()
    useAuthFlow().end()
    await activateLocalDatabase()
    await deleteAccountDatabase(USER_ID)
  })

  it('leaves storage alone while the sign-in form owns the session', async () => {
    useAuthFlow().begin()
    userRef.value = { sub: USER_ID, email: 'test@example.com' }

    expect(await ensureAccountDatabase()).toBe(false)

    // No scope switch and no reload: the auth page will activate the account DB
    // itself and redirect once the key is unlocked.
    expect(sessionStorage.getItem('minimind_scope_switch_attempted')).toBeNull()
    expect(getDatabaseScope()).toBeNull()
    expect(reloadSpy).not.toHaveBeenCalled()
  })

  it('switches storage when a session appears outside the sign-in flow', async () => {
    userRef.value = { sub: USER_ID, email: 'test@example.com' }

    expect(await ensureAccountDatabase()).toBe(false)

    expect(sessionStorage.getItem('minimind_scope_switch_attempted')).toBe('1')
    expect(getDatabaseScope()).toBe(USER_ID)
    expect(reloadSpy).toHaveBeenCalled()
  })

  it('activates the account database at boot without reloading', async () => {
    expect(await ensureAccountDatabase({ userId: USER_ID, reload: false })).toBe(true)

    expect(getDatabaseScope()).toBe(USER_ID)
    expect(sessionStorage.getItem('minimind_scope_switch_attempted')).toBeNull()
    expect(reloadSpy).not.toHaveBeenCalled()
  })

  it('is ready when the active database already matches the session', async () => {
    userRef.value = { sub: USER_ID, email: 'test@example.com' }
    await ensureAccountDatabase({ userId: USER_ID, reload: false })

    expect(await ensureAccountDatabase()).toBe(true)
    expect(reloadSpy).not.toHaveBeenCalled()
  })
})
