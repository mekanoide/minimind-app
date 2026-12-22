import type {
  SharingQueryBuilder,
  SharingResult,
  SharingSupabaseClient
} from '../../app/services/sharing'

type Filter =
  | { kind: 'eq'; column: string; value: unknown }
  | { kind: 'gt'; column: string; value: unknown }
  | { kind: 'in'; column: string; values: readonly unknown[] }

type Order = { column: string; ascending: boolean }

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
  /** Every select() call, for asserting light/metadata-only queries. */
  selectCalls: Array<{ table: string; columns?: string; filters: unknown[] }> = []
  /** Every terminal read, with filters/order/range at execution time. */
  queryLog: Array<{
    table: string
    columns?: string
    filters: Filter[]
    orders: Order[]
    range?: { from: number; to: number }
    single: boolean
  }> = []
  /** Every upsert call, for asserting batched writes. */
  upsertCalls: Array<{ table: string; rows: number }> = []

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
    if (fn === 'update_space_metadata') {
      const input = args as {
        p_space_id: string
        p_encrypted_metadata: string
      }
      const rows = this.tables.get('spaces')
      const row = rows?.get(input.p_space_id)
      if (rows && row) {
        rows.set(input.p_space_id, {
          ...row,
          encrypted_metadata: input.p_encrypted_metadata,
          updated_at: new Date().toISOString()
        })
      }
      return { data: null, error: null }
    }
    return { data: this.rpcResults.get(fn) ?? null, error: null }
  }

  from(table: string): SharingQueryBuilder {
    if (!this.tables.has(table)) {
      this.tables.set(table, new Map())
    }
    const rows = this.tables.get(table)!
    const filters: Filter[] = []
    const orders: Order[] = []
    let columns: string | undefined
    let bounds: { from: number; to: number } | undefined

    const matches = (row: Record<string, unknown>): boolean =>
      filters.every((filter) => {
        const value = row[filter.column]
        switch (filter.kind) {
          case 'eq':
            return value === filter.value
          case 'gt':
            return (
              value !== null &&
              value !== undefined &&
              (value as number | string) > (filter.value as number | string)
            )
          case 'in':
            return filter.values.includes(value)
        }
      })

    const selected = (row: Record<string, unknown>) => {
      if (!columns || columns === '*') return row
      const keys = columns.split(',').map((column) => column.trim())
      return Object.fromEntries(
        keys
          .filter((key) => key in row)
          .map((key) => [key, row[key] as unknown])
      )
    }

    const logQuery = (single: boolean) => {
      this.queryLog.push({
        table,
        ...(columns === undefined ? {} : { columns }),
        filters: [...filters],
        orders: [...orders],
        ...(bounds === undefined ? {} : { range: { ...bounds } }),
        single
      })
    }

    const values = (): Record<string, unknown>[] => {
      const result = [...rows.values()].filter(matches).map(selected)
      for (const order of [...orders].reverse()) {
        result.sort((a, b) => {
          const left = a[order.column]
          const right = b[order.column]
          const comparison =
            (left as number | string) < (right as number | string)
              ? -1
              : (left as number | string) > (right as number | string)
                ? 1
                : 0
          return order.ascending ? comparison : -comparison
        })
      }
      return bounds
        ? result.slice(bounds.from, bounds.to + 1)
        : result
    }

    const builder: SharingQueryBuilder = {
      select: (requested) => {
        columns = requested
        this.selectCalls.push({
          table,
          ...(requested === undefined ? {} : { columns: requested }),
          filters: [...filters]
        })
        return builder
      },
      eq: (column, value) => {
        filters.push({ kind: 'eq', column, value })
        return builder
      },
      gt: (column, value) => {
        filters.push({ kind: 'gt', column, value })
        return builder
      },
      in: (column, valuesList) => {
        filters.push({ kind: 'in', column, values: valuesList })
        return builder
      },
      order: (column, options) => {
        orders.push({ column, ascending: options?.ascending ?? true })
        return builder
      },
      range: (from, to) => {
        bounds = { from, to }
        return builder
      },
      upsert: (input, options) => {
        const list = Array.isArray(input) ? input : [input]
        this.upsertCalls.push({ table, rows: list.length })
        for (const row of list) {
          const record = row as Record<string, unknown>
          const key = String(
            record[options?.onConflict ?? 'id'] ?? JSON.stringify(record)
          )
          rows.set(key, record)
        }
        return builder
      },
      maybeSingle: async () => {
        logQuery(true)
        const valuesList = values()
        return { data: valuesList[0] ?? null, error: null }
      },
      // Awaitable query builder, like the Supabase Postgrest builder.
      // oxlint-disable-next-line unicorn/no-thenable
      then: (resolve) => {
        logQuery(false)
        return Promise.resolve(resolve({ data: values(), error: null }))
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
