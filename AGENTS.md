# Project conventions

## Versioning — Semantic Versioning (SemVer)

Always follow [SemVer](https://semver.org/) as `MAJOR.MINOR.PATCH` for changes
committed to this project:

- **MAJOR** for incompatible changes.
- **MINOR** for backwards-compatible new features.
- **PATCH** for backwards-compatible bug fixes and refinements.

Do not commit application changes without releasing them: bump `version` in
`package.json` according to the change, then create an annotated tag with a `v`
prefix (`git tag -a vX.Y.Z -m "X.Y.Z"`), matching the existing tags. Keep each
release commit focused on its own change; split unrelated groups of work in the
working tree so each version matches only what it releases.
