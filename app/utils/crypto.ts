/**
 * Shared cryptographic utility functions for binary-to-text conversions.
 * Used by `useEncryption` and `useSeed`.
 */

/**
 * Converts an ArrayBuffer to a base64-encoded string.
 * @param buffer - The ArrayBuffer to encode.
 */
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i] ?? 0)
  }
  return btoa(binary)
}

/**
 * Converts a base64-encoded string back to an ArrayBuffer.
 * @param base64 - The base64 string to decode.
 */
export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes.buffer
}

/**
 * Converts an ArrayBuffer to a hexadecimal string.
 * @param buffer - The ArrayBuffer to encode.
 */
export function arrayBufferToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Converts a Uint8Array to a binary string of 0s and 1s.
 * @param bytes - The byte array to convert.
 */
export function bytesToBits(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(2).padStart(8, '0'))
    .join('')
}
