import { activateAccountDatabase, getDatabaseScope } from '../services/db'
import { supabaseUserId } from '../utils/auth'

const SCOPE_SWITCH_KEY = 'minimind_scope_switch_attempted'

export type EnsureAccountDatabaseOptions = {
  /** Known session user id at boot, before `useSupabaseUser` is populated. */
  userId?: string | null
  /** Boot activates the account DB before the shell; reload is for a late session. */
  reload?: boolean
}

/**
 * Makes the active database match the signed-in session.
 *
 * At boot the init plugin activates the account DB before any store reads
 * (`reload: false`). When a session appears after the shell mounted (for
 * example a restored session outside the sign-in form), the active DB is
 * switched and the page reloads so every store and live query rebinds; the
 * sessionStorage flag prevents a reload loop when the switch cannot finish.
 *
 * Returns true when the account database is ready for the session. Returns
 * false while the auth form owns the session or when a reload was triggered.
 */
export async function ensureAccountDatabase(
  options: EnsureAccountDatabaseOptions = {}
): Promise<boolean> {
  const { active: authFlowActive } = useAuthFlow()
  if (authFlowActive.value) return false

  let scopeUser = options.userId
  if (scopeUser === undefined) {
    const user = useSupabaseUser()
    scopeUser = supabaseUserId(user.value)
  }
  if (!scopeUser) return true

  if (getDatabaseScope() === scopeUser) {
    sessionStorage.removeItem(SCOPE_SWITCH_KEY)
    return true
  }

  if (options.reload === false) {
    await activateAccountDatabase(scopeUser)
    sessionStorage.removeItem(SCOPE_SWITCH_KEY)
    return true
  }

  if (sessionStorage.getItem(SCOPE_SWITCH_KEY)) return false
  sessionStorage.setItem(SCOPE_SWITCH_KEY, '1')
  await activateAccountDatabase(scopeUser)
  window.location.reload()
  return false
}
