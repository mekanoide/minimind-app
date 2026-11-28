import { describe, it, expect } from 'vite-plus/test'
import { classifyUnlockError } from '../../app/utils/auth'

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
