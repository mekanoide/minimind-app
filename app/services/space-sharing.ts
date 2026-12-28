import type { MinimindDB } from '../../types/database'
import type { Space } from '../../types/v6'
import type {
  SharingLinkView,
  SharingMemberView,
  SharingRequestView,
  SharingRole
} from '../../types/sharing'
import {
  SharingError,
  approveJoinRequest,
  buildJoinLink,
  createInvitation,
  createSpace,
  enableSpaceSharing,
  ensureSharingIdentity,
  getSpaceEpoch,
  listApprovedJoinRequests,
  listInvitations,
  listMembershipKeys,
  listOwnMemberships,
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
  OwnMembership,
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
  /**
   * Every share-link token this device knows, keyed by invitation id. The
   * server never stores tokens, so dropping one here loses the ability to
   * copy that link forever. `invitationId`/`invitationToken` are kept as the
   * first entry for records written before multiple links were supported.
   */
  invitationTokens?: Record<string, string>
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
  /**
   * The caller's own Sync entitlement, when known. `false` gates owner-side
   * sharing/publishing client-side; `undefined` leaves enforcement to the
   * server (for example before the entitlement has loaded).
   */
  hasSyncAccess?: boolean
}

export type SpaceSharingView = {
  share: SpaceShareRecord
  isOwner: boolean
  members: SharingMemberView[]
  requests: SharingRequestView[]
  activeLink: SharingLinkView | null
  activeLinks: SharingLinkView[]
  pastLinks: SharingLinkView[]
}

export const SPACE_SHARE_PREFIX = 'space_share:'
export const SPACE_ROLE_PREFIX = 'space_role:'
export const SPACE_READ_ONLY_PREFIX = 'space_read_only:'
export const SPACE_SYNC_PREFIX = 'space_sync:'
export const SPACE_META_PREFIX = 'space_meta:'

/** `deletedAt` this device has already published to the server. */
export type SpaceSyncMarker = {
  pushedDeletedAt: number | null
}

/** Last Space name/colour confirmed in sync with the server. */
export type SpaceMetadataMarker = {
  name: string
  color: string
}

function shareKey(spaceId: string): string {
  return `${SPACE_SHARE_PREFIX}${spaceId}`
}

/** Stores the caller's role for a Space (`owner` or `member`). */
export async function saveSpaceRole(
  database: MinimindDB,
  spaceId: string,
  role: SharingRole
): Promise<void> {
  const key = `${SPACE_ROLE_PREFIX}${spaceId}`
  await database.preferences.put({ key, value: role }, key)
}

export async function clearSpaceRole(
  database: MinimindDB,
  spaceId: string
): Promise<void> {
  await database.preferences.delete(`${SPACE_ROLE_PREFIX}${spaceId}`)
}

/** The local role marker for a Space, if this device holds one. */
export async function loadSpaceRole(
  database: MinimindDB,
  spaceId: string
): Promise<SharingRole | null> {
  const row = await database.preferences.get(`${SPACE_ROLE_PREFIX}${spaceId}`)
  return row?.value === 'owner' || row?.value === 'member' ? row.value : null
}

/** Marks a lost-access member copy readable and drops its ability to sync. */
export async function markSpaceAccessLost(
  database: MinimindDB,
  spaceId: string
): Promise<void> {
  await markSpaceReadOnly(database, spaceId)
  await clearSpaceShare(database, spaceId)
}

/** Marks a Space whose access is gone: readable, never written again. */
export async function markSpaceReadOnly(
  database: MinimindDB,
  spaceId: string
): Promise<void> {
  const key = `${SPACE_READ_ONLY_PREFIX}${spaceId}`
  await database.preferences.put({ key, value: '1' }, key)
}

export async function clearSpaceReadOnly(
  database: MinimindDB,
  spaceId: string
): Promise<void> {
  await database.preferences.delete(`${SPACE_READ_ONLY_PREFIX}${spaceId}`)
}

export async function loadSpaceSyncMarker(
  database: MinimindDB,
  spaceId: string
): Promise<SpaceSyncMarker | null> {
  const row = await database.preferences.get(`${SPACE_SYNC_PREFIX}${spaceId}`)
  if (!row) return null
  try {
    return JSON.parse(row.value) as SpaceSyncMarker
  } catch {
    return null
  }
}

