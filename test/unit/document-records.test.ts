import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vite-plus/test'
import type { Document } from '../../types/v6'
import { getLocalDatabase } from '../../app/services/db'
import {
  getDocument,
  listDocumentSummaries,
  putDocument,
  searchDocumentBodies
} from '../../app/services/document-records'
import { DOCUMENT_EXCERPT_LENGTH } from '../../app/utils/document-excerpt'
import { JOURNAL_ENTRY_MAX_LENGTH } from '../../app/constants/journal'

const db = getLocalDatabase()
const SPACE_ID = 'space-1'

function makeDocument(overrides: Partial<Document> = {}): Document {
  return {
    id: 'doc-1',
    spaceId: SPACE_ID,
    type: 'document',
    title: 'A document',
    body: 'Body text',
    status: null,
    due: null,
    priority: false,
    position: null,
    favourite: false,
    labels: [],
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
    syncedAt: null,
    ...overrides
  }
}

beforeEach(async () => {
  await db.documents.clear()
  await db.document_bodies.clear()
})

describe('document records', () => {
  it('keeps the body out of the dashboard summary', async () => {
    const body = `${'a'.repeat(100_000)}tail`
    await putDocument(db, makeDocument({ body }))

    const [summary] = await listDocumentSummaries(db, SPACE_ID)
    expect(summary).toMatchObject({
      id: 'doc-1',
      title: 'A document',
      excerpt: 'a'.repeat(DOCUMENT_EXCERPT_LENGTH)
    })
    expect(summary).not.toHaveProperty('body')
    expect(JSON.stringify(summary).length).toBeLessThan(2000)
  })

  it('keeps a journal excerpt whole up to the journal limit', async () => {
    const body = `${'a'.repeat(JOURNAL_ENTRY_MAX_LENGTH)}tail`
    await putDocument(db, makeDocument({ type: 'journal', body }))

    const [summary] = await listDocumentSummaries(db, SPACE_ID)
    expect(summary?.excerpt).toBe('a'.repeat(JOURNAL_ENTRY_MAX_LENGTH))
  })

  it('rebuilds the full Document for the editor', async () => {
    const body = `${'a'.repeat(100_000)}tail`
    await putDocument(db, makeDocument({ body }))

    expect((await getDocument(db, 'doc-1'))?.body).toBe(body)
  })

  it('searches bodies without putting them in the summary', async () => {
    const body = `${'a'.repeat(100_000)}needle`
    await putDocument(db, makeDocument({ body }))

    expect(await searchDocumentBodies(db, 'needle', ['doc-1'])).toEqual(
      new Set(['doc-1'])
    )
    expect(await searchDocumentBodies(db, 'missing', ['doc-1'])).toEqual(
      new Set()
    )
  })

  it('only reads bodies in the candidate scope', async () => {
    await putDocument(db, makeDocument({ id: 'doc-1', body: 'needle one' }))
    await putDocument(db, makeDocument({ id: 'doc-2', body: 'needle two' }))

    expect(await searchDocumentBodies(db, 'needle', ['doc-2'])).toEqual(
      new Set(['doc-2'])
    )
    expect(await searchDocumentBodies(db, 'needle', [])).toEqual(new Set())
  })
})
