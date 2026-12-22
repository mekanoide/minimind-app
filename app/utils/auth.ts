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

/** The human-readable message carried by an auth error, whatever its shape. */
export function authErrorMessage(error: unknown): string {
  if (typeof error === 'string') return error.trim()
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string') return message.trim()
  }
  return ''
}

export type AuthErrorKind =
  | 'too_many_requests'
  | 'invalid_code'
  | 'network'
  | 'storage'
  | 'unknown'

/**
 * Maps an auth failure to the message the user should see. Storage errors are
 * kept apart on purpose: a browser blocking localStorage/IndexedDB (private
 * mode, blocked cookies or site data) loses the session on the next reload and
 * looks like a login that silently does nothing.
 */
export function classifyAuthError(error: unknown): AuthErrorKind {
  const message = authErrorMessage(error).toLowerCase()
  const name =
    error && typeof error === 'object' && 'name' in error
      ? String((error as { name?: unknown }).name ?? '').toLowerCase()
      : ''
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code ?? '').toLowerCase()
      : ''
  const text = `${name} ${code} ${message}`.trim()
  if (!text) return 'unknown'

  if (text.includes('rate') || text.includes('too many')) {
    return 'too_many_requests'
  }
  if (
    text.includes('network') ||
    text.includes('fetch') ||
    text.includes('timeout')
  ) {
    return 'network'
  }
  if (
    text.includes('quota') ||
    text.includes('indexeddb') ||
    text.includes('dataclone') ||
    text.includes('storage') ||
    text.includes('securityerror')
  ) {
    return 'storage'
  }
  if (text.includes('expired') || text.includes('invalid')) {
    return 'invalid_code'
  }
  return 'unknown'
}

/** AES-KW reports a wrong passphrase as an OperationError (integrity check). */
export function isWrongPassphraseError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const name = (error as { name?: unknown }).name
  if (name === 'OperationError') return true
  const message = (error as { message?: unknown }).message
  return typeof message === 'string' && /operation-specific|unwrap/i.test(message)
}
