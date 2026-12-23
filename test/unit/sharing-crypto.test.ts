import { describe, it, expect } from 'vite-plus/test'
import { WORDLIST } from '../../app/constants/bip39-wordlist'
import {
  exportPublicKey,
  fingerprintHash,
  fingerprintWords,
  generateInvitationToken,
  generateSpaceAlias,
  generateSpaceDek,
  generateX25519Keypair,
  importPublicKey,
  openEnvelope,
  sealEnvelope,
  unwrapDekForRecipient,
  unwrapPrivateKeyWithWrappingKey,
  wrapDekForRecipient,
  wrapPrivateKeyWithWrappingKey
} from '../../app/utils/sharing-crypto'
import {
  decryptText,
  encryptText,
  makeWrappingKey
} from '../helpers/sharingTestCrypto'

describe('identity keys', () => {
  it('exports and imports the public key', async () => {
    const pair = await generateX25519Keypair()
    const base64 = await exportPublicKey(pair.publicKey)
    expect(base64.length).toBeGreaterThan(40)
    expect((await importPublicKey(base64)).type).toBe('public')
  })

  it('wraps and unwraps the private key', async () => {
    const pair = await generateX25519Keypair()
    const key = await makeWrappingKey()
    const wrapped = await wrapPrivateKeyWithWrappingKey(pair.privateKey, key)
    expect((await unwrapPrivateKeyWithWrappingKey(wrapped, key)).type).toBe(
      'private'
    )
  })

  it('rejects the wrong wrapping key', async () => {
    const pair = await generateX25519Keypair()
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
    const recipient = await generateX25519Keypair()
    const publicKey = await exportPublicKey(recipient.publicKey)
    const dek = await generateSpaceDek()
    const wrapped = await wrapDekForRecipient(dek, publicKey)
    const unwrapped = await unwrapDekForRecipient(wrapped, recipient.privateKey)
    const { iv, ciphertext } = await encryptText(dek, 'secret')
    expect(await decryptText(unwrapped, iv, ciphertext)).toBe('secret')
  })

  it('fails with the wrong private key or malformed payload', async () => {
    const recipient = await generateX25519Keypair()
    const other = await generateX25519Keypair()
    const dek = await generateSpaceDek()
    const wrapped = await wrapDekForRecipient(
      dek,
      await exportPublicKey(recipient.publicKey)
    )
    await expect(unwrapDekForRecipient(wrapped, other.privateKey)).rejects.toThrow()
    await expect(unwrapDekForRecipient('bad', recipient.privateKey)).rejects.toThrow()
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

  it('binds the token to the invitation id deterministically', async () => {
    const rawDek = new Uint8Array(32).fill(1)
    const dek = await crypto.subtle.importKey('raw', rawDek, 'AES-GCM', true, [
      'encrypt',
      'decrypt'
    ])
    const invitationId = '00000000-0000-0000-0000-000000000001'
    const first = await sealEnvelope(dek, 'token-123', invitationId)
    const second = await sealEnvelope(dek, 'token-123', invitationId)
    expect(first).toBe(second)
    expect(await sealEnvelope(dek, 'token-124', invitationId)).not.toBe(first)
    expect(await sealEnvelope(dek, 'token-123', crypto.randomUUID())).not.toBe(
      first
    )
  })

  it('generates URL-safe tokens', () => {
    expect(generateInvitationToken()).toMatch(/^[A-Za-z0-9_-]+$/)
  })

  it('keeps generated aliases within the 16-character limit', () => {
    for (let index = 0; index < 100; index += 1) {
      const alias = generateSpaceAlias()
      expect(alias.length).toBeGreaterThan(0)
      expect(alias.length).toBeLessThanOrEqual(16)
    }
  })
})

describe('fingerprint', () => {
  it('hashes the base64 public key and renders four words', async () => {
    const pair = await generateX25519Keypair()
    const publicKey = await exportPublicKey(pair.publicKey)
    const hash = await fingerprintHash(publicKey)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    const words = fingerprintWords(hash)
    expect(words).toHaveLength(4)
    expect(words.every((word) => word.length > 0)).toBe(true)
  })

  it('renders the zero and all-ones hashes deterministically', () => {
    expect(fingerprintWords('00'.repeat(32))).toEqual([
      'abandon',
      'abandon',
      'abandon',
      'abandon'
    ])
    const lastWord = WORDLIST[2047]
    expect(fingerprintWords('ff'.repeat(32))).toEqual([
      lastWord,
      lastWord,
      lastWord,
      lastWord
    ])
  })

  it('rejects malformed hashes', () => {
    expect(() => fingerprintWords('abc')).toThrow('invalid_fingerprint')
  })
})
