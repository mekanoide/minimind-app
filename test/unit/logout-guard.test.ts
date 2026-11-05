import { describe, expect, it } from 'vite-plus/test'
import { needsLogoutGuard } from '../../app/utils/logout'

describe('needsLogoutGuard', () => {
  it('asks for confirmation on a shared device with pending changes', () => {
    expect(needsLogoutGuard(true, 3)).toBe(true)
  })

  it('lets a personal device sign out without asking', () => {
    expect(needsLogoutGuard(false, 3)).toBe(false)
  })

  it('lets a shared device sign out when nothing is pending', () => {
    expect(needsLogoutGuard(true, 0)).toBe(false)
  })
})
