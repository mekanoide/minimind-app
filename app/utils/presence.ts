/**
 * Presence identity for a shared document.
 *
 * The caret extension only accepts a six-digit hex colour
 * (`isValidUserColor`), and anything else is rendered transparent — which is
 * exactly a caret that cannot be seen. The colour is therefore derived from
 * the alias against a fixed palette: no CSS variables, no theme lookups,
 * readable on both light and dark, and the same on every device.
 */
const PRESENCE_COLORS = [
  '#2563eb',
  '#e11d48',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#0891b2',
  '#db2777',
  '#65a30d'
] as const

/** Deterministic per-alias colour, always a `#rrggbb` the caret accepts. */
export function presenceColor(alias: string): string {
  let hash = 0
  for (const character of alias) {
    hash = (hash * 31 + character.charCodeAt(0)) % 1_000_003
  }
  return PRESENCE_COLORS[hash % PRESENCE_COLORS.length] ?? PRESENCE_COLORS[0]
}
