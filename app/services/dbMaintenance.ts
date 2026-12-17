import { db } from '../services/db'
import {
  clearSpaceSharingState,
  loadSpaceShare,
  loadSpaceSyncMarker
} from './space-sharing'
import {
  CLIENT_SEQ_PREFIX,
  DOC_SYNC_PREFIX
} from './space-content-sync'
import { LABEL_SYNC_PREFIX } from './space-label-sync'

const RETENTION_DAYS = 7

function documentMarkerKeys(ids: readonly string[]): string[] {
  return ids.flatMap((id) => [
    `${DOC_SYNC_PREFIX}${id}`,
    `${CLIENT_SEQ_PREFIX}${id}`
  ])
}

function labelMarkerKeys(ids: readonly string[]): string[] {
  return ids.map((id) => `${LABEL_SYNC_PREFIX}${id}`)
}

/**
 * Purges the soft-deleted rows that outlived the retention window.
 *
 * A Space is kept until its tombstone reached the server: dropping the local
 * copy first would let a later bootstrap materialise the Space again from the
 * still-alive server row. Sync markers of the purged rows go with them so the
 * preferences store does not grow forever.
 */
export async function purgeAllObsoleteItems() {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000)

  const [deletedDocumentIds, deletedLabelIds] = await Promise.all([
    db.documents.where('deletedAt').below(cutoff).primaryKeys(),
    db.space_labels.where('deletedAt').below(cutoff).primaryKeys()
  ])

  await Promise.all([
    db.documents.where('deletedAt').below(cutoff).delete(),
    db.space_labels.where('deletedAt').below(cutoff).delete()
  ])
  if (deletedDocumentIds.length > 0) {
    await db.document_bodies.bulkDelete(deletedDocumentIds)
  }

  const markerKeys = [
    ...documentMarkerKeys(deletedDocumentIds),
    ...labelMarkerKeys(deletedLabelIds)
  ]

  const deletedSpaces = await db.spaces.where('deletedAt').below(cutoff).toArray()
  for (const space of deletedSpaces) {
    const share = await loadSpaceShare(db, space.id)
    if (share) {
      const marker = await loadSpaceSyncMarker(db, space.id)
      if ((marker?.pushedDeletedAt ?? null) !== space.deletedAt) continue
    }
    const [documentIds, labelIds] = await Promise.all([
      db.documents.where('spaceId').equals(space.id).primaryKeys(),
      db.space_labels.where('spaceId').equals(space.id).primaryKeys()
    ])
    markerKeys.push(...documentMarkerKeys(documentIds), ...labelMarkerKeys(labelIds))
    await db.spaces.delete(space.id)
    await clearSpaceSharingState(db, space.id)
  }

  if (markerKeys.length > 0) {
    await db.preferences.bulkDelete(markerKeys)
  }
}
