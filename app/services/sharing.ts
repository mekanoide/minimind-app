import {
  exportPublicKey,
  generateInvitationToken,
  generateX25519Keypair,
  generateSpaceDek,
  openEnvelope,
  sealEnvelope,
  sealSpaceMetadata,
  unwrapDekForRecipient,
  unwrapPrivateKeyWithWrappingKey,
  wrapDekForRecipient,
  wrapPrivateKeyWithWrappingKey
} from '../utils/sharing-crypto'

/**
 * Framework-agnostic client for the Spaces sharing RPCs (ADR-0011, ADR-0012).
 *
 * The Supabase client is injected so the service can be unit-tested against a
 * fake. Key material is passed in: the account layer owns the passphrase and
 * the device cache; this service only wraps and unwraps.
 */

export type SharingErrorResult = { message?: string } | null

export type SharingResult<T = unknown> = {
  data: T
  error: SharingErrorResult
}

export type SharingQueryBuilder = {
  select: (columns?: string) => SharingQueryBuilder
  eq: (column: string, value: unknown) => SharingQueryBuilder
  gt: (column: string, value: unknown) => SharingQueryBuilder
  in: (column: string, values: readonly unknown[]) => SharingQueryBuilder
  order: (
    column: string,
    options?: { ascending?: boolean }
  ) => SharingQueryBuilder
  range: (from: number, to: number) => SharingQueryBuilder
  upsert: (
    rows: unknown | unknown[],
    options?: { onConflict?: string }
  ) => SharingQueryBuilder
  maybeSingle: () => Promise<SharingResult<unknown | null>>
  then: (
    resolve: (value: SharingResult<unknown[]>) => void,
    reject?: (reason: unknown) => void
  ) => Promise<unknown>
}

/** Rows per paginated PostgREST read; keeps large Spaces below the row cap. */
export const SUPABASE_PAGE_SIZE = 500

/**
 * Reads every page of a query, using deterministic ordering supplied by the
 * builder. Callers pass a factory so each page gets a fresh builder.
 */
export async function fetchAllRows<T>(
  build: () => SharingQueryBuilder,
  errorCode: string
): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += SUPABASE_PAGE_SIZE) {
    const result = await build().range(from, from + SUPABASE_PAGE_SIZE - 1)
    if (result.error) throw new Error(errorCode)
    const page = (result.data ?? []) as T[]
    rows.push(...page)
    if (page.length < SUPABASE_PAGE_SIZE) return rows
  }
}

export type SharingSupabaseClient = {
  rpc: (fn: string, args?: Record<string, unknown>) => Promise<SharingResult<unknown>>
  from: (table: string) => SharingQueryBuilder
}

export class SharingError extends Error {
  code: string

  constructor(code: string) {
    super(code)
    this.name = 'SharingError'
    this.code = code
  }
}

/**
 * PostgREST answers PGRST202 / "Could not find the function … in the schema
 * cache" when the deployed signature differs from the one the client sends:
 * the database is older than this build. It is an operator problem, not a
 * retryable failure, so the UI says so instead of "try again".
 */
export function isMissingRpcError(cause: unknown): boolean {
  const message =
    cause instanceof Error ? cause.message : String(cause ?? '')
  return /PGRST202|Could not find the function|schema cache/i.test(message)
}

function unwrap<T>(result: SharingResult<T>): T {
  if (result.error) {
    throw new SharingError(result.error.message ?? 'sharing_failed')
  }
  return result.data
}

export type SharingIdentity = {
  publicKey: string
  privateKey: CryptoKey
}

export type StoredSharingIdentity = {
  publicKey: string | null
  wrappedPrivateKey: string | null
}

export type SpaceMember = {
  membership_id: string
  space_id: string
  alias: string
  role: 'owner' | 'member'
  joined_at: string
}

export type SpaceMemberWithKeys = {
  membership_id: string
  alias: string
  role: 'owner' | 'member'
  public_key: string
  fingerprint_hash: string
  joined_at: string
}

export type DekRecipient = {
  membershipId: string
  publicKey: string
}

export type MembershipKey = {
  space_id: string
  user_id: string
  dek_epoch: number
  wrapped_dek: string
  algorithm: string
}

