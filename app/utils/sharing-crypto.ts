import { WORDLIST } from '../constants/bip39-wordlist'
import { MAX_SPACE_ALIAS_LENGTH } from '../constants/spaces'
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
const X25519_USAGES: KeyUsage[] = ['deriveBits']

/** Generates an X25519 keypair (identity or ephemeral). */
export async function generateX25519Keypair(): Promise<CryptoKeyPair> {
  return (await crypto.subtle.generateKey(X25519, true, X25519_USAGES)) as CryptoKeyPair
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
    false,
    X25519_USAGES
  )
}

/**
 * Re-wraps the X25519 private key under a new passphrase-derived AES-KW key.
 * The temporary extractable handle never leaves this function; callers keep
 * receiving the non-extractable one from {@link unwrapPrivateKeyWithWrappingKey}.
 */
export async function rewrapPrivateKeyWithWrappingKey(
  wrappedPrivateKey: string,
  currentWrappingKey: CryptoKey,
  nextWrappingKey: CryptoKey
): Promise<string> {
  const privateKey = await crypto.subtle.unwrapKey(
    'pkcs8',
    base64ToArrayBuffer(wrappedPrivateKey),
    currentWrappingKey,
    'AES-KW',
    X25519,
    true,
    X25519_USAGES
  )
  return wrapPrivateKeyWithWrappingKey(privateKey, nextWrappingKey)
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
  const ephemeral = await generateX25519Keypair()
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
 * Renders the first 44 bits of a SHA-256 hex digest as four BIP39 words
 * (4 x 11 bits). The fingerprint is always four words (ADR-0011).
 */
export function fingerprintWords(hashHex: string): string[] {
  if (!/^[0-9a-f]{64}$/i.test(hashHex)) throw new Error('invalid_fingerprint')
  const bytes = hashHex.match(/.{2}/g)!.map((byte) => Number.parseInt(byte, 16))
  let value = 0n
  for (const byte of bytes.slice(0, 6)) {
    value = (value << 8n) | BigInt(byte)
  }
  value >>= 4n

  const words: string[] = []
  for (let index = 3; index >= 0; index -= 1) {
    const word = WORDLIST[Number(value & 0x7ffn)]
    if (!word) throw new Error('invalid_fingerprint')
    words[index] = word
    value >>= 11n
  }
  return words
}

const SPACE_METADATA_AAD = 'minimind-space-metadata-v1'

/** Wraps a Space DEK with the device passphrase key for local storage. */
export async function wrapSpaceDek(
  dek: CryptoKey,
  wrappingKey: CryptoKey
): Promise<string> {
  const wrapped = await crypto.subtle.wrapKey('raw', dek, wrappingKey, 'AES-KW')
  return arrayBufferToBase64(wrapped)
}

/** Unwraps the locally stored Space DEK. */
export async function unwrapSpaceDek(
  wrappedDek: string,
  wrappingKey: CryptoKey
): Promise<CryptoKey> {
  return crypto.subtle.unwrapKey(
    'raw',
    base64ToArrayBuffer(wrappedDek),
    wrappingKey,
    'AES-KW',
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  )
}

/**
 * Seals the Space name/colour with its DEK. The epoch is authenticated as
 * associated data so a sealed blob cannot be replayed after a key rotation.
 */
export async function sealSpaceMetadata(
  dek: CryptoKey,
  metadata: { name: string; color: string },
  epoch: number
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: new TextEncoder().encode(`${SPACE_METADATA_AAD}:${epoch}`)
    },
    dek,
    new TextEncoder().encode(JSON.stringify(metadata))
  )
  return `${arrayBufferToBase64(iv.buffer)}.${arrayBufferToBase64(ciphertext)}`
}

