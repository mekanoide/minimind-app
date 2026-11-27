import type { MinimindDB } from '../../types/database'
import type { SharingRole } from '../../types/sharing'
import type { Space } from '../../types/v6'
import type { MembershipKey, SharingSupabaseClient } from './sharing'
import {
  SharingError,
  getSpaceMetadataRecord,
  leaveSpace,
  listMembershipKeys,
  listOwnMemberships,
  unlockSharingIdentity
} from './sharing'
import {
  openSpaceMetadata,
  unwrapDekForRecipient,
  wrapSpaceDek
} from '../utils/sharing-crypto'
import {
  SPACE_ROLE_PREFIX,
  SPACE_SHARE_PREFIX,
  clearSpaceReadOnly,
  clearSpaceRole,
  clearSpaceShare,
  loadSpaceShare,
  loadSpaceSyncMarker,
  markSpaceReadOnly,
  saveSpaceRole,
  saveSpaceShare,
  saveSpaceSyncMarker
} from './space-sharing'

/**
 * Materialises shared Spaces locally (ticket 10).
 *
 * The server stores the Space name/colour sealed with the Space DEK, and the
 * DEK wrapped to each member's public key. Joining, or starting the app on a
 * new device, therefore has to rebuild the local `Space` row + the local share
 * record from those two pieces. This service is the only place that writes a
 * local Space from server metadata; owners keep their local name/colour.
 */

export type SharedSpacesContext = {
  client: SharingSupabaseClient
  database: MinimindDB
  userId: string
  wrappingKey: CryptoKey
}

export type MaterializedSharedSpace = {
  spaceId: string
  name: string
  color: string
  role: SharingRole
  membershipId: string
  dekEpoch: number
}

export type BootstrapResult = {
  materialized: number
  updated: number
  skipped: boolean
}

const IDENTITY_MISSING = new Set([
  'identity_not_found',
  'identity_incomplete',
  'identity_unwrap_failed'
])

/** Next free position: after every non-deleted Space. */
function nextPosition(spaces: Space[]): number {
  const used = spaces
    .filter((space) => space.deletedAt === null)
    .map((space) => space.position)
  return used.length === 0 ? 0 : Math.max(...used) + 1
}

/** Highest-epoch key per Space; the epoch match is checked per Space below. */
function groupKeys(keys: MembershipKey[]): Map<string, MembershipKey[]> {
  const bySpace = new Map<string, MembershipKey[]>()
  for (const key of keys) {
    const list = bySpace.get(key.space_id) ?? []
    list.push(key)
    bySpace.set(key.space_id, list)
  }
  for (const list of bySpace.values()) {
    list.sort((a, b) => b.dek_epoch - a.dek_epoch)
  }
  return bySpace
}

/**
 * Picks the key that unseals the current metadata: the epoch must match,
 * otherwise the wraps are stale and the highest epoch is the best attempt.
 */
function pickKey(
  keys: MembershipKey[] | undefined,
  epoch: number
): MembershipKey | null {
  if (!keys || keys.length === 0) return null
  return keys.find((key) => key.dek_epoch === epoch) ?? keys[0] ?? null
}

/**
 * Writes the local Space row, the local share record and the role marker.
 * Returns whether the Space row is new, so the caller can report counts.
 */
