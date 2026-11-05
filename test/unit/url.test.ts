import { describe, it, expect } from 'vite-plus/test'
import { normalizeUrl } from '../../app/utils/url'

describe('normalizeUrl', () => {
  it('returns undefined for an empty string', () => {
    expect(normalizeUrl('')).toBeUndefined()
  })

  it('adds https:// to a bare domain', () => {
    expect(normalizeUrl('example.com')).toBe('https://example.com/')
  })

  it('leaves an https:// URL unchanged', () => {
    expect(normalizeUrl('https://example.com')).toBe('https://example.com/')
  })

  it('leaves an http:// URL unchanged', () => {
    expect(normalizeUrl('http://example.com')).toBe('http://example.com/')
  })

  it('trims leading and trailing whitespace', () => {
    expect(normalizeUrl('  example.com  ')).toBe('https://example.com/')
  })

  it('preserves path and query string', () => {
    expect(normalizeUrl('example.com/path?q=1')).toBe('https://example.com/path?q=1')
  })

  it('returns undefined for a string without a dot in the hostname', () => {
    // "localhost" or single-word strings are not valid public URLs
    expect(normalizeUrl('localhost')).toBeUndefined()
  })
})
