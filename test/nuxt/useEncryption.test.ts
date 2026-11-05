import { describe, it, expect, beforeEach } from 'vite-plus/test'
import { useEncryption } from '../../app/composables/useEncryption'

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
})
