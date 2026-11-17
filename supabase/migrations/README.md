# Migrations

Applied by hand in filename order (`psql -v ON_ERROR_STOP=1 -1 -f <file>`); there
is no migration ledger in the self-hosted stacks, so a file's own statements are
the only record of what it did.

## Every migration must be idempotent

Applying a file twice — a retry after a timeout, a partially applied
environment, a rebuild over a dump that already holds the objects — must succeed
and leave the same schema. That means:

| Statement | Guard |
|---|---|
| `create table` | `create table if not exists` |
| `create [unique] index` | `create index if not exists` |
| `create function` | `create or replace function` |
| `create view` | `create or replace view` (or `drop view if exists` first) |
| `create policy` | drop the name first: `drop policy if exists <name> on <table>`, or a `do` block that drops `format('drop policy %I on public.%I', …)` for the tables the file touches |
| `create trigger` | `drop trigger if exists <name> on <table>` |
| `alter table … add constraint`, `create type` | drop the constraint/type first, or wrap in a `do` block that checks `pg_constraint`/`pg_type` |
| `grant`, `revoke`, `alter table … enable row level security`, `replica identity` | already idempotent |
| `insert` of seed data | must be `on conflict do nothing` (avoid seeding in migrations at all) |

`if not exists` alone is not enough for a table whose columns changed: pair it
with an `alter table … add column if not exists` for every later column, and let
the migration tests assert the resulting shape.

`test/unit/migration-idempotency.test.ts` enforces this: it applies the whole
set twice to a throwaway PostgreSQL and lints every file for the guards above.
It fails on a new file that reintroduces a one-shot statement, so run
`pnpm test:run test/unit/migration-idempotency.test.ts` before applying
anything.
