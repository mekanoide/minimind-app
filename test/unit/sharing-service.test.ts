import { describe, it, expect } from 'vite-plus/test'
import {
  exportPublicKey,
  generateSpaceDek,
  generateX25519Keypair,
  openSpaceMetadata,
  unwrapDekForRecipient,
  wrapDekForRecipient
} from '../../app/utils/sharing-crypto'
import {
  buildJoinLink,
  completeJoin,
  createInvitation,
  createSharingIdentity,
  createSpace,
  createSpaceWithDek,
  defaultInvitationExpiry,
  ensureSharingIdentity,
  findOwnJoinRequest,
  getJoinRequest,
  getSpaceEpoch,
  getSpaceMetadataRecord,
  leaveSpace,
  listInvitations,
  listMembershipKeys,
  listOwnMemberships,
  listPendingJoinRequests,
  listSpaceMembers,
  loadSharingIdentity,
  loadSpaceKeyring,
  openJoinEnvelope,
  parseJoinLink,
  removeMember,
  requestJoin,
  rotateSpaceKey,
  SHARE_LINK_MAX_USES,
  SHARE_LINK_TTL_DAYS,
  unlockSharingIdentity
} from '../../app/services/sharing'
import { isMissingRpcError } from '../../app/services/sharing'
import { FakeSharingSupabase } from '../helpers/fakeSharingSupabase'
import {
  decryptText,
  encryptText,
  makeWrappingKey
} from '../helpers/sharingTestCrypto'

describe('createSpace', () => {
  it('calls create_space with the owner key material', async () => {
    const fake = new FakeSharingSupabase()
    fake.rpcResults.set('create_space', 'space-1')

    const spaceId = await createSpace(fake, {
      spaceId: 'space-1',
      encryptedMetadata: 'meta',
      alias: 'blue fox',
      publicKey: 'public-key',
      wrappedDek: 'wrapped-dek'
    })

    expect(spaceId).toBe('space-1')
    expect(fake.rpcCalls[0]).toEqual({
      fn: 'create_space',
      args: {
        p_space_id: 'space-1',
        p_encrypted_metadata: 'meta',
        p_alias: 'blue fox',
        p_public_key: 'public-key',
        p_wrapped_dek: 'wrapped-dek'
      }
    })
  })

  it('wraps a fresh DEK when using the helper', async () => {
    const fake = new FakeSharingSupabase()
    fake.rpcResults.set('create_space', 'space-2')
    const owner = await generateX25519Keypair()
    const publicKey = await exportPublicKey(owner.publicKey)

    const result = await createSpaceWithDek(fake, {
      spaceId: 'space-2',
      encryptedMetadata: 'meta',
      alias: 'blue fox',
      publicKey
    })

    expect(result.spaceId).toBe('space-2')
    expect(result.epoch).toBe(1)
    const args = fake.rpcCalls[0]!.args as Record<string, string>
    const unwrapped = await unwrapDekForRecipient(
      args.p_wrapped_dek!,
      owner.privateKey
    )
    const { iv, ciphertext } = await encryptText(result.dek, 'secret')
    expect(await decryptText(unwrapped, iv, ciphertext)).toBe('secret')
  })
})

