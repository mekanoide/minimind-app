import type { MinimindDB } from '../../types/database'
import type { Label } from '../../types/v6'

const MARKER = 'v6_space_labels_backfill'

/**
 * Copies the v5 `labels` rows a pre-cutover build created after the Dexie
 * upgrade into `space_labels`. The upgrade only runs once, so labels created
 * afterwards live only in the frozen v5 table; without this pass the Label UI
 * (which reads `space_labels`) would show none of them.
 *
 * Add-only: a `space_labels` row may be newer than its v5 counterpart (edited
 * or synced after the cutover), so an existing row is never overwritten.
 */
export async function backfillSpaceLabels(
  database: MinimindDB
): Promise<number> {
  const marker = await database.preferences.get(MARKER)
  if (marker?.value === '1') return 0

  const v5Labels = await database.labels.toArray()
  const existing = await database.space_labels.bulkGet(
    v5Labels.map((label) => label.id)
  )
  const missing = v5Labels.flatMap((label, index) => {
    if (existing[index] !== undefined) return []
    const spaceLabel: Label = {
      id: label.id,
      spaceId: label.contextId,
      name: label.name,
      createdAt: label.createdAt,
      updatedAt: label.updatedAt,
      deletedAt: label.deletedAt,
      syncedAt: label.syncedAt
    }
    return [spaceLabel]
  })

  if (missing.length > 0) {
    await database.space_labels.bulkPut(missing)
  }
  await database.preferences.put({ key: MARKER, value: '1' }, MARKER)
  return missing.length
}
