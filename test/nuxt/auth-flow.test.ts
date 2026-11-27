import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { effectScope, nextTick, ref } from 'vue'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { useAuthFlow } from '../../app/composables/useAuthFlow'
import { useSync } from '../../app/composables/useSync'
import {
  activateLocalDatabase,
  deleteAccountDatabase
} from '../../app/services/db'

const USER_ID = 'user-auth-flow'

const userRef = ref<{ sub: string; email: string } | null>(null)

mockNuxtImport('useSupabaseUser', () => () => userRef)
mockNuxtImport('useSupabaseClient', () => () => ({}))
// A cached DEK makes the login path take the immediate bootstrap branch, which
// is the one that used to switch storage and reload `/auth` mid sign-in.
mockNuxtImport('useEncryption', () => () => ({
  encryptPayload: vi.fn(),
  decryptPayloadWithFallback: vi.fn(),
  hasEncryptionKey: () => true,
  getLegacyKey: vi.fn(async () => null)
}))

/** Lets the auth watcher and the async bootstrap reach their first await. */
async function flush(): Promise<void> {
  await nextTick()
  await Promise.resolve()
  await Promise.resolve()
}

describe('auth flow guard', () => {
  let scope: ReturnType<typeof effectScope>
  let reloadSpy: ReturnType<typeof vi.spyOn>

  beforeEach(async () => {
    userRef.value = null
    sessionStorage.clear()
    useAuthFlow().end()
    await activateLocalDatabase()
    await deleteAccountDatabase(USER_ID)
    reloadSpy = vi.spyOn(window.location, 'reload').mockImplementation(() => {})
    scope = effectScope()
  })

  afterEach(async () => {
    scope.stop()
    reloadSpy.mockRestore()
    useAuthFlow().end()
    await activateLocalDatabase()
    await deleteAccountDatabase(USER_ID)
  })

  it('leaves storage alone while the sign-in form owns the session', async () => {
    useAuthFlow().begin()
    scope.run(() => useSync())

    userRef.value = { sub: USER_ID, email: 'test@example.com' }
    await flush()
    await new Promise((resolve) => setTimeout(resolve, 25))

    // No scope switch and no reload: the auth page will activate the account DB
    // itself and redirect once the key is unlocked.
    expect(sessionStorage.getItem('minimind_scope_switch_attempted')).toBeNull()
    expect(reloadSpy).not.toHaveBeenCalled()
  })

  it('switches storage when a session appears outside the sign-in flow', async () => {
    scope.run(() => useSync())

    userRef.value = { sub: USER_ID, email: 'test@example.com' }
    await flush()

    expect(sessionStorage.getItem('minimind_scope_switch_attempted')).toBe('1')
    await vi.waitFor(() => expect(reloadSpy).toHaveBeenCalled())
  })
})
