type SupabaseClaims = {
  sub?: string | null
  id?: string | null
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
