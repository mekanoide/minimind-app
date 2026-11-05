import type { Transaction } from 'dexie'
import type {
  Context,
  JournalEntry,
  Label as V5Label,
  List,
  Note,
  Task
} from '../../types/content'
import type { V5BackupRow } from '../../types/database'
import type {
  Document,
  Label,
  Space,
  V6MigrationSummary
} from '../../types/v6'
import {
  contextToSpace,
  entryToDocument,
  labelToLabel,
  listToDocument,
  noteToDocument,
  pickDefaultContext,
  taskToDocument
} from './migration'

/**
 * Local v5 → v6 Dexie upgrade (ADR-0010, ticket 08).
 *
 * The upgrade only adds v6 tables and a `v5_backup` copy. The v5 stores stay
 * intact so the running v5 UI and sync keep working until the account
 * conversion switches reads to v6.
 */

export const V6_SCHEMA_VERSION = 12

export const V6_SCHEMA = {
  spaces: 'id, deletedAt',
  documents: 'id, spaceId, deletedAt, [spaceId+deletedAt]',
  space_labels: 'id, spaceId, deletedAt, [spaceId+deletedAt]',
  v5_backup: 'table'
}

export const V6_MIGRATION_COMPLETED_KEY = 'v6_migration_completed'
export const V6_MIGRATION_SUMMARY_KEY = 'v6_migration_summary'

/** v5 stores copied for rollback; `preferences` is configuration, not content. */
const V5_BACKUP_TABLES = [
  'contexts',
  'labels',
  'notes',
  'tasks',
  'lists',
  'entries',
  'references',
  'changes'
] as const

type PreferenceRow = { key: string; value: string }

export function emptyV6Summary(): V6MigrationSummary {
  return {
    spaces: 0,
    documents: {
      notes: 0,
      tasks: 0,
      lists: 0,
      entries: 0,
      total: 0
    },
    labels: 0,
    skippedReferences: 0,
    orphanDocuments: 0,
    orphanLabels: 0,
    completedAt: Date.now()
  }
}

/**
 * Runs when Dexie creates a brand-new database at the latest version. There is
 * no v5 data to transform, but the marker must still say the install is ready
 * so the app does not wait for a migration that will never run.
 */
export async function populateV6(tx: Transaction): Promise<void> {
  const preferences = tx.table<PreferenceRow, string>('preferences')

  await preferences.put(
    { key: V6_MIGRATION_COMPLETED_KEY, value: '1' },
    V6_MIGRATION_COMPLETED_KEY
  )
  await preferences.put(
    { key: V6_MIGRATION_SUMMARY_KEY, value: JSON.stringify(emptyV6Summary()) },
    V6_MIGRATION_SUMMARY_KEY
  )
}

function fallbackSpace(): Space {
  const now = Date.now()

  return {
    id: crypto.randomUUID(),
    name: 'Unsorted',
    color: '#9ca3af',
    isDefault: true,
    position: 0,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    syncedAt: null
  }
}

export async function migrateV5ToV6(tx: Transaction): Promise<void> {
  const preferences = tx.table<PreferenceRow, string>('preferences')
  const completed = await preferences.get(V6_MIGRATION_COMPLETED_KEY)
  if (completed?.value === '1') return

  const backup = tx.table<V5BackupRow, string>('v5_backup')
  if ((await backup.count()) === 0) {
    for (const table of V5_BACKUP_TABLES) {
      const rows = await tx.table(table).toArray()
      await backup.put({ table, rows })
    }
  }

  const contexts = await tx
    .table<Context, string>('contexts')
    .toArray()
  const v5Labels = await tx.table<V5Label, string>('labels').toArray()
  const notes = await tx.table<Note, string>('notes').toArray()
  const tasks = await tx.table<Task, string>('tasks').toArray()
  const lists = await tx.table<List, string>('lists').toArray()
  const entries = await tx
    .table<JournalEntry, string>('entries')
    .toArray()

  const defaultContext = pickDefaultContext(contexts)
  const spaceIds = new Set(contexts.map((context) => context.id))
  const spaces = contexts.map((context) =>
    contextToSpace(context, context.id === defaultContext?.id)
  )

  let defaultSpaceId = defaultContext?.id ?? null
  const documents: Document[] = [
    ...notes.map(noteToDocument),
    ...tasks.map(taskToDocument),
    ...lists.map(listToDocument),
    ...entries.map(entryToDocument)
  ]
  const labels = v5Labels.map(labelToLabel)

  const orphanDocuments = documents.filter(
    (document) => !spaceIds.has(document.spaceId)
  ).length
  const orphanLabels = labels.filter((label) => !spaceIds.has(label.spaceId))
    .length

  // Defensive fallback for inconsistent v5 data: keep orphan content instead
  // of dropping it. Real v5 rows always point at an existing context.
  if ((orphanDocuments > 0 || orphanLabels > 0) && !defaultSpaceId) {
    const fallback = fallbackSpace()
    spaces.push(fallback)
    defaultSpaceId = fallback.id
  }

  for (const document of documents) {
    if (!spaceIds.has(document.spaceId) && defaultSpaceId) {
      document.spaceId = defaultSpaceId
    }
  }
  for (const label of labels) {
    if (!spaceIds.has(label.spaceId) && defaultSpaceId) {
      label.spaceId = defaultSpaceId
    }
  }

  const summary: V6MigrationSummary = {
    spaces: spaces.length,
    documents: {
      notes: notes.length,
      tasks: tasks.length,
      lists: lists.length,
      entries: entries.length,
      total: documents.length
    },
    labels: labels.length,
    skippedReferences: await tx.table('references').count(),
    orphanDocuments,
    orphanLabels,
    completedAt: Date.now()
  }

  await tx.table<Space, string>('spaces').bulkPut(spaces)
  await tx.table<Document, string>('documents').bulkPut(documents)
  await tx.table<Label, string>('space_labels').bulkPut(labels)
  await preferences.put(
    { key: V6_MIGRATION_COMPLETED_KEY, value: '1' },
    V6_MIGRATION_COMPLETED_KEY
  )
  await preferences.put(
    { key: V6_MIGRATION_SUMMARY_KEY, value: JSON.stringify(summary) },
    V6_MIGRATION_SUMMARY_KEY
  )
}
