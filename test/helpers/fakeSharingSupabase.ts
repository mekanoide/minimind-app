import type {
  SharingQueryBuilder,
  SharingResult,
  SharingSupabaseClient
} from '../../app/services/sharing'

/**
 * Minimal fake of the Supabase surface used by the sharing service.
 * RPC results are configured per function; table rows are keyed by their
 * conflict column so upserts and `eq`/`maybeSingle` behave like the real
 * client.
 */
export class FakeSharingSupabase implements SharingSupabaseClient {
  tables = new Map<string, Map<string, Record<string, unknown>>>()
  rpcCalls: Array<{ fn: string; args?: Record<string, unknown> }> = []
  rpcResults = new Map<string, unknown>()
  rpcErrors = new Map<string, string>()
  rpcError: string | null = null
  currentUserId = 'user-1'

  rpc = async (
    fn: string,
    args?: Record<string, unknown>
  ): Promise<SharingResult<unknown>> => {
    this.rpcCalls.push({ fn, args })
    if (this.rpcError) {
      return { data: null, error: { message: this.rpcError } }
    }
    const configuredError = this.rpcErrors.get(fn)
    if (configuredError) {
      return { data: null, error: { message: configuredError } }
    }
    if (fn === 'set_space_deleted') {
      const input = args as {
        p_space_id: string
        p_deleted_at: string | null
      }
      const rows = this.tables.get('spaces')
      const row = rows?.get(input.p_space_id)
      if (rows && row) {
        rows.set(input.p_space_id, {
          ...row,
          deleted_at: input.p_deleted_at
        })
      }
      return { data: null, error: null }
    }
    if (fn === 'upsert_sharing_identity') {
      const identity = args as {
        p_public_key: string
        p_wrapped_private_key: string
      }
      this.putRow('profiles', {
        user_id: this.currentUserId,
        public_key: identity.p_public_key
      })
      this.putRow('user_identity_keys', {
        user_id: this.currentUserId,
        wrapped_private_key: identity.p_wrapped_private_key
      })
      return { data: null, error: null }
    }
    return { data: this.rpcResults.get(fn) ?? null, error: null }
  }

  from(table: string): SharingQueryBuilder {
    if (!this.tables.has(table)) {
      this.tables.set(table, new Map())
    }
    const rows = this.tables.get(table)!
    const filters: Array<{ column: string; value: unknown }> = []

    const matches = (row: Record<string, unknown>): boolean =>
      filters.every((filter) => row[filter.column] === filter.value)

    const builder: SharingQueryBuilder = {
      select: () => builder,
      eq: (column, value) => {
        filters.push({ column, value })
        return builder
      },
      upsert: (input, options) => {
        for (const row of Array.isArray(input) ? input : [input]) {
          const record = row as Record<string, unknown>
          const key = String(
            record[options?.onConflict ?? 'id'] ?? JSON.stringify(record)
          )
          rows.set(key, record)
        }
        return builder
      },
      maybeSingle: async () => {
        const values = [...rows.values()].filter(matches)
        return { data: values[0] ?? null, error: null }
      },
      // Awaitable query builder, like the Supabase Postgrest builder.
      // oxlint-disable-next-line unicorn/no-thenable
      then: (resolve) => {
        const values = [...rows.values()].filter(matches)
        return Promise.resolve(resolve({ data: values, error: null }))
      }
    }

    return builder
  }

  private putRow(table: string, row: Record<string, unknown>): void {
    if (!this.tables.has(table)) {
      this.tables.set(table, new Map())
    }
    const rows = this.tables.get(table)!
    const key = String(row.user_id ?? row.id ?? JSON.stringify(row))
    rows.set(key, row)
  }
}
