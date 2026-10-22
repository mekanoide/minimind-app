import { WORDLIST } from '../constants/bip39-wordlist'
import { bytesToBits } from './crypto'

/**
 * App-generated passphrase: six words from the BIP39 wordlist — five words of
 * entropy (55 bits) plus one checksum word, so a typo is detected when the
 * user re-enters it. It is generated, never user-chosen: there is no weak
 * passphrase failure mode. It protects the Data Encryption Key and is only
 * needed on a new device (cached otherwise).
 */

export const PASSPHRASE_WORD_COUNT = 6

const ENTROPY_BITS = 55
const ENTROPY_BYTES = 7

export async function generatePassphrase(): Promise<string> {
  const entropy = crypto.getRandomValues(new Uint8Array(ENTROPY_BYTES))
  const entropyBits = bytesToBits(entropy).slice(0, ENTROPY_BITS)
  const checksum = await checksumBits(entropyBits)
  const allBits = entropyBits + checksum

  const words: string[] = []
  for (let i = 0; i < PASSPHRASE_WORD_COUNT; i++) {
    const index = parseInt(allBits.slice(i * 11, (i + 1) * 11), 2)
    words.push(WORDLIST[index]!)
  }
  return words.join(' ')
}

/**
 * Validates a passphrase: exactly six known words, with a matching checksum
 * word (catches typos, not just format errors).
 */
export async function validatePassphrase(passphrase: string): Promise<boolean> {
  const words = passphrase.trim().toLowerCase().split(/\s+/)
  if (words.length !== PASSPHRASE_WORD_COUNT) {
    return false
  }
  const indices = words.map((word) => WORDLIST.indexOf(word))
  if (indices.some((index) => index === -1)) {
    return false
  }

  const entropyBits = indices
    .slice(0, PASSPHRASE_WORD_COUNT - 1)
    .map((index) => index.toString(2).padStart(11, '0'))
    .join('')
  const providedChecksum = indices[PASSPHRASE_WORD_COUNT - 1]!
    .toString(2)
    .padStart(11, '0')

  return (await checksumBits(entropyBits)) === providedChecksum
}

/**
 * The first 11 bits of SHA-256 over the 55-bit entropy padded to 7 bytes —
 * reproducible from the phrase alone on both generation and validation.
 */
async function checksumBits(entropyBits: string): Promise<string> {
  const padded = new Uint8Array(ENTROPY_BYTES)
  for (let i = 0; i < ENTROPY_BITS; i++) {
    if (entropyBits[i] === '1') {
      padded[Math.floor(i / 8)]! |= 1 << (7 - (i % 8))
    }
  }
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', padded))
  return bytesToBits(hash).slice(0, 11)
}
