import { addDays, endOfDay } from 'date-fns'
import type { DocumentSummary, Space, TaskStatus } from '../../types/v6'
import type { JoinInvitationStatus } from '../../types/join'

/** The "due soon" window, counted in calendar days from today. */
export const DUE_SOON_WINDOW_DAYS = 7

/** An open Task with a due date, as selected for the Home deadlines list. */
export type DeadlineDocument = DocumentSummary & {
  type: 'task'
  status: Exclude<TaskStatus, 'done'>
  due: number
}

/**
 * Open Tasks due today, in the next seven days, or already overdue, soonest
 * first. Finished Tasks, other Document types and undated Tasks are not
 * deadlines.
 */
export function selectCloseDeadlines(
  documents: DocumentSummary[],
  now: number = Date.now()
): DeadlineDocument[] {
  const deadline = endOfDay(
    addDays(new Date(now), DUE_SOON_WINDOW_DAYS)
  ).getTime()

  return documents
    .filter(
      (document): document is DeadlineDocument =>
        document.deletedAt === null &&
        document.type === 'task' &&
        document.status !== null &&
        document.status !== 'done' &&
        document.due !== null &&
        document.due <= deadline
    )
    .sort(
      (a, b) =>
        a.due - b.due ||
        b.updatedAt - a.updatedAt ||
        a.id.localeCompare(b.id)
    )
}

export type SharedSpaceNotification =
  | { id: string; kind: 'invitation'; status: JoinInvitationStatus }
  | { id: string; kind: 'request'; space: Space; count: number }
  | { id: string; kind: 'read_only'; space: Space }

export type SharedNotificationsInput = {
  spaces: Space[]
  /** Space ids the account owns; only owners receive join requests. */
  ownerSpaceIds: ReadonlySet<string>
  pendingRequests: Readonly<Record<string, number>>
  readOnlySpaceIds: ReadonlySet<string>
  /** The owner's answer to the invitee's own request, when there is one. */
  invitationStatus?: JoinInvitationStatus | null
}

/**
 * What Notifications tell the user about shared Spaces: pending join requests
 * for Spaces they own, read-only copies whose access was lost, and the owner's
 * answer to the invitee's own join request.
 */
export function selectSharedNotifications(
  input: SharedNotificationsInput
): SharedSpaceNotification[] {
  const notifications: SharedSpaceNotification[] = []

  if (input.invitationStatus) {
    notifications.push({
      id: 'invitation',
      kind: 'invitation',
      status: input.invitationStatus
    })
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
