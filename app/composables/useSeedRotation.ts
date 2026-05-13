import { wrapKey } from '~/utils/crypto'

/**
 * Composable for rotating the user's seed phrase.
 *
 * Seed rotation re-wraps the existing encryption key with a new wrapper key
 * derived from the new seed, and updates the Supabase auth credentials
 * (email + password) via a server-side `rotate_credentials` SQL function.
 *
 * The actual data encryption key does NOT change — only the wrapping
 * and auth credentials are updated. The old seed stops working immediately.
 */
export function useSeedRotation() {
  const supabase = useSupabaseClient()
  const user = useSupabaseUser()

  /**
   * Rotates the user's seed phrase.
   *
   * Steps:
   * 1. Derive credentials from both seeds and verify the current one matches.
   * 2. Get the current encryption key from the session.
   * 3. Wrap the encryption key with the new wrapper key.
   * 4. Update auth credentials via `rotate_credentials` RPC.
   * 5. Upload the new wrapped key to the server.
   * 6. Re-authenticate with the new credentials.
   * 7. Update local caches.
   *
   * @param currentSeed - The user's current seed phrase (for verification).
   * @param newSeed - The newly generated seed phrase.
   */
  async function rotateSeed(
    currentSeed: string,
    newSeed: string
  ): Promise<void> {
    const { deriveCredentials, validateSeed } = useSeed()
    const { getKeyFromSession, storeKeyInSession } = useEncryption()
    const { uploadWrappedKey, cacheWrappedKey } = useKeyWrapping()

    // Validate both seeds
    if (!(await validateSeed(currentSeed))) {
      throw new Error('invalid_current_seed')
    }
    if (!(await validateSeed(newSeed))) {
      throw new Error('invalid_new_seed')
    }

    // Verify current seed matches the logged-in user
    const currentCreds = await deriveCredentials(currentSeed)
    const currentEmail = user.value?.email
    if (!currentEmail || currentCreds.email !== currentEmail) {
      throw new Error('seed_mismatch')
    }

    // Get the current encryption key from the session
    const encryptionKey = await getKeyFromSession()
    if (!encryptionKey) {
      throw new Error('encryption_key_missing')
    }

    // Derive new credentials
    const newCreds = await deriveCredentials(newSeed)

    // Wrap encryption key with the new wrapper key
    const newWrappedBase64 = await wrapKey(encryptionKey, newCreds.wrapperKey)

    // Upload the new wrapped key BEFORE rotating credentials.
    // If the RPC succeeds but this upload had failed, the user would be locked out:
    // old seed no longer authenticates, new seed can't unwrap the old server key.
    // Uploading first is safe: if the RPC then fails, credentials are unchanged and
    // a retry will upsert the same wrapped key and attempt the RPC again.
    await uploadWrappedKey(newWrappedBase64)
    cacheWrappedKey(newWrappedBase64)

    // Update auth credentials server-side
    const { error: rpcError } = await supabase.rpc('rotate_credentials', {
      new_email: newCreds.email,
      new_password: newCreds.password
    })
    if (rpcError) {
      throw new Error(`credential_rotation_failed: ${rpcError.message}`)
    }

    // Re-authenticate with new credentials
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: newCreds.email,
      password: newCreds.password
    })
    if (signInError) {
      throw new Error(`reauthentication_failed: ${signInError.message}`)
    }

    // Update the encryption key in session (same key, refreshing the session)
    await storeKeyInSession(encryptionKey)
  }

  return { rotateSeed }
}
