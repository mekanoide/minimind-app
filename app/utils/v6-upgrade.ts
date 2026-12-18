import type { Transaction } from 'dexie'
import type {
  Context,
  JournalEntry,
  Label as V5Label,
  List,
  Note,
  Task
} from '../../types/content'
import type {
  Document,
  DocumentBody,
  DocumentSummary,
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
import { createDocumentExcerpt } from './document-excerpt'
import { toDocumentBody, toDocumentSummary } from './document-records'

/**
 * Local v5 → v6 Dexie upgrade (ADR-0010, ticket 08).
 *
 * The upgrade only adds v6 tables. The v5 stores stay intact as frozen
 * migration/recovery data: the running app no longer reads or writes them,
 * and nothing here rewrites them.
 */

export const V6_SCHEMA_VERSION = 15

export const V6_SCHEMA = {
  spaces: 'id, deletedAt',
  documents:
    'id, spaceId, type, deletedAt, [spaceId+deletedAt], [spaceId+type+deletedAt]',
  document_bodies: 'id',
  space_labels: 'id, spaceId, deletedAt, [spaceId+deletedAt]',
  v5_backup: 'table'
}

export const V6_MIGRATION_COMPLETED_KEY = 'v6_migration_completed'
export const V6_MIGRATION_SUMMARY_KEY = 'v6_migration_summary'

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
  await tx.table<DocumentSummary, string>('documents').bulkPut(
    documents.map(toDocumentSummary)
  )
  await tx.table<DocumentBody, string>('document_bodies').bulkPut(
    documents.map(toDocumentBody)
  )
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

/**
 * Moves the body of every Document written before v13 into `document_bodies`
 * and leaves a summary (with a bounded excerpt) in `documents`.
 *
 * Runs after `migrateV5ToV6` in the same upgrade. A fresh v5 upgrade already
 * writes the split shape, so this pass only finds work on a database that was
 * already at v12.
 */
/**
 * v14: the stored excerpt grew from 280 to about 1200 characters so Documents and
 * Journal can share it. Rows written before the change still hold the short
 * fragment; rebuild them from the body table so both Views show the same text.
 */
export async function refreshDocumentExcerpts(tx: Transaction): Promise<void> {
  const bodies = new Map<string, string>()
  await tx.table<DocumentBody, string>('document_bodies').each((row) => {
    bodies.set(row.id, row.body)
  })

  await tx
    .table<DocumentSummary, string>('documents')
    .toCollection()
    .modify((document) => {
      const body = bodies.get(document.id)
      if (body !== undefined) {
        document.excerpt = createDocumentExcerpt(body, document.type)
      }
    })
}

/**
 * v15: priority became a boolean (true = high, false = normal). Existing rows
 * still hold the legacy three-level strings, so map those once.
 */
export async function normalizeDocumentPriorities(tx: Transaction): Promise<void> {
  await tx
    .table<DocumentSummary, string>('documents')
    .toCollection()
    .modify((document) => {
      const legacy = document.priority as unknown
      document.priority = legacy === true || legacy === 'high'
    })
}

export async function splitLegacyDocumentBodies(
  tx: Transaction
): Promise<void> {
  const documents = tx.table<
    DocumentSummary | (Document & { excerpt?: string }),
    string
  >('documents')
  const bodies = tx.table<DocumentBody, string>('document_bodies')

  for (const row of await documents.toArray()) {
    if (!('body' in row)) continue
    const { body, ...rest } = row
    const document = {
      ...rest,
      body: typeof body === 'string' ? body : ''
    } as Document
    await bodies.put(toDocumentBody(document))
    await documents.put(toDocumentSummary(document))
  }
}

