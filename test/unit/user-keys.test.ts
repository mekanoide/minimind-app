import { describe, expect, it } from 'vite-plus/test'
import {
  isPassphraseKeyRow,
  isSeedKeyRow,
  passphraseKeyRecord,
  seedKeyRecord
} from '../../app/services/user-keys'

describe('user_keys formats', () => {
  it('classifies seed and passphrase key rows by version', () => {
    expect(isSeedKeyRow({ key_version: 1 })).toBe(true)
    expect(isPassphraseKeyRow({ key_version: 1 })).toBe(false)
    expect(isSeedKeyRow({ key_version: 4 })).toBe(false)
    expect(isPassphraseKeyRow({ key_version: 4 })).toBe(true)
    expect(isSeedKeyRow(null)).toBe(false)
  })

  it('builds the seed and passphrase record shapes', () => {
    expect(seedKeyRecord('user-1', 'wrapped')).toMatchObject({
      user_id: 'user-1',
      wrapped_key: 'wrapped',
      algorithm: 'AES-KW',
      key_version: 1
    })
    expect(passphraseKeyRecord('user-1', 'salt.wrapped')).toMatchObject({
      user_id: 'user-1',
      wrapped_key: 'salt.wrapped',
      algorithm: 'PBKDF2-AES-KW',
      key_version: 4
    })
  })
})
