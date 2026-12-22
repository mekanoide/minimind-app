/**
 * Session storage keys for a join that is still in flight. The `/join` page
 * owns the flow; the Space selector reads the intent to show a "Pending
 * invitation" entry, so the keys live here instead of inside the page.
 */

export const JOIN_INTENT_KEY = 'minimind_join_intent'
export const JOIN_REQUEST_KEY = 'minimind_join_request'
