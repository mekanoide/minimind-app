import type { MinimindDB } from '../../types/database'
import type { Space } from '../../types/v6'
import type {
  SharingLinkView,
  SharingMemberView,
  SharingRequestView
} from '../../types/sharing'
import {
  SharingError,
  approveJoinRequest,
  buildJoinLink,
  createInvitation,
  createSpace,
  deleteSpace,
  ensureSharingIdentity,
  getSpaceEpoch,
  listApprovedJoinRequests,
  listInvitations,
  listMembershipKeys,
  listPendingJoinRequests,
  listSpaceMembers,
  listSpaceMembersWithKeys,
  rejectJoinRequest,
  removeMemberWithRotation,
  revokeInvitation,
  rotateSpaceKeyWithNewDek,
  updateAlias
} from './sharing'
import type {
  InvitationRow,
  SharingIdentity,
  SharingSupabaseClient
} from './sharing'
import {
  fingerprintWords,
  generateSpaceAlias,
  generateSpaceDek,
  sealSpaceMetadata,
  unwrapDekForRecipient,
  unwrapSpaceDek,
  wrapDekForRecipient,
  wrapSpaceDek
} from '../utils/sharing-crypto'

/**
 * Owner-side sharing for a local Space: publishes it on first use (client-side
 * id, per-Space DEK, sealed metadata) and turns the server rows into the view
 * models the ShareDialog uses.
 *
 * The local mapping (remote id, wrapped DEK, link token) lives in the active
 * database's `preferences`, so it is account-scoped and never leaves the
 * device. Because the local Space id is the remote id, a retry or a second
 * device converges instead of creating a duplicate Space.
 */

export type SpaceShareRecord = {
  spaceId: string
  remoteId: string
  alias: string
  dekEpoch: number
  wrappedDek: string
  invitationId: string | null
  invitationToken: string | null
  createdAt: number
  updatedAt: number
}

export type SpaceSharingContext = {
  client: SharingSupabaseClient
  database: MinimindDB
  userId: string
  space: Pick<Space, 'id' | 'name' | 'color'>
  wrappingKey: CryptoKey
  baseUrl?: string
}

export type SpaceSharingView = {
  share: SpaceShareRecord
  isOwner: boolean
  members: SharingMemberView[]
  requests: SharingRequestView[]
  activeLink: SharingLinkView | null
  pastLinks: SharingLinkView[]
}

function shareKey(spaceId: string): string {
  return `space_share:${spaceId}`
}

export async function loadSpaceShare(
  database: MinimindDB,
  spaceId: string
): Promise<SpaceShareRecord | null> {
  const row = await database.preferences.get(shareKey(spaceId))
  if (!row) return null
  try {
    return JSON.parse(row.value) as SpaceShareRecord
  } catch {
    return null
  }
}

export async function saveSpaceShare(
  database: MinimindDB,
  share: SpaceShareRecord
): Promise<void> {
  const key = shareKey(share.spaceId)
  await database.preferences.put({ key, value: JSON.stringify(share) }, key)
}

export async function clearSpaceShare(
  database: MinimindDB,
  spaceId: string
): Promise<void> {
  await database.preferences.delete(shareKey(spaceId))
}

function localRecord(
  spaceId: string,
  remoteId: string,
  alias: string,
  epoch: number,
  wrappedDek: string
): SpaceShareRecord {
  const now = Date.now()
  return {
    spaceId,
    remoteId,
    alias,
    dekEpoch: epoch,
    wrappedDek,
    invitationId: null,
    invitationToken: null,
    createdAt: now,
    updatedAt: now
  }
}

/**
 * Recovers the owner record when the server already has the Space (another
 * device published it first): the membership key unwraps the DEK, and the
 * owner membership supplies the alias.
 */
async function recoverSpaceShare(
  ctx: SpaceSharingContext,
  identity: SharingIdentity
): Promise<SpaceShareRecord | null> {
  try {
    const keys = await listMembershipKeys(ctx.client)
    const ownKey = keys
      .filter((row) => row.space_id === ctx.space.id)
      .sort((a, b) => b.dek_epoch - a.dek_epoch)[0]
    if (!ownKey) return null

    const dek = await unwrapDekForRecipient(
      ownKey.wrapped_dek,
      identity.privateKey
    )
    const members = await listSpaceMembers(ctx.client, ctx.space.id)
    const owner = members.find((member) => member.role === 'owner')
    const share = localRecord(
      ctx.space.id,
      ctx.space.id,
      owner?.alias ?? generateSpaceAlias(),
      ownKey.dek_epoch,
      await wrapSpaceDek(dek, ctx.wrappingKey)
    )
    await saveSpaceShare(ctx.database, share)
    return share
  } catch {
    return null
  }
}

