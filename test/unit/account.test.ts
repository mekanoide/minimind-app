import { describe, it, expect, afterEach } from 'vite-plus/test'
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import {
  OTP_KEY_ALGORITHM,
  OTP_KEY_VERSION,
  fetchUserKey,
  finalizeAccountConversion,
  isEmailChangeConfirmed,
  emailChangeStatus,
  confirmAccountEmailChange,
  isSeedAccount,
  requestAccountEmailChange,
  requestEmailOtp,
  rewrapDekForConversion,
  rotateAccountPassphrase,
  setupAccountKey,
  signOutAccount,
  unlockAccount,
  verifyEmailOtp
} from '../../app/services/account'
import {
  base64ToArrayBuffer,
  decryptWithKey,
  derivePassphraseKey,
  encryptWithKey
} from '../../app/utils/crypto'
import {
  cachePassphraseKey,
  clearPassphraseKey,
  loadPassphraseKey
} from '../../app/utils/passphrase-cache'
import { generatePassphrase } from '../../app/utils/passphrase'
import {
  exportPublicKey,
  generateX25519Keypair,
  unwrapPrivateKeyWithWrappingKey,
  wrapPrivateKeyWithWrappingKey
} from '../../app/utils/sharing-crypto'
import { FakeAccountSupabase } from '../helpers/fakeAccountSupabase'

const USER_ID = 'user-1'
const PASSPHRASE = 'abandon ability able about above absent'

afterEach(async () => {
  await clearPassphraseKey()
  await Dexie.delete('minimind_passphrase_key_store')
})

describe('email OTP', () => {
  it('sends an OTP for sign-up by default', async () => {
    const fake = new FakeAccountSupabase()
    expect(await requestEmailOtp(fake, 'a@b.c')).toEqual({
      error: null,
      code: null
    })
    expect(fake.authCalls).toEqual(['otp:a@b.c:true'])
  })

  it('can request an OTP without creating a user', async () => {
    const fake = new FakeAccountSupabase()
    await requestEmailOtp(fake, 'a@b.c', false)
    expect(fake.authCalls).toEqual(['otp:a@b.c:false'])
  })

  it('reports an unknown address instead of silently creating it', async () => {
    const fake = new FakeAccountSupabase()
    fake.otpError = {
      message: 'Signups not allowed for otp',
      code: 'otp_disabled'
    }

    // GoTrue answers `otp_disabled` when `shouldCreateUser` is false and the
    // address has no account: the form uses it to ask before starting one.
    expect(await requestEmailOtp(fake, 'a@b.c', false)).toEqual({
      error: 'Signups not allowed for otp',
      code: 'otp_disabled'
    })
  })

  it('verifies the emailed code', async () => {
    const fake = new FakeAccountSupabase()
    expect(await verifyEmailOtp(fake, 'a@b.c', '123456')).toEqual({
      error: null
    })
    expect(fake.authCalls).toEqual(['verify:email:a@b.c:123456'])
  })
})

describe('setupAccountKey', () => {
  it('stores a passphrase-wrapped DEK and caches the wrapping key', async () => {
    const fake = new FakeAccountSupabase()

    const dek = await setupAccountKey(fake, USER_ID, PASSPHRASE)

    const row = await fetchUserKey(fake)
    expect(row).toMatchObject({
      algorithm: OTP_KEY_ALGORITHM,
      key_version: OTP_KEY_VERSION
    })
    expect(row!.wrapped_key.split('.')).toHaveLength(2)
    expect(await loadPassphraseKey()).not.toBeNull()

    const encrypted = await encryptWithKey({ hello: 'world' }, dek)
    expect(await decryptWithKey(encrypted, dek)).toEqual({ hello: 'world' })
  })
})