/** The caller's own membership row, needed to mark "you" and to leave. */
export type OwnMembership = {
  membershipId: string
  spaceId: string
  role: 'owner' | 'member'
  alias: string
}

/** The Space row needed to decrypt the name/colour locally. */
export type SpaceMetadataRecord = {
  id: string
  encryptedMetadata: string
  dekEpoch: number
  /** Server timestamp used to resolve local/remote metadata edits. */
  updatedAt: number | null
  /** False for a Space published for v6 migration but not shared with anyone. */
  sharingEnabled: boolean
  /** The owner's tombstone, shared so every device hides the Space. */
  deletedAt: number | null
}

export type JoinRequestRow = {
  id: string
  invitation_id: string
  space_id: string
  alias: string
  fingerprint_hash: string
  status: string
  created_at: string
}

export type InvitationRow = {
  id: string
  space_id: string
  status: string
  max_uses: number
  uses: number
  expires_at: string
  created_at: string
  revoked_at: string | null
}

export type Invitation = {
  invitationId: string
  token: string
}

/** Fixed share-link defaults (ticket 04, amended by ticket 10). */
export const SHARE_LINK_MAX_USES = 5
export const SHARE_LINK_TTL_DAYS = 7

export function defaultInvitationExpiry(now = Date.now()): string {
  return new Date(now + SHARE_LINK_TTL_DAYS * 86_400_000).toISOString()
}

export type JoinEnvelope = {
  envelope: string
  dekEpoch: number
}

export type CreateSpaceInput = {
  /** Client-generated id: it is the Space's identity across devices. */
  spaceId: string
  encryptedMetadata: string
  alias: string
  publicKey: string
  wrappedDek: string
}

export type CreateInvitationInput = {
  spaceId: string
  dek: CryptoKey
  dekEpoch: number
  maxUses?: number
  expiresAt?: string
}

export type SpaceMetadata = {
  name: string
  color: string
}

export type RemoveMemberInput = {
  membershipId: string
  expectedEpoch: number
  newDek: CryptoKey
  recipients: DekRecipient[]
  /** Resealed under the new DEK and epoch: the rotation invalidates the old seal. */
  metadata: SpaceMetadata
}

export type RotateSpaceKeyInput = {
  spaceId: string
  expectedEpoch: number
  newDek: CryptoKey
  recipients: DekRecipient[]
  /** Resealed under the new DEK and epoch: the rotation invalidates the old seal. */
  metadata: SpaceMetadata
}

export type DocumentUpdate = {
  client_id: string
  client_seq: number
  dek_epoch: number
  encrypted_update: string
}

// ---------------------------------------------------------------------------
// Identity
// ---------------------------------------------------------------------------

/** Loads the stored public key and wrapped private key, or nulls. */
export async function loadSharingIdentity(
  client: SharingSupabaseClient,
  userId: string
): Promise<StoredSharingIdentity> {
  const profile = unwrap(
    await client
      .from('profiles')
      .select('public_key')
      .eq('user_id', userId)
      .maybeSingle()
  ) as { public_key?: string } | null
  const identity = unwrap(
    await client
      .from('user_identity_keys')
      .select('wrapped_private_key')
      .eq('user_id', userId)
      .maybeSingle()
  ) as { wrapped_private_key?: string } | null

  return {
    publicKey: profile?.public_key ?? null,
    wrappedPrivateKey: identity?.wrapped_private_key ?? null
  }
}

/** Upserts the public key and the wrapped private key for an account. */
/** Publishes both identity halves through the atomic RPC. */
export async function saveSharingIdentity(
  client: SharingSupabaseClient,
  publicKey: string,
  wrappedPrivateKey: string
): Promise<void> {
  unwrap(
    await client.rpc('upsert_sharing_identity', {
      p_public_key: publicKey,
      p_wrapped_private_key: wrappedPrivateKey
    })
  )
}

