import { WORDLIST } from '../constants/bip39-wordlist'
import {
  arrayBufferToBase64,
  arrayBufferToHex,
  base64ToArrayBuffer
} from './crypto'

/**
 * Cryptographic primitives for shared Spaces (ADR-0006, ADR-0011, ADR-0012).
 *
 * - An X25519 keypair per account; the public key is published and the private
 *   key is wrapped with the passphrase-derived AES-KW key.
 * - A per-Space AES-GCM DEK wrapped to each member's public key.
 * - A share-link envelope: the DEK wrapped with HKDF-SHA256(token,
 *   salt = invitation id), so the server never sees the token or the DEK.
 *
 * Framework-agnostic: WebCrypto only, no app state.
 */

const SPACE_DEK_INFO = new TextEncoder().encode('minimind-v6-space-dek')
const ENVELOPE_INFO = new TextEncoder().encode('minimind-share-link-v1')
const X25519: Algorithm = { name: 'X25519' }
const X25519_DERIVE_USAGES: KeyUsage[] = ['deriveKey', 'deriveBits']

export type WrappedDekRecipient = {
  membershipId: string
  publicKey: string
}

/** Generates the account's X25519 identity keypair. */
export async function generateIdentityKeypair(): Promise<CryptoKeyPair> {
  return (await crypto.subtle.generateKey(X25519, true, X25519_DERIVE_USAGES)) as CryptoKeyPair
}

/** Exports an X25519 public key as base64 (32 raw bytes). */
export async function exportPublicKey(publicKey: CryptoKey): Promise<string> {
  return arrayBufferToBase64(await crypto.subtle.exportKey('raw', publicKey))
}

/** Imports an X25519 public key from base64. */
export async function importPublicKey(publicKeyBase64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    base64ToArrayBuffer(publicKeyBase64),
    X25519,
    true,
    []
  )
}

/**
 * Wraps the X25519 private key with the passphrase-derived AES-KW key.
 * The account key layer derives that key (PBKDF2 + AES-KW) from the same
 * passphrase and salt as the account DEK, so the device cache reuses it.
 */
export async function wrapPrivateKeyWithWrappingKey(
  privateKey: CryptoKey,
  wrappingKey: CryptoKey
): Promise<string> {
  const wrapped = await crypto.subtle.wrapKey('pkcs8', privateKey, wrappingKey, 'AES-KW')
  return arrayBufferToBase64(wrapped)
}

/** Unwraps the X25519 private key with the passphrase-derived AES-KW key. */
export async function unwrapPrivateKeyWithWrappingKey(
  wrappedPrivateKey: string,
  wrappingKey: CryptoKey
): Promise<CryptoKey> {
  return crypto.subtle.unwrapKey(
    'pkcs8',
    base64ToArrayBuffer(wrappedPrivateKey),
    wrappingKey,
    'AES-KW',
    X25519,
    true,
    X25519_DERIVE_USAGES
  )
}

/** Generates a per-Space AES-GCM DEK. */
export async function generateSpaceDek(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt'
  ])
}

async function deriveDekWrappingKey(sharedSecret: ArrayBuffer): Promise<CryptoKey> {
  const hkdfKey = await crypto.subtle.importKey('raw', sharedSecret, 'HKDF', false, [
    'deriveKey'
  ])
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(0),
      info: SPACE_DEK_INFO
    },
    hkdfKey,
    { name: 'AES-KW', length: 256 },
    false,
    ['wrapKey', 'unwrapKey']
  )
}

/**
 * Wraps a Space DEK to a recipient public key with a fresh ephemeral
 * X25519 key and HKDF-SHA256 (ECDH + HKDF + AES-KW).
 * Returns `ephemeralPublicBase64.wrappedDekBase64`.
 */
