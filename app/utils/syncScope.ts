/**
 * Scope of the v5 (per-account) sync channel versus the Space channel.
 *
 * Content of a shared Space is published by the Space sync as encrypted
 * documents, so it must not also go through the v5 tables: those rows are keyed
 * by id alone, so the same id in two accounts collides on the primary key, and
 * the Space copy is the source of truth.
 *
 * Only the tables the Space bridge actually covers are excluded — labels and
 * Spaces themselves still sync here. Add a table here only together with its
 * payload mapping in `services/space-content-sync.ts`.
 */
export const SHARED_CONTENT_TABLES = [
  'notes',
  'tasks',
  'lists',
  'entries'
] as const

export type SharedContentTable = (typeof SHARED_CONTENT_TABLES)[number]

export const SPACE_SYNCED_TABLES: ReadonlySet<string> = new Set(
  SHARED_CONTENT_TABLES
)

/** True when this item is synced by its Space, not by the v5 channel. */
export function isSpaceSyncedContent(
  table: string,
  item: { contextId?: string } | null,
  sharedSpaceIds: ReadonlySet<string>
): boolean {
  if (!SPACE_SYNCED_TABLES.has(table)) return false
  const contextId = item?.contextId
  return typeof contextId === 'string' && sharedSpaceIds.has(contextId)
}
