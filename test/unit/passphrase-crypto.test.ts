import { describe, it, expect } from 'vite-plus/test'
import {
  arrayBufferToBase64,
  derivePassphraseKey,
  encryptWithKey,
  decryptWithKey,
  unwrapDekWithPassphrase,
  unwrapDekWithWrappingKey,
  wrapDekWithPassphrase
} from '../../app/utils/crypto'

async function generateTestDek(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  )
}

const PASSPHRASE = 'abandon ability able about above absent'

describe('wrapDekWithPassphrase', () => {
  it('produces a salt.wrappedKey payload', async () => {
    const dek = await generateTestDek()
    const wrapped = await wrapDekWithPassphrase(dek, PASSPHRASE)

    expect(wrapped.split('.')).toHaveLength(2)
  })

  it('uses a fresh salt on every wrap', async () => {
    const dek = await generateTestDek()
    const first = await wrapDekWithPassphrase(dek, PASSPHRASE)
    const second = await wrapDekWithPassphrase(dek, PASSPHRASE)

    expect(first.split('.')[0]).not.toBe(second.split('.')[0])
  })
})

describe('unwrapDekWithPassphrase', () => {
  it('recovers a DEK that decrypts data encrypted with the original', async () => {
    const dek = await generateTestDek()
    const encrypted = await encryptWithKey({ hello: 'world' }, dek)
    const wrapped = await wrapDekWithPassphrase(dek, PASSPHRASE)

    const recovered = await unwrapDekWithPassphrase(wrapped, PASSPHRASE)
    const decrypted = await decryptWithKey(encrypted, recovered)

    expect(decrypted).toEqual({ hello: 'world' })
  })

  it('rejects a wrong passphrase', async () => {
    const dek = await generateTestDek()
    const wrapped = await wrapDekWithPassphrase(dek, PASSPHRASE)

    await expect(
      unwrapDekWithPassphrase(wrapped, 'abandon ability able about above')
    ).rejects.toThrow()
  })

  it('rejects a malformed payload', async () => {
    await expect(
      unwrapDekWithPassphrase('not-a-valid-payload', PASSPHRASE)
    ).rejects.toThrow('Invalid passphrase-wrapped key format')
  })
})

describe('unwrapDekWithWrappingKey', () => {
  it('recovers the DEK with a previously derived wrapping key', async () => {
    const dek = await generateTestDek()
    const wrapped = await wrapDekWithPassphrase(dek, PASSPHRASE)
    const saltB64 = wrapped.split('.')[0]!
    const salt = Uint8Array.from(atob(saltB64), (char) => char.charCodeAt(0))

    const wrappingKey = await derivePassphraseKey(PASSPHRASE, salt)
    const recovered = await unwrapDekWithWrappingKey(wrapped, wrappingKey)
    const raw = await crypto.subtle.exportKey('raw', recovered)

    expect(arrayBufferToBase64(raw)).toBe(
      arrayBufferToBase64(await crypto.subtle.exportKey('raw', dek))
    )
  })
})
