import type { DocumentType } from '../../types/v6'
import { JOURNAL_ENTRY_MAX_LENGTH } from '../constants/journal'

/**
 * How much of a Document body the summary keeps for its previews.
 *
 * Documents clamp the excerpt to four lines; Journal renders it whole, up to
 * its own content limit. The stored fragment is the same for both, so a
 * Document never shows two different previews of its own body. Rendering the
 * entire body everywhere would put megabytes of markup and KaTeX output in a
 * long list, so the excerpt stays bounded.
 */
export const DOCUMENT_EXCERPT_LENGTH = 1200

/** Bounded, render-ready prefix of a Document body. */
export function createDocumentExcerpt(
  body: string | null | undefined,
  type: DocumentType = 'document'
): string {
  const limit =
    type === 'journal' ? JOURNAL_ENTRY_MAX_LENGTH : DOCUMENT_EXCERPT_LENGTH
  const source = (body ?? '').trim()
  if (source.length <= limit) return source
  return source.slice(0, limit).trimEnd()
}
