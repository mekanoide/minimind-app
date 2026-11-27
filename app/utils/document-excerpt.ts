/**
 * How much of a Document body a list card needs.
 *
 * Cards clamp their preview to a few lines, but `line-clamp` only hides what is
 * already in the DOM: rendering the whole body of every Document would put
 * megabytes of markup and KaTeX output in the dashboard for one long note. The
 * excerpt is the bounded fragment the card parses and renders instead.
 */
export const DOCUMENT_EXCERPT_LENGTH = 280

/** Bounded, render-ready prefix of a Document body. */
export function createDocumentExcerpt(
  body: string | null | undefined
): string {
  const source = (body ?? '').trim()
  if (source.length <= DOCUMENT_EXCERPT_LENGTH) return source
  return source.slice(0, DOCUMENT_EXCERPT_LENGTH).trimEnd()
}
