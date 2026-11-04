import { derivePassphraseKey } from '../../app/utils/crypto'

export const TEST_PASSPHRASE = 'abandon ability able about above absent'

export async function makeWrappingKey(): Promise<CryptoKey> {
  return derivePassphraseKey(
    TEST_PASSPHRASE,
    crypto.getRandomValues(new Uint8Array(16))
  )
}

export async function encryptText(dek: CryptoKey, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    dek,
    new TextEncoder().encode(text)
  )
  return { iv, ciphertext }
}

export async function decryptText(
  dek: CryptoKey,
  iv: Uint8Array,
  ciphertext: ArrayBuffer
): Promise<string> {
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    dek,
    ciphertext
  )
  return new TextDecoder().decode(plaintext)
}
