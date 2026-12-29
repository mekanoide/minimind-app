# Architecture

This document is a map of the codebase. For the security model see
[SECURITY.md](SECURITY.md); for running your own instance see
[SELF_HOSTING.md](SELF_HOSTING.md).

## Overview

Minimind is a local-first, offline-capable web app packaged as an installable
PWA. There is no server-rendered application: the client is a static SPA
(`ssr: false`) that stores content in the browser and talks to Supabase only
when the user opts into an Account, sync or sharing.

| Layer | Technology |
| --- | --- |
| Framework and UI | Nuxt 4 (static SPA), Vue 3, Pinia, Nuxt UI, Tailwind CSS |
| Editor | TipTap with Markdown/GFM support, tables, mathematics (KaTeX) and Mermaid diagrams |
| Local storage | IndexedDB via Dexie |
| Collaboration | Yjs CRDT for shared document bodies |
| Backend (optional) | Supabase: Auth (email OTP), Postgres with RLS, Realtime and private Broadcast channels |
| Cryptography | WebCrypto: AES-GCM, AES-KW, X25519, HKDF, PBKDF2, SHA-256 |
| PWA | `@vite-pwa/nuxt` service worker; remote fonts/icons disabled for offline use |

## Repository layout

```
app/
  pages/            Route-level views (documents, board, feed, tasks, spaces,
                    labels, settings, join, auth, privacy, terms, sponsor)
  components/       UI components grouped by domain (account, document, editor,
                    share, space, view, ...)
  composables/      Reactive glue: auth, key wrapping, sharing, sync, export,
                    notifications, PWA/device preferences
  services/         Framework-agnostic business logic: IndexedDB schema and
                    migrations, sync, space publication, CRDT log, sharing RPCs
  utils/            Pure helpers: crypto primitives, passphrase, markdown,
                    migration transforms, search, views
  constants/        Shared constants (BIP39 wordlist, limits)
  stores/           Pinia stores
  assets/           Global CSS and bundled font files (Luciole, CC BY 4.0)
i18n/locales/       en-GB.yaml and es-ES.yaml
supabase/migrations Ordered, idempotent SQL migrations
test/               Unit and Nuxt component/composable tests
e2e/                Playwright end-to-end tests
public/             Static assets, PWA icons, licences, robots/humans
docs/               Architecture, security and self-hosting documentation
```

## Content model and local storage

- A **Space** is the top-level grouping and the unit of collaboration.
- A **Document** is the single content entity: Markdown body plus optional YAML
  front-matter (title, status, due, priority, position, favourite, labels). A
  task is a Document with a `status`; a list is a checklist body; a journal
  entry is a Document viewed in the Flow view.
- **Labels** are Space-scoped graph metadata attached to Documents.
- The three built-in **Views** render a Space's Documents: Cards, Flow and
  Tasks (kanban); views are fixed, not user-configurable.

Anonymous use runs against an IndexedDB database named `minimind`. Each signed-in
Account gets an account-scoped database (`minimind-account-<userId>`) that
survives sign-out separately from local-only data. Upgrades from the older v5
schema run through Dexie versioned migrations and keep a rollback copy of the
legacy tables.

## Accounts, encryption and sync

- Accounts use email OTP for authentication; there is no password.
- A per-account AES-GCM Data Encryption Key (DEK) is generated on the device
  and wrapped with a key derived from an app-generated six-word BIP39
  passphrase (PBKDF2-SHA256, AES-KW). The passphrase is shown once and never
  sent to the server.
- For shared Spaces, each Space has its own AES-GCM DEK wrapped to each
  member's X25519 public key. Membership keys are stored per Space epoch;
  removing a member rotates the Space key and advances the epoch, which is
  bound into encryption as associated data.
- A share link carries its secret token in the URL fragment. The server holds
  an envelope sealed with a key derived from that token, so it never sees the
  token or the DEK. An authenticated visitor requests access; the owner
  approves the request after verifying the joiner's key fingerprint and alias.
- Shared document bodies are stored as encrypted Yjs CRDT updates in
  `document_updates`, with periodic snapshots in `document_snapshots` produced
  by client-side compaction. Table metadata is sealed into `documents`.
- Clients pull encrypted rows through Supabase/RLS and receive live updates and
  presence over private Realtime Broadcast channels scoped per Space and
  document.
- Billing entitlement (`subscriptions`, `grandfathered_accounts`) is enforced
  in RLS through the Space owner: the owner's Subscription (or grandfathering)
  grants sync and sharing for the Spaces they own, and members join for free.
  Only the service role can write billing facts.

The database migrations in `supabase/migrations/` are applied in filename order
and must remain idempotent; see
[`supabase/migrations/README.md`](../supabase/migrations/README.md).

## Testing

- `pnpm test:run` runs unit tests (crypto, migrations, services) and Nuxt tests
  (components and composables).
- `pnpm test:e2e` runs Playwright scenarios against the dev server.
- `pnpm lint` runs Vite+ / Oxlint.

## Design principles

1. **Offline-first:** core use works with no network and no account; sync and
   collaboration are optional enhancements.
2. **Capture with ease:** no mandatory type, title or Space decision before
   writing.
3. **Privacy by default:** content is encrypted on the device before it leaves
   it; there is no server-readable mode for synced content.
4. **No tracking:** the app ships no analytics, trackers or remote font/icon
   fetches.
