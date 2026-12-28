import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vite-plus/test'
import {
  adoptJoinedSpace,
  bootstrapSharedSpaces,
  leaveSharedSpace
} from '../../app/services/shared-spaces'
import type { SharedSpacesContext } from '../../app/services/shared-spaces'
import { getLocalDatabase } from '../../app/services/db'
import { createSharingIdentity } from '../../app/services/sharing'
import { loadSpaceShare } from '../../app/services/space-sharing'
import { FakeSharingSupabase } from '../helpers/fakeSharingSupabase'
import { makeWrappingKey } from '../helpers/sharingTestCrypto'
import {
  generateSpaceDek,
  openSpaceMetadata,
  sealSpaceMetadata,
  unwrapSpaceDek,
  wrapDekForRecipient
} from '../../app/utils/sharing-crypto'

const db = getLocalDatabase()
const SPACE_ID = 'space-1'
const MEMBERSHIP_ID = 'm-1'

type SeededSpace = {
  ctx: SharedSpacesContext
  fake: FakeSharingSupabase
  dek: CryptoKey
  sealed: string
}

/**
 * A member's device: an identity on the server, a Space DEK wrapped to it, and
 * the Space name sealed with that DEK at epoch 1.
 */
async function seedMemberSpace(): Promise<SeededSpace> {
  const fake = new FakeSharingSupabase()
  const wrappingKey = await makeWrappingKey()
  const identity = await createSharingIdentity(fake, wrappingKey)
  const dek = await generateSpaceDek()
  const sealed = await sealSpaceMetadata(dek, { name: 'Work', color: 'blue' }, 1)

  fake.tables.set(
    'memberships',
    new Map([
      [
        MEMBERSHIP_ID,
        {
          id: MEMBERSHIP_ID,
          space_id: SPACE_ID,
          user_id: 'user-1',
          role: 'member',
          alias: 'green owl'
        }
      ]
    ])
  )
  fake.tables.set(
    'membership_keys',
    new Map([
      [
        'mk-1',
        {
          space_id: SPACE_ID,
          user_id: 'user-1',
          dek_epoch: 1,
          wrapped_dek: await wrapDekForRecipient(dek, identity.publicKey),
          algorithm: 'ECDH-HKDF-AES-KW'
        }
      ]
    ])
  )
  fake.tables.set(
    'spaces',
    new Map([
      ['space-1', { id: SPACE_ID, dek_epoch: 1, encrypted_metadata: sealed, sharing_enabled: true }]
    ])
  )

  return {
    fake,
    dek,
    sealed,
    ctx: {
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey
    }
  }
}

beforeEach(async () => {
  await db.spaces.clear()
  await db.preferences.clear()
})