describe('invitations and joins', () => {
  it('creates a link with the fixed defaults, opens it and completes the join', async () => {
    const fake = new FakeSharingSupabase()
    const invitee = await generateX25519Keypair()
    const inviteePublic = await exportPublicKey(invitee.publicKey)
    const dek = await generateSpaceDek()
    fake.rpcResults.set('create_invitation', 'ignored')

    const invitation = await createInvitation(fake, {
      spaceId: 'space-1',
      dek,
      dekEpoch: 1
    })

    expect(invitation.invitationId).toBeTruthy()
    expect(invitation.token).toMatch(/^[A-Za-z0-9_-]+$/)
    const createArgs = fake.rpcCalls[0]!.args as Record<string, unknown>
    expect(createArgs.p_invitation_id).toBe(invitation.invitationId)
    expect(createArgs.p_max_uses).toBe(SHARE_LINK_MAX_USES)
    expect(
      Date.parse(String(createArgs.p_expires_at))
    ).toBeGreaterThan(Date.now())
    expect(JSON.stringify(fake.rpcCalls)).not.toContain(invitation.token)

    fake.rpcResults.set('get_join_envelope', [
      { envelope: createArgs.p_envelope, dek_epoch: 1 }
    ])
    const opened = await openJoinEnvelope(fake, {
      requestId: 'request-1',
      invitationId: invitation.invitationId,
      token: invitation.token
    })
    const secret = await encryptText(dek, 'secret')
    expect(await decryptText(opened.dek, secret.iv, secret.ciphertext)).toBe(
      'secret'
    )

    fake.rpcResults.set('complete_join', 'membership-1')
    const membershipId = await completeJoin(fake, {
      requestId: 'request-1',
      dek: opened.dek,
      publicKey: inviteePublic
    })
    expect(membershipId).toBe('membership-1')

    const completeArgs = fake.rpcCalls.at(-1)!.args as Record<string, string>
    const unwrapped = await unwrapDekForRecipient(
      completeArgs.p_wrapped_dek!,
      invitee.privateKey
    )
    const secret2 = await encryptText(opened.dek, 'x')
    expect(await decryptText(unwrapped, secret2.iv, secret2.ciphertext)).toBe(
      'x'
    )
  })

  it('maps RPC errors to SharingError', async () => {
    const fake = new FakeSharingSupabase()
    fake.rpcError = 'alias_taken'
    await expect(
      requestJoin(fake, {
        invitationId: 'invitation-1',
        alias: 'green owl',
        publicKey: 'public-key'
      })
    ).rejects.toThrow('alias_taken')
  })

  it('resumes the live request of an invitation, pending first', async () => {
    const fake = new FakeSharingSupabase()
    const row = {
      id: 'request-1',
      invitation_id: 'invitation-1',
      space_id: 'space-1',
      alias: 'green owl',
      fingerprint_hash: 'hash',
      status: 'pending',
      created_at: '2026-01-01T00:00:00.000Z'
    }

    // Nothing to resume on a fresh invitation.
    await expect(findOwnJoinRequest(fake, 'invitation-1')).resolves.toBeNull()

    await fake.from('join_requests').upsert(row)
    await expect(findOwnJoinRequest(fake, 'invitation-1')).resolves.toMatchObject(
      { id: 'request-1', status: 'pending' }
    )

    // A finished or declined request is not a live one.
    await fake.from('join_requests').upsert({ ...row, status: 'pending' })
    await fake.from('join_requests').upsert({
      ...row,
      id: 'request-2',
      invitation_id: 'invitation-2',
      status: 'rejected'
    })
    await expect(findOwnJoinRequest(fake, 'invitation-2')).resolves.toBeNull()

    // Approved requests still resume: the invitee has to finish the join.
    await fake.from('join_requests').upsert({
      ...row,
      id: 'request-3',
      invitation_id: 'invitation-3',
      status: 'approved'
    })
    await expect(findOwnJoinRequest(fake, 'invitation-3')).resolves.toMatchObject(
      { id: 'request-3', status: 'approved' }
    )
  })
})

describe('reads for the sharing UI', () => {
  it('reads members, pending requests, invitations and the current epoch', async () => {
    const fake = new FakeSharingSupabase()
    await fake.from('space_members').upsert(
      {
        membership_id: 'm-1',
        space_id: 'space-1',
        alias: 'blue fox',
        role: 'owner',
        joined_at: '2026-11-01'
      },
      { onConflict: 'membership_id' }
    )
    await fake.from('join_requests').upsert(
      {
        id: 'jr-1',
        invitation_id: 'inv-1',
        space_id: 'space-1',
        alias: 'green owl',
        fingerprint_hash: 'abc',
        status: 'pending',
        created_at: '2026-11-01'
      },
      { onConflict: 'id' }
    )
    await fake.from('invitations').upsert(
      {
        id: 'inv-1',
        space_id: 'space-1',
        status: 'active',
        max_uses: 5,
        uses: 0,
        expires_at: '2026-11-10',
        created_at: '2026-11-01',
        revoked_at: null
      },
      { onConflict: 'id' }
    )
    await fake.from('spaces').upsert(
      { id: 'space-1', dek_epoch: 3 },
      { onConflict: 'id' }
    )

    expect(await listSpaceMembers(fake, 'space-1')).toHaveLength(1)
    expect(await listPendingJoinRequests(fake, 'space-1')).toHaveLength(1)
    expect((await getJoinRequest(fake, 'jr-1'))?.status).toBe('pending')
    expect(await listInvitations(fake, 'space-1')).toHaveLength(1)
    expect(await getSpaceEpoch(fake, 'space-1')).toBe(3)
  })

  it('loads the per-Space keyring and unwraps each epoch', async () => {
    const fake = new FakeSharingSupabase()
    const recipient = await generateX25519Keypair()
    const epochOne = await generateSpaceDek()
    const epochTwo = await generateSpaceDek()
    const publicKey = await exportPublicKey(recipient.publicKey)
    await fake.from('membership_keys').upsert(
      {
        space_id: 'space-1',
        user_id: 'user-1',
        dek_epoch: 1,
        wrapped_dek: await wrapDekForRecipient(epochOne, publicKey),
        algorithm: 'ECDH-HKDF-AES-KW'
      },
      { onConflict: 'dek_epoch' }
    )
    await fake.from('membership_keys').upsert(
      {
        space_id: 'space-1',
        user_id: 'user-1',
        dek_epoch: 2,
        wrapped_dek: await wrapDekForRecipient(epochTwo, publicKey),
        algorithm: 'ECDH-HKDF-AES-KW'
      },
      { onConflict: 'dek_epoch' }
    )

    expect(await listMembershipKeys(fake)).toHaveLength(2)
    const keyring = await loadSpaceKeyring(fake, 'space-1', recipient.privateKey)
    expect([...keyring.keys()].sort()).toEqual([1, 2])
    const secret = await encryptText(epochTwo, 'x')
    expect(await decryptText(keyring.get(2)!, secret.iv, secret.ciphertext)).toBe(
      'x'
    )
  })
})

