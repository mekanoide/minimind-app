/**
 * `user_keys` row formats.
 *
 * `key_version` semantics: 1 = legacy seed-wrapped DEK, 4 = passphrase-wrapped
 * DEK (2 and 3 are reserved historical values with no client writer). Both
 * shapes stay readable forever; these adapters keep the format in one place.
 */
export const SEED_KEY_VERSION = 1
export const SEED_KEY_ALGORITHM = 'AES-KW'
export const OTP_KEY_VERSION = 4
export const OTP_KEY_ALGORITHM = 'PBKDF2-AES-KW'

export type UserKeyRow = {
  wrapped_key: string
  algorithm: string
  key_version: number
}

export type UserKeyRecord = UserKeyRow & {
  user_id: string
  updated_at: string
}

export function isSeedKeyRow(
  row: Pick<UserKeyRow, 'key_version'> | null
): boolean {
  return row !== null && row.key_version < OTP_KEY_VERSION
}

export function isPassphraseKeyRow(
  row: Pick<UserKeyRow, 'key_version'> | null
): boolean {
  return row !== null && row.key_version === OTP_KEY_VERSION
}

export function seedKeyRecord(
  userId: string,
  wrappedKey: string
): UserKeyRecord {
  return {
    user_id: userId,
    wrapped_key: wrappedKey,
    algorithm: SEED_KEY_ALGORITHM,
    key_version: SEED_KEY_VERSION,
    updated_at: new Date().toISOString()
  }
}

export function passphraseKeyRecord(
  userId: string,
  wrappedKey: string
): UserKeyRecord {
  return {
    user_id: userId,
    wrapped_key: wrappedKey,
    algorithm: OTP_KEY_ALGORITHM,
    key_version: OTP_KEY_VERSION,
    updated_at: new Date().toISOString()
  }
}
