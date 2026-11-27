/**
 * Marks the window between a session being created by the sign-in form and the
 * account storage being active for that session.
 *
 * Supabase publishes the new session as soon as the OTP is verified, while the
 * auth page still has to unlock the DEK and activate the account database. In
 * that window the sync layer must stay out of the way: it would run against
 * whichever database was active before (publishing the local-only content into
 * the account) and its safety net would reload `/auth` before the sign-in form
 * can redirect, leaving a valid session behind a page that looks logged out.
 *
 * The flag lives in Nuxt state, so it is shared by every composable and is
 * cleared by the full reload the sign-in form performs once storage is ready.
 */
export function useAuthFlow() {
  const active = useState<boolean>('authFlowActive', () => false)

  function begin(): void {
    active.value = true
  }

  function end(): void {
    active.value = false
  }

  return {
    active: readonly(active),
    begin,
    end
  }
}
