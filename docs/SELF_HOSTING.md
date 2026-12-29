# Self-hosting Minimind

Minimind is a static SPA plus an optional Supabase backend. You can run the
client completely offline without any backend; cloud sync, sharing and accounts
need a Supabase project (hosted or self-hosted).

## Requirements

- Node.js `^24.11.0` or `>=26.0.0` (the repository uses Node 26 via
  `devEngines`);
- pnpm `>=12.18.0`;
- a Supabase project with Postgres, Auth (email OTP) and Realtime enabled;
- for the optional paid-entitlement model, the migrations in
  `supabase/migrations/`.

## Client environment

Copy `.env.example` to `.env` and set:

- `SUPABASE_URL` — your Supabase project URL;
- `SUPABASE_ANON_KEY` — the public anon key (never use the service-role key in
  the client);
- `NUXT_PUBLIC_APP_URL` (optional) — the public origin used to build share
  links, e.g. `https://notes.example.com`.

The app is local-first: without these values or without a network connection,
the standalone app still opens and keeps content on the device.

## Database setup

Apply the SQL migrations **in filename order** against your database:

```sh
export DATABASE_URL="postgres://..."
for file in supabase/migrations/*.sql; do
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f "$file"
done
```

Migrations are written to be idempotent; see
[`supabase/migrations/README.md`](../supabase/migrations/README.md) for the
conventions. They expect the standard Supabase schemas and roles (`auth`,
`authenticated`, `anon`, `service_role`) and configure Realtime publication,
private Broadcast policies and row-level security.

In Supabase Auth, configure the email/SMTP provider used for one-time sign-in
codes and add your app origin to the allowed redirect/URL settings.

### Billing and sync entitlement

The hosted billing service (Paddle checkout, webhooks and subscription
reconciliation) is operated separately and is not part of this repository.
The schema enforces sync/sharing through `has_sync_access` /
`space_owner_has_sync_access`: an Account needs an active Subscription or a
Grandfathered Account row. For a self-hosted instance without the hosted
billing service, you must provision entitlement rows yourself (using the
service role) or adapt the entitlement functions to your own billing flow.

## Running locally

```sh
pnpm install
pnpm dev
```

The dev server runs over HTTPS at <https://localhost:3003> (self-signed
certificate).

## Building and serving

```sh
pnpm build
pnpm start
```

`pnpm build` produces a prerendered static build in `.output/public`;
`pnpm start` serves it with `serve` (port 3000 by default). Any static web
server or CDN can serve that directory. Because this is a client-side SPA,
configure the host to fall back to `index.html` for client-side routes, and
serve it over HTTPS so the PWA/service worker can install.

If you build a container image from the included `Dockerfile`, make sure the
Supabase variables are present at build time if you need accounts/sync in the
bundle, and never bake secrets into the image.

## Operations notes

- Back up your Postgres database and keep the service-role key server-side
  only (it is needed by billing/administration, never by the browser client).
- User content is encrypted client-side; server backups contain ciphertext plus
  the metadata described in [SECURITY.md](SECURITY.md).
- Local content lives in the user's browser storage; remind users to keep
  exports or enable sync for backups.
