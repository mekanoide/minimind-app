/**
 * Scope of the v5 (per-account) sync channel versus the Space channel.
 *
 * Notes of a shared Space are published by the Space sync as encrypted
 * documents, so they must not also go through the v5 tables: the v5 rows are
 * keyed by id alone, so the same note id in two accounts collides on
 * `notes_pkey`, and the Space copy is the source of truth.
 *
 * Only the tables the Space bridge actually covers are excluded. Tasks, lists
 * and the journal have no Space channel yet and must keep syncing here —
 * excluding them would silently leave them on one device.
 */
export const SPACE_SYNCED_TABLES: ReadonlySet<string> = new Set(['notes'])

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
