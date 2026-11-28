type SupabaseClaims = {
  sub?: string | null
  id?: string | null
}

/**
 * What the sign-in form has to do after an OTP is verified, given the error
 * thrown while unlocking the account key.
 */
export type UnlockOutcome = 'passphrase' | 'migrate' | 'no-key' | 'error'

/**
 * Maps an `unlockAccount` error to the next step of the sign-in form.
 *
 * `no-key` is kept apart from `passphrase` on purpose: Supabase creates the
 * account when the OTP is requested, so an email that had no account looks
 * exactly like an account without a wrapped key. The form must offer to create
 * the account instead of silently generating a passphrase for it — the user
 * may have typed the address by mistake or meant an old seed account.
 */
export function classifyUnlockError(message: string | null | undefined): UnlockOutcome {
  if (!message) return 'error'
  if (message.includes('passphrase_required')) return 'passphrase'
  if (message.includes('seed_account_requires_conversion')) return 'migrate'
  if (message.includes('No wrapped key')) return 'no-key'
  return 'error'
}

/**
 * `useSupabaseUser()` returns the decoded JWT claims (the id is `sub`), while
 * `auth.getUser()` returns a user with `id`. Accept both shapes so callers
 * never depend on which one they were handed.
 */
export function supabaseUserId(
  user: SupabaseClaims | null | undefined
): string | null {
  return user?.sub ?? user?.id ?? null
}
