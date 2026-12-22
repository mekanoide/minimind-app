import type { AccountSupabaseClient } from '~/services/account'
import {
  commitPassphraseRotation,
  preparePassphraseRotation
} from '~/services/account'
import {
  applySpaceShareRewrap,
  prepareSpaceShareRewrap
} from '~/services/space-sharing'
import { loadPassphraseKey } from '~/utils/passphrase-cache'

/**
 * Rotates the six-word passphrase of an active OTP account.
 *
 * The account DEK and sharing identity are re-wrapped under the new passphrase
 * without re-encrypting any content. Local Space DEK wrappers are prepared
 * before the server commit so a broken local record aborts the rotation with
 * the old passphrase still valid.
 */
export function usePassphraseRotation() {
  const supabase = useSupabaseClient()
  const client = supabase as unknown as AccountSupabaseClient
  const database = useDatabase().db
  const spaceSync = useSpaceContentSync()

  async function rotatePassphrase(newPassphrase: string): Promise<void> {
    const { getKeyFromSession } = useEncryption()
    const dek = await getKeyFromSession()
    if (!dek) throw new Error('encryption_key_missing')

    const currentWrappingKey = await loadPassphraseKey()
    if (!currentWrappingKey) throw new Error('passphrase_cache_missing')

    const prepared = await preparePassphraseRotation(
      client,
      dek,
      currentWrappingKey,
      newPassphrase
    )
    const rewrappedShares = await prepareSpaceShareRewrap(
      database,
      currentWrappingKey,
      prepared.wrappingKey
    )

    await commitPassphraseRotation(client, prepared)
    try {
      await applySpaceShareRewrap(database, rewrappedShares)
    } finally {
      spaceSync.resetKeys()
    }

    void spaceSync.syncAll({ announce: false })
  }

  return { rotatePassphrase }
}
