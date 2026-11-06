/**
 * Session storage keys for a join that is still in flight. The `/join` page
 * owns the flow; the Space selector reads the intent to show a "Pending
 * invitation" entry, so the keys live here instead of inside the page.
 */

export const JOIN_INTENT_KEY = 'minimind_join_intent'
export const JOIN_REQUEST_KEY = 'minimind_join_request'

export type StoredJoinIntent = {
  invitationId: string
  token: string
}

/** Reads the stored invitation intent, or null when there is none. */
export function readJoinIntent(): StoredJoinIntent | null {
  if (!import.meta.client) return null
  const raw = sessionStorage.getItem(JOIN_INTENT_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as StoredJoinIntent
  } catch {
    return null
  }
}

/** True while the invitee has an unfinished join in this session. */
export function hasJoinIntent(): boolean {
  return readJoinIntent() !== null
}
