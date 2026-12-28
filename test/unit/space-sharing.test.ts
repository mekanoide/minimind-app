import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vite-plus/test'
import {
  ensureSpaceShared,
  loadLocalSharedSpaceIds,
  loadSpaceShare,
  loadSpaceSharing,
  loadSharingPreferences,
  loadSpaceRoleIds,
  markSpaceReadOnly,
  parseSharingPreferences,
  clearSpaceReadOnly,
  clearSpaceSharingState,
  saveSpaceRole,
  saveSpaceShare,
  prepareSpaceShareRewrap,
  applySpaceShareRewrap,
  createShareLink,
  revokeShareLink,
  rotateShareLink,
  approveShareRequest,
  rejectShareRequest,
  removeShareMember,
  rotateShareKey
} from '../../app/services/space-sharing'
import { getLocalDatabase } from '../../app/services/db'
import { createSharingIdentity } from '../../app/services/sharing'
import { FakeSharingSupabase } from '../helpers/fakeSharingSupabase'
import { makeWrappingKey } from '../helpers/sharingTestCrypto'
import {
  exportPublicKey,
  fingerprintHash,
  generateSpaceDek,
  generateX25519Keypair,
  openSpaceMetadata,
  sealSpaceMetadata,
  unwrapSpaceDek,
  wrapDekForRecipient,
  wrapSpaceDek
} from '../../app/utils/sharing-crypto'

const db = getLocalDatabase()
const SPACE = { id: 'space-local', name: 'Life', color: 'blue' }
const FINGERPRINT = '11'.repeat(32)

async function context(fake: FakeSharingSupabase) {
  return {
    client: fake,
    database: db,
    userId: 'user-1',
    space: SPACE,
    wrappingKey: await makeWrappingKey(),
    baseUrl: 'https://minimind.test'
  }
}

async function seedMembers(fake: FakeSharingSupabase) {
  const owner = await generateX25519Keypair()
  const member = await generateX25519Keypair()
  const ownerKey = await exportPublicKey(owner.publicKey)
  const memberKey = await exportPublicKey(member.publicKey)
  const rows = [
    {
      membership_id: 'm-owner',
      alias: 'blue fox',
      role: 'owner',
      public_key: ownerKey,
      fingerprint_hash: await fingerprintHash(ownerKey),
      joined_at: '2026-11-01T10:00:00.000Z'
    },
    {
      membership_id: 'm-member',
      alias: 'green owl',
      role: 'member',
      public_key: memberKey,
      fingerprint_hash: await fingerprintHash(memberKey),
      joined_at: '2026-11-02T10:00:00.000Z'
    }
  ]
  fake.rpcResults.set('list_space_members_with_keys', rows)
  return rows
}

beforeEach(async () => {
  await db.preferences.clear()
})

