import type {
  MembershipKey,
  SharingIdentity,
  SharingSupabaseClient
} from './sharing'
import { listMembershipKeys, unlockSharingIdentity } from './sharing'
import { unwrapDekForRecipient } from '../utils/sharing-crypto'

type KeyringEntry = {
  privateKey: CryptoKey
  epochs: Map<number, CryptoKey>
  currentEpoch: number
}

export type SpaceKeyCacheDeps = {
  client: SharingSupabaseClient
  loadWrappingKey: () => Promise<CryptoKey | null>
}

export type SpaceKeyCache = {
  getWrappingKey: () => Promise<CryptoKey | null>
  getIdentity: (
    userId: string,
    wrappingKey: CryptoKey
  ) => Promise<SharingIdentity>
  getKeyring: (
    spaceId: string,
    epoch: number,
    privateKey: CryptoKey
  ) => Promise<Map<number, CryptoKey>>
  invalidate: (spaceId?: string) => void
  clear: () => void
}

/**
 * In-memory key material for one signed-in session.
 *
 * The wrapping key, unlocked identity and per-Space DEKs are reused across
 * sync passes and open documents instead of being reloaded and unwrapped each
 * time. Epoch is revalidated by callers; a missing epoch forces a fresh read
 * of the account's membership keys. `stop()` clears everything; nothing is
 * persisted here.
 */
export function createSpaceKeyCache(deps: SpaceKeyCacheDeps): SpaceKeyCache {
  const { client, loadWrappingKey } = deps

  let wrappingKeyPromise: Promise<CryptoKey | null> | null = null
  let identity: { userId: string; promise: Promise<SharingIdentity> } | null =
    null
  let membershipRowsPromise: Promise<MembershipKey[]> | null = null
  const keyrings = new Map<string, KeyringEntry>()

  function loadMemberships(refresh = false): Promise<MembershipKey[]> {
    if (refresh) membershipRowsPromise = null
    if (!membershipRowsPromise) {
      membershipRowsPromise = listMembershipKeys(client).catch((cause) => {
        membershipRowsPromise = null
        throw cause
      })
    }
    return membershipRowsPromise
  }

  async function addSpaceKeys(
    entry: KeyringEntry,
    spaceId: string,
    privateKey: CryptoKey,
    refresh = false
  ): Promise<void> {
    const rows = (await loadMemberships(refresh)).filter(
      (row) => row.space_id === spaceId
    )
    const missing = rows.filter((row) => !entry.epochs.has(row.dek_epoch))
    const unwrapped = await Promise.all(
      missing.map(async (row) => ({
        epoch: row.dek_epoch,
        key: await unwrapDekForRecipient(row.wrapped_dek, privateKey)
      }))
    )
    for (const { epoch, key } of unwrapped) {
      entry.epochs.set(epoch, key)
    }
  }

  function getWrappingKey(): Promise<CryptoKey | null> {
    if (!wrappingKeyPromise) {
      wrappingKeyPromise = loadWrappingKey().catch((cause) => {
        wrappingKeyPromise = null
        throw cause
      })
    }
    return wrappingKeyPromise
  }

  function getIdentity(
    userId: string,
    wrappingKey: CryptoKey
  ): Promise<SharingIdentity> {
    if (!identity || identity.userId !== userId) {
      identity = {
        userId,
        promise: unlockSharingIdentity(client, userId, wrappingKey).catch(
          (cause) => {
            identity = null
            throw cause
          }
        )
      }
    }
    return identity.promise
  }

  async function getKeyring(
    spaceId: string,
    epoch: number,
    privateKey: CryptoKey
  ): Promise<Map<number, CryptoKey>> {
    let entry = keyrings.get(spaceId)
    if (!entry || entry.privateKey !== privateKey) {
      entry = { privateKey, epochs: new Map(), currentEpoch: 0 }
      keyrings.set(spaceId, entry)
    }
    if (entry.currentEpoch === epoch && entry.epochs.has(epoch)) {
      return new Map(entry.epochs)
    }

    await addSpaceKeys(entry, spaceId, privateKey)
    if (!entry.epochs.has(epoch)) {
      // A rotation or a newly joined Space: refresh the account key list once.
      await addSpaceKeys(entry, spaceId, privateKey, true)
    }
    entry.currentEpoch = epoch
    return new Map(entry.epochs)
  }

  function invalidate(spaceId?: string): void {
    membershipRowsPromise = null
    if (spaceId === undefined) {
      keyrings.clear()
      return
    }
    keyrings.delete(spaceId)
  }

  function clear(): void {
    wrappingKeyPromise = null
    identity = null
    membershipRowsPromise = null
    keyrings.clear()
  }

  return {
    getWrappingKey,
    getIdentity,
    getKeyring,
    invalidate,
    clear
  }
}
