import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import Dexie from 'dexie'
import type { MinimindDB } from '../../types/database'
import { createV5Database } from '../fixtures/v5-database'
import { v5Rows } from '../fixtures/v5-rows'
import { v5SupabaseRows } from '../fixtures/v5-supabase'
import {
  expectCountsPreserved,
  expectIdsPreserved
} from '../helpers/migration-assertions'

const openDatabases: string[] = []

afterEach(async () => {
  await Promise.all(openDatabases.splice(0).map((name) => Dexie.delete(name)))
})

async function openFixture(): Promise<MinimindDB> {
  const db = await createV5Database()
  openDatabases.push(db.name)
  return db
}

describe('v5 IndexedDB fixture', () => {
  it('seeds every v5 store with the expected counts', async () => {
    const db = await openFixture()

    expect(await db.contexts.count()).toBe(v5Rows.contexts.length)
    expect(await db.labels.count()).toBe(v5Rows.labels.length)
    expect(await db.notes.count()).toBe(v5Rows.notes.length)
    expect(await db.tasks.count()).toBe(v5Rows.tasks.length)
    expect(await db.lists.count()).toBe(v5Rows.lists.length)
    expect(await db.entries.count()).toBe(v5Rows.entries.length)
    expect(await db.table('references').count()).toBe(
      v5Rows.references.length
    )
    expect(await db.preferences.count()).toBe(v5Rows.preferences.length)
    expect(await db.changes.count()).toBe(v5Rows.changes.length)
  })

  it('includes soft-deleted rows, an empty title and an outbox entry', async () => {
    const db = await openFixture()
    const notes = await db.notes.toArray()

    expect(notes.some((note) => note.title === '')).toBe(true)
    expect(notes.some((note) => note.deletedAt !== null)).toBe(true)
    expect(await db.changes.count()).toBeGreaterThan(0)
  })

  it('exposes the seeded ids and counts unchanged', async () => {
    const db = await openFixture()

    expectIdsPreserved(
      v5Rows.contexts.map((context) => context.id),
      (await db.contexts.toArray()).map((context) => context.id)
    )
    expectCountsPreserved(v5Rows.contexts.length, await db.contexts.count())
  })
})

describe('v5 Supabase fixture', () => {
  it('carries ciphertext for every synced table', () => {
    const tables = [
      'contexts',
      'notes',
      'tasks',
      'lists',
      'labels',
      'entries'
    ] as const

    for (const table of tables) {
      expect(v5SupabaseRows[table].length).toBeGreaterThan(0)
      expect(v5SupabaseRows[table][0]?.encrypted_data).toMatch(/\S/)
    }
  })

  it('includes legacy key material and recovery backups', () => {
    expect(v5SupabaseRows.userKeys[0]?.key_version).toBe(1)
    expect(v5SupabaseRows.recoveryBackups.length).toBeGreaterThan(0)
  })
})

describe('migration assertions', () => {
  it('fails when an id is missing', () => {
    expect(() => expectIdsPreserved(['a', 'b'], ['a'])).toThrow()
  })

  it('fails when counts differ', () => {
    expect(() => expectCountsPreserved(2, 1)).toThrow()
  })
})
