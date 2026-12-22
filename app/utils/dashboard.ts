import { addDays, endOfDay } from 'date-fns'
import type { DocumentSummary, Space } from '../../types/v6'

/** How many recent changes the Home feed shows. */
export const HOME_ACTIVITY_LIMIT = 8

/** The "due soon" window, counted in calendar days from today. */
export const DUE_SOON_WINDOW_DAYS = 7

/**
 * Open Tasks due today, in the next seven days, or already overdue, soonest
 * first. Finished Tasks, other Document types and undated Tasks are not
 * deadlines.
 */
export function selectCloseDeadlines(
  documents: DocumentSummary[],
  now: number = Date.now()
): DocumentSummary[] {
  const deadline = endOfDay(
    addDays(new Date(now), DUE_SOON_WINDOW_DAYS)
  ).getTime()

  return documents
    .filter(
      (document) =>
        document.deletedAt === null &&
        document.type === 'task' &&
        document.status !== 'done' &&
        document.due !== null &&
        document.due <= deadline
    )
    .sort(
      (a, b) =>
        (a.due as number) - (b.due as number) ||
        b.updatedAt - a.updatedAt ||
        a.id.localeCompare(b.id)
    )
}

export type HomeActivityChange = 'created' | 'updated'

export type HomeDocumentActivity = {
  kind: 'document'
  id: string
  at: number
  change: HomeActivityChange
  document: DocumentSummary
  space: Space
}

export type HomeSpaceActivity = {
  kind: 'space'
  id: string
  at: number
  change: HomeActivityChange
  space: Space
}

export type HomeActivityEntry = HomeDocumentActivity | HomeSpaceActivity

/** The store stamps creation with equal timestamps; later writes move `updatedAt`. */
function changeSince(createdAt: number, updatedAt: number): HomeActivityChange {
  return updatedAt <= createdAt ? 'created' : 'updated'
}

/**
 * Latest writes across the readable Spaces: every live Document of an active
 * Space and every active Space, newest first, capped at `limit`.
 */
export function selectRecentActivity(
  documents: DocumentSummary[],
  spaces: Space[],
  limit: number = HOME_ACTIVITY_LIMIT
): HomeActivityEntry[] {
  const activeSpaces = spaces.filter((space) => space.deletedAt === null)
  const spaceById = new Map(activeSpaces.map((space) => [space.id, space]))
  const entries: HomeActivityEntry[] = []

  for (const document of documents) {
    if (document.deletedAt !== null) continue
    const space = spaceById.get(document.spaceId)
    if (!space) continue
    entries.push({
      kind: 'document',
      id: document.id,
      at: document.updatedAt,
      change: changeSince(document.createdAt, document.updatedAt),
      document,
      space
    })
  }

  for (const space of activeSpaces) {
    entries.push({
      kind: 'space',
      id: space.id,
      at: space.updatedAt,
      change: changeSince(space.createdAt, space.updatedAt),
      space
    })
  }

  return entries
    .sort(
      (a, b) =>
        b.at - a.at ||
        a.kind.localeCompare(b.kind) ||
        a.id.localeCompare(b.id)
    )
    .slice(0, limit)
}

export type SharedSpaceNotification =
  | { id: string; kind: 'invitation' }
  | { id: string; kind: 'request'; space: Space; count: number }
  | { id: string; kind: 'read_only'; space: Space }

export type SharedNotificationsInput = {
  spaces: Space[]
  /** Space ids the account owns; only owners receive join requests. */
  ownerSpaceIds: ReadonlySet<string>
  pendingRequests: Readonly<Record<string, number>>
  readOnlySpaceIds: ReadonlySet<string>
  hasPendingInvitation?: boolean
}

/**
 * What Home tells the user about shared Spaces: pending join requests for
 * Spaces they own, read-only copies whose access was lost, and an unfinished
 * join invitation in this session.
 */
export function selectSharedNotifications(
  input: SharedNotificationsInput
): SharedSpaceNotification[] {
  const notifications: SharedSpaceNotification[] = []

  if (input.hasPendingInvitation) {
    notifications.push({ id: 'invitation', kind: 'invitation' })
  }

  for (const space of input.spaces) {
    if (space.deletedAt !== null) continue
    if (!input.ownerSpaceIds.has(space.id)) continue
    const count = input.pendingRequests[space.id] ?? 0
    if (count <= 0) continue
    notifications.push({
      id: `request:${space.id}`,
      kind: 'request',
      space,
      count
    })
  }

  for (const space of input.spaces) {
    if (space.deletedAt !== null) continue
    if (!input.readOnlySpaceIds.has(space.id)) continue
    notifications.push({
      id: `read-only:${space.id}`,
      kind: 'read_only',
      space
    })
  }

  return notifications
}
