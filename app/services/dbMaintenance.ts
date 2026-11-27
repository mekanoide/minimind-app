import { db } from '../services/db'
import {
  clearSpaceSharingState,
  loadSpaceShare,
  loadSpaceSyncMarker
} from './space-sharing'

const TABLES = ['documents', 'space_labels']
const RETENTION_DAYS = 7

/**
 * Purges the soft-deleted rows that outlived the retention window.
 *
 * A Space is kept until its tombstone reached the server: dropping the local
 * copy first would let a later bootstrap materialise the Space again from the
 * still-alive server row.
 */
export async function purgeAllObsoleteItems() {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000)

  const deletedDocumentIds = await db.documents
    .where('deletedAt')
    .below(cutoff)
    .primaryKeys()

  await Promise.all(
    TABLES.map(async (table) => {
      await (db as any)[table].where('deletedAt').below(cutoff).delete()
    })
  )

  const deletedSpaces = await db.spaces.where('deletedAt').below(cutoff).toArray()
  for (const space of deletedSpaces) {
    const share = await loadSpaceShare(db, space.id)
    if (share) {
      const marker = await loadSpaceSyncMarker(db, space.id)
      if ((marker?.pushedDeletedAt ?? null) !== space.deletedAt) continue
    }
    await db.spaces.delete(space.id)
    await clearSpaceSharingState(db, space.id)
  }

  if (deletedDocumentIds.length > 0) {
    await db.document_bodies.bulkDelete(deletedDocumentIds)
  }
}
