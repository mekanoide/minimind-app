import { JOIN_INTENT_KEY } from '../constants/join'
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

/** True while the invitee has an unfinished join in this session. */
export function hasJoinIntent(): boolean {
  return readJoinIntent() !== null
}
