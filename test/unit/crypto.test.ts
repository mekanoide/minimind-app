import { describe, it, expect } from 'vite-plus/test'
import {
  arrayBufferToBase64,
  base64ToArrayBuffer,
  wrapKey,
  unwrapKey,
  encryptWithPassphrase,
  decryptWithPassphrase,
  deriveRecoveryId
} from '../../app/utils/crypto'

/**
 * Helper: generates an AES-GCM 256-bit key for testing.
 */
async function generateTestKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  )
}

/**
 * Helper: generates an AES-KW 256-bit wrapper key for testing.
 */
async function generateWrapperKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    { name: 'AES-KW', length: 256 },
    false,
    ['wrapKey', 'unwrapKey']
  )
}

describe('base64 encoding', () => {
  it('produces standard padded base64', () => {
    const bytes = new Uint8Array([0, 1, 2, 253, 254, 255])
    const expected = btoa(String.fromCharCode(...bytes))

    expect(arrayBufferToBase64(bytes)).toBe(expected)
    expect(new Uint8Array(base64ToArrayBuffer(expected))).toEqual(bytes)
    expect(arrayBufferToBase64(new Uint8Array())).toBe('')
  })

  it('round-trips large buffers and ArrayBufferView slices', () => {
    const bytes = new Uint8Array(300_000)
    for (let i = 0; i < bytes.length; i++) bytes[i] = i % 256
    const decoded = new Uint8Array(base64ToArrayBuffer(arrayBufferToBase64(bytes)))
    expect(decoded).toEqual(bytes)

    const view = new Uint8Array(bytes.buffer, 123, 10_000)
    const decodedView = new Uint8Array(
      base64ToArrayBuffer(arrayBufferToBase64(view))
    )
    expect(decodedView).toEqual(view)
  })
})

describe('wrapKey / unwrapKey', () => {
  it('round-trips: unwrapping a wrapped key recovers the original', async () => {
    const originalKey = await generateTestKey()
    const wrapperKey = await generateWrapperKey()

    const wrapped = await wrapKey(originalKey, wrapperKey)
    const unwrapped = await unwrapKey(wrapped, wrapperKey)

    // Export both keys and compare raw bytes
    const originalRaw = await crypto.subtle.exportKey('raw', originalKey)
    const unwrappedRaw = await crypto.subtle.exportKey('raw', unwrapped)

    expect(new Uint8Array(unwrappedRaw)).toEqual(new Uint8Array(originalRaw))
  })

  it('wrapped key is a valid base64 string', async () => {
    const key = await generateTestKey()
    const wrapper = await generateWrapperKey()

    const wrapped = await wrapKey(key, wrapper)
    expect(typeof wrapped).toBe('string')
    expect(wrapped.length).toBeGreaterThan(0)
    // Should not throw when decoded
    expect(() => atob(wrapped)).not.toThrow()
  })

  it('unwrap with wrong wrapper key fails', async () => {
    const key = await generateTestKey()
    const correctWrapper = await generateWrapperKey()
    const wrongWrapper = await generateWrapperKey()

    const wrapped = await wrapKey(key, correctWrapper)

    await expect(unwrapKey(wrapped, wrongWrapper)).rejects.toThrow()
  })

  it('unwrapped key has correct AES-GCM properties', async () => {
    const originalKey = await generateTestKey()
    const wrapperKey = await generateWrapperKey()

    const wrapped = await wrapKey(originalKey, wrapperKey)
    const unwrapped = await unwrapKey(wrapped, wrapperKey)

    expect(unwrapped.algorithm.name).toBe('AES-GCM')
    expect(unwrapped.extractable).toBe(true)
    expect(unwrapped.usages).toContain('encrypt')
    expect(unwrapped.usages).toContain('decrypt')
  })
})

describe('encryptWithPassphrase / decryptWithPassphrase', () => {
  it('round-trips: decrypting an encrypted string recovers the original', async () => {
    const plaintext = 'this is a secret seed phrase for testing'
    const passphrase = 'my-recovery-passphrase-2024'

    // Use fewer iterations for faster tests
    const encrypted = await encryptWithPassphrase(plaintext, passphrase, 1000)
    const decrypted = await decryptWithPassphrase(encrypted, passphrase, 1000)

    expect(decrypted).toBe(plaintext)
  })

  it('payload has three dot-separated base64 parts', async () => {
    const encrypted = await encryptWithPassphrase('hello', 'pass', 1000)
    const parts = encrypted.split('.')

    expect(parts).toHaveLength(3)
    parts.forEach((part) => {
      expect(() => atob(part)).not.toThrow()
    })
  })

  it('different encryptions of the same plaintext produce different payloads (random salt/IV)', async () => {
    const encrypted1 = await encryptWithPassphrase('same text', 'pass', 1000)
    const encrypted2 = await encryptWithPassphrase('same text', 'pass', 1000)

    expect(encrypted1).not.toBe(encrypted2)
  })

  it('decryption with wrong passphrase fails', async () => {
    const encrypted = await encryptWithPassphrase('secret', 'correct-passphrase', 1000)

    await expect(
      decryptWithPassphrase(encrypted, 'wrong-passphrase', 1000)
    ).rejects.toThrow()
  })

  it('rejects malformed payload format', async () => {
    await expect(
      decryptWithPassphrase('not.valid', 'pass', 1000)
    ).rejects.toThrow('Invalid passphrase-encrypted payload format')
  })

  it('handles unicode plaintext correctly', async () => {
    const plaintext = 'café résumé 日本語 emoji 🔐'
    const passphrase = 'contraseña'

    const encrypted = await encryptWithPassphrase(plaintext, passphrase, 1000)
    const decrypted = await decryptWithPassphrase(encrypted, passphrase, 1000)

    expect(decrypted).toBe(plaintext)
  })
})

describe('deriveRecoveryId', () => {
  it('is deterministic for the same passphrase', async () => {
    const id1 = await deriveRecoveryId('my-recovery-phrase')
    const id2 = await deriveRecoveryId('my-recovery-phrase')

    expect(id1).toBe(id2)
  })

  it('produces different IDs for different passphrases', async () => {
    const id1 = await deriveRecoveryId('passphrase-one')
    const id2 = await deriveRecoveryId('passphrase-two')

    expect(id1).not.toBe(id2)
  })

  it('returns a 64-character hex string', async () => {
    const id = await deriveRecoveryId('test-passphrase')

    expect(id).toMatch(/^[0-9a-f]{64}$/)
  })
})
