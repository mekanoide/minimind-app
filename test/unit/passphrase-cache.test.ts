import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import {
  cachePassphraseKey,
  clearPassphraseKey,
  loadPassphraseKey
} from '../../app/utils/passphrase-cache'

afterEach(async () => {
  await clearPassphraseKey()
})

describe('passphrase-cache', () => {
  it('reuses the cached handle until it is cleared', async () => {
    const key = await crypto.subtle.generateKey(
      { name: 'AES-KW', length: 256 },
      false,
      ['wrapKey', 'unwrapKey']
    )
    await cachePassphraseKey(key)

    const first = await loadPassphraseKey()
    const second = await loadPassphraseKey()

    expect(first).toBe(key)
    expect(second).toBe(first)

    await clearPassphraseKey()
    expect(await loadPassphraseKey()).toBeNull()
  })
})