describe('publish and local record', () => {
  it('blocks a Free-owned Space before publishing or enabling sharing', async () => {
    const fake = new FakeSharingSupabase()
    const ctx = { ...(await context(fake)), hasSyncAccess: false }

    await expect(ensureSpaceShared(ctx)).rejects.toThrow('subscription_required')
    expect(fake.rpcCalls).toEqual([])
    expect(fake.upsertCalls).toEqual([])
  })

  it('still lets a member use sharing for a Space they joined', async () => {
    const fake = new FakeSharingSupabase()
    const wrappingKey = await makeWrappingKey()
    const identity = await createSharingIdentity(fake, wrappingKey)
    const dek = await generateSpaceDek()
    await saveSpaceRole(db, SPACE.id, 'member')
    await saveSpaceShare(db, {
      spaceId: SPACE.id,
      remoteId: SPACE.id,
      alias: 'green owl',
      dekEpoch: 1,
      wrappedDek: await wrapSpaceDek(dek, wrappingKey),
      invitationId: null,
      invitationToken: null,
      createdAt: 1,
      updatedAt: 1
    })
    fake.tables.set(
      'memberships',
      new Map([
        [
          'm-member',
          {
            id: 'm-member',
            space_id: SPACE.id,
            user_id: 'user-1',
            role: 'member',
            alias: 'green owl'
          }
        ]
      ])
    )
    const ctx = {
      client: fake,
      database: db,
      userId: 'user-1',
      space: SPACE,
      wrappingKey,
      hasSyncAccess: false
    }

    const { share, identity: current } = await ensureSpaceShared(ctx)

    expect(share.spaceId).toBe(SPACE.id)
    expect(current.publicKey).toBe(identity.publicKey)
    expect(fake.rpcCalls.some((call) => call.fn === 'create_space')).toBe(false)
    expect(
      fake.rpcCalls.some((call) => call.fn === 'enable_space_sharing')
    ).toBe(false)
  })

  it('publishes with the client-generated identity and stores the DEK locally', async () => {
    const fake = new FakeSharingSupabase()
    const ctx = await context(fake)
    fake.rpcResults.set('create_space', SPACE.id)

    const { share, identity } = await ensureSpaceShared(ctx)

    const call = fake.rpcCalls.find((entry) => entry.fn === 'create_space')
    expect(call?.args).toMatchObject({
      p_space_id: SPACE.id,
      p_alias: expect.any(String)
    })
    expect(identity.publicKey.length).toBeGreaterThan(40)
    expect(share).toMatchObject({
      spaceId: SPACE.id,
      remoteId: SPACE.id,
      dekEpoch: 1
    })
    expect(share.wrappedDek.length).toBeGreaterThan(10)
    expect(await loadSpaceShare(db, SPACE.id)).toEqual(share)
    // Publishing for sharing flips the server flag in the same pass.
    expect(
      fake.rpcCalls.some((entry) => entry.fn === 'enable_space_sharing')
    ).toBe(true)
  })

  it('enables sharing on a Space already published as personal', async () => {
    const fake = new FakeSharingSupabase()
    const ctx = await context(fake)
    // The migration published this Space without a role marker.
    fake.tables.set(
      'memberships',
      new Map([
        [
          'm-owner',
          {
            id: 'm-owner',
            space_id: SPACE.id,
            user_id: 'user-1',
            role: 'owner',
            alias: 'blue fox'
          }
        ]
      ])
    )
    await saveSpaceShare(db, {
      spaceId: SPACE.id,
      remoteId: SPACE.id,
      alias: 'blue fox',
      dekEpoch: 1,
      wrappedDek: 'wrapped',
      invitationId: null,
      invitationToken: null,
      createdAt: 1,
      updatedAt: 1
    })

    await ensureSpaceShared(ctx)

    expect(await db.preferences.get(`space_role:${SPACE.id}`)).toEqual({
      key: `space_role:${SPACE.id}`,
      value: 'owner'
    })
    expect(
      fake.rpcCalls.filter((entry) => entry.fn === 'enable_space_sharing')
    ).toHaveLength(1)
  })

  it('reuses the local record instead of publishing again', async () => {
    const fake = new FakeSharingSupabase()
    const ctx = await context(fake)
    fake.rpcResults.set('create_space', SPACE.id)

    await ensureSpaceShared(ctx)
    await ensureSpaceShared(ctx)

    expect(
      fake.rpcCalls.filter((entry) => entry.fn === 'create_space')
    ).toHaveLength(1)
  })

  it('recovers the record when the server already has the Space', async () => {
    const fake = new FakeSharingSupabase()
    const ctx = await context(fake)
    fake.rpcResults.set('create_space', SPACE.id)
    const { identity } = await ensureSpaceShared(ctx)

    const dek = await generateSpaceDek()
    const wrappedDek = await wrapDekForRecipient(dek, identity.publicKey)
    fake.tables.set(
      'membership_keys',
      new Map([
        [
          'mk',
          {
            space_id: SPACE.id,
            user_id: 'user-1',
            dek_epoch: 2,
            wrapped_dek: wrappedDek,
            algorithm: 'ECDH-HKDF-AES-KW'
          }
        ]
      ])
    )
    fake.tables.set(
      'space_members',
      new Map([
        [
          'sm',
          {
            membership_id: 'm-owner',
            space_id: SPACE.id,
            alias: 'recovered fox',
            role: 'owner',
            joined_at: '2026-11-01T10:00:00.000Z'
          }
        ]
      ])
    )
    fake.rpcErrors.set('create_space', 'duplicate key value violates unique constraint')
    await db.preferences.clear()

    const recovered = await ensureSpaceShared(ctx)
    expect(recovered.share.dekEpoch).toBe(2)
    expect(recovered.share.alias).toBe('recovered fox')
    expect(recovered.share.wrappedDek).not.toHaveLength(0)
  })
})

