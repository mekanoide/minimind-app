import { afterEach, describe, expect, it } from 'vite-plus/test'
import { resolvePrimaryColor } from '../../app/utils/primaryColor'

describe('resolvePrimaryColor', () => {
  afterEach(() => {
    document.documentElement.style.removeProperty('--ui-primary')
    document.documentElement.style.removeProperty('--test-context')
  })

  it('resolves the var() chain to the colour the browser will paint', () => {
    document.documentElement.style.setProperty('--test-context', 'rgb(1, 2, 3)')
    document.documentElement.style.setProperty('--ui-primary', 'var(--test-context)')

    expect(resolvePrimaryColor()).toBe('rgb(1, 2, 3)')
  })
})
