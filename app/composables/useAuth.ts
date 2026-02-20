/**
 * Composable for anonymous authentication via seed phrase.
 *
 * Authentication flow:
 * 1. The user provides a 12-word BIP39 seed phrase.
 * 2. `useSeed.deriveCredentials` deterministically produces an anonymous email,
 *    a password, and an AES-GCM encryption key from the seed.
 * 3. The composable attempts to sign in with the derived credentials.
 *    If the account doesn't exist yet, it automatically signs up instead.
 * 4. The encryption key is stored locally (via `useEncryption`) so subsequent
 *    sync operations can encrypt/decrypt content without re-entering the seed.
 *
 * No personal data (name, real email, etc.) is ever collected or transmitted.
 */
export function useAuth() {
  const supabase = useSupabaseClient()
  const user = useSupabaseUser()

  /**
   * Authenticates using a seed phrase.
   * Derives credentials from the seed, attempts sign-in first, and falls back
   * to sign-up if the account doesn't exist. On success, persists the derived
   * encryption key in localStorage for use by the sync layer.
   *
   * @returns `isNewUser` indicates whether a new account was created.
   */
  async function authenticate(seed: string): Promise<{
    isNewUser: boolean
    error: unknown
  }> {
    const { deriveCredentials } = useSeed()
    const { storeKeyInSession } = useEncryption()

    const { email, password, encryptionKey } = await deriveCredentials(seed)

    // Try sign-in first
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password
    })

    if (!signInError) {
      await storeKeyInSession(encryptionKey)
      return { isNewUser: false, error: null }
    }

    // If invalid credentials, this is a new user → sign up
    const errorMessage =
      (signInError as { message?: string }).message?.toLowerCase() || ''

    if (
      errorMessage.includes('invalid login credentials') ||
      errorMessage.includes('invalid credentials')
    ) {
      const { error: signUpError } = await supabase.auth.signUp({
        email,
        password
      })

      if (signUpError) {
        return { isNewUser: false, error: signUpError }
      }

      await storeKeyInSession(encryptionKey)
      return { isNewUser: true, error: null }
    }

    // Other errors (network, rate limit, etc.)
    return { isNewUser: false, error: signInError }
  }

  /**
   * Signs out the current user and wipes the local encryption key.
   * Sync hooks and realtime subscriptions are cleaned up reactively by `useSync`
   * when it detects the user has been set to null.
   */
  async function signOut() {
    const { clearEncryptionKey } = useEncryption()
    clearEncryptionKey()
    const { error } = await supabase.auth.signOut()
    if (error) throw error
  }

  /**
   * Deletes the user's cloud account and all associated remote data.
   *
   * Inserts a row into `deletion_requests` with the user's ID. A database
   * trigger (`handle_deletion_request`) runs server-side with elevated
   * privileges to delete all user data and the `auth.users` entry.
   *
   * After the request is submitted, local data and encryption key are
   * cleared and the user is signed out.
   */
  async function deleteAccount() {
    if (!user.value) throw new Error('No authenticated user')

    console.log('Deleting account...')
    const { error } = await supabase
      .from('deletion_requests')
      .insert({ request: true } as never)

    if (error) throw error

    const { clearEncryptionKey } = useEncryption()
    clearEncryptionKey()

    await supabase.auth.signOut()
  }

  return {
    user,
    authenticate,
    signOut,
    deleteAccount
  }
}
