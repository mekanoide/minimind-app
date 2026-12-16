import type { DocumentType } from '../../types/v6'

/**
 * A Journal entry is a short daily capture, not a long Document: the editor
 * refuses to grow one past this length and the Journal view never renders
 * more than this much of it.
 */
export const JOURNAL_ENTRY_MAX_LENGTH = 2000

/** Clamps a body at the length its Document type supports. */
export function limitDocumentContent(
  type: DocumentType,
  content: string
): string {
  if (type !== 'journal' || content.length <= JOURNAL_ENTRY_MAX_LENGTH) {
    return content
  }
  return content.slice(0, JOURNAL_ENTRY_MAX_LENGTH)
}
