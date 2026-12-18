import { base64ToArrayBuffer, unwrapKey, wrapKey } from '../utils/crypto'
import { clearPassphraseKey } from '../utils/passphrase-cache'

const SESSION_KEY_STORAGE = 'minimind_encryption_key'
const LEGACY_KEY_STORAGE = 'minimind_legacy_encryption_key'
const WRAPPED_KEY_STORAGE = 'minimind_wrapped_key'

const IDB_DB_NAME = 'minimind_key_store'
const IDB_STORE_NAME = 'session_keys'
const IDB_SPK_KEY = 'spk'

type CachedKey = { stored: string; key: CryptoKey }

type StoredKeySlot = {
  storageKey: string
  cached: CachedKey | null
  pending: { stored: string; promise: Promise<CryptoKey | null> } | null
}

const sessionSlot: StoredKeySlot = {
  storageKey: SESSION_KEY_STORAGE,
  cached: null,
  pending: null
}
const legacySlot: StoredKeySlot = {
  storageKey: LEGACY_KEY_STORAGE,
  cached: null,
  pending: null
}

let keyStoreConnection: Promise<IDBDatabase> | null = null
let spkPromise: Promise<CryptoKey | null> | null = null
let spkCreatePromise: Promise<CryptoKey> | null = null

function openKeyStore(): Promise<IDBDatabase> {
  if (keyStoreConnection) return keyStoreConnection

  keyStoreConnection = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(IDB_DB_NAME, 1)
    req.onupgradeneeded = (event) => {
      const database = (event.target as IDBOpenDBRequest).result
      if (!database.objectStoreNames.contains(IDB_STORE_NAME)) {
        database.createObjectStore(IDB_STORE_NAME)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
    .then((database) => {
      const reset = (): void => {
        keyStoreConnection = null
        spkPromise = null
        spkCreatePromise = null
      }
      database.onversionchange = () => {
        database.close()
        reset()
      }
      database.onclose = reset
      return database
    })
    .catch((cause) => {
      keyStoreConnection = null
      throw cause
    })

  return keyStoreConnection
}

async function readSPK(): Promise<CryptoKey | null> {
  const database = await openKeyStore()
  return new Promise<CryptoKey | null>((resolve, reject) => {
    const tx = database.transaction(IDB_STORE_NAME, 'readonly')
    const req = tx.objectStore(IDB_STORE_NAME).get(IDB_SPK_KEY)
    req.onsuccess = () => resolve((req.result as CryptoKey | undefined) ?? null)
    req.onerror = () => reject(req.error)
  })
}

function getSPK(): Promise<CryptoKey | null> {
  if (!spkPromise) {
    spkPromise = readSPK().catch((cause) => {
      spkPromise = null
      throw cause
    })
  }
  return spkPromise
}

async function getOrCreateSPK(): Promise<CryptoKey> {
  const existing = await getSPK()
  if (existing) return existing

  if (!spkCreatePromise) {
    spkCreatePromise = (async () => {
      const spk = await crypto.subtle.generateKey(
        { name: 'AES-KW', length: 256 },
        false,
        ['wrapKey', 'unwrapKey']
      )
      const database = await openKeyStore()
      await new Promise<void>((resolve, reject) => {
        const tx = database.transaction(IDB_STORE_NAME, 'readwrite')
        const req = tx.objectStore(IDB_STORE_NAME).put(spk, IDB_SPK_KEY)
        req.onsuccess = () => resolve()
        req.onerror = () => reject(req.error)
      })
      spkPromise = Promise.resolve(spk)
      return spk
    })().finally(() => {
      spkCreatePromise = null
    })
  }
  return spkCreatePromise
}

async function writeKeySlot(slot: StoredKeySlot, key: CryptoKey): Promise<void> {
  const spk = await getOrCreateSPK()
  const wrapped = await wrapKey(key, spk)
  localStorage.setItem(slot.storageKey, wrapped)
  slot.cached = { stored: wrapped, key }
  slot.pending = null
}

function readKeySlot(slot: StoredKeySlot): Promise<CryptoKey | null> {
  const stored = localStorage.getItem(slot.storageKey)
  if (!stored) {
    slot.cached = null
    slot.pending = null
    return Promise.resolve(null)
  }
  if (slot.cached?.stored === stored) return Promise.resolve(slot.cached.key)
  if (slot.pending?.stored === stored) return slot.pending.promise

  const promise = (async (): Promise<CryptoKey | null> => {
    const buffer = base64ToArrayBuffer(stored)
    if (buffer.byteLength === 40) {
      const spk = await getSPK()
      if (!spk) {
        localStorage.removeItem(slot.storageKey)
        if (slot.cached?.stored === stored) slot.cached = null
        return null
      }
      const key = await unwrapKey(stored, spk)
      if (localStorage.getItem(slot.storageKey) === stored) {
        slot.cached = { stored, key }
      }
      return key
    }

    // Old raw 32-byte key: import and re-wrap under the device SPK.
    const key = await crypto.subtle.importKey(
      'raw',
      buffer,
      'AES-GCM',
      true,
      ['encrypt', 'decrypt']
    )
    await writeKeySlot(slot, key)
    return key
  })().finally(() => {
    if (slot.pending?.stored === stored) slot.pending = null
  })

  slot.pending = { stored, promise }
  return promise
}

function clearKeySlot(slot: StoredKeySlot): void {
  localStorage.removeItem(slot.storageKey)
  slot.cached = null
  slot.pending = null
}

export function storeSessionKey(key: CryptoKey): Promise<void> {
  return writeKeySlot(sessionSlot, key)
}

export function getSessionKey(): Promise<CryptoKey | null> {
  return readKeySlot(sessionSlot)
}

export function hasSessionKey(): boolean {
  return localStorage.getItem(SESSION_KEY_STORAGE) !== null
}

export function clearSessionKey(): void {
  clearKeySlot(sessionSlot)
}

export function storeLegacyKey(key: CryptoKey): Promise<void> {
  return writeKeySlot(legacySlot, key)
}

export function getLegacyKey(): Promise<CryptoKey | null> {
  return readKeySlot(legacySlot)
}

export function clearLegacyKey(): void {
  clearKeySlot(legacySlot)
}

/** Seed-wrapped DEK cache used by legacy seed accounts for offline login. */
export function cacheWrappedKey(wrappedKeyBase64: string): void {
  localStorage.setItem(WRAPPED_KEY_STORAGE, wrappedKeyBase64)
}

export function getCachedWrappedKey(): string | null {
  return localStorage.getItem(WRAPPED_KEY_STORAGE)
}

export function clearCachedWrappedKey(): void {
  localStorage.removeItem(WRAPPED_KEY_STORAGE)
}

export type ClearAccountKeysOptions = {
  /** Clear the active session DEK (default true). */
  session?: boolean
  /** Clear the legacy seed-derived key (default true). */
  legacy?: boolean
  /** Clear the legacy seed-wrapped DEK cache (default true). */
  wrapped?: boolean
  /** Clear the device passphrase cache (default false). */
  passphrase?: boolean
}

/**
 * Central clearing point for account key material. Device-private sign-out
 * keeps the passphrase cache; shared-device sign-out and account deletion ask
 * for `passphrase: true`. The device SPK in IndexedDB intentionally survives.
 */
export async function clearAccountKeys(
  options: ClearAccountKeysOptions = {}
): Promise<void> {
  const {
    session = true,
    legacy = true,
    wrapped = true,
    passphrase = false
  } = options
  if (session) clearSessionKey()
  if (legacy) clearLegacyKey()
  if (wrapped) clearCachedWrappedKey()
  if (passphrase) await clearPassphraseKey()
}
