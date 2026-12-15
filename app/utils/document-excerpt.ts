/**
 * How much of a Document body the summary keeps for its previews.
 *
 * Documents clamp the excerpt to four lines; Journal renders it whole. The stored
 * fragment is the same for both, so a Document never shows two different
 * previews of its own body. Rendering the entire body everywhere would put
 * megabytes of markup and KaTeX output in a long list, so the excerpt stays
 * bounded at roughly twenty lines.
 */
export const DOCUMENT_EXCERPT_LENGTH = 1200

/** Bounded, render-ready prefix of a Document body. */
export function createDocumentExcerpt(
  body: string | null | undefined
): string {
  const source = (body ?? '').trim()
  if (source.length <= DOCUMENT_EXCERPT_LENGTH) return source
  return source.slice(0, DOCUMENT_EXCERPT_LENGTH).trimEnd()
}