describe('unlockAccount', () => {
  it('unlocks with the passphrase after the device cache is cleared', async () => {
    const fake = new FakeAccountSupabase()
    const dek = await setupAccountKey(fake, USER_ID, PASSPHRASE)
    const encrypted = await encryptWithKey({ secret: true }, dek)
    await clearPassphraseKey()

    const unlocked = await unlockAccount(fake, PASSPHRASE)
    expect(await decryptWithKey(encrypted, unlocked)).toEqual({ secret: true })
    expect(await loadPassphraseKey()).not.toBeNull()
  })

  it('unlocks with the cached key when no passphrase is given', async () => {
    const fake = new FakeAccountSupabase()
    await setupAccountKey(fake, USER_ID, PASSPHRASE)

    const unlocked = await unlockAccount(fake)
    expect(unlocked.type).toBe('secret')
  })

  it('requires the passphrase when the cache is empty', async () => {
    const fake = new FakeAccountSupabase()
    await setupAccountKey(fake, USER_ID, PASSPHRASE)
    await clearPassphraseKey()

    await expect(unlockAccount(fake)).rejects.toThrow('passphrase_required')
  })

  it('requires the passphrase when the cache holds another account key', async () => {
    const fake = new FakeAccountSupabase()
    await setupAccountKey(fake, USER_ID, PASSPHRASE)

    // A device that cached the wrapping key of a different passphrase: AES-KW
    // fails its integrity check instead of returning a wrong DEK, and the login
    // must fall back to asking for the passphrase.
    const row = await fetchUserKey(fake)
    const salt = base64ToArrayBuffer(row!.wrapped_key.split('.')[0]!)
    await cachePassphraseKey(
      await derivePassphraseKey('wrong horse battery staple', salt)
    )

    await expect(unlockAccount(fake)).rejects.toThrow('passphrase_required')
    // And the passphrase still works on the same device.
    const unlocked = await unlockAccount(fake, PASSPHRASE)
    expect(unlocked.type).toBe('secret')
  })

  it('rejects a wrong passphrase', async () => {
    const fake = new FakeAccountSupabase()
    await setupAccountKey(fake, USER_ID, PASSPHRASE)

    await expect(unlockAccount(fake, 'abandon ability able about above')).rejects.toThrow()
  })

  it('refuses to unlock a seed account until it is converted', async () => {
    const fake = new FakeAccountSupabase()
    fake.tables.set(
      'user_keys',
      new Map([
        [
          JSON.stringify(USER_ID),
          {
            user_id: USER_ID,
            wrapped_key: 'c2FsdA==.d3JhcHBlZA==',
            algorithm: 'AES-KW',
            key_version: 1
          }
        ]
      ])
    )

    await expect(unlockAccount(fake, PASSPHRASE)).rejects.toThrow(
      'seed_account_requires_conversion'
    )
  })
})

describe('isSeedAccount', () => {
  it('identifies seed accounts by their derived anonymous email', async () => {
    const fake = new FakeAccountSupabase()
    fake.currentUser = { email: 'abc123@anon.minimind.es' }

    expect(await isSeedAccount(fake)).toBe(true)
  })

  it('identifies seed accounts by a pre-OTP wrapped key', async () => {
    const fake = new FakeAccountSupabase()
    fake.tables.set(
      'user_keys',
      new Map([
        [
          JSON.stringify(USER_ID),
          {
            user_id: USER_ID,
            wrapped_key: 'c2FsdA==.d3JhcHBlZA==',
            algorithm: 'AES-KW',
            key_version: 1
          }
        ]
      ])
    )
    fake.currentUser = { email: 'real@example.com' }

    expect(await isSeedAccount(fake)).toBe(true)
  })

  it('does not flag a brand-new OTP account', async () => {
    const fake = new FakeAccountSupabase()
    fake.currentUser = { email: 'real@example.com' }

    expect(await isSeedAccount(fake)).toBe(false)
  })

  it('does not flag a converted account', async () => {
    const fake = new FakeAccountSupabase()
    fake.currentUser = { email: 'real@example.com' }
    await setupAccountKey(fake, USER_ID, PASSPHRASE)

    expect(await isSeedAccount(fake)).toBe(false)
  })
})

