import {
  encryptWithPassphrase,
  decryptWithPassphrase,
  deriveRecoveryId
} from '~/utils/crypto'

/**
 * Composable for seed recovery via an optional passphrase.
 *
 * The user sets a memorable passphrase. The seed is encrypted with a key
 * derived from the passphrase (PBKDF2 + AES-GCM) and the encrypted blob
 * is stored on the server indexed by a deterministic `recovery_id`
 * (also derived from the passphrase via PBKDF2).
 *
 * Recovery flow: user enters passphrase → derive recovery_id → fetch blob
 * from server → decrypt → get seed → normal login via useAuth.
 *
 * No personal data is stored. The server only holds an opaque ID and an
 * encrypted blob that it cannot decrypt.
 */
export function useRecovery() {
  const supabase = useSupabaseClient()

  /**
   * Creates or updates a recovery backup for the user's seed.
   *
   * @param seed - The seed phrase to back up.
   * @param passphrase - The user-chosen recovery passphrase.
   */
  async function createRecoveryBackup(
    seed: string,
    passphrase: string
  ): Promise<void> {
    const recoveryId = await deriveRecoveryId(passphrase)
    const encryptedSeed = await encryptWithPassphrase(seed, passphrase)

    const { error } = await supabase.from('recovery_backups').upsert(
      {
        recovery_id: recoveryId,
        encrypted_seed: encryptedSeed,
        algorithm: 'PBKDF2-AES-GCM'
      },
      { onConflict: 'recovery_id' }
    )

    if (error) {
      throw new Error(`Failed to create recovery backup: ${error.message}`)
    }
  }

  /**
   * Recovers a seed phrase using a recovery passphrase.
   *
   * @param passphrase - The recovery passphrase.
   * @returns The decrypted seed phrase, or null if not found or wrong passphrase.
   */
  async function recoverSeed(passphrase: string): Promise<string | null> {
    const recoveryId = await deriveRecoveryId(passphrase)

    const { data, error } = await supabase
      .from('recovery_backups')
      .select('encrypted_seed')
      .eq('recovery_id', recoveryId)
      .maybeSingle()

    if (error) {
      throw new Error(`Failed to fetch recovery backup: ${error.message}`)
    }

    if (!data) return null

    try {
      return await decryptWithPassphrase(data.encrypted_seed, passphrase)
    } catch {
      // Decryption failure — wrong passphrase or corrupted data
      return null
    }
  }

  /**
   * Checks if a recovery backup exists for a given passphrase.
   *
   * @param passphrase - The recovery passphrase.
   */
  async function hasRecoveryBackup(passphrase: string): Promise<boolean> {
    const recoveryId = await deriveRecoveryId(passphrase)

    const { data } = await supabase
      .from('recovery_backups')
      .select('id')
      .eq('recovery_id', recoveryId)
      .maybeSingle()

    return data !== null
  }

  /**
   * Deletes the recovery backup for a given passphrase.
   *
   * @param passphrase - The recovery passphrase.
   */
  async function deleteRecoveryBackup(passphrase: string): Promise<void> {
    const recoveryId = await deriveRecoveryId(passphrase)

    const { error } = await supabase
      .from('recovery_backups')
      .delete()
      .eq('recovery_id', recoveryId)

    if (error) {
      throw new Error(`Failed to delete recovery backup: ${error.message}`)
    }
  }

  return {
    createRecoveryBackup,
    recoverSeed,
    hasRecoveryBackup,
    deleteRecoveryBackup
  }
}
