-- Migration: Spaces and sharing — schema
-- Date: 2026-11-02
-- Spec: mgmt/minimind/scratch/sharing-collaboration/issues/07-schema-and-rls.md
--
-- Adds the v6 Spaces/Documents tables used by shared Spaces. The v5 contexts
-- and content tables are untouched; ticket 08 decides how existing data moves
-- into these tables.

-- Staging may still hold the discarded v6 schema. Fail early with an
-- actionable message instead of a confusing "already exists" or a missing
-- column later. `profiles` is compatible and is reused below.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'spaces'
      and column_name = 'encrypted_data'
  ) or exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'memberships'
      and column_name = 'wrapped_dek'
  ) or exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'documents'
      and column_name = 'encrypted_data'
  ) then
    raise exception 'legacy v6 tables found in public; drop spaces, memberships and documents before applying this migration';
  end if;
end;
$$;

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  public_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists created_at timestamptz not null default now();
alter table public.profiles
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.user_identity_keys (
  user_id uuid primary key references auth.users(id) on delete cascade,
  wrapped_private_key text not null,
  algorithm text not null default 'X25519-PBKDF2-AES-KW',
  key_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.spaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  encrypted_metadata text not null,
  dek_epoch integer not null default 1 check (dek_epoch > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.memberships (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  alias text not null,
  public_key text not null,
  fingerprint_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (space_id, user_id)
);

create unique index if not exists memberships_space_alias_key
  on public.memberships (space_id, lower(alias));
create index if not exists memberships_space_id_idx on public.memberships (space_id);

create table if not exists public.membership_keys (
  space_id uuid not null,
  user_id uuid not null,
  dek_epoch integer not null check (dek_epoch > 0),
  wrapped_dek text not null,
  algorithm text not null default 'ECDH-HKDF-AES-KW',
  created_at timestamptz not null default now(),
  primary key (space_id, user_id, dek_epoch),
  foreign key (space_id, user_id)
    references public.memberships (space_id, user_id)
    on delete cascade
);

create table if not exists public.documents (
  id uuid primary key,
  space_id uuid not null references public.spaces(id) on delete cascade,
  encrypted_metadata text not null,
  dek_epoch integer not null check (dek_epoch > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists documents_space_deleted_idx
  on public.documents (space_id, deleted_at);

create table if not exists public.space_labels (
  id uuid primary key,
  space_id uuid not null references public.spaces(id) on delete cascade,
  encrypted_data text not null,
  dek_epoch integer not null check (dek_epoch > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists space_labels_space_deleted_idx
  on public.space_labels (space_id, deleted_at);

create table if not exists public.document_updates (
  document_id uuid not null references public.documents(id) on delete cascade,
  server_seq bigint not null,
  space_id uuid not null references public.spaces(id) on delete cascade,
  -- The author's membership, not their user id: it scopes client sequences
  -- without exposing account ids, and the rows survive the membership's
  -- deletion because the log is the source of truth.
  membership_id uuid not null,
  client_id uuid not null,
  client_seq bigint not null,
  encrypted_update text not null,
  dek_epoch integer not null check (dek_epoch > 0),
  created_at timestamptz not null default now(),
  primary key (document_id, server_seq),
  unique (document_id, membership_id, client_id, client_seq)
);

create index if not exists document_updates_space_idx
  on public.document_updates (space_id);

create table if not exists public.document_snapshots (
  document_id uuid primary key references public.documents(id) on delete cascade,
  space_id uuid not null references public.spaces(id) on delete cascade,
  encrypted_snapshot text not null,
  sequence bigint not null default 0,
  dek_epoch integer not null check (dek_epoch > 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.invitations (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  envelope text,
  dek_epoch integer not null check (dek_epoch > 0),
  max_uses integer not null check (max_uses >= 1),
  uses integer not null default 0 check (uses >= 0),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  status text not null default 'active'
    check (status in ('active', 'expired', 'revoked')),
  revoked_at timestamptz
);

create index if not exists invitations_space_status_idx
  on public.invitations (space_id, status);

create table if not exists public.join_requests (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.invitations(id) on delete cascade,
  space_id uuid not null references public.spaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  alias text not null,
  public_key text not null,
  fingerprint_hash text not null,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'completed', 'expired', 'revoked')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  completed_at timestamptz
);

create unique index if not exists join_requests_open_per_invitation
  on public.join_requests (invitation_id, user_id)
  where status in ('pending', 'approved');
create index if not exists join_requests_space_status_idx
  on public.join_requests (space_id, status);
create index if not exists join_requests_user_created_idx
  on public.join_requests (user_id, created_at);

-- down:
-- drop table if exists public.join_requests cascade;
-- drop table if exists public.invitations cascade;
-- drop table if exists public.document_snapshots cascade;
-- drop table if exists public.document_updates cascade;
-- drop table if exists public.space_labels cascade;
-- drop table if exists public.documents cascade;
-- drop table if exists public.membership_keys cascade;
-- drop table if exists public.memberships cascade;
-- drop table if exists public.spaces cascade;
-- drop table if exists public.user_identity_keys cascade;
-- drop table if exists public.profiles cascade;