describe('sharing view', () => {
  it('maps members, requests and the active link', async () => {
    const fake = new FakeSharingSupabase()
    const wrappingKey = await makeWrappingKey()
    const identity = await createSharingIdentity(fake, wrappingKey)
    const ctx = {
      client: fake,
      database: db,
      userId: 'user-1',
      space: SPACE,
      wrappingKey,
      baseUrl: 'https://minimind.test'
    }
    await seedMembers(fake)

    // A returning owner: the server already has the Space, so the local record
    // is recovered from the membership key instead of publishing again.
    const dek = await generateSpaceDek()
    fake.tables.set(
      'membership_keys',
      new Map([
        [
          'mk',
          {
            space_id: SPACE.id,
            user_id: 'user-1',
            dek_epoch: 1,
            wrapped_dek: await wrapDekForRecipient(dek, identity.publicKey),
            algorithm: 'ECDH-HKDF-AES-KW'
          }
        ]
      ])
    )
    fake.tables.set(
      'memberships',
      new Map([
        [
          'm-owner',
          {
            id: 'm-owner',
            space_id: SPACE.id,
            user_id: 'user-1',
            role: 'owner',
            alias: 'blue fox'
          }
        ]
      ])
    )
    fake.tables.set(
      'join_requests',
      new Map([
        [
          'req-1',
          {
            id: 'req-1',
            invitation_id: 'inv-1',
            space_id: SPACE.id,
            alias: 'tiny owl',
            fingerprint_hash: FINGERPRINT,
            status: 'pending',
            created_at: '2026-11-03T10:00:00.000Z'
          }
        ]
      ])
    )
    fake.tables.set(
      'spaces',
      new Map([
        ['space', { id: SPACE.id, dek_epoch: 1 }]
      ])
    )

    const first = await loadSpaceSharing(ctx)
    expect(fake.rpcCalls.some((entry) => entry.fn === 'create_space')).toBe(
      false
    )
    expect(first.isOwner).toBe(true)
    expect(first.members).toHaveLength(2)
    expect(first.members[0]?.isYou).toBe(true)
    expect(first.members[1]?.isYou).toBe(false)
    expect(first.members[0]?.fingerprint.split(' ')).toHaveLength(4)
    expect(first.requests).toHaveLength(1)
    expect(first.activeLink).toBeNull()
    expect(await db.preferences.get(`space_role:${SPACE.id}`)).toEqual({
      key: `space_role:${SPACE.id}`,
      value: 'owner'
    })

    const share = first.share
    const rotated = await rotateShareLink(ctx, share)
    const invitationCall = fake.rpcCalls.find(
      (entry) => entry.fn === 'create_invitation'
    )
    expect(invitationCall).toBeTruthy()
    fake.tables.set(
      'invitations',
      new Map([
        [
          'inv-1',
          {
            id: invitationCall?.args?.p_invitation_id,
            space_id: SPACE.id,
            status: 'active',
            max_uses: 5,
            uses: 1,
            expires_at: '2026-11-12T10:00:00.000Z',
            created_at: '2026-11-05T10:00:00.000Z',
            revoked_at: null
          }
        ]
      ])
    )

    const view = await loadSpaceSharing(ctx)
    expect(rotated.invitationToken).toBeTruthy()
    expect(view.activeLink?.url).toContain('/join#')
    expect(view.activeLink?.uses).toBe(1)
  })

  it('keeps several active links and revokes only the chosen one', async () => {
    const fake = new FakeSharingSupabase()
    const ctx = await context(fake)
    fake.rpcResults.set('create_space', SPACE.id)
    await seedMembers(fake)
    fake.tables.set(
      'spaces',
      new Map([['space', { id: SPACE.id, dek_epoch: 1 }]])
    )

    const { share } = await ensureSpaceShared(ctx)
    const first = await createShareLink(ctx, share)
    const second = await createShareLink(ctx, first)
    const ids = Object.keys(second.invitationTokens ?? {})
    expect(ids).toHaveLength(2)

    const invitationRows = ids.map((id, index) => [
      id,
      {
        id,
        space_id: SPACE.id,
        status: 'active',
        max_uses: 5,
        uses: index,
        expires_at: '2026-11-12T10:00:00.000Z',
        created_at: '2026-11-05T10:00:00.000Z',
        revoked_at: null
      }
    ])
    fake.tables.set('invitations', new Map(invitationRows))

    const view = await loadSpaceSharing(ctx)
    expect(view.activeLinks).toHaveLength(2)
    expect(view.activeLink?.id).toBe(view.activeLinks[0]?.id)
    expect(view.activeLinks.every((link) => link.url.includes('/join#'))).toBe(
      true
    )
    expect(view.pastLinks).toHaveLength(0)

    const revokedId = ids[0]!
    const afterRevoke = await revokeShareLink(ctx, second, revokedId)
    const revokeCalls = fake.rpcCalls.filter(
      (entry) => entry.fn === 'revoke_invitation'
    )
    expect(revokeCalls).toHaveLength(1)
    expect(revokeCalls[0]?.args?.p_invitation_id).toBe(revokedId)
    expect(afterRevoke.invitationTokens).not.toHaveProperty(revokedId)
    expect(afterRevoke.invitationTokens).toHaveProperty(ids[1]!)
    expect(afterRevoke.invitationId).toBe(ids[1])
  })

  it('rotating one link keeps the others active', async () => {
    const fake = new FakeSharingSupabase()
    const ctx = await context(fake)
    fake.rpcResults.set('create_space', SPACE.id)
    await seedMembers(fake)
    fake.tables.set(
      'spaces',
      new Map([['space', { id: SPACE.id, dek_epoch: 1 }]])
    )

    const { share } = await ensureSpaceShared(ctx)
    const first = await createShareLink(ctx, share)
    const second = await createShareLink(ctx, first)
    const revokedId = Object.keys(second.invitationTokens ?? {})[0]!

    const rotated = await rotateShareLink(ctx, second, revokedId)

    expect(fake.rpcCalls.some(
      (entry) =>
        entry.fn === 'revoke_invitation' &&
        entry.args?.p_invitation_id === revokedId
    )).toBe(true)
    expect(rotated.invitationTokens).not.toHaveProperty(revokedId)
    expect(Object.keys(rotated.invitationTokens ?? {})).toHaveLength(2)
  })

  it('marks its own row when the caller is a member, not the owner', async () => {
    const fake = new FakeSharingSupabase()
    const wrappingKey = await makeWrappingKey()
    const identity = await createSharingIdentity(fake, wrappingKey)
    const ctx = {
      client: fake,
      database: db,
      userId: 'user-1',
      space: SPACE,
      wrappingKey,
      baseUrl: 'https://minimind.test'
    }
    const dek = await generateSpaceDek()
    fake.tables.set(
      'membership_keys',
      new Map([
        [
          'mk',
          {
            space_id: SPACE.id,
            user_id: 'user-1',
            dek_epoch: 2,
            wrapped_dek: await wrapDekForRecipient(dek, identity.publicKey),
            algorithm: 'ECDH-HKDF-AES-KW'
          }
        ]
      ])
    )
    fake.tables.set(
      'memberships',
      new Map([
        [
          'm-member',
          {
            id: 'm-member',
            space_id: SPACE.id,
            user_id: 'user-1',
            role: 'member',
            alias: 'green owl'
          }
        ]
      ])
    )
    fake.tables.set(
      'space_members',
      new Map([
        [
          'sm',
          {
            membership_id: 'm-member',
            space_id: SPACE.id,
            alias: 'green owl',
            role: 'member',
            joined_at: '2026-11-02T10:00:00.000Z'
          }
        ]
      ])
    )
    fake.tables.set(
      'spaces',
      new Map([
        [
          'space',
          {
            id: SPACE.id,
            dek_epoch: 2,
            encrypted_metadata: await sealSpaceMetadata(
              dek,
              { name: 'Work', color: 'blue' },
              2
            )
          }
        ]
      ])
    )
    fake.rpcErrors.set('list_space_members_with_keys', 'not_owner')

    const view = await loadSpaceSharing(ctx)

    expect(view.isOwner).toBe(false)
    expect(view.members).toHaveLength(1)
    expect(view.members[0]).toMatchObject({
      membershipId: 'm-member',
      alias: 'green owl',
      isYou: true
    })
    // A member never sees fingerprints, and never mints a share link.
    expect(view.members[0]?.fingerprint).toBe('')
    expect(view.activeLink).toBeNull()
    expect(await db.preferences.get(`space_role:${SPACE.id}`)).toEqual({
      key: `space_role:${SPACE.id}`,
      value: 'member'
    })
  })

  it('approves and rejects requests through the RPCs', async () => {
    const fake = new FakeSharingSupabase()

    await approveShareRequest(fake, 'req-1')
    await rejectShareRequest(fake, 'req-2')

    expect(fake.rpcCalls.map((entry) => entry.fn)).toEqual([
      'approve_join_request',
      'reject_join_request'
    ])
  })
})