/** Creates the X25519 identity and stores it wrapped with the passphrase key. */
export async function createSharingIdentity(
  client: SharingSupabaseClient,
  wrappingKey: CryptoKey
): Promise<SharingIdentity> {
  let publicKey: string
  let wrappedPrivateKey: string
  try {
    const pair = await generateX25519Keypair()
    publicKey = await exportPublicKey(pair.publicKey)
    wrappedPrivateKey = await wrapPrivateKeyWithWrappingKey(
      pair.privateKey,
      wrappingKey
    )
  } catch {
    throw new SharingError('identity_wrap_failed')
  }

  await saveSharingIdentity(client, publicKey, wrappedPrivateKey)
  const privateKey = await unwrapPrivateKeyWithWrappingKey(
    wrappedPrivateKey,
    wrappingKey
  )
  return { publicKey, privateKey }
}

async function unlockStoredIdentity(
  stored: StoredSharingIdentity,
  wrappingKey: CryptoKey
): Promise<SharingIdentity> {
  if (!stored.publicKey && !stored.wrappedPrivateKey) {
    throw new SharingError('identity_not_found')
  }
  if (!stored.publicKey || !stored.wrappedPrivateKey) {
    throw new SharingError('identity_incomplete')
  }
  try {
    const privateKey = await unwrapPrivateKeyWithWrappingKey(
      stored.wrappedPrivateKey,
      wrappingKey
    )
    return { publicKey: stored.publicKey, privateKey }
  } catch {
    throw new SharingError('identity_unwrap_failed')
  }
}

/** Unlocks the stored identity with the passphrase-derived wrapping key. */
export async function unlockSharingIdentity(
  client: SharingSupabaseClient,
  userId: string,
  wrappingKey: CryptoKey
): Promise<SharingIdentity> {
  return unlockStoredIdentity(
    await loadSharingIdentity(client, userId),
    wrappingKey
  )
}

/** Loads the identity, creating it on first use; never silently regenerates. */
export async function ensureSharingIdentity(
  client: SharingSupabaseClient,
  userId: string,
  wrappingKey: CryptoKey
): Promise<SharingIdentity> {
  const stored = await loadSharingIdentity(client, userId)
  if (!stored.publicKey && !stored.wrappedPrivateKey) {
    return createSharingIdentity(client, wrappingKey)
  }
  return unlockStoredIdentity(stored, wrappingKey)
}

// ---------------------------------------------------------------------------
// Spaces and membership
// ---------------------------------------------------------------------------

export async function createSpace(
  client: SharingSupabaseClient,
  input: CreateSpaceInput
): Promise<string> {
  const data = unwrap(
    await client.rpc('create_space', {
      p_space_id: input.spaceId,
      p_encrypted_metadata: input.encryptedMetadata,
      p_alias: input.alias,
      p_public_key: input.publicKey,
      p_wrapped_dek: input.wrappedDek
    })
  )
  return data as string
}

/**
 * Creates a Space and its epoch-1 DEK in one step. The caller keeps the DEK
 * (it is the one wrapped to the owner's public key on the server).
 */
export async function createSpaceWithDek(
  client: SharingSupabaseClient,
  input: Omit<CreateSpaceInput, 'wrappedDek'>
): Promise<{ spaceId: string; dek: CryptoKey; epoch: number }> {
  const dek = await generateSpaceDek()
  let wrappedDek: string
  try {
    wrappedDek = await wrapDekForRecipient(dek, input.publicKey)
  } catch {
    throw new SharingError('dek_wrap_failed')
  }
  const spaceId = await createSpace(client, { ...input, wrappedDek })
  return { spaceId, dek, epoch: 1 }
}

/** Shares the owner's tombstone (or clears it on undo) with the account. */
export async function setSpaceDeleted(
  client: SharingSupabaseClient,
  spaceId: string,
  deletedAt: number | null
): Promise<void> {
  unwrap(
    await client.rpc('set_space_deleted', {
      p_space_id: spaceId,
      p_deleted_at: deletedAt === null ? null : new Date(deletedAt).toISOString()
    })
  )
}

/** Hard-deletes the owner's Spaces whose tombstone outlived the retention. */
export async function purgeDeletedSpaces(
  client: SharingSupabaseClient
): Promise<number> {
  const data = unwrap(await client.rpc('purge_deleted_spaces'))
  return typeof data === 'number' ? data : 0
}