describe('seed conversion', () => {
  it('re-wraps the existing DEK without re-encrypting content', async () => {
    const fake = new FakeAccountSupabase()
    const original = await setupAccountKey(fake, USER_ID, 'old passphrase')
    const encrypted = await encryptWithKey({ keep: 'me' }, original)

    await rewrapDekForConversion(fake, USER_ID, original, PASSPHRASE)

    const row = await fetchUserKey(fake)
    expect(row!.key_version).toBe(OTP_KEY_VERSION)

    const recovered = await unlockAccount(fake, PASSPHRASE)
    expect(await decryptWithKey(encrypted, recovered)).toEqual({ keep: 'me' })
  })

  it('requests the email change through the auth client', async () => {
    const fake = new FakeAccountSupabase()
    expect(await requestAccountEmailChange(fake, 'real@example.com')).toEqual({
      error: null
    })
    expect(fake.authCalls).toEqual(['update:real@example.com'])
  })

  it('passes the post-confirmation redirect to the auth client', async () => {
    const fake = new FakeAccountSupabase()
    await requestAccountEmailChange(fake, 'real@example.com', 'https://app.example.com/migrate')
    expect(fake.authCalls).toEqual(['update:real@example.com:https://app.example.com/migrate'])
  })

  it('detects a confirmed email change', async () => {
    const fake = new FakeAccountSupabase()

    fake.currentUser = {
      email: 'real@example.com',
      email_confirmed_at: null
    }
    expect(await isEmailChangeConfirmed(fake, 'real@example.com')).toBe(false)

    fake.currentUser = {
      email: 'real@example.com',
      email_confirmed_at: '2026-10-19T12:00:00Z'
    }
    expect(await isEmailChangeConfirmed(fake, 'real@example.com')).toBe(true)
  })

  it('reports a pending change separately from a failed one', async () => {
    const fake = new FakeAccountSupabase()

    // The seed account before the change is requested.
    fake.currentUser = {
      email: 'derived@anon.minimind.es',
      email_confirmed_at: '2026-02-18T00:00:00Z'
    }
    expect(await emailChangeStatus(fake, 'real@example.com')).toBe('none')

    // GoTrue holds the target in `new_email` until the confirmation lands: the
    // account still shows the derived address, which is what the UI must say
    // instead of claiming the change failed.
    fake.currentUser = {
      email: 'derived@anon.minimind.es',
      email_confirmed_at: '2026-02-18T00:00:00Z',
      new_email: 'real@example.com'
    }
    expect(await emailChangeStatus(fake, 'real@example.com')).toBe('pending')
    expect(await isEmailChangeConfirmed(fake, 'real@example.com')).toBe(false)
  })

  it('confirms the change with the emailed code', async () => {
    const fake = new FakeAccountSupabase()
    expect(
      await confirmAccountEmailChange(fake, ' real@example.com ', ' 815402 ')
    ).toEqual({ error: null })
    // Same endpoint as the link, told it is an email change: a link that opens
    // on the wrong host is no longer the only way to finish the migration.
    expect(fake.authCalls).toEqual(['verify:email_change:real@example.com:815402'])
  })

  it('matches the address case-insensitively', async () => {
    const fake = new FakeAccountSupabase()
    fake.currentUser = {
      email: 'Real@Example.com',
      email_confirmed_at: '2026-10-19T12:00:00Z'
    }
    expect(await emailChangeStatus(fake, ' real@example.com ')).toBe('confirmed')
  })

  it('makes the account OTP-only', async () => {
    const fake = new FakeAccountSupabase()
    expect(await finalizeAccountConversion(fake)).toEqual({ error: null })
    expect(fake.rpcCalls).toEqual(['convert_to_otp_only'])
  })
})

