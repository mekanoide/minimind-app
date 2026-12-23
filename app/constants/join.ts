/**
 * Session storage keys for a join that is still in flight. The `/join` page
 * owns the flow and the notification feed reads the request id to surface the
 * owner's answer once it arrives.
 */

export const JOIN_INTENT_KEY = 'minimind_join_intent'
export const JOIN_REQUEST_KEY = 'minimind_join_request'
