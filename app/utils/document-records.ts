import type {
  Document,
  DocumentBody,
  DocumentSummary,
  ProjectedDocument
} from '../../types/v6'
import { createDocumentExcerpt } from './document-excerpt'

/**
 * Splits a Document into the two rows it is stored as.
 *
 * Keeping the body out of `documents` is what lets the dashboard subscribe to
 * every Document in a Space without loading the Markdown of each one. These
 * helpers are pure so the Dexie upgrade can reuse them inside its transaction.
 */
export function toDocumentSummary(
  document: ProjectedDocument | Document
): DocumentSummary {
  const { body, ...summary } = document
  return {
    ...summary,
    excerpt: createDocumentExcerpt(body, document.type)
  }
}

export function toDocumentBody(document: Document): DocumentBody {
  return { id: document.id, body: document.body }
}
