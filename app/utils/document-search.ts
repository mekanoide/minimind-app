import type { DocumentSummary } from '../../types/v6'

type SearchableSummary = Pick<DocumentSummary, 'id' | 'title' | 'excerpt'>

export type SearchCandidates = {
  /** Documents already matched by title or excerpt. */
  textMatchIds: Set<string>
  /** Documents whose bodies still need to be searched. */
  bodyCandidateIds: string[]
}

/**
 * Splits the already-filtered Documents into title/excerpt matches and those
 * that still need a body search, so callers never scan bodies they can skip.
 */
export function splitSearchCandidates(
  documents: readonly SearchableSummary[],
  query: string
): SearchCandidates {
  const needle = query.trim().toLowerCase()
  if (!needle) return { textMatchIds: new Set(), bodyCandidateIds: [] }

  const textMatchIds = new Set<string>()
  const bodyCandidateIds: string[] = []
  for (const document of documents) {
    const matchesText =
      document.title.toLowerCase().includes(needle) ||
      (document.excerpt ?? '').toLowerCase().includes(needle)
    if (matchesText) {
      textMatchIds.add(document.id)
    } else {
      bodyCandidateIds.push(document.id)
    }
  }
  return { textMatchIds, bodyCandidateIds }
}
