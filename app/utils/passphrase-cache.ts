import Dexie from 'dexie'

/**
 * Device cache for the passphrase-derived AES-KW key. The key is
 * non-extractable and stored in IndexedDB so the user only re-enters the
 * passphrase on a new device or after storage is cleared.
 *
 * A separate database from the legacy `minimind_key_store` keeps this cache
 * independent of the seed-derived device key.
 */

const DB_NAME = 'minimind_passphrase_key_store'
const STORE_NAME = 'passphrase_keys'
const CACHE_KEY = 'passphrase'

let db: Dexie | null = null
/** undefined = not read yet; null = known to be absent. */
let cachedKey: CryptoKey | null | undefined
let loadPromise: Promise<CryptoKey | null> | null = null

function getDb(): Dexie {
  if (!db) {
    db = new Dexie(DB_NAME)
    db.version(1).stores({ [STORE_NAME]: 'key' })
  }
  return db
}

/**
 * Caches the non-extractable passphrase key on the device.
 */
export async function cachePassphraseKey(key: CryptoKey): Promise<void> {
  await getDb().table(STORE_NAME).put({ key: CACHE_KEY, cryptoKey: key })
  cachedKey = key
  loadPromise = null
}

/**
 * Loads the cached passphrase key, or null when there is none. The in-memory
 * handle is returned after the first read until it is cleared or replaced.
 */
export function loadPassphraseKey(): Promise<CryptoKey | null> {
  if (cachedKey !== undefined) return Promise.resolve(cachedKey)
  if (!loadPromise) {
    loadPromise = (async () => {
      const row = await getDb().table(STORE_NAME).get(CACHE_KEY)
      const key = (row?.cryptoKey as CryptoKey | undefined) ?? null
      cachedKey = key
      return key
    })().finally(() => {
      loadPromise = null
    })
  }
  return loadPromise
}

/**
 * Removes the cached passphrase key (shared-device sign-out, account deletion
 * or storage reset) and drops the in-memory handle.
 */
export async function clearPassphraseKey(): Promise<void> {
  await getDb().table(STORE_NAME).delete(CACHE_KEY)
  cachedKey = null
  loadPromise = null
}
