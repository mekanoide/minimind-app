import type { MinimindDB } from '../../types/database'
import type {
  Document,
  DocumentSummary,
  ProjectedDocument
} from '../../types/v6'
import { toDocumentBody, toDocumentSummary } from '../utils/document-records'

/**
 * Reads and writes the two rows a Document lives in: `documents` for the list
 * metadata and `document_bodies` for the Markdown.
 *
 * Every production write goes through this module. Writing only the summary is
 * cheap (favourite, labels) and must not re-copy a 100k-character body; writing
 * both is the create, edit and sync path.
 */

export async function putDocument(
  database: MinimindDB,
  document: ProjectedDocument | Document
): Promise<void> {
  await database.transaction(
    'rw',
    database.documents,
    database.document_bodies,
    async () => {
      await database.documents.put(toDocumentSummary(document))
      await database.document_bodies.put(toDocumentBody(document))
    }
  )
}

export async function putDocuments(
  database: MinimindDB,
  documents: Array<ProjectedDocument | Document>
): Promise<void> {
  if (documents.length === 0) return
  await database.transaction(
    'rw',
    database.documents,
    database.document_bodies,
    async () => {
      await database.documents.bulkPut(documents.map(toDocumentSummary))
      await database.document_bodies.bulkPut(documents.map(toDocumentBody))
    }
  )
}

/** Saves list metadata without touching the stored body. */
export async function putDocumentSummary(
  database: MinimindDB,
  document: ProjectedDocument | Document
): Promise<void> {
  await database.documents.put(toDocumentSummary(document))
}

/** Rebuilds a Document from its summary and body rows. */
export async function getDocument(
  database: MinimindDB,
  id: string
): Promise<ProjectedDocument | null> {
  const [summary, content] = await Promise.all([
    database.documents.get(id),
    database.document_bodies.get(id)
  ])
  if (!summary) return null
  return {
    ...summary,
    body: content?.body ?? ''
  } as ProjectedDocument
}

export async function getDocuments(
  database: MinimindDB,
  ids: string[]
): Promise<ProjectedDocument[]> {
  if (ids.length === 0) return []
  const [summaries, bodies] = await Promise.all([
    database.documents.bulkGet(ids),
    database.document_bodies.bulkGet(ids)
  ])
  const bodyById = new Map(
    bodies.flatMap((body) => (body ? [[body.id, body.body] as const] : []))
  )
  return summaries.flatMap((summary) =>
    summary
      ? [{ ...summary, body: bodyById.get(summary.id) ?? '' } as ProjectedDocument]
      : []
  )
}

export async function listDocumentSummaries(
  database: MinimindDB,
  spaceId: string
): Promise<DocumentSummary[]> {
  return database.documents.where('spaceId').equals(spaceId).toArray()
}

/**
 * Ids of the given Documents whose Markdown contains `query`.
 *
 * Callers pass the already-filtered candidate ids (View/Space/labels first),
 * so only those bodies are read with `bulkGet`; the search never walks every
 * Space's bodies.
 */
export async function searchDocumentBodies(
  database: MinimindDB,
  query: string,
  scopeIds: readonly string[]
): Promise<Set<string>> {
  const needle = query.trim().toLowerCase()
  const matches = new Set<string>()
  if (!needle || scopeIds.length === 0) return matches

  const bodies = await database.document_bodies.bulkGet([...scopeIds])
  for (const body of bodies) {
    if (body && body.body.toLowerCase().includes(needle)) matches.add(body.id)
  }
  return matches
}

/** Deletes both rows: a hard delete, unlike the store's soft delete. */
export async function deleteDocument(
  database: MinimindDB,
  id: string
): Promise<void> {
  await database.transaction(
    'rw',
    database.documents,
    database.document_bodies,
    async () => {
      await database.documents.delete(id)
      await database.document_bodies.delete(id)
    }
  )
}