describe('bootstrapSharedSpaces', () => {
  it('materialises a joined Space from the sealed server metadata', async () => {
    const { ctx, fake, dek } = await seedMemberSpace()

    const result = await bootstrapSharedSpaces(ctx)

    expect(result).toEqual({ materialized: 1, updated: 0, skipped: false })
    expect(fake.rpcCalls.some((call) => call.fn === 'create_space')).toBe(false)

    const space = await db.spaces.get(SPACE_ID)
    expect(space).toMatchObject({
      id: SPACE_ID,
      name: 'Work',
      color: 'blue',
      isDefault: false,
      deletedAt: null
    })

    expect(await db.preferences.get(`space_role:${SPACE_ID}`)).toEqual({
      key: `space_role:${SPACE_ID}`,
      value: 'member'
    })
    expect(await db.preferences.get(`space_read_only:${SPACE_ID}`)).toBeUndefined()

    const share = await loadSpaceShare(db, SPACE_ID)
    expect(share).toMatchObject({
      spaceId: SPACE_ID,
      remoteId: SPACE_ID,
      alias: 'green owl',
      dekEpoch: 1
    })
    // The local DEK still opens the sealed name: a reload can decrypt it.
    const localDek = await unwrapSpaceDek(share!.wrappedDek, ctx.wrappingKey)
    const sealed = (await fake.from('spaces').eq('id', SPACE_ID).maybeSingle())
      .data as { encrypted_metadata: string }
    expect(await openSpaceMetadata(localDek, sealed.encrypted_metadata, 1)).toEqual(
      { name: 'Work', color: 'blue' }
    )
    // ...and it is the same DEK the membership key unwraps to.
    const message = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: new Uint8Array(12) },
      dek,
      new TextEncoder().encode('shared')
    )
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(12) },
      localDek,
      message
    )
    expect(new TextDecoder().decode(plaintext)).toBe('shared')
  })

  it('materialises a published personal Space without marking it shared', async () => {
    const { ctx, fake } = await seedMemberSpace()
    fake.tables.set(
      'spaces',
      new Map([
        [
          SPACE_ID,
          {
            id: SPACE_ID,
            dek_epoch: 1,
            encrypted_metadata: (await fake.from('spaces').eq('id', SPACE_ID).maybeSingle()).data
              ?.encrypted_metadata,
            sharing_enabled: false
          }
        ]
      ])
    )

    const result = await bootstrapSharedSpaces(ctx)

    expect(result.materialized).toBe(1)
    expect(await db.spaces.get(SPACE_ID)).toBeTruthy()
    // The local share record restores the DEK; the Space is not shared.
    expect(await loadSpaceShare(db, SPACE_ID)).toBeTruthy()
    expect(await db.preferences.get(`space_role:${SPACE_ID}`)).toBeUndefined()
  })

  it('keeps a personal Space the user deleted instead of resurrecting it', async () => {
    const { ctx, fake, sealed } = await seedMemberSpace()
    fake.tables.set(
      'memberships',
      new Map([
        [
          MEMBERSHIP_ID,
          {
            id: MEMBERSHIP_ID,
            space_id: SPACE_ID,
            user_id: 'user-1',
            role: 'owner',
            alias: 'green owl'
          }
        ]
      ])
    )
    fake.tables.set(
      'spaces',
      new Map([
        [
          SPACE_ID,
          {
            id: SPACE_ID,
            dek_epoch: 1,
            encrypted_metadata: sealed,
            sharing_enabled: false
          }
        ]
      ])
    )
    await bootstrapSharedSpaces(ctx)

    // Deleting an unshared personal Space is local: the server row is only its
    // publication. The next boot must not bring it back.
    const deletedAt = Date.now()
    await db.spaces.update(SPACE_ID, { deletedAt, updatedAt: deletedAt })
    expect((await db.spaces.get(SPACE_ID))?.deletedAt).toBe(deletedAt)

    const result = await bootstrapSharedSpaces(ctx)

    expect(result.updated).toBe(1)
    expect((await db.spaces.get(SPACE_ID))?.deletedAt).toBe(deletedAt)
  })

  it('keeps an owner Space the user deleted even when the server marks it shared', async () => {
    const { ctx, fake, sealed } = await seedMemberSpace()
    fake.tables.set(
      'memberships',
      new Map([
        [
          MEMBERSHIP_ID,
          {
            id: MEMBERSHIP_ID,
            space_id: SPACE_ID,
            user_id: 'user-1',
            role: 'owner',
            alias: 'green owl'
          }
        ]
      ])
    )
    // The 2026-11-25 migration backfilled every pre-existing Space as shared,
    // so a personal Space can carry sharing_enabled = true without ever having
    // been shared. The owner's local delete still wins on the next boot.
    fake.tables.set(
      'spaces',
      new Map([
        [
          SPACE_ID,
          {
            id: SPACE_ID,
            dek_epoch: 1,
            encrypted_metadata: sealed,
            sharing_enabled: true
          }
        ]
      ])
    )
    await bootstrapSharedSpaces(ctx)

    const deletedAt = Date.now()
    await db.spaces.update(SPACE_ID, { deletedAt, updatedAt: deletedAt })
    const result = await bootstrapSharedSpaces(ctx)

    expect(result.updated).toBe(1)
    expect((await db.spaces.get(SPACE_ID))?.deletedAt).toBe(deletedAt)
  })

  it('does not materialise a Space the account deleted on another device', async () => {
    const { ctx, fake, sealed } = await seedMemberSpace()
    fake.tables.set(
      'spaces',
      new Map([
        [
          SPACE_ID,
          {
            id: SPACE_ID,
            dek_epoch: 1,
            encrypted_metadata: sealed,
            sharing_enabled: true,
            deleted_at: new Date().toISOString()
          }
        ]
      ])
    )

    const result = await bootstrapSharedSpaces(ctx)

    expect(result).toEqual({ materialized: 0, updated: 0, skipped: false })
    expect(await db.spaces.get(SPACE_ID)).toBeUndefined()
  })

  it('applies a remote tombstone to a Space that is already local', async () => {
    const { ctx, fake, sealed } = await seedMemberSpace()
    await bootstrapSharedSpaces(ctx)

    const deletedAt = Date.parse('2026-11-27T10:00:00.000Z')
    fake.tables.set(
      'spaces',
      new Map([
        [
          SPACE_ID,
          {
            id: SPACE_ID,
            dek_epoch: 1,
            encrypted_metadata: sealed,
            sharing_enabled: true,
            deleted_at: new Date(deletedAt).toISOString()
          }
        ]
      ])
    )

    await bootstrapSharedSpaces(ctx)

    expect((await db.spaces.get(SPACE_ID))?.deletedAt).toBe(deletedAt)
  })

  it('keeps a member Space the user deleted from coming back on boot', async () => {
    const { ctx } = await seedMemberSpace()
    await bootstrapSharedSpaces(ctx)

    const deletedAt = Date.now()
    await db.spaces.update(SPACE_ID, { deletedAt, updatedAt: deletedAt })
    const result = await bootstrapSharedSpaces(ctx)

    // The membership still exists on the server, but the delete was local: the
    // boot must not undo it. A re-join is what brings the Space back.
    expect(result.updated).toBe(1)
    expect((await db.spaces.get(SPACE_ID))?.deletedAt).toBe(deletedAt)
  })

  it('updates in place on the next start instead of duplicating the Space', async () => {
    const { ctx } = await seedMemberSpace()

    await bootstrapSharedSpaces(ctx)
    const second = await bootstrapSharedSpaces(ctx)

    expect(second).toEqual({ materialized: 0, updated: 1, skipped: false })
    expect(await db.spaces.count()).toBe(1)
    expect((await db.spaces.toArray())[0]?.id).toBe(SPACE_ID)
  })

  it('freezes the local copy when the membership is gone', async () => {
    const { ctx, fake } = await seedMemberSpace()
    await bootstrapSharedSpaces(ctx)

    fake.tables.set('memberships', new Map())
    const result = await bootstrapSharedSpaces(ctx)

    expect(result.skipped).toBe(false)
    expect(await db.preferences.get(`space_read_only:${SPACE_ID}`)).toEqual({
      key: `space_read_only:${SPACE_ID}`,
      value: '1'
    })
    expect(await loadSpaceShare(db, SPACE_ID)).toBeNull()
    // The Space and its content stay until the user deletes the copy.
    expect(await db.spaces.get(SPACE_ID)).toBeTruthy()
  })

  it('keeps an owner Space editable locally when its Subscription lapses', async () => {
    const { ctx, fake, sealed } = await seedMemberSpace()
    fake.tables.set(
      'memberships',
      new Map([
        [
          MEMBERSHIP_ID,
          {
            id: MEMBERSHIP_ID,
            space_id: SPACE_ID,
            user_id: 'user-1',
            role: 'owner',
            alias: 'blue fox'
          }
        ]
      ])
    )
    fake.tables.set(
      'spaces',
      new Map([
        [
          SPACE_ID,
          {
            id: SPACE_ID,
            dek_epoch: 1,
            encrypted_metadata: sealed,
            sharing_enabled: true
          }
        ]
      ])
    )
    await bootstrapSharedSpaces(ctx)

    // The owner's Subscription lapses: RLS hides their memberships, but the
    // local copy must stay editable and keep its share record for resubscribe.
    fake.tables.set('memberships', new Map())
    await bootstrapSharedSpaces(ctx)

    expect(
      await db.preferences.get(`space_read_only:${SPACE_ID}`)
    ).toBeUndefined()
    expect(await loadSpaceShare(db, SPACE_ID)).not.toBeNull()
  })

  it('skips without an identity instead of creating a new keypair', async () => {
    const fake = new FakeSharingSupabase()
    const ctx: SharedSpacesContext = {
      client: fake,
      database: db,
      userId: 'user-1',
      wrappingKey: await makeWrappingKey()
    }

    const result = await bootstrapSharedSpaces(ctx)

    expect(result).toEqual({ materialized: 0, updated: 0, skipped: true })
    expect(fake.rpcCalls.some((call) => call.fn === 'upsert_sharing_identity')).toBe(
      false
    )
  })
})

