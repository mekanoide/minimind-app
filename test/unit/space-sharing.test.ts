import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vite-plus/test'
import {
  ensureSpaceShared,
  loadSpaceShare,
  loadSpaceSharing,
  rotateShareLink,
  approveShareRequest,
  rejectShareRequest,
  removeShareMember,
  rotateShareKey
} from '../../app/services/space-sharing'
import { getLocalDatabase } from '../../app/services/db'
import { FakeSharingSupabase } from '../helpers/fakeSharingSupabase'
import { makeWrappingKey } from '../helpers/sharingTestCrypto'
import {
  exportPublicKey,
  fingerprintHash,
  generateSpaceDek,
  generateX25519Keypair,
  wrapDekForRecipient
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
    const ctx = await context(fake)
    fake.rpcResults.set('create_space', SPACE.id)
    await seedMembers(fake)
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
    expect(first.isOwner).toBe(true)
    expect(first.members).toHaveLength(2)
    expect(first.members[0]?.isYou).toBe(true)
    expect(first.members[0]?.fingerprint.split(' ')).toHaveLength(4)
    expect(first.requests).toHaveLength(1)
    expect(first.activeLink).toBeNull()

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

describe('rotation', () => {
  it('rotates the DEK when removing a member and when rotating the key', async () => {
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

    const afterRotate = await rotateShareKey(ctx, afterRemove)
    expect(afterRotate.dekEpoch).toBe(3)
    expect(afterRotate.invitationId).toBeNull()
  })
})
