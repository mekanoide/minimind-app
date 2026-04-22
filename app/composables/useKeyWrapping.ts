import {
  wrapKey,
  unwrapKey,
  arrayBufferToBase64,
  base64ToArrayBuffer
} from '~/utils/crypto'

/** localStorage key for caching the wrapped key blob. */
const WRAPPED_KEY_STORAGE = 'minimind_wrapped_key'

/**
 * Tables whose rows may contain `encrypted_data` that needs re-encryption
 * during legacy account migration.
 */
const SYNCABLE_TABLES = [
  'contexts',
  'notes',
  'tasks',
  'lists',
  'labels',
  'entries'
] as const

/**
 * Composable for managing the wrapped encryption key lifecycle.
 *
 * On new accounts: generates a random AES-GCM encryption key, wraps it
 * with the seed-derived wrapper key (AES-KW), and stores the wrapped key
 * on the server.
 *
 * On existing accounts: downloads the wrapped key from the server, unwraps
 * it with the seed-derived wrapper key, and stores the real encryption key
 * in the session.
 *
 * For legacy accounts (no wrapped key on server): performs a transparent
 * migration — re-encrypts all data with a new random key and uploads
 * the wrapped key.
 */
export function useKeyWrapping() {
  const supabase = useSupabaseClient()

  /**
   * Sets up the encryption key for a new account.
   * Generates a random AES-GCM 256-bit key, wraps it, uploads to server,
   * and caches the wrapped key locally.
   *
   * @param wrapperKey - The AES-KW key derived from the seed.
   * @returns The newly generated encryption key.
   */
  async function setupNewAccountKey(wrapperKey: CryptoKey): Promise<CryptoKey> {
    const encryptionKey = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    )

    const wrappedBase64 = await wrapKey(encryptionKey, wrapperKey)
    await uploadWrappedKey(wrappedBase64)
    cacheWrappedKey(wrappedBase64)

    return encryptionKey
  }

  /**
   * Retrieves and unwraps the encryption key for an existing account.
   * Checks local cache first, then falls back to the server.
   * If the cached key fails to unwrap (e.g. stale from a previous session),
   * the cache is cleared and the key is re-downloaded from the server.
   *
   * @param wrapperKey - The AES-KW key derived from the seed.
   * @returns The unwrapped encryption key, or null if not found.
   */
  async function retrieveEncryptionKey(
    wrapperKey: CryptoKey
  ): Promise<CryptoKey | null> {
    // Try local cache first (enables offline access after first login)
    const cachedWrapped = getCachedWrappedKey()

    if (cachedWrapped) {
      try {
        return await unwrapKey(cachedWrapped, wrapperKey)
      } catch {
        // Cached wrapped key is stale or from a different seed — discard it
        console.warn('[key-wrapping] Cached wrapped key invalid, fetching from server')
        clearCachedWrappedKey()
      }
    }

    // Fetch from server
    const serverWrapped = await downloadWrappedKey()
    if (!serverWrapped) return null

    cacheWrappedKey(serverWrapped)
    return unwrapKey(serverWrapped, wrapperKey)
  }

  /**
   * Migrates a legacy account to the key wrapping system.
   *
   * 1. Generates a new random encryption key.
   * 2. Wraps and uploads the key **first** so it is never lost.
   * 3. Re-encrypts all remote data with the new key.
   *
   * The wrapped key is persisted before re-encryption starts so that,
   * if re-encryption fails midway, the new key is still recoverable
   * and a subsequent sync can fix the remaining items via the fallback
   * decryption path.
   *
   * @param legacyKey - The seed-derived AES-GCM encryption key (old system).
   * @param wrapperKey - The AES-KW key derived from the seed.
   * @returns The new random encryption key.
   */
  async function migrateLegacyAccount(
    legacyKey: CryptoKey,
    wrapperKey: CryptoKey
  ): Promise<CryptoKey> {
    // Generate new random encryption key
    const newKey = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    )

    // Persist the wrapped key BEFORE re-encrypting data so it is
    // never lost even if re-encryption fails partway through.
    const wrappedBase64 = await wrapKey(newKey, wrapperKey)
    await uploadWrappedKey(wrappedBase64)
    cacheWrappedKey(wrappedBase64)

    // Re-encrypt all remote data (failures here are recoverable
    // because the sync fallback can decrypt with the legacy key
    // and re-upload with the new key).
    await reEncryptRemoteData(legacyKey, newKey)

    return newKey
  }

  /**
   * Checks whether a wrapped key exists on the server for the current user.
   */
  async function hasWrappedKeyOnServer(): Promise<boolean> {
    const { data, error } = await supabase
      .from('user_keys')
      .select('id')
      .maybeSingle()

    // Table doesn't exist yet (migration not applied) — treat as no wrapped key
    if (error) return false

    return data !== null
  }

  /**
   * Uploads a wrapped key to the server. Uses upsert to handle
   * concurrent migrations from multiple devices.
   *
   * @param wrappedKeyBase64 - The base64-encoded wrapped key.
   */
  async function uploadWrappedKey(wrappedKeyBase64: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) throw new Error('No authenticated user')

    const { error } = await supabase.from('user_keys').upsert(
      {
        user_id: user.id,
        wrapped_key: wrappedKeyBase64,
        algorithm: 'AES-KW',
        key_version: 1,
        updated_at: new Date().toISOString()
      },
      { onConflict: 'user_id' }
    )

    if (error) throw new Error(`Failed to upload wrapped key: ${error.message}`)
  }

  /**
   * Downloads the wrapped key from the server.
   *
   * @returns The base64-encoded wrapped key, or null if not found.
   */
  async function downloadWrappedKey(): Promise<string | null> {
    const { data, error } = await supabase
      .from('user_keys')
      .select('wrapped_key')
      .maybeSingle()

    if (error) throw new Error(`Failed to download wrapped key: ${error.message}`)
    return data?.wrapped_key ?? null
  }

  /**
   * Caches the wrapped key in localStorage for offline access.
   *
   * @param wrappedKeyBase64 - The base64-encoded wrapped key.
   */
  function cacheWrappedKey(wrappedKeyBase64: string): void {
    localStorage.setItem(WRAPPED_KEY_STORAGE, wrappedKeyBase64)
  }

  /**
   * Retrieves the cached wrapped key from localStorage.
   *
   * @returns The base64-encoded wrapped key, or null if not cached.
   */
  function getCachedWrappedKey(): string | null {
    return localStorage.getItem(WRAPPED_KEY_STORAGE)
  }

  /**
   * Clears the cached wrapped key from localStorage.
   */
  function clearCachedWrappedKey(): void {
    localStorage.removeItem(WRAPPED_KEY_STORAGE)
  }

  /**
   * Re-encrypts all remote data from an old key to a new key.
   * Fetches each table's rows, decrypts `encrypted_data` with the old key,
   * re-encrypts with the new key, and batch-updates the server.
   *
   * @param oldKey - The key used to decrypt existing data.
   * @param newKey - The key to encrypt data with.
   */
  async function reEncryptRemoteData(
    oldKey: CryptoKey,
    newKey: CryptoKey
  ): Promise<void> {
    for (const table of SYNCABLE_TABLES) {
      const { data: rows, error } = await supabase
        .from(table)
        .select('id, encrypted_data')

      if (error) throw new Error(`Failed to fetch ${table}: ${error.message}`)
      if (!rows || rows.length === 0) continue

      // Prepare batch of re-encrypted rows
      const updates: { id: string; encrypted_data: string }[] = []

      for (const row of rows) {
        if (!row.encrypted_data || typeof row.encrypted_data !== 'string') continue

        // Decrypt with old key
        const decrypted = await decryptWithKey(row.encrypted_data, oldKey)

        // Re-encrypt with new key
        const reEncrypted = await encryptWithKey(decrypted, newKey)

        updates.push({ id: row.id as string, encrypted_data: reEncrypted })
      }

      // Batch-update each row
      for (const update of updates) {
        const { error: updateError } = await supabase
          .from(table)
          .update({ encrypted_data: update.encrypted_data })
          .eq('id', update.id)

        if (updateError) {
          throw new Error(`Failed to update ${table}/${update.id}: ${updateError.message}`)
        }
      }
    }
  }

  /**
   * Decrypts an `ivBase64.ciphertextBase64` payload with a specific key.
   *
   * @param encrypted - The encrypted payload string.
   * @param key - The AES-GCM key to decrypt with.
   * @returns The decrypted JSON object.
   */
  async function decryptWithKey(
    encrypted: string,
    key: CryptoKey
  ): Promise<Record<string, unknown>> {
    const dotIndex = encrypted.indexOf('.')
    if (dotIndex === -1) throw new Error('Invalid encrypted data format')

    const ivBase64 = encrypted.substring(0, dotIndex)
    const ciphertextBase64 = encrypted.substring(dotIndex + 1)

    const iv = base64ToArrayBuffer(ivBase64)
    const ciphertext = base64ToArrayBuffer(ciphertextBase64)

    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(iv) },
      key,
      ciphertext
    )

    return JSON.parse(new TextDecoder().decode(decrypted))
  }

  /**
   * Encrypts a JSON object with a specific key into `ivBase64.ciphertextBase64` format.
   *
   * @param data - The object to encrypt.
   * @param key - The AES-GCM key to encrypt with.
   * @returns The encrypted payload string.
   */
  async function encryptWithKey(
    data: Record<string, unknown>,
    key: CryptoKey
  ): Promise<string> {
    const plaintext = new TextEncoder().encode(JSON.stringify(data))
    const iv = crypto.getRandomValues(new Uint8Array(12))

    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      plaintext
    )

    return `${arrayBufferToBase64(iv.buffer)}.${arrayBufferToBase64(ciphertext)}`
  }

  return {
    setupNewAccountKey,
    retrieveEncryptionKey,
    migrateLegacyAccount,
    hasWrappedKeyOnServer,
    uploadWrappedKey,
    downloadWrappedKey,
    cacheWrappedKey,
    getCachedWrappedKey,
    clearCachedWrappedKey
  }
}
