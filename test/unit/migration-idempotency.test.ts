import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { describe, expect, it } from 'vite-plus/test'

/**
 * Every migration must be safe to apply again: environments get partially
 * applied, retried after a timeout, and rebuilt from a dump that already
 * contains some of the objects. A migration that only works once turns those
 * recoveries into manual archaeology.
 *
 * Two independent checks:
 *  - runtime: apply the whole set twice to a throwaway PostgreSQL (PGlite) and
 *    require the second pass to succeed with an unchanged resulting schema;
 *  - static: each `create …` in a migration file carries its own guard, so a
 *    new file cannot silently reintroduce a one-shot statement.
 */

const root = fileURLToPath(new URL('../..', import.meta.url))
const migrationsDir = `${root}/supabase/migrations`
const authStub = `${root}/supabase/tests/rls/00_auth_stub.sql`

const migrations = readdirSync(migrationsDir)
  .filter((name) => name.endsWith('.sql'))
  .sort()

const schemaShape = `
  select
    (select count(*) from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE') as tables,
    (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'v') as views,
    (select count(*) from pg_policies where schemaname = 'public') as policies,
    (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and not t.tgisinternal) as triggers,
    (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public') as functions
`

describe('migrations are idempotent', () => {
  it('applies the whole set twice with the same resulting schema', async () => {
    expect(migrations.length).toBeGreaterThanOrEqual(12)
    const db = new PGlite()

    try {
      await db.exec(readFileSync(authStub, 'utf8'))
      for (const name of migrations) {
        await db.exec(readFileSync(`${migrationsDir}/${name}`, 'utf8'))
      }
      const first = await db.query<Record<string, number>>(schemaShape)

      // The real condition: a retry, a partially applied environment, or a
      // rebuild over a dump that already holds these objects.
      for (const name of migrations) {
        await db.exec(readFileSync(`${migrationsDir}/${name}`, 'utf8'))
      }
      const second = await db.query<Record<string, number>>(schemaShape)

      expect(second.rows[0]).toEqual(first.rows[0])
      expect(Number(second.rows[0].policies)).toBeGreaterThan(0)
      expect(Number(second.rows[0].tables)).toBeGreaterThan(0)
    } finally {
      await db.close()
    }
  }, 60_000)

  it('guards every create statement in every migration file', () => {
    const problems: string[] = []

    for (const name of migrations) {
      const raw = readFileSync(`${migrationsDir}/${name}`, 'utf8')
      // Comment lines describe rollbacks like "-- drop policy if exists …";
      // they must not count as guards.
      const sql = raw
        .split('\n')
        .map((line) => (line.trimStart().startsWith('--') ? '' : line))
        .join('\n')

      const hasDynamicPolicyDrop = /drop policy %I/i.test(sql)
      const hasDynamicTriggerDrop = /drop trigger %I/i.test(sql)

      for (const match of sql.matchAll(/^create table (?!if not exists )(\S+)/gim)) {
        problems.push(`${name}: create table ${match[1]} without "if not exists"`)
      }
      for (const match of sql.matchAll(
        /^create (?:unique )?index (?!if not exists )(\S+)/gim
      )) {
        problems.push(`${name}: index ${match[1]} without "if not exists"`)
      }
      for (const match of sql.matchAll(/^create (?!or replace )function (\S+)/gim)) {
        problems.push(`${name}: function ${match[1]} without "create or replace"`)
      }
      for (const match of sql.matchAll(/^create (?!or replace )view (\S+)/gim)) {
        problems.push(`${name}: view ${match[1]} without "create or replace"`)
      }
      for (const match of sql.matchAll(/^create policy "?([\w.]+)"? on /gim)) {
        const policy = match[1]!
        if (hasDynamicPolicyDrop) continue
        if (!new RegExp(`drop policy if exists "?${policy}"? `, 'i').test(sql)) {
          problems.push(`${name}: policy ${policy} is created but never dropped`)
        }
      }
      for (const match of sql.matchAll(/^create trigger "?([\w.]+)"?/gim)) {
        const trigger = match[1]!
        if (hasDynamicTriggerDrop) continue
        if (!new RegExp(`drop trigger if exists "?${trigger}"? `, 'i').test(sql)) {
          problems.push(`${name}: trigger ${trigger} is created but never dropped`)
        }
      }
    }

    expect(problems).toEqual([])
  })
})
