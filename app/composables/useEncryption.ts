import { arrayBufferToBase64, base64ToArrayBuffer } from '~/utils/crypto'

/**
 * Composable for client-side AES-GCM encryption of user content.
 *
 * All sensitive data (note bodies, task titles, list items, etc.) is encrypted
 * before leaving the device. The encryption key is derived from the user's seed
 * phrase (see `useSeed`) and stored in localStorage so it survives page reloads.
 *
 * Encrypted payloads use the format `ivBase64.ciphertextBase64` — a 12-byte random
 * IV concatenated with the AES-GCM ciphertext via a dot separator.
 *
 * The key never leaves the client and is not transmitted to the server.
 */
export function useEncryption() {
  const STORAGE_KEY = 'minimind_encryption_key'
  const LEGACY_KEY_STORAGE = 'minimind_legacy_encryption_key'

  /**
   * Exports the CryptoKey to raw bytes and persists it in localStorage
   * so it is available across page reloads without re-deriving from the seed.
   */
  async function storeKeyInSession(key: CryptoKey) {
    const exported = await crypto.subtle.exportKey('raw', key)
    localStorage.setItem(STORAGE_KEY, arrayBufferToBase64(exported))
  }

  /**
   * Retrieves the encryption key from localStorage.
   */
  async function getKeyFromSession(): Promise<CryptoKey | null> {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (!stored) return null

    const buffer = base64ToArrayBuffer(stored)
    return await crypto.subtle.importKey('raw', buffer, 'AES-GCM', true, [
      'encrypt',
      'decrypt'
    ])
  }

  /**
   * Checks synchronously whether an encryption key exists in storage.
   */
  function hasEncryptionKey(): boolean {
    return localStorage.getItem(STORAGE_KEY) !== null
  }

  /**
   * Removes the encryption key from storage (used on sign out).
   */
  function clearEncryptionKey() {
    localStorage.removeItem(STORAGE_KEY)
  }

  /**
   * Encrypts a JSON-serializable object using the session encryption key.
   * @returns A string in the format "ivBase64.ciphertextBase64".
   */
  async function encryptPayload(
    data: Record<string, unknown>
  ): Promise<string> {
    const key = await getKeyFromSession()
    if (!key) throw new Error('Encryption key not available')

    const encoder = new TextEncoder()
    const plaintext = encoder.encode(JSON.stringify(data))

    const iv = crypto.getRandomValues(new Uint8Array(12))
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      plaintext
    )

    return `${arrayBufferToBase64(iv.buffer)}.${arrayBufferToBase64(ciphertext)}`
  }

  /**
   * Stores the legacy seed-derived encryption key in localStorage
   * so it can be used as fallback during sync when data was encrypted
   * with the old key (incomplete migration).
   */
  async function storeLegacyKey(key: CryptoKey): Promise<void> {
    const exported = await crypto.subtle.exportKey('raw', key)
    localStorage.setItem(LEGACY_KEY_STORAGE, arrayBufferToBase64(exported))
  }

  /**
   * Retrieves the legacy encryption key from localStorage.
   */
  async function getLegacyKey(): Promise<CryptoKey | null> {
    const stored = localStorage.getItem(LEGACY_KEY_STORAGE)
    if (!stored) return null

    const buffer = base64ToArrayBuffer(stored)
    return crypto.subtle.importKey('raw', buffer, 'AES-GCM', true, [
      'encrypt',
      'decrypt'
    ])
  }

  /**
   * Removes the legacy encryption key from storage.
   */
  function clearLegacyKey(): void {
    localStorage.removeItem(LEGACY_KEY_STORAGE)
  }

  async function decryptPayloadWithFallback(
    encrypted: string
  ): Promise<{ decrypted: Record<string, unknown>; wasMigrated: boolean }> {
    try {
      const decrypted = await decryptPayload(encrypted)
      return { decrypted, wasMigrated: false }
    } catch (e) {
      console.warn('Fallback: using legacy encryption key')
      const oldKey = await getLegacyKey()
      if (!oldKey) throw new Error('No legacy key available for migration — re-authenticate with your seed phrase')

      // Descifrar manualmente con la clave antigua (mismo formato iv.ciphertext)
      const dotIndex = encrypted.indexOf('.')
      const ivBase64 = encrypted.substring(0, dotIndex)
      const ciphertextBase64 = encrypted.substring(dotIndex + 1)
      const iv = base64ToArrayBuffer(ivBase64)
      const ciphertext = base64ToArrayBuffer(ciphertextBase64)

      const decryptedBuffer = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: new Uint8Array(iv) },
        oldKey,
        ciphertext
      )
      const decrypted = JSON.parse(new TextDecoder().decode(decryptedBuffer))
      return { decrypted, wasMigrated: true }
    }
  }

  /**
   * Decrypts an encrypted payload string back into the original object.
   * @param encrypted String in "ivBase64.ciphertextBase64" format.
   */
  async function decryptPayload(
    encrypted: string
  ): Promise<Record<string, unknown>> {
    const key = await getKeyFromSession()
    if (!key) throw new Error('Encryption key not available')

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

    const decoder = new TextDecoder()
    return JSON.parse(decoder.decode(decrypted))
  }

  return {
    storeKeyInSession,
    getKeyFromSession,
    hasEncryptionKey,
    clearEncryptionKey,
    storeLegacyKey,
    getLegacyKey,
    clearLegacyKey,
    encryptPayload,
    decryptPayload,
    decryptPayloadWithFallback
  }
}