/**
 * Member-visible check: is the caller still a member and does the Space owner
 * still have sync access? Used to turn a lapsed owner's shared Space into a
 * deterministic read-only copy. A backend without the migration returns null;
 * treat that as no signal yet (the RLS policies still enforce access).
 */
export async function getSpaceSyncAccess(
  client: SharingSupabaseClient,
  spaceId: string
): Promise<boolean> {
  const result = await client.rpc('space_sync_access', {
    p_space_id: spaceId
  })
  if (result.error) {
    if (isMissingRpcError(new Error(result.error.message ?? ''))) return true
    throw new SharingError(result.error.message ?? 'sync_access_failed')
  }
  return result.data !== false
}

export async function updateAlias(
  client: SharingSupabaseClient,
  input: { membershipId: string; alias: string }
): Promise<void> {
  unwrap(
    await client.rpc('update_alias', {
      p_membership_id: input.membershipId,
      p_alias: input.alias
    })
  )
}

export async function listSpaceMembers(
  client: SharingSupabaseClient,
  spaceId: string
): Promise<SpaceMember[]> {
  const data = unwrap(
    await client
      .from('space_members')
      .select('membership_id, space_id, alias, role, joined_at')
      .eq('space_id', spaceId)
  )
  return data as SpaceMember[]
}

export async function listSpaceMembersWithKeys(
  client: SharingSupabaseClient,
  spaceId: string
): Promise<SpaceMemberWithKeys[]> {
  const data = unwrap(
    await client.rpc('list_space_members_with_keys', { p_space_id: spaceId })
  )
  return data as SpaceMemberWithKeys[]
}

/** Reads the Space's current DEK epoch (RLS member-only). */
export async function getSpaceEpoch(
  client: SharingSupabaseClient,
  spaceId: string
): Promise<number> {
  const data = unwrap(
    await client
      .from('spaces')
      .select('dek_epoch')
      .eq('id', spaceId)
      .maybeSingle()
  ) as { dek_epoch: number } | null
  if (!data) throw new SharingError('space_not_found')
  return data.dek_epoch
}

/** Reads the caller's wrapped DEKs (RLS: own rows only). */
export async function listMembershipKeys(
  client: SharingSupabaseClient
): Promise<MembershipKey[]> {
  const data = unwrap(
    await client
      .from('membership_keys')
      .select('space_id, user_id, dek_epoch, wrapped_dek, algorithm')
  )
  return data as MembershipKey[]
}

/**
 * The caller's memberships across Spaces. `memberships_select_own` already
 * restricts the rows to `auth.uid()`, so no user filter is needed.
 */
export async function listOwnMemberships(
  client: SharingSupabaseClient
): Promise<OwnMembership[]> {
  const data = unwrap(
    await client
      .from('memberships')
      .select('id, space_id, role, alias')
  ) as Array<{
    id: string
    space_id: string
    role: 'owner' | 'member'
    alias: string
  }>
  return data.map((row) => ({
    membershipId: row.id,
    spaceId: row.space_id,
    role: row.role,
    alias: row.alias
  }))
}

/** Reads the sealed Space metadata and the epoch that authenticates it. */
export async function getSpaceMetadataRecord(
  client: SharingSupabaseClient,
  spaceId: string
): Promise<SpaceMetadataRecord> {
  /* `*` rather than an explicit list: naming `sharing_enabled` here fails the
     whole request on a backend that has not run the 2026-11-25 migration,
     which would leave a new device unable to materialise any Space. */
  const data = unwrap(
    await client
      .from('spaces')
      .select('*')
      .eq('id', spaceId)
      .maybeSingle()
  ) as {
    id: string
    encrypted_metadata: string
    dek_epoch: number
    updated_at?: string | null
    sharing_enabled?: boolean
    deleted_at?: string | null
  } | null
  if (!data) throw new SharingError('space_not_found')
  return {
    id: data.id,
    encryptedMetadata: data.encrypted_metadata,
    dekEpoch: data.dek_epoch,
    updatedAt: data.updated_at ? Date.parse(data.updated_at) || null : null,
    // The column ships with the 2026-11-25 migration; `!== false` keeps older
    // fixtures and any transient null reading as shared, which is what every
    // pre-migration Space is.
    sharingEnabled: data.sharing_enabled !== false,
    // The column ships with the 2026-11-27 migration. A backend without it has
    // no tombstones, so every Space reads as alive.
    deletedAt: data.deleted_at ? Date.parse(data.deleted_at) || null : null
  }
}

