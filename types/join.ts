export type StoredJoinIntent = {
  invitationId: string
  token: string
}

/** The states that deserve a notification for the invitee. */
export type JoinInvitationStatus = 'approved' | 'rejected'
