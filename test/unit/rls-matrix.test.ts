import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { describe, expect, it } from 'vite-plus/test'

const root = fileURLToPath(new URL('../..', import.meta.url))
const rlsDir = `${root}/supabase/tests/rls`
const migrationsDir = `${root}/supabase/migrations`

const migrations = readdirSync(migrationsDir)
  .filter((name) => /^2026110\d.*spaces_sharing.*\.sql$/.test(name))
  .sort()

const files = [
  `${rlsDir}/00_auth_stub.sql`,
  ...migrations.map((name) => `${migrationsDir}/${name}`),
  `${rlsDir}/10_seed.sql`,
  `${rlsDir}/20_matrix.sql`
]

describe('sharing RLS matrix', () => {
  it(
    'applies the migrations and passes every access scenario',
    async () => {
      expect(migrations).toHaveLength(10)
      const db = new PGlite()

      try {
        for (const file of files) {
          await db.exec(readFileSync(file, 'utf8'))
        }

        const tables = await db.query<{ enabled: number }>(`
          select count(*)::int as enabled
          from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public'
            and c.relname in (
              'profiles', 'user_identity_keys', 'spaces', 'memberships',
              'membership_keys', 'documents', 'labels', 'document_updates',
              'document_snapshots', 'invitations', 'join_requests'
            )
            and c.relrowsecurity
        `)
        expect(tables.rows[0].enabled).toBe(11)

        const policies = await db.query<{ total: number }>(`
          select count(*)::int as total
          from pg_policies
          where schemaname = 'public'
        `)
        expect(policies.rows[0].total).toBeGreaterThanOrEqual(13)
      } finally {
        await db.close()
      }
    },
    30_000
  )
})
