import { JOIN_INTENT_KEY, JOIN_REQUEST_KEY } from '../constants/join'
import type { StoredJoinIntent } from '../../types/join'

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

/** Reads the current invitee's pending join request id, if any. */
export function readJoinRequestId(): string | null {
  if (!import.meta.client) return null
  return sessionStorage.getItem(JOIN_REQUEST_KEY)
}

/** Drops the unfinished join from this session once it no longer needs follow-up. */
export function clearJoinIntent(): void {
  if (!import.meta.client) return
  sessionStorage.removeItem(JOIN_INTENT_KEY)
  sessionStorage.removeItem(JOIN_REQUEST_KEY)
}
