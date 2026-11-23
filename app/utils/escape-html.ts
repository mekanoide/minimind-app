const HTML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}

/**
 * Escapes the five HTML-significant characters so a user string can be
 * interpolated into generated markup.
 */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => HTML_ENTITIES[character] ?? character)
}

/**
 * `escapeHtml` plus newlines, which HTML attribute values collapse: a `data-*`
 * payload that must survive a round trip keeps its line breaks as `&#10;`.
 */
export function escapeAttribute(value: string): string {
  return escapeHtml(value).replace(/\r?\n/g, '&#10;')
}
