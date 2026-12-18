import { beforeEach, describe, expect, it } from 'vite-plus/test'
import {
  cacheWrappedKey,
  clearAccountKeys,
  getCachedWrappedKey,
  getLegacyKey,
  getSessionKey,
  storeLegacyKey,
  storeSessionKey
} from '../../app/services/key-session'
import {
  cachePassphraseKey,
  clearPassphraseKey,
  loadPassphraseKey
} from '../../app/utils/passphrase-cache'

async function generateAesKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt'
  ])
}

async function generateWrappingKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-KW', length: 256 }, false, [
    'wrapKey',
    'unwrapKey'
  ])
}

beforeEach(async () => {
  localStorage.clear()
  await clearPassphraseKey()
  await storeSessionKey(await generateAesKey())
  await storeLegacyKey(await generateAesKey())
  cacheWrappedKey('wrapped-seed-key')
  await cachePassphraseKey(await generateWrappingKey())
})

describe('clearAccountKeys', () => {
  it('keeps the session DEK and passphrase when finalising conversion', async () => {
    await clearAccountKeys({ session: false })

    expect(await getSessionKey()).not.toBeNull()
    expect(await getLegacyKey()).toBeNull()
    expect(getCachedWrappedKey()).toBeNull()
    expect(await loadPassphraseKey()).not.toBeNull()
  })

  it('clears every key when passphrase clearing is requested', async () => {
    await clearAccountKeys({ passphrase: true })

    expect(await getSessionKey()).toBeNull()
    expect(await getLegacyKey()).toBeNull()
    expect(getCachedWrappedKey()).toBeNull()
    expect(await loadPassphraseKey()).toBeNull()
  })
})
