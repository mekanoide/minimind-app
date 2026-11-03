import {
  exportPublicKey,
  generateIdentityKeypair,
  generateInvitationToken,
  generateSpaceDek,
  openEnvelope,
  sealEnvelope,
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

export type Invitation = {
  invitationId: string
  token: string
}

export type JoinEnvelope = {
  envelope: string
  dekEpoch: number
}

export type CreateSpaceInput = {
  encryptedMetadata: string
  alias: string
  publicKey: string
  wrappedDek: string
}

export type CreateInvitationInput = {
  spaceId: string
  dek: CryptoKey
  dekEpoch: number
  maxUses: number
  expiresAt: string
}

export type RemoveMemberInput = {
  spaceId: string
  membershipId: string
  expectedEpoch: number
  newDek: CryptoKey
  recipients: DekRecipient[]
}

export type RotateSpaceKeyInput = {
  spaceId: string
  expectedEpoch: number
  newDek: CryptoKey
  recipients: DekRecipient[]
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
export async function saveSharingIdentity(
  client: SharingSupabaseClient,
  userId: string,
  publicKey: string,
  wrappedPrivateKey: string
): Promise<void> {
  unwrap(
    await client
      .from('profiles')
      .upsert({ user_id: userId, public_key: publicKey }, { onConflict: 'user_id' })
  )
  unwrap(
    await client.from('user_identity_keys').upsert(
      {
        user_id: userId,
        wrapped_private_key: wrappedPrivateKey,
        algorithm: 'X25519-PBKDF2-AES-KW',
        key_version: 1
      },
      { onConflict: 'user_id' }
    )
  )
}

/** Creates the X25519 identity and stores it wrapped with the passphrase key. */
export async function createSharingIdentity(
  client: SharingSupabaseClient,
  userId: string,
  wrappingKey: CryptoKey
): Promise<SharingIdentity> {
  const pair = await generateIdentityKeypair()
  const publicKey = await exportPublicKey(pair.publicKey)
  const wrappedPrivateKey = await wrapPrivateKeyWithWrappingKey(
    pair.privateKey,
    wrappingKey
  )
  await saveSharingIdentity(client, userId, publicKey, wrappedPrivateKey)
  return { publicKey, privateKey: pair.privateKey }
}

/** Unlocks the stored identity with the passphrase-derived wrapping key. */
export async function unlockSharingIdentity(
  client: SharingSupabaseClient,
  userId: string,
  wrappingKey: CryptoKey
): Promise<SharingIdentity> {
  const stored = await loadSharingIdentity(client, userId)
  if (!stored.publicKey || !stored.wrappedPrivateKey) {
    throw new SharingError('identity_not_found')
  }
  const privateKey = await unwrapPrivateKeyWithWrappingKey(
    stored.wrappedPrivateKey,
    wrappingKey
  )
  return { publicKey: stored.publicKey, privateKey }
}

/** Loads the identity, creating it on first use; never silently regenerates. */
export async function ensureSharingIdentity(
  client: SharingSupabaseClient,
  userId: string,
  wrappingKey: CryptoKey
): Promise<SharingIdentity> {
  const stored = await loadSharingIdentity(client, userId)
  if (!stored.publicKey && !stored.wrappedPrivateKey) {
    return createSharingIdentity(client, userId, wrappingKey)
  }
  if (!stored.publicKey || !stored.wrappedPrivateKey) {
    throw new SharingError('identity_incomplete')
  }
  return unlockSharingIdentity(client, userId, wrappingKey)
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
  const wrappedDek = await wrapDekForRecipient(dek, input.publicKey)
  const spaceId = await createSpace(client, { ...input, wrappedDek })
  return { spaceId, dek, epoch: 1 }
}

export async function updateSpaceMetadata(
  client: SharingSupabaseClient,
  input: { spaceId: string; encryptedMetadata: string; dekEpoch: number }
): Promise<void> {
  unwrap(
    await client.rpc('update_space_metadata', {
      p_space_id: input.spaceId,
      p_encrypted_metadata: input.encryptedMetadata,
      p_dek_epoch: input.dekEpoch
    })
  )
}

export async function deleteSpace(
  client: SharingSupabaseClient,
  spaceId: string
): Promise<void> {
  unwrap(await client.rpc('delete_space', { p_space_id: spaceId }))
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
  const envelope = await sealEnvelope(input.dek, token, invitationId)

  unwrap(
    await client.rpc('create_invitation', {
      p_invitation_id: invitationId,
      p_space_id: input.spaceId,
      p_envelope: envelope,
      p_dek_epoch: input.dekEpoch,
      p_max_uses: input.maxUses,
      p_expires_at: input.expiresAt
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

export async function setJoinAlias(
  client: SharingSupabaseClient,
  input: { requestId: string; alias: string }
): Promise<void> {
  unwrap(
    await client.rpc('set_join_alias', {
      p_request_id: input.requestId,
      p_alias: input.alias
    })
  )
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
  const dek = await openEnvelope(envelope.envelope, input.token, input.invitationId)
  return { dek, epoch: envelope.dekEpoch }
}

/** Completes the join and returns the new membership id. */
export async function completeJoin(
  client: SharingSupabaseClient,
  input: { requestId: string; dek: CryptoKey; publicKey: string }
): Promise<string> {
  const wrappedDek = await wrapDekForRecipient(input.dek, input.publicKey)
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
  const wraps = await buildWraps(input.newDek, input.recipients)
  unwrap(
    await client.rpc('remove_member', {
      p_membership_id: input.membershipId,
      p_expected_epoch: input.expectedEpoch,
      p_wraps: wraps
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
  const wraps = await buildWraps(input.newDek, input.recipients)
  unwrap(
    await client.rpc('rotate_space_key', {
      p_space_id: input.spaceId,
      p_expected_epoch: input.expectedEpoch,
      p_wraps: wraps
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

export async function purgeDeletedDocuments(
  client: SharingSupabaseClient,
  spaceId: string
): Promise<void> {
  unwrap(
    await client.rpc('purge_deleted_documents', { p_space_id: spaceId })
  )
}

// ---------------------------------------------------------------------------
// Share links
// ---------------------------------------------------------------------------

export function buildJoinLink(baseUrl: string, invitation: Invitation): string {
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
