import { describe, it, expect } from 'vite-plus/test'
import {
  authErrorMessage,
  classifyAuthError,
  classifyUnlockError,
  isWrongPassphraseError
} from '../../app/utils/auth'

describe('classifyUnlockError', () => {
  it('asks for the passphrase when the device has no cached key', () => {
    expect(classifyUnlockError('passphrase_required')).toBe('passphrase')
  })

  it('sends a seed account to the migration', () => {
    expect(classifyUnlockError('seed_account_requires_conversion')).toBe('migrate')
  })

  it('does not treat a keyless account as a brand-new one', () => {
    // Supabase creates the account when the OTP is requested, so this is also
    // what a mistyped address looks like. The form has to ask before creating.
    expect(classifyUnlockError('No wrapped key found for this account')).toBe('no-key')
  })

  it('reports anything else as an error', () => {
    expect(classifyUnlockError('Failed to fetch')).toBe('error')
    expect(classifyUnlockError('')).toBe('error')
    expect(classifyUnlockError(undefined)).toBe('error')
  })
})

describe('classifyAuthError', () => {
  it('reads the message from strings and error objects', () => {
    expect(authErrorMessage('  Failed to fetch  ')).toBe('Failed to fetch')
    expect(authErrorMessage(new Error('quota exceeded'))).toBe('quota exceeded')
    expect(authErrorMessage({ message: 'Token expired' })).toBe('Token expired')
    expect(authErrorMessage(null)).toBe('')
  })

  it('names the known sign-in failures', () => {
    expect(classifyAuthError('Too many requests')).toBe('too_many_requests')
    expect(classifyAuthError(new Error('Failed to fetch'))).toBe('network')
    expect(classifyAuthError('OTP expired')).toBe('invalid_code')
  })

  it('keeps browser storage failures apart from unknown errors', () => {
    expect(classifyAuthError('QuotaExceededError')).toBe('storage')
    expect(classifyAuthError('IndexedDB is unavailable')).toBe('storage')
    expect(classifyAuthError('SecurityError: storage disabled')).toBe('storage')
    const cloneError = new DOMException('The object can not be cloned.', 'DataCloneError')
    expect(classifyAuthError(cloneError)).toBe('storage')
  })

  it('falls back to unknown for anything else', () => {
    expect(classifyAuthError('')).toBe('unknown')
    expect(classifyAuthError(new Error('something odd'))).toBe('unknown')
  })
})

describe('isWrongPassphraseError', () => {
  it('recognises the WebCrypto integrity failure', () => {
    expect(isWrongPassphraseError(new DOMException('bad key', 'OperationError'))).toBe(true)
    expect(
      isWrongPassphraseError(new Error('The operation failed for an operation-specific reason'))
    ).toBe(true)
  })

  it('does not confuse network or storage errors with a wrong passphrase', () => {
    expect(isWrongPassphraseError(new Error('Failed to fetch'))).toBe(false)
    expect(isWrongPassphraseError(new Error('IndexedDB is unavailable'))).toBe(false)
    expect(isWrongPassphraseError('passphrase_required')).toBe(false)
  })
})