export async function saveSpaceSyncMarker(
  database: MinimindDB,
  spaceId: string,
  marker: SpaceSyncMarker
): Promise<void> {
  const key = `${SPACE_SYNC_PREFIX}${spaceId}`
  await database.preferences.put({ key, value: JSON.stringify(marker) }, key)
}

export async function clearSpaceSyncMarker(
  database: MinimindDB,
  spaceId: string
): Promise<void> {
  await database.preferences.delete(`${SPACE_SYNC_PREFIX}${spaceId}`)
}

export async function loadSpaceMetaMarker(
  database: MinimindDB,
  spaceId: string
): Promise<SpaceMetadataMarker | null> {
  const row = await database.preferences.get(`${SPACE_META_PREFIX}${spaceId}`)
  if (!row) return null
  try {
    const parsed = JSON.parse(row.value) as SpaceMetadataMarker
    if (typeof parsed.name !== 'string' || typeof parsed.color !== 'string') {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export async function saveSpaceMetaMarker(
  database: MinimindDB,
  spaceId: string,
  metadata: SpaceMetadataMarker
): Promise<void> {
  const key = `${SPACE_META_PREFIX}${spaceId}`
  await database.preferences.put(
    { key, value: JSON.stringify(metadata) },
    key
  )
}

export async function clearSpaceMetaMarker(
  database: MinimindDB,
  spaceId: string
): Promise<void> {
  await database.preferences.delete(`${SPACE_META_PREFIX}${spaceId}`)
}

/** Drops every sharing marker for a Space (share record, role, read-only). */
export async function clearSpaceSharingState(
  database: MinimindDB,
  spaceId: string
): Promise<void> {
  await Promise.all([
    clearSpaceShare(database, spaceId),
    clearSpaceRole(database, spaceId),
    clearSpaceReadOnly(database, spaceId),
    clearSpaceSyncMarker(database, spaceId),
    clearSpaceMetaMarker(database, spaceId)
  ])
}

/** Maps the sharing preference rows to the navigation state the UI reads. */
export function parseSharingPreferences(
  rows: Array<{ key: string; value: string }>
): { roles: Record<string, SharingRole>; readOnly: Set<string> } {
  const roles: Record<string, SharingRole> = {}
  const readOnly = new Set<string>()

  for (const row of rows) {
    if (row.key.startsWith(SPACE_ROLE_PREFIX)) {
      const spaceId = row.key.slice(SPACE_ROLE_PREFIX.length)
      if (row.value === 'owner' || row.value === 'member') {
        roles[spaceId] = row.value
      }
      continue
    }
    if (row.key.startsWith(SPACE_READ_ONLY_PREFIX)) {
      const spaceId = row.key.slice(SPACE_READ_ONLY_PREFIX.length)
      if (row.value === '1') readOnly.add(spaceId)
    }
  }

  return { roles, readOnly }
}

/**
 * Reads only the sharing prefixes from `preferences`. Sync bookkeeping shares
 * that table, so a range query keeps marker writes from re-running this.
 */
export async function loadSharingPreferences(
  database: MinimindDB
): Promise<{ roles: Record<string, SharingRole>; readOnly: Set<string> }> {
  const [roles, readOnly] = await Promise.all([
    database.preferences.where('key').startsWith(SPACE_ROLE_PREFIX).toArray(),
    database.preferences.where('key').startsWith(SPACE_READ_ONLY_PREFIX).toArray()
  ])
  return parseSharingPreferences([...roles, ...readOnly])
}

/** Space ids carrying an explicit sharing role (owner or member). */
export async function loadSpaceRoleIds(
  database: MinimindDB
): Promise<Set<string>> {
  const rows = await database.preferences
    .where('key')
    .startsWith(SPACE_ROLE_PREFIX)
    .toArray()
  return new Set(
    rows.map((row) => row.key.slice(SPACE_ROLE_PREFIX.length))
  )
}

/**
 * Space ids with either a sharing role or a published share record. Used by
 * bootstrap to find local Spaces whose server copy is authoritative.
 */
export async function loadLocalSharedSpaceIds(
  database: MinimindDB
): Promise<Set<string>> {
  const [roleRows, shareRows] = await Promise.all([
    database.preferences.where('key').startsWith(SPACE_ROLE_PREFIX).toArray(),
    database.preferences.where('key').startsWith(SPACE_SHARE_PREFIX).toArray()
  ])
  return new Set([
    ...roleRows.map((row) => row.key.slice(SPACE_ROLE_PREFIX.length)),
    ...shareRows.map((row) => row.key.slice(SPACE_SHARE_PREFIX.length))
  ])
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

/** Reads every link token from the record, migrating the legacy single pair. */
function linkTokens(share: SpaceShareRecord): Map<string, string> {
  const tokens = new Map<string, string>()
  if (share.invitationTokens) {
    for (const [invitationId, token] of Object.entries(
      share.invitationTokens
    )) {
      if (
        typeof invitationId === 'string' &&
        invitationId.length > 0 &&
        typeof token === 'string' &&
        token.length > 0
      ) {
        tokens.set(invitationId, token)
      }
    }
  }
  if (
    share.invitationId &&
    share.invitationToken &&
    !tokens.has(share.invitationId)
  ) {
    tokens.set(share.invitationId, share.invitationToken)
  }
  return tokens
}

/** Writes the token map back, mirroring its first entry in the legacy fields. */
function recordWithTokens(
  share: SpaceShareRecord,
  tokens: Map<string, string>
): SpaceShareRecord {
  const entries = [...tokens.entries()]
  const [invitationId, invitationToken] = entries[0] ?? [null, null]
  return {
    ...share,
    invitationId,
    invitationToken,
    invitationTokens: Object.fromEntries(entries),
    updatedAt: Date.now()
  }
}

export async function clearSpaceShare(
  database: MinimindDB,
  spaceId: string
): Promise<void> {
  await database.preferences.delete(shareKey(spaceId))
}

export type LocalSpaceShareRewrap = {
  updated: Array<{ key: string; value: string }>
}

/**
 * Re-wraps every local Space DEK from the old passphrase wrapping key to the
 * new one. Unwrapping is validated for every record before anything is
 * written, so a broken record aborts the rotation instead of leaving a mix of
 * old and new wrappers behind.
 */
export async function prepareSpaceShareRewrap(
  database: MinimindDB,
  previousWrappingKey: CryptoKey,
  nextWrappingKey: CryptoKey
): Promise<LocalSpaceShareRewrap> {
  const rows = await database.preferences
    .where('key')
    .startsWith(SPACE_SHARE_PREFIX)
    .toArray()
  const updated: Array<{ key: string; value: string }> = []

  for (const row of rows) {
    let share: SpaceShareRecord
    try {
      share = JSON.parse(row.value) as SpaceShareRecord
    } catch {
      continue
    }
    const dek = await unwrapSpaceDek(share.wrappedDek, previousWrappingKey)
    updated.push({
      key: row.key,
      value: JSON.stringify({
        ...share,
        wrappedDek: await wrapSpaceDek(dek, nextWrappingKey),
        updatedAt: Date.now()
      })
    })
  }

  return { updated }
}

/** Writes the re-wrapped local Space shares prepared before the server commit. */
export async function applySpaceShareRewrap(
  database: MinimindDB,
  rewrapped: LocalSpaceShareRewrap
): Promise<void> {
  if (rewrapped.updated.length > 0) {
    await database.preferences.bulkPut(rewrapped.updated)
  }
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
  identity: SharingIdentity,
  ownMembership?: OwnMembership | null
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
    const alias = ownMembership
      ? ownMembership.alias
      : (await listSpaceMembers(ctx.client, ctx.space.id)).find(
          (member) => member.role === 'owner'
        )?.alias ?? generateSpaceAlias()
    const share = localRecord(
      ctx.space.id,
      ctx.space.id,
      alias,
      ownKey.dek_epoch,
      await wrapSpaceDek(dek, ctx.wrappingKey)
    )
    await saveSpaceShare(ctx.database, share)
    return share
  } catch {
    return null
  }
}

/** A Free-owned Space cannot publish/enable sharing client-side. */
async function assertOwnerCanShare(ctx: SpaceSharingContext): Promise<void> {
  if (ctx.hasSyncAccess !== false) return
  const role = await loadSpaceRole(ctx.database, ctx.space.id)
  // A member's own entitlement never gates the shared Space they joined.
  if (role !== 'member') throw new SharingError('subscription_required')
}

/**
 * Publishes the Space on first use; later calls reuse the local record.
 *
 * The caller's own memberships are read first: an owner whose local record is
 * gone (new device, cleared preferences) must recover it instead of publishing
 * a second Space. The local Space id is the remote id, so `create_space` would
 * collide anyway.
 *
 * Two callers: the synced migration publishes every personal Space with
 * `markShared: false` (no role marker, `sharing_enabled` stays false), and the
 * sharing dialog uses `markShared: true` so the Space becomes a shared one.
 */
export async function ensureSpacePublished(
  ctx: SpaceSharingContext,
  options: { markShared: boolean }
): Promise<{
  share: SpaceShareRecord
  identity: SharingIdentity
  ownMembership: OwnMembership | null
}> {
  if (options.markShared) await assertOwnerCanShare(ctx)
  const identity = await ensureSharingIdentity(
    ctx.client,
    ctx.userId,
    ctx.wrappingKey
  )
  const ownMembership =
    (await listOwnMemberships(ctx.client)).find(
      (membership) => membership.spaceId === ctx.space.id
    ) ?? null

  if (ownMembership) {
    if (options.markShared) {
      await saveSpaceRole(ctx.database, ctx.space.id, ownMembership.role)
      if (ownMembership.role === 'owner') {
        await enableSpaceSharing(ctx.client, ctx.space.id)
      }
    }
    const existing = await loadSpaceShare(ctx.database, ctx.space.id)
    if (existing) return { share: existing, identity, ownMembership }

    const recovered = await recoverSpaceShare(ctx, identity, ownMembership)
    if (recovered) return { share: recovered, identity, ownMembership }
    throw new SharingError('space_not_published')
  }

  const existing = await loadSpaceShare(ctx.database, ctx.space.id)
  if (existing) return { share: existing, identity, ownMembership }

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
    if (recovered) {
      if (options.markShared) {
        await saveSpaceRole(ctx.database, ctx.space.id, 'owner')
        await enableSpaceSharing(ctx.client, ctx.space.id)
      }
      return { share: recovered, identity, ownMembership: null }
    }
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
  if (options.markShared) {
    await saveSpaceRole(ctx.database, ctx.space.id, 'owner')
    await enableSpaceSharing(ctx.client, ctx.space.id)
  }
  return { share, identity, ownMembership: null }
}

/** Publishes the Space for sharing: role marker plus `sharing_enabled`. */
export async function ensureSpaceShared(ctx: SpaceSharingContext): Promise<{
  share: SpaceShareRecord
  identity: SharingIdentity
  ownMembership: OwnMembership | null
}> {
  return ensureSpacePublished(ctx, { markShared: true })
}

function memberView(
  row: {
    membership_id: string
    alias: string
    role: 'owner' | 'member'
    joined_at: string
    fingerprint_hash?: string
  },
  ownMembershipId: string | null
): SharingMemberView {
  return {
    membershipId: row.membership_id,
    alias: row.alias,
    role: row.role,
    joinedAt: row.joined_at,
    fingerprint: row.fingerprint_hash
      ? fingerprintWords(row.fingerprint_hash).join(' ')
      : '',
    isYou: ownMembershipId !== null && row.membership_id === ownMembershipId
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
  const { share, ownMembership } = await ensureSpaceShared(ctx)
  const ownMembershipId = ownMembership?.membershipId ?? null
  let isOwner = true
  let members: SharingMemberView[]

  try {
    const rows = await listSpaceMembersWithKeys(ctx.client, share.remoteId)
    members = rows.map((row) => memberView(row, ownMembershipId))
  } catch (error) {
    if (!(error instanceof SharingError) || error.code !== 'not_owner') {
      throw error
    }
    isOwner = false
    const rows = await listSpaceMembers(ctx.client, share.remoteId)
    members = rows.map((row) => memberView(row, ownMembershipId))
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

  const tokens = linkTokens(share)
  const activeLinks = invitations
    .filter((row) => row.status === 'active')
    .map((row) => {
      const token = tokens.get(row.id)
      const url =
        token && ctx.baseUrl
          ? buildJoinLink({ invitationId: row.id, token }, ctx.baseUrl)
          : ''
      return linkView(row, url)
    })
  const activeLink = activeLinks[0] ?? null

  const pastLinks = invitations
    .filter((row) => row.status !== 'active')
    .map((row) => linkView(row, ''))

  return {
    share,
    isOwner,
    members,
    requests,
    activeLink,
    activeLinks,
    pastLinks
  }
}

async function createLinkRecord(
  ctx: SpaceSharingContext,
  share: SpaceShareRecord,
  tokens: Map<string, string>
): Promise<SpaceShareRecord> {
  await assertOwnerCanShare(ctx)
  const dek = await unwrapSpaceDek(share.wrappedDek, ctx.wrappingKey)
  const epoch = await getSpaceEpoch(ctx.client, share.remoteId)
  const invitation = await createInvitation(ctx.client, {
    spaceId: share.remoteId,
    dek,
    dekEpoch: epoch
  })
  tokens.set(invitation.invitationId, invitation.token)

  const updated = recordWithTokens(
    { ...share, dekEpoch: epoch },
    tokens
  )
  await saveSpaceShare(ctx.database, updated)
  return updated
}

/** Creates an additional link without touching the links already active. */
export async function createShareLink(
  ctx: SpaceSharingContext,
  share: SpaceShareRecord
): Promise<SpaceShareRecord> {
  return createLinkRecord(ctx, share, linkTokens(share))
}

/**
 * Revokes a link, creates a new one and stores its token. With an invitation
 * id only that link is replaced; without one every active link is rotated,
 * which keeps the old single-link behaviour.
 */
export async function rotateShareLink(
  ctx: SpaceSharingContext,
  share: SpaceShareRecord,
  invitationId?: string
): Promise<SpaceShareRecord> {
  const tokens = linkTokens(share)
  if (invitationId) {
    await revokeInvitation(ctx.client, invitationId)
    tokens.delete(invitationId)
  } else {
    const invitations = await listInvitations(ctx.client, share.remoteId)
    for (const invitation of invitations) {
      if (invitation.status === 'active') {
        await revokeInvitation(ctx.client, invitation.id)
      }
    }
    tokens.clear()
  }
  return createLinkRecord(ctx, share, tokens)
}

export async function revokeShareLink(
  ctx: SpaceSharingContext,
  share: SpaceShareRecord,
  invitationId?: string
): Promise<SpaceShareRecord> {
  const tokens = linkTokens(share)
  const targetId =
    invitationId ?? share.invitationId ?? tokens.keys().next().value ?? null
  if (targetId) {
    await revokeInvitation(ctx.client, targetId)
    tokens.delete(targetId)
  }
  const updated = recordWithTokens(share, tokens)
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
  await assertOwnerCanShare(ctx)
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
    recipients,
    metadata: { name: ctx.space.name, color: ctx.space.color }
  })
  // The server revokes every active invitation when a member is removed.
  const updated = recordWithTokens(
    {
      ...share,
      dekEpoch: epoch,
      wrappedDek: await wrapSpaceDek(dek, ctx.wrappingKey)
    },
    new Map()
  )
  await saveSpaceShare(ctx.database, updated)
  return updated
}

export async function rotateShareKey(
  ctx: SpaceSharingContext,
  share: SpaceShareRecord
): Promise<SpaceShareRecord> {
  await assertOwnerCanShare(ctx)
  const members = await listSpaceMembersWithKeys(ctx.client, share.remoteId)
  const recipients = members.map((member) => ({
    membershipId: member.membership_id,
    publicKey: member.public_key
  }))

  const { dek, epoch } = await rotateSpaceKeyWithNewDek(ctx.client, {
    spaceId: share.remoteId,
    expectedEpoch: share.dekEpoch,
    recipients,
    metadata: { name: ctx.space.name, color: ctx.space.color }
  })
  // The server revokes every active invitation when the key is rotated.
  const updated = recordWithTokens(
    {
      ...share,
      dekEpoch: epoch,
      wrappedDek: await wrapSpaceDek(dek, ctx.wrappingKey)
    },
    new Map()
  )
  await saveSpaceShare(ctx.database, updated)
  return updated
}

export async function updateShareAlias(
  client: SharingSupabaseClient,
  membershipId: string,
  alias: string
): Promise<void> {
  await updateAlias(client, { membershipId, alias })
}
