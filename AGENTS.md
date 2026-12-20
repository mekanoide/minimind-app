# Project conventions

## Versioning — Semantic Versioning (SemVer)

Every release follows [SemVer](https://semver.org/) as `MAJOR.MINOR.PATCH`:

- **MAJOR** for incompatible changes.
- **MINOR** for backwards-compatible new features.
- **PATCH** for backwards-compatible bug fixes and refinements.

Bump `version` in `package.json` for every release, then create an annotated tag
with a `v` prefix (`git tag -a vX.Y.Z -m "X.Y.Z"`), matching the existing tags.
Keep the release commit focused on the release; groups of unrelated work in the
working tree are split so each version matches its own change.