describe('sharing preferences', () => {
  it('round-trips roles and read-only markers and clears them together', async () => {
    await saveSpaceRole(db, 'space-1', 'member')
    await markSpaceReadOnly(db, 'space-1')
    await saveSpaceShare(db, {
      spaceId: 'space-1',
      remoteId: 'space-1',
      alias: 'green owl',
      dekEpoch: 1,
      wrappedDek: 'wrapped',
      invitationId: null,
      invitationToken: null,
      createdAt: 1,
      updatedAt: 1
    })

    const parsed = parseSharingPreferences(await db.preferences.toArray())
    expect(parsed.roles).toEqual({ 'space-1': 'member' })
    expect([...parsed.readOnly]).toEqual(['space-1'])

    await clearSpaceReadOnly(db, 'space-1')
    expect(
      parseSharingPreferences(await db.preferences.toArray()).readOnly.size
    ).toBe(0)

    await clearSpaceSharingState(db, 'space-1')
    const cleared = parseSharingPreferences(await db.preferences.toArray())
    expect(cleared.roles).toEqual({})
    expect(cleared.readOnly.size).toBe(0)
    expect(await loadSpaceShare(db, 'space-1')).toBeNull()
  })

  it('reads sharing state from prefix ranges and ignores sync markers', async () => {
    await db.preferences.clear()
    await saveSpaceRole(db, 'space-1', 'member')
    await markSpaceReadOnly(db, 'space-2')
    await db.preferences.put(
      { key: 'space_share:space-3', value: '{}' },
      'space_share:space-3'
    )
    await db.preferences.put(
      { key: 'doc_sync:doc-1', value: '{}' },
      'doc_sync:doc-1'
    )

    expect(await loadSharingPreferences(db)).toEqual({
      roles: { 'space-1': 'member' },
      readOnly: new Set(['space-2'])
    })
    expect(await loadSpaceRoleIds(db)).toEqual(new Set(['space-1']))
    expect(await loadLocalSharedSpaceIds(db)).toEqual(
      new Set(['space-1', 'space-3'])
    )

    await db.preferences.clear()
  })
})