describe('rotateAccountPassphrase', () => {
  it('re-wraps the DEK and sharing identity and invalidates the old passphrase', async () => {
    const fake = new FakeAccountSupabase()
    const newPassphrase = await generatePassphrase()
    const dek = await setupAccountKey(fake, USER_ID, PASSPHRASE)
    const encrypted = await encryptWithKey({ keep: 'me' }, dek)
    const oldWrappingKey = (await loadPassphraseKey())!

    const pair = await generateX25519Keypair()
    const publicKey = await exportPublicKey(pair.publicKey)
    fake.tables.set(
      'user_identity_keys',
      new Map([
        [
          JSON.stringify(USER_ID),
          {
            user_id: USER_ID,
            wrapped_private_key: await wrapPrivateKeyWithWrappingKey(
              pair.privateKey,
              oldWrappingKey
            )
          }
        ]
      ])
    )
    const oldIdentity = fake.tables.get('user_identity_keys')!.values().next()
      .value as { wrapped_private_key: string }

    const nextWrappingKey = await rotateAccountPassphrase(
      fake,
      dek,
      oldWrappingKey,
      newPassphrase
    )

    expect(fake.rpcCalls).toEqual(['rotate_passphrase_keys'])
    expect(fake.rpcRequests[0]?.args).toMatchObject({
      p_wrapped_key: expect.any(String),
      p_wrapped_private_key: expect.any(String)
    })
    expect(await loadPassphraseKey()).toBe(nextWrappingKey)

    const nextIdentity = fake.tables.get('user_identity_keys')!.values().next()
      .value as { wrapped_private_key: string }
    expect(nextIdentity.wrapped_private_key).not.toBe(
      oldIdentity.wrapped_private_key
    )
    const restoredPrivateKey = await unwrapPrivateKeyWithWrappingKey(
      nextIdentity.wrapped_private_key,
      nextWrappingKey
    )
    expect(restoredPrivateKey.type).toBe('private')
    await expect(
      unwrapPrivateKeyWithWrappingKey(
        oldIdentity.wrapped_private_key,
        nextWrappingKey
      )
    ).rejects.toThrow()

    await clearPassphraseKey()
    await expect(unlockAccount(fake, PASSPHRASE)).rejects.toThrow()
    const unlocked = await unlockAccount(fake, newPassphrase)
    expect(await decryptWithKey(encrypted, unlocked)).toEqual({ keep: 'me' })
    expect(publicKey.length).toBeGreaterThan(40)
  })

  it('rotates accounts that have no sharing identity yet', async () => {
    const fake = new FakeAccountSupabase()
    const newPassphrase = await generatePassphrase()
    const dek = await setupAccountKey(fake, USER_ID, PASSPHRASE)
    const oldWrappingKey = (await loadPassphraseKey())!

    await rotateAccountPassphrase(fake, dek, oldWrappingKey, newPassphrase)

    expect(fake.rpcRequests[0]?.args?.p_wrapped_private_key).toBeNull()
    await clearPassphraseKey()
    expect((await unlockAccount(fake, newPassphrase)).type).toBe('secret')
  })

  it('keeps the old passphrase active when the server rejects the rotation', async () => {
    const fake = new FakeAccountSupabase()
    const newPassphrase = await generatePassphrase()
    const dek = await setupAccountKey(fake, USER_ID, PASSPHRASE)
    const oldWrappingKey = (await loadPassphraseKey())!
    fake.rpcError = { message: 'rotate_failed' }

    await expect(
      rotateAccountPassphrase(fake, dek, oldWrappingKey, newPassphrase)
    ).rejects.toThrow('rotate_failed')

    expect(await loadPassphraseKey()).toBe(oldWrappingKey)
    await clearPassphraseKey()
    expect((await unlockAccount(fake, PASSPHRASE)).type).toBe('secret')
  })

  it('refuses seed accounts until they are converted', async () => {
    const fake = new FakeAccountSupabase()
    const dek = await setupAccountKey(fake, USER_ID, PASSPHRASE)
    const oldWrappingKey = (await loadPassphraseKey())!
    fake.tables.set(
      'user_keys',
      new Map([
        [
          JSON.stringify(USER_ID),
          {
            user_id: USER_ID,
            wrapped_key: 'c2FsdA==.d3JhcHBlZA==',
            algorithm: 'AES-KW',
            key_version: 1
          }
        ]
      ])
    )

    await expect(
      rotateAccountPassphrase(
        fake,
        dek,
        oldWrappingKey,
        await generatePassphrase()
      )
    ).rejects.toThrow('seed_account_requires_conversion')
  })
})

describe('signOutAccount', () => {
  it('signs out through the client', async () => {
    const fake = new FakeAccountSupabase()
    await signOutAccount(fake)
    expect(fake.authCalls).toEqual(['signout'])
  })
})
