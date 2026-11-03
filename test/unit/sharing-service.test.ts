import { describe, it, expect } from 'vitest'
import { derivePassphraseKey } from '../../app/utils/crypto'
import {
  exportPublicKey,
  generateIdentityKeypair,
  generateSpaceDek,
  unwrapDekForRecipient
} from '../../app/utils/sharing-crypto'
import {
  buildJoinLink,
  completeJoin,
  createInvitation,
  createSharingIdentity,
  createSpace,
  createSpaceWithDek,
  loadSharingIdentity,
  openJoinEnvelope,
  parseJoinLink,
  removeMember,
  requestJoin,
  unlockSharingIdentity
} from '../../app/services/sharing'
import { FakeSharingSupabase } from '../helpers/fakeSharingSupabase'

const PASSPHRASE = 'abandon ability able about above absent'

async function makeWrappingKey(): Promise<CryptoKey> {
  return derivePassphraseKey(
    PASSPHRASE,
    crypto.getRandomValues(new Uint8Array(16))
  )
}

async function encryptText(dek: CryptoKey, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    dek,
    new TextEncoder().encode(text)
  )
  return { iv, ciphertext }
}

async function decryptText(
  dek: CryptoKey,
  iv: Uint8Array,
  ciphertext: ArrayBuffer
): Promise<string> {
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, dek, ciphertext)
  return new TextDecoder().decode(plaintext)
}

describe('createSpace', () => {
  it('calls create_space with the owner key material', async () => {
    const fake = new FakeSharingSupabase()
    fake.rpcResults.set('create_space', 'space-1')

    const spaceId = await createSpace(fake, {
      encryptedMetadata: 'meta',
      alias: 'blue fox',
      publicKey: 'public-key',
      wrappedDek: 'wrapped-dek'
    })

    expect(spaceId).toBe('space-1')
    expect(fake.rpcCalls[0]).toEqual({
      fn: 'create_space',
      args: {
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
    const owner = await generateIdentityKeypair()
    const publicKey = await exportPublicKey(owner.publicKey)

    const result = await createSpaceWithDek(fake, {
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
  it('creates, opens and completes a join', async () => {
    const fake = new FakeSharingSupabase()
    const invitee = await generateIdentityKeypair()
    const inviteePublic = await exportPublicKey(invitee.publicKey)
    const dek = await generateSpaceDek()
    fake.rpcResults.set('create_invitation', 'ignored')

    const invitation = await createInvitation(fake, {
      spaceId: 'space-1',
      dek,
      dekEpoch: 1,
      maxUses: 5,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString()
    })

    expect(invitation.invitationId).toBeTruthy()
    expect(invitation.token).toMatch(/^[A-Za-z0-9_-]+$/)
    const createArgs = fake.rpcCalls[0]!.args as Record<string, unknown>
    expect(createArgs.p_invitation_id).toBe(invitation.invitationId)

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
})

describe('revocation', () => {
  it('wraps the new DEK to each remaining membership', async () => {
    const fake = new FakeSharingSupabase()
    const first = await generateIdentityKeypair()
    const second = await generateIdentityKeypair()
    const newDek = await generateSpaceDek()

    await removeMember(fake, {
      spaceId: 'space-1',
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
      ]
    })

    const args = fake.rpcCalls[0]!.args as {
      p_wraps: Array<{ membership_id: string; wrapped_dek: string }>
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
  })
})

describe('identity storage', () => {
  it('creates, loads and unlocks the identity', async () => {
    const fake = new FakeSharingSupabase()
    const key = await makeWrappingKey()

    const created = await createSharingIdentity(fake, 'user-1', key)
    const stored = await loadSharingIdentity(fake, 'user-1')
    expect(stored.publicKey).toBe(created.publicKey)
    expect(stored.wrappedPrivateKey).toBeTruthy()

    const unlocked = await unlockSharingIdentity(fake, 'user-1', key)
    expect(unlocked.publicKey).toBe(created.publicKey)
    expect(unlocked.privateKey.type).toBe('private')
  })
})

describe('join links', () => {
  it('builds and parses a link', () => {
    const link = buildJoinLink('https://app.test', {
      invitationId: 'inv-1',
      token: 'tok-1'
    })
    expect(link).toBe('https://app.test/join#inv-1:tok-1')
    expect(parseJoinLink(link)).toEqual({
      invitationId: 'inv-1',
      token: 'tok-1'
    })
    expect(parseJoinLink('bad')).toBeNull()
  })
})