export async function wrapDekForRecipient(
  dek: CryptoKey,
  recipientPublicKeyBase64: string
): Promise<string> {
  const recipient = await importPublicKey(recipientPublicKeyBase64)
  const ephemeral = await generateIdentityKeypair()
  const shared = await crypto.subtle.deriveBits(
    { name: 'X25519', public: recipient } as EcdhKeyDeriveParams,
    ephemeral.privateKey,
    256
  )
  const wrappingKey = await deriveDekWrappingKey(shared)
  const wrapped = await crypto.subtle.wrapKey('raw', dek, wrappingKey, 'AES-KW')
  const ephemeralPublic = await exportPublicKey(ephemeral.publicKey)
  return `${ephemeralPublic}.${arrayBufferToBase64(wrapped)}`
}

/** Unwraps a Space DEK wrapped to the recipient's public key. */
export async function unwrapDekForRecipient(
  wrappedDek: string,
  privateKey: CryptoKey
): Promise<CryptoKey> {
  const [ephemeralPublicBase64, wrappedBase64] = wrappedDek.split('.')
  if (!ephemeralPublicBase64 || !wrappedBase64) {
    throw new Error('invalid_wrapped_dek')
  }
  const ephemeralPublic = await importPublicKey(ephemeralPublicBase64)
  const shared = await crypto.subtle.deriveBits(
    { name: 'X25519', public: ephemeralPublic } as EcdhKeyDeriveParams,
    privateKey,
    256
  )
  const wrappingKey = await deriveDekWrappingKey(shared)
  return crypto.subtle.unwrapKey(
    'raw',
    base64ToArrayBuffer(wrappedBase64),
    wrappingKey,
    'AES-KW',
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  )
}

async function deriveEnvelopeKey(token: string, invitationId: string): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(token),
    'HKDF',
    false,
    ['deriveKey']
  )
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode(invitationId),
      info: ENVELOPE_INFO
    },
    keyMaterial,
    { name: 'AES-KW', length: 256 },
    false,
    ['wrapKey', 'unwrapKey']
  )
}

/**
 * Seals the Space DEK into a share-link envelope with HKDF-SHA256(token,
 * salt = invitationId). The server stores the envelope, never the token.
 */
export async function sealEnvelope(
  dek: CryptoKey,
  token: string,
  invitationId: string
): Promise<string> {
  const key = await deriveEnvelopeKey(token, invitationId)
  const wrapped = await crypto.subtle.wrapKey('raw', dek, key, 'AES-KW')
  return arrayBufferToBase64(wrapped)
}

/** Opens a share-link envelope with the link token and invitation id. */
export async function openEnvelope(
  envelope: string,
  token: string,
  invitationId: string
): Promise<CryptoKey> {
  const key = await deriveEnvelopeKey(token, invitationId)
  return crypto.subtle.unwrapKey(
    'raw',
    base64ToArrayBuffer(envelope),
    key,
    'AES-KW',
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  )
}

/** Generates a URL-safe random share-link token (32 bytes). */
export function generateInvitationToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return arrayBufferToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

/**
 * SHA-256 hex of the base64 public key, matching the server's
 * `sha256(convert_to(public_key, 'UTF8'))`.
 */
export async function fingerprintHash(publicKeyBase64: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(publicKeyBase64)
  )
  return arrayBufferToHex(digest)
}

/**
 * Renders the first 44 bits of a SHA-256 hex digest as BIP39 words (four by
 * default: 4 x 11 bits).
 */
export function fingerprintWords(hashHex: string, count = 4): string[] {
  const bytes = hashHex.match(/.{2}/g)?.map((byte) => Number.parseInt(byte, 16)) ?? []
  if (bytes.length < 6) throw new Error('invalid_fingerprint')
  let value = 0n
  for (const byte of bytes.slice(0, 6)) {
    value = (value << 8n) | BigInt(byte)
  }
  value >>= 48n - BigInt(count) * 11n
  const words: string[] = []
  for (let index = count - 1; index >= 0; index -= 1) {
    const word = WORDLIST[Number(value & 0x7ffn)]
    if (!word) throw new Error('invalid_fingerprint')
    words[index] = word
    value >>= 11n
  }
  return words
}
