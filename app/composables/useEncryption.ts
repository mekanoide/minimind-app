export function useEncryption() {
  const user = useSupabaseUser()
  const supabase = useSupabaseClient()

  /**
   * Sets up encryption for a new user account.
   * Generates a device key, encrypts it with the user's password, and stores it in the cloud.
   * @param password - The user's password used to derive the master encryption key.
   * @returns A promise that resolves when encryption setup is complete.
   * @throws {Error} If the user is not authenticated.
   */
  async function setupEncryption(password: string) {
    if (!user.value?.email) {
      throw new Error('User must be authenticated')
    }

    // 1. Generate random Device Key
    const deviceKey = await generateRandomKey()

    // 2. Encrypt and backup to cloud
    await backupKeyToCloud(deviceKey, password)

    // 3. Store in session for immediate use
    await storeKeyInSession(deviceKey)

    console.log('✅ Encryption setup complete')
  }

  /**
   * Recovers the encryption key for an existing user on login.
   * Downloads the encrypted device key from the cloud, decrypts it, and stores it in the session.
   * @param password - The user's password used to derive the master encryption key.
   * @returns A promise that resolves when the encryption key is recovered.
   * @throws {Error} If the user is not authenticated or the encryption key is not found.
   */
  async function recoverEncryptionKey(password: string) {
    if (!user.value?.email) {
      throw new Error('User must be authenticated')
    }

    // 1. Download encrypted Device Key
    const { data, error } = await supabase
      .from('user_encryption_keys')
      .select('*')
      .eq('user_id', user.value.id)
      .single()

    if (error || !data) {
      throw new Error('Encryption key not found')
    }

    // 2. Derive Master Key from password
    const masterKey = await deriveMasterKey(password, user.value.email)

    // 3. Decrypt Device Key
    const deviceKey = await decryptDeviceKey(data, masterKey)

    // 4. Store in session
    await storeKeyInSession(deviceKey)

    console.log('✅ Encryption key recovered')
  }

  // ==================== Helpers ====================

  /**
   * Encrypts the device key with the master key and stores it in Supabase.
   * @param deviceKey - The device key to encrypt and backup.
   * @param password - The user's password used to derive the master key.
   * @returns A promise that resolves when the key is backed up to the cloud.
   */
  async function backupKeyToCloud(deviceKey: CryptoKey, password: string) {
    if (!user.value?.email) {
      throw new Error('User must be authenticated')
    }
    // 1. Derive Master Key
    const masterKey = await deriveMasterKey(password, user.value.email!)

    // 2. Export Device Key
    const deviceKeyRaw = await crypto.subtle.exportKey('raw', deviceKey)

    // 3. Generate IV
    const iv = crypto.getRandomValues(new Uint8Array(12))

    // 4. Encrypt
    const encrypted = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      masterKey,
      deviceKeyRaw
    )

    // 5. Save to Supabase
    await supabase.from('user_encryption_keys').insert({
      user_id: user.value?.id,
      encrypted_key: arrayBufferToBase64(encrypted),
      iv: arrayBufferToBase64(iv.buffer),
      algorithm: 'AES-GCM-256',
      key_version: 1
    })
  }

  /**
   * Decrypts the device key using the master key.
   * @param data - The encrypted key data containing the encrypted key and IV.
   * @param masterKey - The master key used to decrypt the device key.
   * @returns A promise that resolves to the decrypted device key.
   */
  async function decryptDeviceKey(
    data: { encrypted_key: string; iv: string },
    masterKey: CryptoKey
  ): Promise<CryptoKey> {
    const encryptedBuffer = base64ToArrayBuffer(data.encrypted_key)
    const ivBuffer = base64ToArrayBuffer(data.iv)

    const decryptedRaw = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBuffer },
      masterKey,
      encryptedBuffer
    )

    return await crypto.subtle.importKey('raw', decryptedRaw, 'AES-GCM', true, [
      'encrypt',
      'decrypt'
    ])
  }

  /**
   * Derives a master key from the user's password using PBKDF2.
   * @param password - The user's password.
   * @param email - The user's email used as part of the salt.
   * @returns A promise that resolves to the derived master key.
   */
  async function deriveMasterKey(
    password: string,
    email: string
  ): Promise<CryptoKey> {
    const enc = new TextEncoder()
    const salt = enc.encode(`minimind-v1-${email}`)

    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      'PBKDF2',
      false,
      ['deriveKey']
    )

    return await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt,
        iterations: 310000,
        hash: 'SHA-256'
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt', 'wrapKey', 'unwrapKey']
    )
  }

  /**
   * Generates a random AES-GCM encryption key.
   * @returns A promise that resolves to a new CryptoKey.
   */
  async function generateRandomKey(): Promise<CryptoKey> {
    return await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    )
  }

  /**
   * Stores the encryption key in the browser's session storage.
   * @param key - The encryption key to store.
   * @returns A promise that resolves when the key is stored.
   */
  async function storeKeyInSession(key: CryptoKey) {
    const exported = await crypto.subtle.exportKey('raw', key)
    sessionStorage.setItem(
      'minimind_encryption_key',
      arrayBufferToBase64(exported)
    )
  }

  /**
   * Retrieves the encryption key from the browser's session storage.
   * @returns A promise that resolves to the encryption key, or null if not found.
   */
  async function getKeyFromSession(): Promise<CryptoKey | null> {
    const stored = sessionStorage.getItem('minimind_encryption_key')
    if (!stored) return null

    const buffer = base64ToArrayBuffer(stored)
    return await crypto.subtle.importKey('raw', buffer, 'AES-GCM', true, [
      'encrypt',
      'decrypt'
    ])
  }

  /**
   * Converts an ArrayBuffer to a Base64 string.
   * @param buffer - The ArrayBuffer to convert.
   * @returns The Base64-encoded string.
   */
  function arrayBufferToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer)
    let binary = ''
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i] ?? 0)
    }
    return btoa(binary)
  }

  /**
   * Converts a Base64 string to an ArrayBuffer.
   * @param base64 - The Base64 string to convert.
   * @returns The decoded ArrayBuffer.
   */
  function base64ToArrayBuffer(base64: string): ArrayBuffer {
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i)
    }
    return bytes.buffer
  }

  return {
    setupEncryption,
    recoverEncryptionKey,
    getKeyFromSession
  }
}
