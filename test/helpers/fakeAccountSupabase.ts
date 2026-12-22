import type {
  AccountPostgrestBuilder,
  AccountResult,
  AccountSupabaseClient
} from '../../app/services/account'

/**
 * Minimal fake of the Supabase client surface used by the account service.
 * Rows are keyed by their conflict column so upserts really upsert and
 * selects return the stored rows.
 */
export class FakeAccountSupabase implements AccountSupabaseClient {
  tables = new Map<string, Map<string, unknown>>()
  authCalls: string[] = []
  rpcCalls: string[] = []
  rpcRequests: Array<{ fn: string; args?: Record<string, unknown> }> = []
  /** When set, the next RPC returns this error. */
  rpcError: { message?: string } | null = null
  /** When set, the next OTP request returns this GoTrue error. */
  otpError: { message?: string; code?: string } | null = null
  currentUser: {
    email?: string
    email_confirmed_at?: string | null
    new_email?: string | null
  } | null = null

  auth = {
    signInWithOtp: async (input: {
      email: string
      options?: { shouldCreateUser?: boolean }
    }) => {
      this.authCalls.push(
        `otp:${input.email}:${input.options?.shouldCreateUser ?? true}`
      )
      if (this.otpError) return { data: {}, error: this.otpError }
      return { data: {}, error: null }
    },
    verifyOtp: async (input: {
      email: string
      token: string
      type: 'email' | 'email_change'
    }) => {
      this.authCalls.push(`verify:${input.type}:${input.email}:${input.token}`)
      return { data: {}, error: null }
    },
    updateUser: async (
      input: { email: string },
      options?: { emailRedirectTo?: string }
    ) => {
      this.authCalls.push(
        `update:${input.email}${options?.emailRedirectTo ? `:${options.emailRedirectTo}` : ''}`
      )
      return { data: {}, error: null }
    },
    getUser: async () => ({ data: { user: this.currentUser } }),
    refreshSession: async () => {
      this.authCalls.push('refresh')
      return { data: {}, error: null }
    },
    signOut: async () => {
      this.authCalls.push('signout')
      return { data: {}, error: null }
    }
  }

  rpc = async (
    fn: string,
    args?: Record<string, unknown>
  ): Promise<{ error: AccountResult['error'] }> => {
    this.rpcCalls.push(fn)
    this.rpcRequests.push({ fn, args })
    if (this.rpcError) return { error: this.rpcError }
    if (fn === 'rotate_passphrase_keys') {
      const input = args as {
        p_wrapped_key: string
        p_wrapped_private_key: string | null
      }
      for (const [key, row] of this.tables.get('user_keys') ?? []) {
        this.tables.get('user_keys')!.set(key, {
          ...(row as Record<string, unknown>),
          wrapped_key: input.p_wrapped_key,
          algorithm: 'PBKDF2-AES-KW',
          key_version: 4
        })
      }
      if (input.p_wrapped_private_key) {
        for (const [key, row] of this.tables.get('user_identity_keys') ?? []) {
          this.tables.get('user_identity_keys')!.set(key, {
            ...(row as Record<string, unknown>),
            wrapped_private_key: input.p_wrapped_private_key
          })
        }
      }
    }
    return { error: null }
  }

  from(table: string): AccountPostgrestBuilder {
    if (!this.tables.has(table)) {
      this.tables.set(table, new Map())
    }
    const rows = this.tables.get(table)!

    const builder: AccountPostgrestBuilder = {
      upsert: (input, options) => {
        for (const row of Array.isArray(input) ? input : [input]) {
          rows.set(primaryKey(row, options?.onConflict ?? 'id'), row)
        }
        return builder
      },
      select: () => builder,
      maybeSingle: async () => ({
        data: [...rows.values()][0] ?? null,
        error: null
      }),
      // Awaitable query builder, like the Supabase Postgrest builder.
      // oxlint-disable-next-line unicorn/no-thenable
      then: async (resolve) => resolve({ data: [...rows.values()], error: null })
    }
    return builder
  }
}

function primaryKey(row: unknown, onConflict: string): string {
  const record = row as Record<string, unknown>
  const pk = record[onConflict]
  return pk === undefined ? JSON.stringify(row) : JSON.stringify(pk)
}
