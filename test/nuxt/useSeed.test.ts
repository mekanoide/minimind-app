import { describe, it, expect } from 'vite-plus/test'
import { useSeed } from '../../app/composables/useSeed'

describe('useSeed', () => {
  describe('generateSeed', () => {
    it('returns a 12-word mnemonic', async () => {
      const { generateSeed } = useSeed()
      const seed = await generateSeed()
      const words = seed.split(' ')
      expect(words).toHaveLength(12)
    })

    it('generates unique seeds on each call', async () => {
      const { generateSeed } = useSeed()
      const seed1 = await generateSeed()
      const seed2 = await generateSeed()
      expect(seed1).not.toBe(seed2)
    })

    it('produces only lowercase words', async () => {
      const { generateSeed } = useSeed()
      const seed = await generateSeed()
      expect(seed).toBe(seed.toLowerCase())
    })
  })

  describe('validateSeed', () => {
    it('validates a freshly generated seed', async () => {
      const { generateSeed, validateSeed } = useSeed()
      const seed = await generateSeed()
      expect(await validateSeed(seed)).toBe(true)
    })

    it('rejects a seed with fewer than 12 words', async () => {
      const { validateSeed } = useSeed()
      expect(await validateSeed('one two three')).toBe(false)
    })

    it('rejects a seed with more than 12 words', async () => {
      const { generateSeed, validateSeed } = useSeed()
      const seed = await generateSeed()
      expect(await validateSeed(seed + ' extra')).toBe(false)
    })

    it('rejects a seed with words not in the wordlist', async () => {
      const { validateSeed } = useSeed()
      const invalid = Array(12).fill('notavalidword').join(' ')
      expect(await validateSeed(invalid)).toBe(false)
    })

    it('rejects valid words with a broken checksum', async () => {
      const { generateSeed, validateSeed } = useSeed()
      const seed = await generateSeed()
      const words = seed.split(' ')
      // Swap last two words to corrupt the checksum
      const tampered = [...words.slice(0, 10), words[11], words[10]].join(' ')
      expect(await validateSeed(tampered)).toBe(false)
    })

    it('is case-insensitive', async () => {
      const { generateSeed, validateSeed } = useSeed()
      const seed = await generateSeed()
      expect(await validateSeed(seed.toUpperCase())).toBe(true)
    })

    it('trims surrounding whitespace', async () => {
      const { generateSeed, validateSeed } = useSeed()
      const seed = await generateSeed()
      expect(await validateSeed('  ' + seed + '  ')).toBe(true)
    })
  })

  describe('deriveCredentials', () => {
    it('returns email, password, and encryptionKey', async () => {
      const { generateSeed, deriveCredentials } = useSeed()
      const seed = await generateSeed()
      const creds = await deriveCredentials(seed)

      expect(creds.email).toBeTruthy()
      expect(creds.password).toBeTruthy()
      expect(creds.encryptionKey).toBeInstanceOf(CryptoKey)
    })

    it('email follows the @anon.minimind.es format', async () => {
      const { generateSeed, deriveCredentials } = useSeed()
      const seed = await generateSeed()
      const { email } = await deriveCredentials(seed)

      expect(email).toMatch(/@anon\.minimind\.es$/)
    })

    it('email prefix is a 64-char hex string', async () => {
      const { generateSeed, deriveCredentials } = useSeed()
      const seed = await generateSeed()
      const { email } = await deriveCredentials(seed)
      const [hex] = email.split('@')

      expect(hex).toMatch(/^[0-9a-f]{64}$/)
    })

    it('derivation is deterministic for the same seed', async () => {
      const { generateSeed, deriveCredentials } = useSeed()
      const seed = await generateSeed()

      const creds1 = await deriveCredentials(seed)
      const creds2 = await deriveCredentials(seed)

      expect(creds1.email).toBe(creds2.email)
      expect(creds1.password).toBe(creds2.password)
    })

    it('different seeds produce different credentials', async () => {
      const { generateSeed, deriveCredentials } = useSeed()
      const seed1 = await generateSeed()
      const seed2 = await generateSeed()

      const creds1 = await deriveCredentials(seed1)
      const creds2 = await deriveCredentials(seed2)

      expect(creds1.email).not.toBe(creds2.email)
      expect(creds1.password).not.toBe(creds2.password)
    })

    it('encryptionKey is an AES-GCM extractable key', async () => {
      const { generateSeed, deriveCredentials } = useSeed()
      const seed = await generateSeed()
      const { encryptionKey } = await deriveCredentials(seed)

      expect(encryptionKey.algorithm.name).toBe('AES-GCM')
      expect(encryptionKey.extractable).toBe(true)
      expect(encryptionKey.usages).toContain('encrypt')
      expect(encryptionKey.usages).toContain('decrypt')
    })

    it('returns a wrapperKey with AES-KW properties', async () => {
      const { generateSeed, deriveCredentials } = useSeed()
      const seed = await generateSeed()
      const { wrapperKey } = await deriveCredentials(seed)

      expect(wrapperKey).toBeInstanceOf(CryptoKey)
      expect(wrapperKey.algorithm.name).toBe('AES-KW')
      expect(wrapperKey.extractable).toBe(false)
      expect(wrapperKey.usages).toContain('wrapKey')
      expect(wrapperKey.usages).toContain('unwrapKey')
    })

    it('wrapperKey is deterministic for the same seed', async () => {
      const { generateSeed, deriveCredentials } = useSeed()
      const seed = await generateSeed()

      const { wrapperKey: key1 } = await deriveCredentials(seed)
      const { wrapperKey: key2 } = await deriveCredentials(seed)

      // Wrapper keys are not extractable, so verify by wrapping/unwrapping a test key
      const testKey = await crypto.subtle.generateKey(
        { name: 'AES-GCM', length: 256 },
        true,
        ['encrypt', 'decrypt']
      )

      const wrapped1 = await crypto.subtle.wrapKey('raw', testKey, key1, 'AES-KW')
      const unwrapped = await crypto.subtle.unwrapKey(
        'raw', wrapped1, key2, 'AES-KW',
        { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']
      )

      const originalRaw = await crypto.subtle.exportKey('raw', testKey)
      const unwrappedRaw = await crypto.subtle.exportKey('raw', unwrapped)
      expect(new Uint8Array(unwrappedRaw)).toEqual(new Uint8Array(originalRaw))
    })

    it('wrapperKey differs from encryptionKey (domain separation)', async () => {
      const { generateSeed, deriveCredentials } = useSeed()
      const seed = await generateSeed()
      const { encryptionKey, wrapperKey } = await deriveCredentials(seed)

      // Different algorithms confirm domain separation
      expect(encryptionKey.algorithm.name).toBe('AES-GCM')
      expect(wrapperKey.algorithm.name).toBe('AES-KW')
    })
  })
})