describe('local Space share rewrap', () => {
  it('re-wraps local Space DEKs from the old to the new passphrase key', async () => {
    const oldWrappingKey = await makeWrappingKey()
    const nextWrappingKey = await makeWrappingKey()
    const dek = await generateSpaceDek()
    await saveSpaceShare(db, {
      spaceId: SPACE.id,
      remoteId: SPACE.id,
      alias: 'blue fox',
      dekEpoch: 2,
      wrappedDek: await wrapSpaceDek(dek, oldWrappingKey),
      invitationId: null,
      invitationToken: null,
      createdAt: 1,
      updatedAt: 1
    })
    const before = (await loadSpaceShare(db, SPACE.id))!

    const prepared = await prepareSpaceShareRewrap(
      db,
      oldWrappingKey,
      nextWrappingKey
    )
    expect((await loadSpaceShare(db, SPACE.id))?.wrappedDek).toBe(
      before.wrappedDek
    )

    await applySpaceShareRewrap(db, prepared)
    const after = (await loadSpaceShare(db, SPACE.id))!
    expect(after.wrappedDek).not.toBe(before.wrappedDek)
    expect(after.dekEpoch).toBe(2)
    const recovered = await unwrapSpaceDek(after.wrappedDek, nextWrappingKey)
    expect(await crypto.subtle.exportKey('raw', recovered)).toEqual(
      await crypto.subtle.exportKey('raw', dek)
    )
    await expect(
      unwrapSpaceDek(after.wrappedDek, oldWrappingKey)
    ).rejects.toThrow()
  })

  it('aborts before writing when a local share cannot be unwrapped', async () => {
    const wrappingKey = await makeWrappingKey()
    const wrongKey = await makeWrappingKey()
    const dek = await generateSpaceDek()
    await saveSpaceShare(db, {
      spaceId: SPACE.id,
      remoteId: SPACE.id,
      alias: 'blue fox',
      dekEpoch: 1,
      wrappedDek: await wrapSpaceDek(dek, wrappingKey),
      invitationId: null,
      invitationToken: null,
      createdAt: 1,
      updatedAt: 1
    })
    const before = (await loadSpaceShare(db, SPACE.id))!

    await expect(
      prepareSpaceShareRewrap(db, wrongKey, wrappingKey)
    ).rejects.toThrow()
    expect((await loadSpaceShare(db, SPACE.id))?.wrappedDek).toBe(
      before.wrappedDek
    )
  })
})

