import { describe, expect, it } from 'vite-plus/test'
import { supabaseUserId } from '../../app/utils/auth'

describe('supabaseUserId', () => {
  it('reads the id from JWT claims (useSupabaseUser)', () => {
    expect(supabaseUserId({ sub: 'claim-user' })).toBe('claim-user')
  })

  it('falls back to a user object id (auth.getUser)', () => {
    expect(supabaseUserId({ id: 'object-user' })).toBe('object-user')
  })

  it('prefers the claim when both are present', () => {
    expect(supabaseUserId({ sub: 'claim-user', id: 'object-user' })).toBe(
      'claim-user'
    )
  })

  it('returns null without a session', () => {
    expect(supabaseUserId(null)).toBeNull()
    expect(supabaseUserId(undefined)).toBeNull()
    expect(supabaseUserId({})).toBeNull()
  })
})
