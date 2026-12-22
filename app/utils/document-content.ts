import type { DocumentType } from '../../types/v6'
import { JOURNAL_ENTRY_MAX_LENGTH } from '../constants/journal'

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
