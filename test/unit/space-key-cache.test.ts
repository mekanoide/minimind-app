import { describe, expect, it } from 'vite-plus/test'
import { createSharingIdentity } from '../../app/services/sharing'
import { createSpaceKeyCache } from '../../app/services/space-key-cache'
import {
  generateSpaceDek,
  wrapDekForRecipient
} from '../../app/utils/sharing-crypto'
import { FakeSharingSupabase } from '../helpers/fakeSharingSupabase'
import { makeWrappingKey } from '../helpers/sharingTestCrypto'

async function setup() {
  const fake = new FakeSharingSupabase()
  const wrappingKey = await makeWrappingKey()
  const identity = await createSharingIdentity(fake, wrappingKey)
  const cache = createSpaceKeyCache({
    client: fake,
    loadWrappingKey: async () => wrappingKey
  })
  return { fake, wrappingKey, identity, cache }
}

async function addMembershipKey(
  fake: FakeSharingSupabase,
  publicKey: string,
  epoch: number
): Promise<void> {
  const dek = await generateSpaceDek()
  await fake.from('membership_keys').upsert(
    {
      space_id: 'space-1',
      user_id: 'user-1',
      dek_epoch: epoch,
      wrapped_dek: await wrapDekForRecipient(dek, publicKey),
      algorithm: 'ECDH-HKDF-AES-KW'
    },
    { onConflict: 'dek_epoch' }
  )
}

describe('SpaceKeyCache', () => {
  it('loads the wrapping key once and reuses the unlocked identity', async () => {
    const fake = new FakeSharingSupabase()
    const wrappingKey = await makeWrappingKey()
    let loads = 0
    const cache = createSpaceKeyCache({
      client: fake,
      loadWrappingKey: async () => {
        loads++
        return wrappingKey
      }
    })
    await createSharingIdentity(fake, wrappingKey)

    const firstKey = await cache.getWrappingKey()
    const secondKey = await cache.getWrappingKey()
    expect(firstKey).toBe(wrappingKey)
    expect(secondKey).toBe(wrappingKey)
    expect(loads).toBe(1)

    fake.selectCalls.length = 0
    const firstIdentity = await cache.getIdentity('user-1', wrappingKey)
    const secondIdentity = await cache.getIdentity('user-1', wrappingKey)
    expect(secondIdentity).toBe(firstIdentity)
    expect(fake.selectCalls).toHaveLength(2)
  })

  it('unwraps each keyring once and refreshes it when the epoch rotates', async () => {
    const { fake, identity, cache } = await setup()
    await addMembershipKey(fake, identity.publicKey, 1)

    const first = await cache.getKeyring('space-1', 1, identity.privateKey)
    expect([...first.keys()]).toEqual([1])

    fake.selectCalls.length = 0
    const repeated = await cache.getKeyring('space-1', 1, identity.privateKey)
    expect([...repeated.keys()]).toEqual([1])
    expect(fake.selectCalls).toHaveLength(0)

    await addMembershipKey(fake, identity.publicKey, 2)
    const rotated = await cache.getKeyring('space-1', 2, identity.privateKey)
    expect([...rotated.keys()].sort()).toEqual([1, 2])
    expect(
      fake.queryLog.some((query) => query.table === 'membership_keys')
    ).toBe(true)
  })

  it('clears cached material on logout and invalidates one Space on rotation', async () => {
    const { fake, identity, cache } = await setup()
    await addMembershipKey(fake, identity.publicKey, 1)
    await cache.getKeyring('space-1', 1, identity.privateKey)
    await cache.getIdentity('user-1', await cache.getWrappingKey()!)

    cache.invalidate('space-1')
    fake.selectCalls.length = 0
    await cache.getKeyring('space-1', 1, identity.privateKey)
    expect(
      fake.queryLog.some((query) => query.table === 'membership_keys')
    ).toBe(true)

    cache.clear()
    fake.selectCalls.length = 0
    await cache.getIdentity('user-1', await cache.getWrappingKey()!)
    expect(
      fake.selectCalls.some((call) => call.table === 'profiles')
    ).toBe(true)
  })
})