async function writeLocalSpace(
  ctx: SharedSpacesContext,
  input: {
    spaceId: string
    name: string
    color: string
    role: SharingRole
    alias: string
    dek: CryptoKey
    epoch: number
    /** False for a personal Space published for the migration. */
    shared: boolean
    /** An explicit re-join undoes a local delete; ordinary boots never do. */
    revive?: boolean
    /** The owner's tombstone as the server has it. */
    remoteDeletedAt: number | null
  }
): Promise<{ space: Space; created: boolean }> {
  const [existing, existingShare, spaces, marker] = await Promise.all([
    ctx.database.spaces.get(input.spaceId),
    loadSpaceShare(ctx.database, input.spaceId),
    ctx.database.spaces.toArray(),
    loadSpaceSyncMarker(ctx.database, input.spaceId)
  ])

  // The owner's local Space is the source of truth for its own name/colour.
  const ownerLocal = input.role === 'owner' ? existing : undefined
  // A delete is local first: the tombstone wins until this device has published
  // it. Once published, the server decides, so an undo on another device can
  // revive the Space here too. An explicit re-join always clears the tombstone.
  const localDeletedAt = existing?.deletedAt ?? null
  const pushedDeletedAt = marker?.pushedDeletedAt ?? null
  // Delete and undo are both local changes until the server has seen them.
  const pendingLocalChange = localDeletedAt !== pushedDeletedAt

  const deletedAt = input.revive
    ? null
    : pendingLocalChange
      ? localDeletedAt
      : input.remoteDeletedAt
  const now = Date.now()

  const space: Space = {
    id: input.spaceId,
    name: ownerLocal?.name ?? input.name,
    color: ownerLocal?.color ?? input.color,
    isDefault: existing?.isDefault ?? false,
    position: existing?.position ?? nextPosition(spaces),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    deletedAt,
    syncedAt: null
  }
  await ctx.database.spaces.put(space)

  // Only record a sync state that came from (or was confirmed by) the server.
  // A pending local change must stay unmarked so the next pass keeps it.
  if (!pendingLocalChange || input.revive) {
    await saveSpaceSyncMarker(ctx.database, input.spaceId, {
      pushedDeletedAt: deletedAt
    })
  }

  await saveSpaceShare(ctx.database, {
    spaceId: input.spaceId,
    remoteId: input.spaceId,
    alias: input.alias,
    dekEpoch: input.epoch,
    wrappedDek: await wrapSpaceDek(input.dek, ctx.wrappingKey),
    // Only the owner keeps the share link: a member never mints one.
    invitationId: input.role === 'owner' ? (existingShare?.invitationId ?? null) : null,
    invitationToken:
      input.role === 'owner' ? (existingShare?.invitationToken ?? null) : null,
    createdAt: existingShare?.createdAt ?? now,
    updatedAt: now
  })

  if (input.shared) {
    await saveSpaceRole(ctx.database, input.spaceId, input.role)
  } else {
    // A personal Space published for the migration has no sharing marker: the
    // navigation must not label it as shared or block moving content into it.
    await clearSpaceRole(ctx.database, input.spaceId)
  }
  await clearSpaceReadOnly(ctx.database, input.spaceId)

  return { space, created: existing === undefined }
}

/**
 * Applies the owner's tombstone to an existing local Space. A delete this
 * device has not published yet wins; otherwise the server decides, so an undo
 * on another device revives the Space here. Returns whether the row changed.
 */
export async function applySpaceTombstone(
  database: MinimindDB,
  spaceId: string,
  remoteDeletedAt: number | null
): Promise<boolean> {
  const [local, marker] = await Promise.all([
    database.spaces.get(spaceId),
    loadSpaceSyncMarker(database, spaceId)
  ])
  if (!local) return false

  const localDeletedAt = local.deletedAt
  const pushedDeletedAt = marker?.pushedDeletedAt ?? null
  // Covers a pending delete and a pending undo: both wait for their push.
  const pendingLocalChange = localDeletedAt !== pushedDeletedAt
  const deletedAt = pendingLocalChange ? localDeletedAt : remoteDeletedAt

  if (deletedAt !== localDeletedAt) {
    await database.spaces.update(spaceId, {
      deletedAt,
      updatedAt: Date.now()
    })
  }
  if (!pendingLocalChange && pushedDeletedAt !== deletedAt) {
    await saveSpaceSyncMarker(database, spaceId, {
      pushedDeletedAt: deletedAt
    })
  }
  return deletedAt !== localDeletedAt
}

/** Every Space id the device has a sharing marker for. */
async function localSharedSpaceIds(database: MinimindDB): Promise<Set<string>> {
  const rows = await database.preferences.toArray()
  const ids = new Set<string>()
  for (const row of rows) {
    if (row.key.startsWith(SPACE_ROLE_PREFIX)) {
      ids.add(row.key.slice(SPACE_ROLE_PREFIX.length))
    } else if (row.key.startsWith(SPACE_SHARE_PREFIX)) {
      ids.add(row.key.slice(SPACE_SHARE_PREFIX.length))
    }
  }
  return ids
}

/**
 * Rebuilds every shared Space the account can still read. Runs on startup and
 * after unlock; a locked device (no wrapping key) skips before calling this.
 *
 * Never creates an identity: a fresh keypair could not unwrap the existing
 * `membership_keys`, so an account without one simply has nothing shared.
 */
