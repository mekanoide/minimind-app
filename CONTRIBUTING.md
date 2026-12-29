# Contributing to Minimind

Thanks for taking the time to improve Minimind. This document explains how to
run the project, what to expect from contributions and how releases work.

By participating in this project you agree to follow our
[Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to contribute

- Bug reports and reproducible issues.
- Documentation, translations (`en-GB` and `es-ES`) and accessibility fixes.
- Tests and small, focused fixes.
- Security reports — please follow [SECURITY.md](SECURITY.md) instead of
  opening a public issue.

For larger features, please open an issue first so we can agree on the approach
before you spend time on implementation. Keep the product's core constraints in
mind:

- local-first and usable offline without an account;
- end-to-end encryption by default for synced content;
- no tracking or analytics scripts;
- no remote fonts or runtime icon fetches;
- simple capture without forcing users to configure a schema.

## Development setup

Requirements: Node.js `^24.11.0` or `>=26.0.0` and pnpm `>=12.18.0` (Node 26 is
used by the project's `devEngines` configuration).

```bash
pnpm install
cp .env.example .env
# Fill SUPABASE_URL and SUPABASE_ANON_KEY for sync/sharing features.
pnpm dev
```

The dev server runs over HTTPS at <https://localhost:3003> with a self-signed
certificate. The app is fully usable offline without an account; Supabase is
only needed for accounts, sync and sharing.

Useful commands:

```bash
pnpm lint        # lint with Vite+ / Oxlint
pnpm test:run    # unit and Nuxt tests
pnpm test:e2e    # Playwright end-to-end tests (starts the dev server)
pnpm build       # production build (prerendered static output)
```

See [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md) for running your own instance
and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the code map.

## Pull requests

- Keep changes focused and explain the **why** in the description.
- Add or update tests for behaviour changes.
- Add user-facing copy to both locale files (`i18n/locales/en-GB.yaml` and
  `i18n/locales/es-ES.yaml`).
- Use English for code, comments, documentation, issues and commit messages.
- Do not commit secrets, `.env` files, production data or personal data.
- Do not bump the version or create release tags — maintainers handle releases
  and SemVer tags.

### Developer Certificate of Origin

Sign off every commit to certify that you have the right to submit it under
the project's licence:

```bash
git commit -s -m "fix: describe the change"
```

The sign-off adds a `Signed-off-by` line to the commit message. See
<https://developercertificate.org/> for the full DCO text.

## Licensing

Unless explicitly stated otherwise, contributions are licensed under the
GNU Affero General Public License v3.0 only (`AGPL-3.0-only`), the same licence
as the rest of the project. See [LICENSE](LICENSE) and
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Release process (maintainers)

Minimind follows [Semantic Versioning](https://semver.org/) as
`MAJOR.MINOR.PATCH`:

- **MAJOR** for incompatible changes;
- **MINOR** for backwards-compatible new features;
- **PATCH** for backwards-compatible bug fixes and refinements.

Do not commit application changes without releasing them: bump `version` in
`package.json`, commit the change with the release note, then create an
annotated tag `vX.Y.Z` (`git tag -a vX.Y.Z -m "X.Y.Z"`).
