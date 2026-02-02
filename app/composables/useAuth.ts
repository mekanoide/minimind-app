export function useAuth() {
  const supabase = useSupabaseClient()
  const user = useSupabaseUser()
  /**
   * Signs up a new user.
   * @param {string} email - The email to use for the new user.
   * @param {string} password - The password to use for the new user.
   * @returns {Promise<{ data: any, error: any }>} A promise resolving to an object with the data and error from the Supabase sign up operation.
   * @throws {Error} If there is an error signing up the user.
   */
  async function signUp(
    email: string,
    password: string
  ): Promise<{
    data: unknown
    error: unknown
  }> {
    const { data, error } = await supabase.auth.signUp({
      email,
      password
    })

    return { data, error }
  }

  /**
   * Signs in a user with the provided email and password.
   * @param {string} email The email of the user.
   * @param {string} password The password of the user.
   * @returns {Promise<{data: any, error: any}>} A promise resolving to an object containing the data and error of the signin operation.
   */
  async function signIn(
    email: string,
    password: string
  ): Promise<{
    data: unknown
    error: unknown
  }> {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    })
    return { data, error }
  }

  /**
   * Signs out the current user.
   * @returns {Promise<void>} A promise resolving to void when the signin operation is complete.
   * @throws {Error} If there is an error signing out the user.
   */
  async function signOut() {
    const { error } = await supabase.auth.signOut()
    if (error) throw error
  }

  async function resetPassword(
    email: string
  ): Promise<{ data: unknown; error: unknown }> {
    const { data, error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: 'https://minimind.es/new-password'
    })
    return { data, error }
  }

  async function changePassword(
    password: string
  ): Promise<{ data: unknown; error: unknown }> {
    const { data, error } = await supabase.auth.updateUser({ password })
    return { data, error }
  }

  return {
    user,
    signUp,
    signIn,
    signOut,
    resetPassword,
    changePassword
  }
}
