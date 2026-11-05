import { describe, it, expect } from 'vite-plus/test'
import {
  generatePassphrase,
  validatePassphrase,
  PASSPHRASE_WORD_COUNT
} from '../../app/utils/passphrase'
import { WORDLIST } from '../../app/constants/bip39-wordlist'

describe('generatePassphrase', () => {
  it('produces six lowercase words from the BIP39 wordlist', async () => {
    const passphrase = await generatePassphrase()
    const words = passphrase.split(' ')

    expect(words.length).toBe(PASSPHRASE_WORD_COUNT)
    for (const word of words) {
      expect(WORDLIST.includes(word)).toBe(true)
      expect(word).toBe(word.toLowerCase())
    }
  })

  it('generates a different phrase each time', async () => {
    const first = await generatePassphrase()
    const second = await generatePassphrase()
    expect(first).not.toBe(second)
  })
})

describe('validatePassphrase', () => {
  it('accepts a freshly generated passphrase', async () => {
    const passphrase = await generatePassphrase()
    expect(await validatePassphrase(passphrase)).toBe(true)
  })

  it('accepts a passphrase with mixed case and extra whitespace', async () => {
    const passphrase = await generatePassphrase()
    const mangled = `  ${passphrase.toUpperCase().split(' ').join('   ')}  `
    expect(await validatePassphrase(mangled)).toBe(true)
  })

  it('rejects the wrong word count', async () => {
    const passphrase = await generatePassphrase()
    const words = passphrase.split(' ')
    expect(await validatePassphrase(words.slice(0, 5).join(' '))).toBe(false)
    expect(await validatePassphrase(`${passphrase} extra`)).toBe(false)
  })

  it('rejects unknown words', async () => {
    const passphrase = await generatePassphrase()
    const words = passphrase.split(' ')
    words[0] = 'notaword123'
    expect(await validatePassphrase(words.join(' '))).toBe(false)
  })

  it('rejects a wrong checksum word (typo in the last word)', async () => {
    const passphrase = await generatePassphrase()
    const words = passphrase.split(' ')
    const original = words[words.length - 1]!
    const replacement = WORDLIST[(WORDLIST.indexOf(original) + 1) % WORDLIST.length]!
    words[words.length - 1] = replacement

    expect(await validatePassphrase(words.join(' '))).toBe(false)
  })

  it('rejects a typo in an entropy word (checksum mismatch)', async () => {
    const passphrase = await generatePassphrase()
    const words = passphrase.split(' ')
    const original = words[0]!
    const replacement = WORDLIST[(WORDLIST.indexOf(original) + 1) % WORDLIST.length]!
    words[0] = replacement

    expect(await validatePassphrase(words.join(' '))).toBe(false)
  })
})
