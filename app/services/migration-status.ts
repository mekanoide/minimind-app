import type { MinimindDB } from '../../types/database'
import type { V6MigrationSummary } from '../../types/v6'
import { V6_MIGRATION_SUMMARY_KEY } from '../utils/v6-upgrade'

/**
 * Reads and verifies the one-time v5→v6 migration summary (ticket 04).
 *
 * The summary is written by the Dexie upgrade and is the only signal a
 * local-only user has that their content was migrated. Verification re-counts
 * the target tables: a count below the upgrade-time summary means rows were
 * lost; a count above it is normal growth after the upgrade.
 */

export type MigrationActualCounts = {
  spaces: number
  documents: number
  labels: number
}

export type MigrationMismatch = {
  metric: keyof MigrationActualCounts
  expected: number
  actual: number
}

export type MigrationVerification = {
  summary: V6MigrationSummary | null
  actual: MigrationActualCounts
  /** Metrics where the current table has fewer rows than the upgrade summary. */
  missing: MigrationMismatch[]
  /** Metrics where the user has added rows after the upgrade; not an error. */
  extra: MigrationMismatch[]
  ok: boolean
}

type PreferenceRow = { key: string; value: string }

export async function readMigrationSummary(
  database: MinimindDB
): Promise<V6MigrationSummary | null> {
  const row = await database.preferences.get(V6_MIGRATION_SUMMARY_KEY)
  if (!row) return null
  try {
    return JSON.parse((row as PreferenceRow).value) as V6MigrationSummary
  } catch {
    return null
  }
}

export async function countMigratedRows(
  database: MinimindDB
): Promise<MigrationActualCounts> {
  const [spaces, documents, labels] = await Promise.all([
    database.spaces.count(),
    database.documents.count(),
    database.space_labels.count()
  ])
  return { spaces, documents, labels }
}

export async function verifyMigration(
  database: MinimindDB
): Promise<MigrationVerification> {
  const [summary, actual] = await Promise.all([
    readMigrationSummary(database),
    countMigratedRows(database)
  ])

  if (!summary) {
    return { summary: null, actual, missing: [], extra: [], ok: false }
  }

  const expected: MigrationActualCounts = {
    spaces: summary.spaces,
    documents: summary.documents.total,
    labels: summary.labels
  }

  const missing: MigrationMismatch[] = []
  const extra: MigrationMismatch[] = []
  for (const metric of ['spaces', 'documents', 'labels'] as const) {
    if (actual[metric] < expected[metric]) {
      missing.push({ metric, expected: expected[metric], actual: actual[metric] })
    } else if (actual[metric] > expected[metric]) {
      extra.push({ metric, expected: expected[metric], actual: actual[metric] })
    }
  }

  return { summary, actual, missing, extra, ok: missing.length === 0 }
}

/**
 * True when the notice is worth showing: a real upgrade (not the empty summary
 * written for a fresh install) and not dismissed.
 */
export async function shouldShowMigrationSummary(
  database: MinimindDB
): Promise<boolean> {
  const summary = await readMigrationSummary(database)
  if (!summary) return false
  return (
    summary.spaces > 0 ||
    summary.documents.total > 0 ||
    summary.labels > 0
  )
}

/** Dismisses the notice for good (the summary row is deleted). */
export async function dismissMigrationSummary(
  database: MinimindDB
): Promise<void> {
  await database.preferences.delete(V6_MIGRATION_SUMMARY_KEY)
}
