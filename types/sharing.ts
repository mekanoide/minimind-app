export type SharingRole = 'owner' | 'member'

export type SharingMemberView = {
  membershipId: string
  alias: string
  role: SharingRole
  joinedAt: string
  fingerprint: string
  isYou: boolean
}

export type SharingRequestView = {
  id: string
  alias: string
  fingerprint: string
  requestedAt: string
  status: 'pending' | 'approved'
}

export type SharingLinkView = {
  id: string
  status: 'active' | 'revoked' | 'expired'
  expiresAt: string
  uses: number
  maxUses: number
  url: string
}