describe('adoptJoinedSpace', () => {
  it('adopts the Space the invitee just joined', async () => {
    const { ctx, dek, sealed } = await seedMemberSpace()
    // The invitee has no local record yet; the DEK came from the envelope.
    const adopted = await adoptJoinedSpace(ctx, {
      spaceId: SPACE_ID,
      membershipId: MEMBERSHIP_ID,
      alias: 'green owl',
      dek,
      epoch: 1
    })

    expect(adopted).toEqual({
      spaceId: SPACE_ID,
      name: 'Work',
      color: 'blue',
      role: 'member',
      membershipId: MEMBERSHIP_ID,
      dekEpoch: 1
    })

    const space = await db.spaces.get(SPACE_ID)
    expect(space).toMatchObject({ name: 'Work', color: 'blue', deletedAt: null })
    const share = await loadSpaceShare(db, SPACE_ID)
    expect(share).toMatchObject({ alias: 'green owl', dekEpoch: 1 })
    // Members never keep a share link.
    expect(share?.invitationId).toBeNull()
    expect(share?.invitationToken).toBeNull()

    const localDek = await unwrapSpaceDek(share!.wrappedDek, ctx.wrappingKey)
    expect(await openSpaceMetadata(localDek, sealed, 1)).toEqual({
      name: 'Work',
      color: 'blue'
    })
  })

  it('revives a Space the user had deleted locally', async () => {
    const { ctx, dek } = await seedMemberSpace()
    await bootstrapSharedSpaces(ctx)

    const deletedAt = Date.now()
    await db.spaces.update(SPACE_ID, { deletedAt, updatedAt: deletedAt })

    await adoptJoinedSpace(ctx, {
      spaceId: SPACE_ID,
      membershipId: MEMBERSHIP_ID,
      alias: 'green owl',
      dek,
      epoch: 1
    })

    expect((await db.spaces.get(SPACE_ID))?.deletedAt).toBeNull()
  })
})

describe('leaveSharedSpace', () => {
  it('leaves on the server and turns the local copy read-only', async () => {
    const { ctx, fake } = await seedMemberSpace()
    await bootstrapSharedSpaces(ctx)

    await leaveSharedSpace(ctx, { spaceId: SPACE_ID, membershipId: MEMBERSHIP_ID })

    expect(fake.rpcCalls.at(-1)).toEqual({
      fn: 'leave_space',
      args: { p_membership_id: MEMBERSHIP_ID }
    })
    expect(await db.preferences.get(`space_read_only:${SPACE_ID}`)).toEqual({
      key: `space_read_only:${SPACE_ID}`,
      value: '1'
    })
    expect(await loadSpaceShare(db, SPACE_ID)).toBeNull()
    expect(await db.spaces.get(SPACE_ID)).toBeTruthy()
  })
})
