import { describe, it, expect, beforeEach } from 'vite-plus/test'
import { useEncryption } from '../../app/composables/useEncryption'
import {
  arrayBufferToBase64,
  base64ToArrayBuffer,
  encryptWithKey
} from '../../app/utils/crypto'

async function generateAesKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt'
  ])
}

beforeEach(() => {
  localStorage.clear()
})

describe('useEncryption', () => {
  describe('hasEncryptionKey', () => {
    it('returns false when no key is stored', () => {
      const { hasEncryptionKey } = useEncryption()
      expect(hasEncryptionKey()).toBe(false)
    })

    it('returns true after a key is stored', async () => {
      const { storeKeyInSession, hasEncryptionKey } = useEncryption()
      await storeKeyInSession(await generateAesKey())
      expect(hasEncryptionKey()).toBe(true)
    })
  })

  describe('storeKeyInSession / getKeyFromSession', () => {
    it('returns null when no key is in storage', async () => {
      const { getKeyFromSession } = useEncryption()
      expect(await getKeyFromSession()).toBeNull()
    })

    it('round-trips a CryptoKey through localStorage', async () => {
      const { storeKeyInSession, getKeyFromSession } = useEncryption()
      await storeKeyInSession(await generateAesKey())
      const retrieved = await getKeyFromSession()
      expect(retrieved).toBeInstanceOf(CryptoKey)
    })

    it('retrieved key retains its usages', async () => {
      const { storeKeyInSession, getKeyFromSession } = useEncryption()
      await storeKeyInSession(await generateAesKey())
      const key = await getKeyFromSession()
      expect(key!.usages).toContain('encrypt')
      expect(key!.usages).toContain('decrypt')
    })

    it('reuses the unwrapped key while the stored blob is unchanged', async () => {
      const { storeKeyInSession, getKeyFromSession } = useEncryption()
      await storeKeyInSession(await generateAesKey())

      const first = await getKeyFromSession()
      const second = await getKeyFromSession()

      expect(second).toBe(first)
    })

    it('migrates a raw 32-byte key to the SPK-wrapped format', async () => {
      const raw = crypto.getRandomValues(new Uint8Array(32))
      const rawBase64 = arrayBufferToBase64(raw)
      localStorage.setItem('minimind_encryption_key', rawBase64)
      const { getKeyFromSession, encryptPayload, decryptPayload } = useEncryption()

      const key = await getKeyFromSession()
      expect(key).toBeInstanceOf(CryptoKey)

      const stored = localStorage.getItem('minimind_encryption_key')
      expect(stored).not.toBe(rawBase64)
      expect(base64ToArrayBuffer(stored!).byteLength).toBe(40)

      const encrypted = await encryptPayload({ migrated: true })
      expect(await decryptPayload(encrypted)).toEqual({ migrated: true })
    })
  })

  describe('clearEncryptionKey', () => {
    it('removes the key so hasEncryptionKey returns false', async () => {
      const { storeKeyInSession, clearEncryptionKey, hasEncryptionKey } =
        useEncryption()
      await storeKeyInSession(await generateAesKey())
      clearEncryptionKey()
      expect(hasEncryptionKey()).toBe(false)
    })

    it('makes getKeyFromSession return null', async () => {
      const { storeKeyInSession, clearEncryptionKey, getKeyFromSession } =
        useEncryption()
      await storeKeyInSession(await generateAesKey())
      clearEncryptionKey()
      expect(await getKeyFromSession()).toBeNull()
    })
  })

  describe('encryptPayload / decryptPayload', () => {
    beforeEach(async () => {
      const { storeKeyInSession } = useEncryption()
      await storeKeyInSession(await generateAesKey())
    })

    it('round-trips a payload through encrypt → decrypt', async () => {
      const { encryptPayload, decryptPayload } = useEncryption()
      const original = { title: 'Hello', count: 42, nested: { ok: true } }
      const encrypted = await encryptPayload(original)
      expect(await decryptPayload(encrypted)).toEqual(original)
    })

    it('encrypted string contains a dot separator', async () => {
      const { encryptPayload } = useEncryption()
      const encrypted = await encryptPayload({ foo: 'bar' })
      expect(encrypted).toContain('.')
    })

    it('produces different ciphertext for the same plaintext (random IV)', async () => {
      const { encryptPayload } = useEncryption()
      const data = { test: 'value' }
      const enc1 = await encryptPayload(data)
      const enc2 = await encryptPayload(data)
      expect(enc1).not.toBe(enc2)
    })

    it('throws when no encryption key is available', async () => {
      localStorage.clear()
      const { encryptPayload } = useEncryption()
      await expect(encryptPayload({ foo: 'bar' })).rejects.toThrow(
        'Encryption key not available'
      )
    })

    it('throws on an invalid encrypted string format', async () => {
      const { decryptPayload } = useEncryption()
      await expect(decryptPayload('nodothere')).rejects.toThrow(
        'Invalid encrypted data format'
      )
    })
  })

  describe('legacy key and fallback', () => {
    it('caches the legacy key and decrypts payloads sealed with it', async () => {
      const sessionKey = await generateAesKey()
      const legacyKey = await generateAesKey()
      const {
        storeKeyInSession,
        storeLegacyKey,
        getLegacyKey,
        decryptPayloadWithFallback
      } = useEncryption()
      await storeKeyInSession(sessionKey)
      await storeLegacyKey(legacyKey)

      const first = await getLegacyKey()
      const second = await getLegacyKey()
      expect(second).toBe(first)

      const encrypted = await encryptWithKey({ legacy: 'payload' }, legacyKey)
      expect(await decryptPayloadWithFallback(encrypted)).toEqual({
        decrypted: { legacy: 'payload' },
        wasMigrated: true
      })
    })

    it('clears the cached legacy key', async () => {
      const {
        storeLegacyKey,
        getLegacyKey,
        clearLegacyKey
      } = useEncryption()
      await storeLegacyKey(await generateAesKey())

      clearLegacyKey()

      expect(await getLegacyKey()).toBeNull()
    })
  })
})