describe('rotation', () => {
  it('rotates the DEK and reseals the name when removing a member and rotating the key', async () => {
    const fake = new FakeSharingSupabase()
    const ctx = await context(fake)
    fake.rpcResults.set('create_space', SPACE.id)
    await seedMembers(fake)
    const { share } = await ensureSpaceShared(ctx)

    const afterRemove = await removeShareMember(ctx, share, 'm-member')
    expect(afterRemove.dekEpoch).toBe(2)
    expect(afterRemove.wrappedDek).not.toBe(share.wrappedDek)
    const removeCall = fake.rpcCalls.find((entry) => entry.fn === 'remove_member')
    expect(removeCall?.args?.p_expected_epoch).toBe(1)

    // The resealed metadata must open with the new DEK and the new epoch, or a
    // member who joins after the rotation sees an unreadable Space name.
    const removeDek = await unwrapSpaceDek(afterRemove.wrappedDek, ctx.wrappingKey)
    expect(
      await openSpaceMetadata(
        removeDek,
        removeCall?.args?.p_encrypted_metadata as string,
        2
      )
    ).toEqual({ name: SPACE.name, color: SPACE.color })

    const afterRotate = await rotateShareKey(ctx, afterRemove)
    expect(afterRotate.dekEpoch).toBe(3)
    expect(afterRotate.invitationId).toBeNull()

    const rotateCall = fake.rpcCalls.find(
      (entry) => entry.fn === 'rotate_space_key'
    )
    const rotateDek = await unwrapSpaceDek(afterRotate.wrappedDek, ctx.wrappingKey)
    expect(
      await openSpaceMetadata(
        rotateDek,
        rotateCall?.args?.p_encrypted_metadata as string,
        3
      )
    ).toEqual({ name: SPACE.name, color: SPACE.color })
  })
})
