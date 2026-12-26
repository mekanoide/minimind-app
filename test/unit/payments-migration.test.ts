import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { describe, expect, it } from 'vite-plus/test'

const root = fileURLToPath(new URL('../..', import.meta.url))
const migrationsDir = `${root}/supabase/migrations`
const authStub = `${root}/supabase/tests/rls/00_auth_stub.sql`
const entitlements = '20261226_payments_01_entitlement.sql'

const migrations = readdirSync(migrationsDir)
  .filter((name) => name.endsWith('.sql'))
  .sort()

const OLD_USER = '10000000-0000-4000-8000-000000000001'
const NEW_USER = '10000000-0000-4000-8000-000000000002'

describe('payments entitlement migration', () => {
  it(
    'grandfathers existing Accounts once and maps sync access from status',
    async () => {
      const db = new PGlite()

      try {
        await db.exec(readFileSync(authStub, 'utf8'))
        await db.exec(`insert into auth.users (id) values ('${OLD_USER}')`)

        for (const name of migrations) {
          await db.exec(readFileSync(`${migrationsDir}/${name}`, 'utf8'))
        }

        const first = await db.query<{ user_id: string }>(
          'select user_id::text from public.grandfathered_accounts'
        )
        expect(first.rows).toEqual([{ user_id: OLD_USER }])

        // An Account created after billing launch must not be grandfathered
        // by a retry of the migration.
        await db.exec(`insert into auth.users (id) values ('${NEW_USER}')`)
        await db.exec(readFileSync(`${migrationsDir}/${entitlements}`, 'utf8'))

        const second = await db.query<{ user_id: string }>(
          'select user_id::text from public.grandfathered_accounts order by user_id'
        )
        expect(second.rows).toEqual([{ user_id: OLD_USER }])

        const access = async (userId: string) => {
          const result = await db.query<{ ok: boolean }>(
            'select public.has_sync_access($1::uuid) as ok',
            [userId]
          )
          return result.rows[0]?.ok
        }

        expect(await access(OLD_USER)).toBe(true)
        expect(await access(NEW_USER)).toBe(false)

        await db.exec(`
          insert into public.subscriptions (user_id, status)
          values ('${NEW_USER}', 'active')
        `)
        expect(await access(NEW_USER)).toBe(true)

        await db.exec(`
          update public.subscriptions
          set status = 'past_due'
          where user_id = '${NEW_USER}'
        `)
        expect(await access(NEW_USER)).toBe(true)

        for (const status of ['canceled', 'paused', 'inactive']) {
          await db.exec(`
            update public.subscriptions
            set status = '${status}'
            where user_id = '${NEW_USER}'
          `)
          expect(await access(NEW_USER)).toBe(false)
        }

        await db.exec(
          `delete from public.subscriptions where user_id = '${NEW_USER}'`
        )
        expect(await access(NEW_USER)).toBe(false)
        expect(await access(OLD_USER)).toBe(true)

        const rls = await db.query<{ relname: string; enabled: boolean }>(`
          select c.relname, c.relrowsecurity as enabled
          from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public'
            and c.relname in ('subscriptions', 'grandfathered_accounts')
          order by c.relname
        `)
        expect(rls.rows).toEqual([
          { relname: 'grandfathered_accounts', enabled: true },
          { relname: 'subscriptions', enabled: true }
        ])
      } finally {
        await db.close()
      }
    },
    30_000
  )
})