describe('revocation', () => {
  it('reseals the Space metadata and wraps the new DEK to each remaining membership', async () => {
    const fake = new FakeSharingSupabase()
    const first = await generateX25519Keypair()
    const second = await generateX25519Keypair()
    const newDek = await generateSpaceDek()

    await removeMember(fake, {
      membershipId: 'removed',
      expectedEpoch: 1,
      newDek,
      recipients: [
        {
          membershipId: 'm-a',
          publicKey: await exportPublicKey(first.publicKey)
        },
        {
          membershipId: 'm-b',
          publicKey: await exportPublicKey(second.publicKey)
        }
      ],
      metadata: { name: 'Life', color: 'blue' }
    })

    const args = fake.rpcCalls[0]!.args as {
      p_wraps: Array<{ membership_id: string; wrapped_dek: string }>
      p_encrypted_metadata?: string
    }
    expect(args.p_wraps.map((wrap) => wrap.membership_id)).toEqual([
      'm-a',
      'm-b'
    ])

    const unwrapped = await unwrapDekForRecipient(
      args.p_wraps[0]!.wrapped_dek,
      first.privateKey
    )
    const secret = await encryptText(newDek, 'x')
    expect(await decryptText(unwrapped, secret.iv, secret.ciphertext)).toBe('x')

    // The sealed metadata must open with the new DEK at the next epoch.
    const resealed = await openSpaceMetadata(
      newDek,
      args.p_encrypted_metadata!,
      2
    )
    expect(resealed).toEqual({ name: 'Life', color: 'blue' })
  })

  it('reseals the Space metadata when rotating the key', async () => {
    const fake = new FakeSharingSupabase()
    const owner = await generateX25519Keypair()
    const newDek = await generateSpaceDek()

    await rotateSpaceKey(fake, {
      spaceId: 'space-1',
      expectedEpoch: 4,
      newDek,
      recipients: [
        { membershipId: 'm-owner', publicKey: await exportPublicKey(owner.publicKey) }
      ],
      metadata: { name: 'Work', color: 'red' }
    })

    const args = fake.rpcCalls[0]!.args as { p_encrypted_metadata: string }
    expect(args.p_encrypted_metadata).toBeTruthy()
    expect(
      await openSpaceMetadata(newDek, args.p_encrypted_metadata, 5)
    ).toEqual({ name: 'Work', color: 'red' })
  })

  it('leaves a Space', async () => {
    const fake = new FakeSharingSupabase()
    await leaveSpace(fake, 'membership-1')
    expect(fake.rpcCalls[0]).toEqual({
      fn: 'leave_space',
      args: { p_membership_id: 'membership-1' }
    })
  })
})

