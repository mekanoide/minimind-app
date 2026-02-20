# Minimind

A small, ethical, European alternative for note-taking, task management and lists. Works fully offline on your device. Optional encrypted cloud sync with anonymous accounts.

## Privacy and Security

### Anonymous Authentication

Minimind uses a 12-word BIP39 seed phrase as the user's single secret. No email, name, or personal information is ever collected.

From the seed phrase, three independent values are deterministically derived using HKDF with domain-separated salts:

1. **Email identity** — a hex-based anonymous address (`<hash>@anon.minimind.es`) used as the Supabase auth identifier. It contains no personal information.
2. **Password** — a 256-bit base64 string for Supabase auth.
3. **Encryption key** — an AES-GCM 256-bit key used to encrypt and decrypt all user content client-side.

Because derivation is deterministic, the same seed phrase always produces the same credentials and encryption key, allowing the user to log in from any device without storing anything server-side. The seed phrase is never transmitted or persisted.

When authenticating, Minimind tries to sign in with the derived credentials. If the account doesn't exist, it automatically signs up instead. The user doesn't notice the difference.

### End-to-End Encryption

All sensitive user content (note titles and bodies, task titles and descriptions, list titles and items, context and label names) is encrypted client-side before leaving the device using AES-GCM 256-bit encryption.

Encrypted payloads use the format `iv.ciphertext` — a 12-byte random initialisation vector concatenated with the AES-GCM ciphertext, both base64-encoded. The server stores this opaque string in a single `encrypted_data` column, while the cleartext columns are set to null.

The encryption key is stored in the browser's localStorage so it survives page reloads without requiring the user to re-enter their seed phrase. It never leaves the client and is not transmitted to the server.

**We cannot read, process, or recover user content. Not even if we wanted to.**

### Data Storage

- Minimind works entirely offline, on the user's device. No internet connection or account is needed to use it.
- If the user enables cloud sync, data is stored on servers located in the European Union, subject to European data protection legislation.
- Users can delete their account and all associated data at any time from the application settings.
- We do not track, analyse, sell, or use any user data.

## Setup

Install dependencies:

```bash
pnpm install
```

## Development

Start the development server on `http://localhost:3000`:

```bash
pnpm dev
```

## Production

Build the application for production:

```bash
pnpm build
```

Preview the production build locally:

```bash
pnpm preview
```
