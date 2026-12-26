import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { describe, expect, it } from 'vite-plus/test'

const root = fileURLToPath(new URL('../..', import.meta.url))
const rlsDir = `${root}/supabase/tests/rls`
const migrationsDir = `${root}/supabase/migrations`

const migrations = readdirSync(migrationsDir)
  .filter((name) => /^\d{8}_(?:spaces_sharing_|payments_).*\.sql$/.test(name))
  .sort()

const files = [
  `${rlsDir}/00_auth_stub.sql`,
  ...migrations.map((name) => `${migrationsDir}/${name}`),
  `${rlsDir}/10_seed.sql`,
  `${rlsDir}/20_matrix.sql`,
  `${rlsDir}/30_tombstones.sql`,
  `${rlsDir}/40_payments.sql`
]

describe('sharing RLS matrix', () => {
  it(
    'applies the migrations and passes every access scenario',
    async () => {
      expect(migrations).toHaveLength(14)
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
              'membership_keys', 'documents', 'space_labels', 'document_updates',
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

  // Production already has a public.labels table: the v5 per-account labels
  // that the per-user sync still writes (id, user_id, context_id, ...). The
  // sharing tables must not collide with it, so the matrix above only proves
  // the half of the story: with the v5 table present, migration 01 must still
  // create public.space_labels and leave public.labels untouched.
  it(
    'applies over the v5 per-account labels table without touching it',
    async () => {
      expect(migrations).toHaveLength(14)
      const db = new PGlite()

      try {
        await db.exec(readFileSync(files[0], 'utf8'))
        await db.exec(V5_LABELS_STUB)
        for (const file of files.slice(1)) {
          await db.exec(readFileSync(file, 'utf8'))
        }

        const shapes = await db.query<{
          space_labels: string | null
          labels: string | null
        }>(`
          select
            to_regclass('public.space_labels')::text as space_labels,
            to_regclass('public.labels')::text as labels
        `)
        expect(shapes.rows[0]).toEqual({
          space_labels: 'space_labels',
          labels: 'labels'
        })

        const kept = await db.query<{ context_id: string | null; name: string }>(
          `select context_id::text, name
           from public.labels
           where id = '${V5_LABEL_ID}'`
        )
        expect(kept.rows[0]).toEqual({
          context_id: V5_CONTEXT_ID,
          name: 'v5 label'
        })

        const rls = await db.query<{ enabled: boolean }>(`
          select c.relrowsecurity as enabled
          from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relname = 'space_labels'
        `)
        expect(rls.rows[0].enabled).toBe(true)
      } finally {
        await db.close()
      }
    },
    30_000
  )
})

const V5_LABEL_ID = '77777777-7777-4777-8777-777777777777'
const V5_CONTEXT_ID = '66666666-6666-4666-8666-666666666666'

const V5_LABELS_STUB = `
create table public.labels (
  id uuid primary key,
  user_id uuid references auth.users(id) on delete cascade,
  context_id uuid,
  name text not null,
  encrypted_data text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  synced_at timestamptz
);

insert into auth.users (id)
values ('55555555-5555-4555-8555-555555555555');

insert into public.labels (id, user_id, context_id, name)
values ('${V5_LABEL_ID}', '55555555-5555-4555-8555-555555555555',
        '${V5_CONTEXT_ID}', 'v5 label');
`