/** Opens a sealed Space metadata blob. */
export async function openSpaceMetadata(
  dek: CryptoKey,
  sealed: string,
  epoch: number
): Promise<{ name: string; color: string }> {
  const [ivB64, ciphertextB64] = sealed.split('.')
  if (!ivB64 || !ciphertextB64) throw new Error('invalid_space_metadata')
  const plaintext = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: new Uint8Array(base64ToArrayBuffer(ivB64)),
      additionalData: new TextEncoder().encode(`${SPACE_METADATA_AAD}:${epoch}`)
    },
    dek,
    base64ToArrayBuffer(ciphertextB64)
  )
  return JSON.parse(new TextDecoder().decode(plaintext)) as {
    name: string
    color: string
  }
}

const DOCUMENT_AAD = 'minimind-document-v1'

/**
 * Seals a document payload (metadata or body) with the Space DEK. The document
 * id and the epoch are authenticated as associated data, so a blob cannot be
 * replayed on another document or after a rotation.
 */
export async function sealDocumentContent(
  dek: CryptoKey,
  payload: unknown,
  documentId: string,
  epoch: number
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: new TextEncoder().encode(
        `${DOCUMENT_AAD}:${documentId}:${epoch}`
      )
    },
    dek,
    new TextEncoder().encode(JSON.stringify(payload))
  )
  return `${arrayBufferToBase64(iv.buffer)}.${arrayBufferToBase64(ciphertext)}`
}

/** Opens a sealed document payload; throws when the AAD or the key is wrong. */
export async function openDocumentContent<T>(
  dek: CryptoKey,
  sealed: string,
  documentId: string,
  epoch: number
): Promise<T> {
  const [ivB64, ciphertextB64] = sealed.split('.')
  if (!ivB64 || !ciphertextB64) throw new Error('invalid_document_payload')
  const plaintext = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: new Uint8Array(base64ToArrayBuffer(ivB64)),
      additionalData: new TextEncoder().encode(
        `${DOCUMENT_AAD}:${documentId}:${epoch}`
      )
    },
    dek,
    base64ToArrayBuffer(ciphertextB64)
  )
  return JSON.parse(new TextDecoder().decode(plaintext)) as T
}

const LABEL_AAD = 'minimind-space-label-v1'

/**
 * Seals a Space label payload with the Space DEK. The label id and the epoch
 * are authenticated as associated data, and the domain differs from document
 * blobs so a label can never be replayed as document content.
 */
export async function sealSpaceLabel(
  dek: CryptoKey,
  payload: unknown,
  labelId: string,
  epoch: number
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: new TextEncoder().encode(
        `${LABEL_AAD}:${labelId}:${epoch}`
      )
    },
    dek,
    new TextEncoder().encode(JSON.stringify(payload))
  )
  return `${arrayBufferToBase64(iv.buffer)}.${arrayBufferToBase64(ciphertext)}`
}

/** Opens a sealed Space label payload; throws when the AAD or the key is wrong. */
export async function openSpaceLabel<T>(
  dek: CryptoKey,
  sealed: string,
  labelId: string,
  epoch: number
): Promise<T> {
  const [ivB64, ciphertextB64] = sealed.split('.')
  if (!ivB64 || !ciphertextB64) throw new Error('invalid_label_payload')
  const plaintext = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: new Uint8Array(base64ToArrayBuffer(ivB64)),
      additionalData: new TextEncoder().encode(
        `${LABEL_AAD}:${labelId}:${epoch}`
      )
    },
    dek,
    base64ToArrayBuffer(ciphertextB64)
  )
  return JSON.parse(new TextDecoder().decode(plaintext)) as T
}

/** Generates a two-word member alias (e.g. "blue owl"). */
export function generateSpaceAlias(): string {
  for (let attempt = 0; attempt < 32; attempt += 1) {
    const picks = crypto.getRandomValues(new Uint32Array(2))
    const alias = [...picks]
      .map((value) => WORDLIST[value % WORDLIST.length])
      .join(' ')
    if (alias.length <= MAX_SPACE_ALIAS_LENGTH) return alias
  }
  const [pick] = crypto.getRandomValues(new Uint32Array(1))
  return (WORDLIST[pick! % WORDLIST.length] ?? 'member').slice(
    0,
    MAX_SPACE_ALIAS_LENGTH
  )
}
