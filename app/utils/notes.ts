/**
 * Preview shown in the note list: markup stripped, truncated to `length`.
 * Shared by the notes store and the document bridge so a note looks the same
 * whether it was typed locally or arrived from a Space.
 */
export function notePreview(content: string | undefined, length = 128): string {
  if (!content) return ''
  const safeContent = content.replace(/(<([^>]+)>)/gi, ' ')
  return `${safeContent.substring(0, length)}${
    safeContent.length > length ? '...' : ''
  }`
}
