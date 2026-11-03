import { describe, it, expect } from 'vitest'
import { derivePassphraseKey } from '../../app/utils/crypto'
import {
  exportPublicKey,
  fingerprintHash,
  fingerprintWords,
  generateIdentityKeypair,
  generateInvitationToken,
  generateSpaceDek,
  importPublicKey,
  openEnvelope,
  sealEnvelope,
  unwrapDekForRecipient,
  unwrapPrivateKeyWithWrappingKey,
  wrapDekForRecipient,
  wrapPrivateKeyWithWrappingKey
} from '../../app/utils/sharing-crypto'

const PASSPHRASE = 'abandon ability able about above absent'

async function makeWrappingKey(): Promise<CryptoKey> {
  return derivePassphraseKey(
    PASSPHRASE,
    crypto.getRandomValues(new Uint8Array(16))
  )
}

async function encryptText(dek: CryptoKey, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    dek,
    new TextEncoder().encode(text)
  )
  return { iv, ciphertext }
}

async function decryptText(
  dek: CryptoKey,
  iv: Uint8Array,
  ciphertext: ArrayBuffer
): Promise<string> {
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, dek, ciphertext)
  return new TextDecoder().decode(plaintext)
}

describe('identity keys', () => {
  it('exports and imports the public key', async () => {
    const pair = await generateIdentityKeypair()
    const base64 = await exportPublicKey(pair.publicKey)
    expect(base64.length).toBeGreaterThan(40)
    expect((await importPublicKey(base64)).type).toBe('public')
  })

  it('wraps and unwraps the private key', async () => {
    const pair = await generateIdentityKeypair()
    const key = await makeWrappingKey()
    const wrapped = await wrapPrivateKeyWithWrappingKey(pair.privateKey, key)
    expect((await unwrapPrivateKeyWithWrappingKey(wrapped, key)).type).toBe(
      'private'
    )
  })

  it('rejects the wrong wrapping key', async () => {
    const pair = await generateIdentityKeypair()
    const wrapped = await wrapPrivateKeyWithWrappingKey(
      pair.privateKey,
      await makeWrappingKey()
    )
    await expect(
      unwrapPrivateKeyWithWrappingKey(wrapped, await makeWrappingKey())
    ).rejects.toThrow()
  })
})

describe('Space DEK', () => {
  it('wraps to a recipient and round-trips content', async () => {
    const recipient = await generateIdentityKeypair()
    const publicKey = await exportPublicKey(recipient.publicKey)
    const dek = await generateSpaceDek()
    const wrapped = await wrapDekForRecipient(dek, publicKey)
    const unwrapped = await unwrapDekForRecipient(wrapped, recipient.privateKey)
    const { iv, ciphertext } = await encryptText(dek, 'secret')
    expect(await decryptText(unwrapped, iv, ciphertext)).toBe('secret')
  })

  it('fails with the wrong private key', async () => {
    const recipient = await generateIdentityKeypair()
    const other = await generateIdentityKeypair()
    const dek = await generateSpaceDek()
    const wrapped = await wrapDekForRecipient(
      dek,
      await exportPublicKey(recipient.publicKey)
    )
    await expect(unwrapDekForRecipient(wrapped, other.privateKey)).rejects.toThrow()
  })
})

describe('envelope', () => {
  it('seals and opens with the link token and invitation id', async () => {
    const dek = await generateSpaceDek()
    const token = generateInvitationToken()
    const invitationId = crypto.randomUUID()
    const envelope = await sealEnvelope(dek, token, invitationId)
    const opened = await openEnvelope(envelope, token, invitationId)
    const { iv, ciphertext } = await encryptText(dek, 'hello')
    expect(await decryptText(opened, iv, ciphertext)).toBe('hello')
  })

  it('fails with the wrong token or invitation id', async () => {
    const dek = await generateSpaceDek()
    const token = generateInvitationToken()
    const invitationId = crypto.randomUUID()
    const envelope = await sealEnvelope(dek, token, invitationId)
    await expect(
      openEnvelope(envelope, generateInvitationToken(), invitationId)
    ).rejects.toThrow()
    await expect(
      openEnvelope(envelope, token, crypto.randomUUID())
    ).rejects.toThrow()
  })

  it('generates URL-safe tokens', () => {
    expect(generateInvitationToken()).toMatch(/^[A-Za-z0-9_-]+$/)
  })
})

describe('fingerprint', () => {
  it('hashes the base64 public key and renders four words', async () => {
    const pair = await generateIdentityKeypair()
    const publicKey = await exportPublicKey(pair.publicKey)
    const hash = await fingerprintHash(publicKey)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    const words = fingerprintWords(hash)
    expect(words).toHaveLength(4)
    expect(words.every((word) => word.length > 0)).toBe(true)
  })

  it('renders the zero hash deterministically', () => {
    expect(fingerprintWords('00'.repeat(32))).toEqual([
      'abandon',
      'abandon',
      'abandon',
      'abandon'
    ])
  })
})