/**
 * Marks a Space as shared with other people. Publication for v6 migration
 * leaves it false; opening the sharing dialog or creating a link calls this.
 */
export async function enableSpaceSharing(
  client: SharingSupabaseClient,
  spaceId: string
): Promise<void> {
  unwrap(
    await client.rpc('enable_space_sharing', { p_space_id: spaceId })
  )
}

/** Loads the per-Space keyring: epoch -> DEK, for old and current writes. */
export async function loadSpaceKeyring(
  client: SharingSupabaseClient,
  spaceId: string,
  privateKey: CryptoKey
): Promise<Map<number, CryptoKey>> {
  const rows = (await listMembershipKeys(client)).filter(
    (row) => row.space_id === spaceId
  )
  const keyring = new Map<number, CryptoKey>()
  for (const row of rows) {
    keyring.set(
      row.dek_epoch,
      await unwrapDekForRecipient(row.wrapped_dek, privateKey)
    )
  }
  return keyring
}

export async function listPendingJoinRequests(
  client: SharingSupabaseClient,
  spaceId: string
): Promise<JoinRequestRow[]> {
  const data = unwrap(
    await client
      .from('join_requests')
      .select(
        'id, invitation_id, space_id, alias, fingerprint_hash, status, created_at'
      )
      .eq('space_id', spaceId)
      .eq('status', 'pending')
  )
  return data as JoinRequestRow[]
}

export async function listApprovedJoinRequests(
  client: SharingSupabaseClient,
  spaceId: string
): Promise<JoinRequestRow[]> {
  const data = unwrap(
    await client
      .from('join_requests')
      .select(
        'id, invitation_id, space_id, alias, fingerprint_hash, status, created_at'
      )
      .eq('space_id', spaceId)
      .eq('status', 'approved')
  )
  return data as JoinRequestRow[]
}

export async function getJoinRequest(
  client: SharingSupabaseClient,
  requestId: string
): Promise<JoinRequestRow | null> {
  const data = unwrap(
    await client
      .from('join_requests')
      .select(
        'id, invitation_id, space_id, alias, fingerprint_hash, status, created_at'
      )
      .eq('id', requestId)
      .maybeSingle()
  )
  return data as JoinRequestRow | null
}

/**
 * The caller's own live request for an invitation, if one exists.
 *
 * `request_join` refuses a second request with `already_requested`: the invitee
 * reloaded the link, or asked from another tab. That is a state to resume, not
 * an error, so the page adopts the existing request and keeps waiting on it.
 */
export async function findOwnJoinRequest(
  client: SharingSupabaseClient,
  invitationId: string
): Promise<JoinRequestRow | null> {
  const columns =
    'id, invitation_id, space_id, alias, fingerprint_hash, status, created_at'
  for (const status of ['pending', 'approved'] as const) {
    const data = unwrap(
      await client
        .from('join_requests')
        .select(columns)
        .eq('invitation_id', invitationId)
        .eq('status', status)
        .maybeSingle()
    )
    if (data) return data as JoinRequestRow
  }
  return null
}

export async function listInvitations(
  client: SharingSupabaseClient,
  spaceId: string
): Promise<InvitationRow[]> {
  const data = unwrap(
    await client
      .from('invitations')
      .select(
        'id, space_id, status, max_uses, uses, expires_at, created_at, revoked_at'
      )
      .eq('space_id', spaceId)
  )
  return data as InvitationRow[]
}

// ---------------------------------------------------------------------------
// Invitations and joins
// ---------------------------------------------------------------------------