describe('own memberships and Space metadata', () => {
  it("lists the caller's memberships across Spaces", async () => {
    const fake = new FakeSharingSupabase()
    await fake.from('memberships').upsert(
      {
        id: 'm-1',
        space_id: 'space-1',
        role: 'member',
        alias: 'green owl'
      },
      { onConflict: 'id' }
    )
    await fake.from('memberships').upsert(
      {
        id: 'm-2',
        space_id: 'space-2',
        role: 'owner',
        alias: 'blue fox'
      },
      { onConflict: 'id' }
    )

    expect(await listOwnMemberships(fake)).toEqual([
      {
        membershipId: 'm-1',
        spaceId: 'space-1',
        role: 'member',
        alias: 'green owl'
      },
      {
        membershipId: 'm-2',
        spaceId: 'space-2',
        role: 'owner',
        alias: 'blue fox'
      }
    ])
  })

  it('reads the sealed metadata and rejects a Space the caller cannot see', async () => {
    const fake = new FakeSharingSupabase()
    await fake.from('spaces').upsert(
      { id: 'space-1', encrypted_metadata: 'sealed', dek_epoch: 3 },
      { onConflict: 'id' }
    )

    expect(await getSpaceMetadataRecord(fake, 'space-1')).toEqual({
      id: 'space-1',
      encryptedMetadata: 'sealed',
      dekEpoch: 3,
      updatedAt: null,
      // A backend without the column is treated as shared.
      sharingEnabled: true,
      // A backend without the tombstone column reads every Space as alive.
      deletedAt: null
    })
    await expect(getSpaceMetadataRecord(fake, 'space-2')).rejects.toThrow(
      'space_not_found'
    )
  })
})

describe('identity storage', () => {
  it('creates, loads and unlocks the identity atomically', async () => {
    const fake = new FakeSharingSupabase()
    const key = await makeWrappingKey()

    const created = await createSharingIdentity(fake, key)
    expect(fake.rpcCalls[0]!.fn).toBe('upsert_sharing_identity')
    const stored = await loadSharingIdentity(fake, 'user-1')
    expect(stored.publicKey).toBe(created.publicKey)
    expect(stored.wrappedPrivateKey).toBeTruthy()

    const unlocked = await unlockSharingIdentity(fake, 'user-1', key)
    expect(unlocked.publicKey).toBe(created.publicKey)
    expect(unlocked.privateKey.type).toBe('private')
    expect(unlocked.privateKey.extractable).toBe(false)

    const ensured = await ensureSharingIdentity(fake, 'user-1', key)
    expect(ensured.publicKey).toBe(created.publicKey)
  })

  it('rejects a partial identity and a wrong passphrase key', async () => {
    const partial = new FakeSharingSupabase()
    await partial.from('profiles').upsert(
      { user_id: 'user-1', public_key: 'public-key' },
      { onConflict: 'user_id' }
    )
    await expect(
      ensureSharingIdentity(partial, 'user-1', await makeWrappingKey())
    ).rejects.toThrow('identity_incomplete')

    const fake = new FakeSharingSupabase()
    await createSharingIdentity(fake, await makeWrappingKey())
    await expect(
      unlockSharingIdentity(fake, 'user-1', await makeWrappingKey())
    ).rejects.toThrow('identity_unwrap_failed')
  })
})

describe('join links and defaults', () => {
  it('builds and parses a link', () => {
    const link = buildJoinLink(
      { invitationId: 'inv-1', token: 'tok-1' },
      'https://app.test'
    )
    expect(link).toBe('https://app.test/join#inv-1:tok-1')
    expect(parseJoinLink(link)).toEqual({
      invitationId: 'inv-1',
      token: 'tok-1'
    })
    expect(parseJoinLink('bad')).toBeNull()
  })

  it('defaults the link expiry to seven days', () => {
    const now = Date.parse('2026-11-04T00:00:00.000Z')
    expect(Date.parse(defaultInvitationExpiry(now))).toBe(
      now + SHARE_LINK_TTL_DAYS * 86_400_000
    )
  })
})

describe('isMissingRpcError', () => {
  it('recognises a PostgREST schema-cache miss', () => {
    expect(
      isMissingRpcError(
        new Error(
          'Could not find the function public.create_space(p_alias) in the schema cache'
        )
      )
    ).toBe(true)
    expect(isMissingRpcError(new Error('PGRST202'))).toBe(true)
  })

  it('ignores ordinary failures', () => {
    expect(isMissingRpcError(new Error('stale_epoch'))).toBe(false)
    expect(isMissingRpcError(new Error('not_authenticated'))).toBe(false)
    expect(isMissingRpcError(undefined)).toBe(false)
  })
})