/** Publishes the Space on first use; later calls reuse the local record. */
export async function ensureSpaceShared(
  ctx: SpaceSharingContext
): Promise<{ share: SpaceShareRecord; identity: SharingIdentity }> {
  const identity = await ensureSharingIdentity(
    ctx.client,
    ctx.userId,
    ctx.wrappingKey
  )
  const existing = await loadSpaceShare(ctx.database, ctx.space.id)
  if (existing) return { share: existing, identity }

  const alias = generateSpaceAlias()
  const dek = await generateSpaceDek()
  const wrappedDek = await wrapDekForRecipient(dek, identity.publicKey)
  const encryptedMetadata = await sealSpaceMetadata(
    dek,
    { name: ctx.space.name, color: ctx.space.color },
    1
  )

  try {
    await createSpace(ctx.client, {
      spaceId: ctx.space.id,
      encryptedMetadata,
      alias,
      publicKey: identity.publicKey,
      wrappedDek
    })
  } catch (error) {
    const recovered = await recoverSpaceShare(ctx, identity)
    if (recovered) return { share: recovered, identity }
    throw error
  }

  const share = localRecord(
    ctx.space.id,
    ctx.space.id,
    alias,
    1,
    await wrapSpaceDek(dek, ctx.wrappingKey)
  )
  await saveSpaceShare(ctx.database, share)
  return { share, identity }
}

function memberView(
  row: {
    membership_id: string
    alias: string
    role: 'owner' | 'member'
    joined_at: string
    fingerprint_hash?: string
  },
  isOwner: boolean
): SharingMemberView {
  return {
    membershipId: row.membership_id,
    alias: row.alias,
    role: row.role,
    joinedAt: row.joined_at,
    fingerprint: row.fingerprint_hash
      ? fingerprintWords(row.fingerprint_hash).join(' ')
      : '',
    isYou: isOwner && row.role === 'owner'
  }
}

function requestView(
  row: {
    id: string
    alias: string
    fingerprint_hash: string
    status: string
    created_at: string
  },
  isOwner: boolean
): SharingRequestView {
  return {
    id: row.id,
    alias: row.alias,
    fingerprint: isOwner
      ? fingerprintWords(row.fingerprint_hash).join(' ')
      : '',
    requestedAt: row.created_at,
    status: row.status === 'approved' ? 'approved' : 'pending'
  }
}

function linkView(
  row: {
    id: string
    status: string
    max_uses: number
    uses: number
    expires_at: string
  },
  url: string
): SharingLinkView {
  return {
    id: row.id,
    status: row.status === 'active' ? 'active' : row.status === 'expired' ? 'expired' : 'revoked',
    expiresAt: row.expires_at,
    uses: row.uses,
    maxUses: row.max_uses,
    url
  }
}

/** Reads and maps everything the ShareDialog renders. */
export async function loadSpaceSharing(
  ctx: SpaceSharingContext
): Promise<SpaceSharingView> {
  const { share } = await ensureSpaceShared(ctx)
  let isOwner = true
  let members: SharingMemberView[]

  try {
    const rows = await listSpaceMembersWithKeys(ctx.client, share.remoteId)
    members = rows.map((row) => memberView(row, true))
  } catch (error) {
    if (!(error instanceof SharingError) || error.code !== 'not_owner') {
      throw error
    }
    isOwner = false
    const rows = await listSpaceMembers(ctx.client, share.remoteId)
    members = rows.map((row) => memberView(row, false))
  }

  let requests: SharingRequestView[] = []
  let invitations: InvitationRow[] = []
  if (isOwner) {
    const [pending, approved, rows] = await Promise.all([
      listPendingJoinRequests(ctx.client, share.remoteId),
      listApprovedJoinRequests(ctx.client, share.remoteId),
      listInvitations(ctx.client, share.remoteId)
    ])
    requests = [...pending, ...approved].map((row) => requestView(row, true))
    invitations = rows
  }

  const activeRow = share.invitationId
    ? invitations.find(
        (row) => row.id === share.invitationId && row.status === 'active'
      )
    : undefined
  const activeLink =
    activeRow && share.invitationToken && ctx.baseUrl
      ? linkView(
          activeRow,
          buildJoinLink(
            { invitationId: activeRow.id, token: share.invitationToken },
            ctx.baseUrl
          )
        )
      : null

  const pastLinks = invitations
    .filter((row) => row.id !== activeRow?.id)
    .map((row) => linkView(row, ''))

  return { share, isOwner, members, requests, activeLink, pastLinks }
}