/** Creates a share link; the token stays on the client and never reaches the server. */
export async function createInvitation(
  client: SharingSupabaseClient,
  input: CreateInvitationInput
): Promise<Invitation> {
  const invitationId = crypto.randomUUID()
  const token = generateInvitationToken()
  const maxUses = input.maxUses ?? SHARE_LINK_MAX_USES
  const expiresAt = input.expiresAt ?? defaultInvitationExpiry()
  let envelope: string
  try {
    envelope = await sealEnvelope(input.dek, token, invitationId)
  } catch {
    throw new SharingError('invitation_envelope_failed')
  }

  unwrap(
    await client.rpc('create_invitation', {
      p_invitation_id: invitationId,
      p_space_id: input.spaceId,
      p_envelope: envelope,
      p_dek_epoch: input.dekEpoch,
      p_max_uses: maxUses,
      p_expires_at: expiresAt
    })
  )

  return { invitationId, token }
}

export async function revokeInvitation(
  client: SharingSupabaseClient,
  invitationId: string
): Promise<void> {
  unwrap(
    await client.rpc('revoke_invitation', { p_invitation_id: invitationId })
  )
}

export async function requestJoin(
  client: SharingSupabaseClient,
  input: { invitationId: string; alias: string; publicKey: string }
): Promise<string> {
  const data = unwrap(
    await client.rpc('request_join', {
      p_invitation_id: input.invitationId,
      p_alias: input.alias,
      p_public_key: input.publicKey
    })
  )
  return data as string
}

export async function approveJoinRequest(
  client: SharingSupabaseClient,
  requestId: string
): Promise<void> {
  unwrap(
    await client.rpc('approve_join_request', { p_request_id: requestId })
  )
}

export async function rejectJoinRequest(
  client: SharingSupabaseClient,
  requestId: string
): Promise<void> {
  unwrap(await client.rpc('reject_join_request', { p_request_id: requestId }))
}

/** Fetches the envelope for an approved request (the caller has the token). */
export async function getJoinEnvelope(
  client: SharingSupabaseClient,
  requestId: string
): Promise<JoinEnvelope> {
  const data = unwrap(
    await client.rpc('get_join_envelope', { p_request_id: requestId })
  ) as Array<{ envelope: string; dek_epoch: number }>
  const row = data[0]
  if (!row) throw new SharingError('envelope_not_available')
  return { envelope: row.envelope, dekEpoch: row.dek_epoch }
}

/** Opens the approved request's envelope with the link token. */
export async function openJoinEnvelope(
  client: SharingSupabaseClient,
  input: { requestId: string; invitationId: string; token: string }
): Promise<{ dek: CryptoKey; epoch: number }> {
  const envelope = await getJoinEnvelope(client, input.requestId)
  let dek: CryptoKey
  try {
    dek = await openEnvelope(envelope.envelope, input.token, input.invitationId)
  } catch {
    throw new SharingError('envelope_open_failed')
  }
  return { dek, epoch: envelope.dekEpoch }
}

/** Completes the join and returns the new membership id. */
export async function completeJoin(
  client: SharingSupabaseClient,
  input: { requestId: string; dek: CryptoKey; publicKey: string }
): Promise<string> {
  let wrappedDek: string
  try {
    wrappedDek = await wrapDekForRecipient(input.dek, input.publicKey)
  } catch {
    throw new SharingError('dek_wrap_failed')
  }
  const data = unwrap(
    await client.rpc('complete_join', {
      p_request_id: input.requestId,
      p_wrapped_dek: wrappedDek
    })
  )
  return data as string
}

// ---------------------------------------------------------------------------
// Revocation and rotation
// ---------------------------------------------------------------------------

async function buildWraps(
  dek: CryptoKey,
  recipients: DekRecipient[]
): Promise<Array<{ membership_id: string; wrapped_dek: string }>> {
  return Promise.all(
    recipients.map(async (recipient) => ({
      membership_id: recipient.membershipId,
      wrapped_dek: await wrapDekForRecipient(dek, recipient.publicKey)
    }))
  )
}

export async function removeMember(
  client: SharingSupabaseClient,
  input: RemoveMemberInput
): Promise<void> {
  let wraps: Array<{ membership_id: string; wrapped_dek: string }>
  let encryptedMetadata: string
  try {
    wraps = await buildWraps(input.newDek, input.recipients)
    encryptedMetadata = await sealSpaceMetadata(
      input.newDek,
      input.metadata,
      input.expectedEpoch + 1
    )
  } catch {
    throw new SharingError('dek_wrap_failed')
  }
  unwrap(
    await client.rpc('remove_member', {
      p_membership_id: input.membershipId,
      p_expected_epoch: input.expectedEpoch,
      p_wraps: wraps,
      p_encrypted_metadata: encryptedMetadata
    })
  )
}