export async function bootstrapSharedSpaces(
  ctx: SharedSpacesContext
): Promise<BootstrapResult> {
  let privateKey: CryptoKey
  try {
    privateKey = (
      await unlockSharingIdentity(ctx.client, ctx.userId, ctx.wrappingKey)
    ).privateKey
  } catch (cause) {
    if (cause instanceof SharingError && IDENTITY_MISSING.has(cause.code)) {
      return { materialized: 0, updated: 0, skipped: true }
    }
    throw cause
  }

  const [memberships, keys] = await Promise.all([
    listOwnMemberships(ctx.client),
    listMembershipKeys(ctx.client)
  ])
  const keysBySpace = groupKeys(keys)

  let materialized = 0
  let updated = 0

  for (const membership of memberships) {
    try {
      const record = await getSpaceMetadataRecord(
        ctx.client,
        membership.spaceId
      )

      // A new device must not materialise a Space another device deleted.
      const local = await ctx.database.spaces.get(membership.spaceId)
      if (local === undefined && record.deletedAt !== null) continue

      const ownKey = pickKey(keysBySpace.get(membership.spaceId), record.dekEpoch)
      if (!ownKey) throw new SharingError('membership_key_not_found')

      const dek = await unwrapDekForRecipient(ownKey.wrapped_dek, privateKey)
      const metadata = await openSpaceMetadata(
        dek,
        record.encryptedMetadata,
        record.dekEpoch
      )

      const { created } = await writeLocalSpace(ctx, {
        spaceId: membership.spaceId,
        name: metadata.name,
        color: metadata.color,
        role: membership.role,
        alias: membership.alias,
        dek,
        epoch: record.dekEpoch,
        shared: record.sharingEnabled,
        remoteDeletedAt: record.deletedAt
      })
      if (created) materialized++
      else updated++
    } catch (cause) {
      // One unreadable Space must not block the rest of the account.
      console.warn('[sharing] Could not materialise Space', membership.spaceId, cause)
    }
  }

  // Access lost while the app was closed: keep the content, stop writing.
  const memberSpaceIds = new Set(memberships.map((row) => row.spaceId))
  for (const spaceId of await localSharedSpaceIds(ctx.database)) {
    if (memberSpaceIds.has(spaceId)) continue
    await markSpaceReadOnly(ctx.database, spaceId)
    await clearSpaceShare(ctx.database, spaceId)
  }

  return { materialized, updated, skipped: false }
}

/**
 * Adopts the Space the invitee just joined: the DEK was opened from the
 * invitation envelope, `complete_join` already rejected a stale invitation, so
 * the epoch on the server row is the one the DEK belongs to.
 */
export async function adoptJoinedSpace(
  ctx: SharedSpacesContext,
  input: {
    spaceId: string
    membershipId: string
    alias: string
    dek: CryptoKey
    epoch: number
  }
): Promise<MaterializedSharedSpace> {
  const record = await getSpaceMetadataRecord(ctx.client, input.spaceId)
  const metadata = await openSpaceMetadata(
    input.dek,
    record.encryptedMetadata,
    record.dekEpoch
  )

  const { space } = await writeLocalSpace(ctx, {
    spaceId: input.spaceId,
    name: metadata.name,
    color: metadata.color,
    role: 'member',
    alias: input.alias,
    dek: input.dek,
    epoch: record.dekEpoch,
    shared: true,
    // Joining again is the user's explicit decision to bring the Space back.
    revive: true,
    remoteDeletedAt: record.deletedAt
  })

  return {
    spaceId: space.id,
    name: space.name,
    color: space.color,
    role: 'member',
    membershipId: input.membershipId,
    dekEpoch: record.dekEpoch
  }
}

/**
 * Leaves the Space on the server and freezes the local copy. The local Space,
 * its v5 content and its v6 Documents are kept until the user deletes them.
 */
export async function leaveSharedSpace(
  ctx: SharedSpacesContext,
  input: { spaceId: string; membershipId: string }
): Promise<void> {
  await leaveSpace(ctx.client, input.membershipId)
  await markSpaceReadOnly(ctx.database, input.spaceId)
  await clearSpaceShare(ctx.database, input.spaceId)
}
