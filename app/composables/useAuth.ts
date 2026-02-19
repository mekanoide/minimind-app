export function useAuth() {
  const supabase = useSupabaseClient()
  const user = useSupabaseUser()

  /**
   * Authenticates using a seed phrase.
   * Derives credentials from the seed, tries sign-in first, falls back to sign-up.
   * Stores the derived encryption key in session storage.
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
   * Signs out the current user.
   */
  async function signOut() {
    const { clearEncryptionKey } = useEncryption()
    clearEncryptionKey()
    const { error } = await supabase.auth.signOut()
    if (error) throw error
  }

  return {
    user,
    authenticate,
    signOut
  }
}
