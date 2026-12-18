import { decryptWithKey, encryptWithKey } from '~/utils/crypto'
import {
  clearLegacyKey,
  clearSessionKey,
  getLegacyKey,
  getSessionKey,
  hasSessionKey,
  storeLegacyKey,
  storeSessionKey
} from '~/services/key-session'

/**
 * Composable for client-side AES-GCM encryption of user content.
 *
 * All sensitive data (note bodies, task titles, list items, etc.) is encrypted
 * before leaving the device. The DEK (Data Encryption Key) is wrapped with a
 * device-level SPK (Session Protector Key) before being stored in localStorage.
 *
 * The SPK is a non-extractable AES-KW key stored in IndexedDB. Because it is
 * non-extractable, an attacker who gains XSS access cannot exfiltrate the raw
 * key bytes and decrypt data offline — they would have to operate within the
 * browser context. The DEK wrapped blob in localStorage is useless without the
 * SPK from IDB.
 *
 * Encrypted payloads use the format `ivBase64.ciphertextBase64` — a 12-byte
 * random IV concatenated with the AES-GCM ciphertext via a dot separator.
 *
 * The DEK never leaves the client and is not transmitted to the server.
 */
export function useEncryption() {
  /**
   * Retrieves the session DEK from storage, using the in-memory cache when the
   * stored blob is unchanged. Handles legacy raw-key migration.
   */
  function getKeyFromSession(): Promise<CryptoKey | null> {
    return getSessionKey()
  }

  /**
   * Encrypts a JSON-serializable object using the session encryption key.
   * @returns A string in the format "ivBase64.ciphertextBase64".
   */
  async function encryptPayload(data: Record<string, unknown>): Promise<string> {
    const key = await getSessionKey()
    if (!key) throw new Error('Encryption key not available')
    return encryptWithKey(data, key)
  }

  /**
   * Decrypts an encrypted payload string back into the original object.
   * @param encrypted String in "ivBase64.ciphertextBase64" format.
   */
  async function decryptPayload(encrypted: string): Promise<Record<string, unknown>> {
    const key = await getSessionKey()
    if (!key) throw new Error('Encryption key not available')
    return decryptWithKey(encrypted, key)
  }

  async function decryptPayloadWithFallback(
    encrypted: string
  ): Promise<{ decrypted: Record<string, unknown>; wasMigrated: boolean }> {
    try {
      const decrypted = await decryptPayload(encrypted)
      return { decrypted, wasMigrated: false }
    } catch (e) {
      const name =
        typeof e === 'object' && e !== null && 'name' in e
          ? (e as { name?: unknown }).name
          : undefined
      if (name !== 'OperationError') throw e
      console.warn('[encryption] Fallback: trying legacy key')
      const oldKey = await getLegacyKey()
      if (!oldKey) throw new Error('No legacy key available for migration — re-authenticate with your seed phrase')
      const decrypted = await decryptWithKey(encrypted, oldKey)
      return { decrypted, wasMigrated: true }
    }
  }

  return {
    storeKeyInSession: storeSessionKey,
    getKeyFromSession,
    hasEncryptionKey: hasSessionKey,
    clearEncryptionKey: clearSessionKey,
    storeLegacyKey,
    getLegacyKey,
    clearLegacyKey,
    encryptPayload,
    decryptPayload,
    decryptPayloadWithFallback
  }
}