/** Revokes the current link, creates a new one and stores its token. */
export async function rotateShareLink(
  ctx: SpaceSharingContext,
  share: SpaceShareRecord
): Promise<SpaceShareRecord> {
  const invitations = await listInvitations(ctx.client, share.remoteId)
  for (const invitation of invitations) {
    if (invitation.status === 'active') {
      await revokeInvitation(ctx.client, invitation.id)
    }
  }

  const dek = await unwrapSpaceDek(share.wrappedDek, ctx.wrappingKey)
  const epoch = await getSpaceEpoch(ctx.client, share.remoteId)
  const invitation = await createInvitation(ctx.client, {
    spaceId: share.remoteId,
    dek,
    dekEpoch: epoch
  })

  const updated: SpaceShareRecord = {
    ...share,
    dekEpoch: epoch,
    invitationId: invitation.invitationId,
    invitationToken: invitation.token,
    updatedAt: Date.now()
  }
  await saveSpaceShare(ctx.database, updated)
  return updated
}

export async function revokeShareLink(
  ctx: SpaceSharingContext,
  share: SpaceShareRecord
): Promise<SpaceShareRecord> {
  if (share.invitationId) {
    await revokeInvitation(ctx.client, share.invitationId)
  }
  const updated = {
    ...share,
    invitationId: null,
    invitationToken: null,
    updatedAt: Date.now()
  }
  await saveSpaceShare(ctx.database, updated)
  return updated
}

export async function approveShareRequest(
  client: SharingSupabaseClient,
  requestId: string
): Promise<void> {
  await approveJoinRequest(client, requestId)
}

export async function rejectShareRequest(
  client: SharingSupabaseClient,
  requestId: string
): Promise<void> {
  await rejectJoinRequest(client, requestId)
}

export async function removeShareMember(
  ctx: SpaceSharingContext,
  share: SpaceShareRecord,
  membershipId: string
): Promise<SpaceShareRecord> {
  const members = await listSpaceMembersWithKeys(ctx.client, share.remoteId)
  const recipients = members
    .filter((member) => member.membership_id !== membershipId)
    .map((member) => ({
      membershipId: member.membership_id,
      publicKey: member.public_key
    }))

  const { dek, epoch } = await removeMemberWithRotation(ctx.client, {
    membershipId,
    expectedEpoch: share.dekEpoch,
    recipients
  })
  const updated: SpaceShareRecord = {
    ...share,
    dekEpoch: epoch,
    wrappedDek: await wrapSpaceDek(dek, ctx.wrappingKey),
    updatedAt: Date.now()
  }
  await saveSpaceShare(ctx.database, updated)
  return updated
}

export async function rotateShareKey(
  ctx: SpaceSharingContext,
  share: SpaceShareRecord
): Promise<SpaceShareRecord> {
  const members = await listSpaceMembersWithKeys(ctx.client, share.remoteId)
  const recipients = members.map((member) => ({
    membershipId: member.membership_id,
    publicKey: member.public_key
  }))

  const { dek, epoch } = await rotateSpaceKeyWithNewDek(ctx.client, {
    spaceId: share.remoteId,
    expectedEpoch: share.dekEpoch,
    recipients
  })
  const updated: SpaceShareRecord = {
    ...share,
    dekEpoch: epoch,
    wrappedDek: await wrapSpaceDek(dek, ctx.wrappingKey),
    invitationId: null,
    invitationToken: null,
    updatedAt: Date.now()
  }
  await saveSpaceShare(ctx.database, updated)
  return updated
}

export async function deleteSharedSpace(
  ctx: SpaceSharingContext,
  share: SpaceShareRecord
): Promise<void> {
  await deleteSpace(ctx.client, share.remoteId)
  await clearSpaceShare(ctx.database, share.spaceId)
}

export async function updateShareAlias(
  client: SharingSupabaseClient,
  membershipId: string,
  alias: string
): Promise<void> {
  await updateAlias(client, { membershipId, alias })
}