/** Removes a member and rotates the Space DEK in one step. */
export async function removeMemberWithRotation(
  client: SharingSupabaseClient,
  input: Omit<RemoveMemberInput, 'newDek'>
): Promise<{ dek: CryptoKey; epoch: number }> {
  const newDek = await generateSpaceDek()
  await removeMember(client, { ...input, newDek })
  return { dek: newDek, epoch: input.expectedEpoch + 1 }
}

export async function rotateSpaceKey(
  client: SharingSupabaseClient,
  input: RotateSpaceKeyInput
): Promise<void> {
  let wraps: Array<{ membership_id: string; wrapped_dek: string }>
  let encryptedMetadata: string
  try {
    wraps = await buildWraps(input.newDek, input.recipients)
    encryptedMetadata = await sealSpaceMetadata(
      input.newDek,
      input.metadata,
      input.expectedEpoch + 1
    )
  } catch {
    throw new SharingError('dek_wrap_failed')
  }
  unwrap(
    await client.rpc('rotate_space_key', {
      p_space_id: input.spaceId,
      p_expected_epoch: input.expectedEpoch,
      p_wraps: wraps,
      p_encrypted_metadata: encryptedMetadata
    })
  )
}

/** Rotates the Space key and returns the new DEK to keep in the keyring. */
export async function rotateSpaceKeyWithNewDek(
  client: SharingSupabaseClient,
  input: Omit<RotateSpaceKeyInput, 'newDek'>
): Promise<{ dek: CryptoKey; epoch: number }> {
  const newDek = await generateSpaceDek()
  await rotateSpaceKey(client, { ...input, newDek })
  return { dek: newDek, epoch: input.expectedEpoch + 1 }
}

export async function leaveSpace(
  client: SharingSupabaseClient,
  membershipId: string
): Promise<void> {
  unwrap(await client.rpc('leave_space', { p_membership_id: membershipId }))
}

// ---------------------------------------------------------------------------
// CRDT log and snapshots
// ---------------------------------------------------------------------------

export async function appendDocumentUpdates(
  client: SharingSupabaseClient,
  input: { documentId: string; updates: DocumentUpdate[] }
): Promise<Array<{ client_id: string; client_seq: number; server_seq: number }>> {
  const data = unwrap(
    await client.rpc('append_document_updates', {
      p_document_id: input.documentId,
      p_updates: input.updates
    })
  )
  return data as Array<{
    client_id: string
    client_seq: number
    server_seq: number
  }>
}

export async function compactDocument(
  client: SharingSupabaseClient,
  input: {
    documentId: string
    coveredSeq: number
    encryptedSnapshot: string
    dekEpoch: number
  }
): Promise<void> {
  unwrap(
    await client.rpc('compact_document', {
      p_document_id: input.documentId,
      p_covered_seq: input.coveredSeq,
      p_encrypted_snapshot: input.encryptedSnapshot,
      p_dek_epoch: input.dekEpoch
    })
  )
}

// ---------------------------------------------------------------------------
// Share links
// ---------------------------------------------------------------------------

/**
 * Builds the invitee link from the environment's public base URL, so the same
 * invitation works on localhost, staging and production.
 */
export function buildJoinLink(invitation: Invitation, baseUrl: string): string {
  return `${baseUrl.replace(/\/$/, '')}/join#${invitation.invitationId}:${invitation.token}`
}

/** Parses `/join#<invitationId>:<token>`; the token is never sent to the server. */
export function parseJoinLink(linkOrHash: string): Invitation | null {
  const hashIndex = linkOrHash.indexOf('#')
  const hash = hashIndex >= 0 ? linkOrHash.slice(hashIndex + 1) : linkOrHash
  const [invitationId, token] = hash.split(':')
  if (!invitationId || !token) return null
  return { invitationId, token }
}
