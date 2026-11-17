-- Migration: Spaces and sharing — helpers, RLS, triggers and the safe member view
-- Date: 2026-11-02
-- Spec: mgmt/minimind/scratch/sharing-collaboration/issues/07-schema-and-rls.md

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.is_space_member(p_space_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    where m.space_id = p_space_id
      and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_space_owner(p_space_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.spaces s
    where s.id = p_space_id
      and s.owner_id = auth.uid()
  );
$$;

create or replace function public.space_dek_epoch(p_space_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select s.dek_epoch
  from public.spaces s
  where s.id = p_space_id
    and public.is_space_member(p_space_id);
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.enforce_content_immutability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id
      or new.space_id is distinct from old.space_id
      or new.created_at is distinct from old.created_at
    then
      raise exception 'immutable_columns' using errcode = 'P0001';
    end if;
  end if;

  if new.dek_epoch is distinct from public.space_dek_epoch(new.space_id) then
    raise exception 'stale_epoch' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

-- `create trigger` fails on a second run, so every trigger is dropped first.
drop trigger if exists profiles_set_updated_at on public.profiles;
drop trigger if exists user_identity_keys_set_updated_at on public.user_identity_keys;
drop trigger if exists spaces_set_updated_at on public.spaces;
drop trigger if exists memberships_set_updated_at on public.memberships;
drop trigger if exists documents_set_updated_at on public.documents;
drop trigger if exists documents_immutable on public.documents;
drop trigger if exists space_labels_set_updated_at on public.space_labels;
drop trigger if exists space_labels_immutable on public.space_labels;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger user_identity_keys_set_updated_at
  before update on public.user_identity_keys
  for each row execute function public.set_updated_at();
create trigger spaces_set_updated_at
  before update on public.spaces
  for each row execute function public.set_updated_at();
create trigger memberships_set_updated_at
  before update on public.memberships
  for each row execute function public.set_updated_at();
create trigger documents_set_updated_at
  before update on public.documents
  for each row execute function public.set_updated_at();
create trigger documents_immutable
  before insert or update on public.documents
  for each row execute function public.enforce_content_immutability();
create trigger space_labels_set_updated_at
  before update on public.space_labels
  for each row execute function public.set_updated_at();
create trigger space_labels_immutable
  before insert or update on public.space_labels
  for each row execute function public.enforce_content_immutability();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.user_identity_keys enable row level security;
alter table public.spaces enable row level security;
alter table public.memberships enable row level security;
alter table public.membership_keys enable row level security;
alter table public.documents enable row level security;
alter table public.space_labels enable row level security;
alter table public.document_updates enable row level security;
alter table public.document_snapshots enable row level security;
alter table public.invitations enable row level security;
alter table public.join_requests enable row level security;

-- `profiles` may come from the discarded v6 schema (with an "anyone reads"
-- policy), and an interrupted earlier run may have left some of the policies
-- below. Drop every policy on the sharing tables first: `create policy` is not
-- conditional in PostgreSQL, so this migration must clear its own names.
do $$
declare
  p record;
begin
  for p in
    select c.relname as tbl, pol.polname as pol
    from pg_policy pol
    join pg_class c on c.oid = pol.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname in (
        'profiles', 'user_identity_keys', 'spaces', 'memberships',
        'membership_keys', 'documents', 'space_labels', 'document_updates',
        'document_snapshots', 'invitations', 'join_requests'
      )
  loop
    execute format('drop policy %I on public.%I', p.pol, p.tbl);
  end loop;
end;
$$;
revoke all on public.profiles from anon;

create policy profiles_select_own on public.profiles
  for select using (user_id = auth.uid());
create policy profiles_insert_own on public.profiles
  for insert with check (user_id = auth.uid());
create policy profiles_update_own on public.profiles
  for update using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy user_identity_keys_select_own on public.user_identity_keys
  for select using (user_id = auth.uid());
create policy user_identity_keys_insert_own on public.user_identity_keys
  for insert with check (user_id = auth.uid());
create policy user_identity_keys_update_own on public.user_identity_keys
  for update using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy spaces_select_member on public.spaces
  for select using (public.is_space_member(id));

create policy memberships_select_own on public.memberships
  for select using (user_id = auth.uid());
create policy membership_keys_select_own on public.membership_keys
  for select using (user_id = auth.uid());

create policy documents_select_member on public.documents
  for select using (public.is_space_member(space_id));
create policy documents_insert_member on public.documents
  for insert with check (
    public.is_space_member(space_id)
    and dek_epoch = public.space_dek_epoch(space_id)
  );
create policy documents_update_member on public.documents
  for update using (public.is_space_member(space_id))
  with check (
    public.is_space_member(space_id)
    and dek_epoch = public.space_dek_epoch(space_id)
  );

create policy space_labels_select_member on public.space_labels
  for select using (public.is_space_member(space_id));
create policy space_labels_insert_member on public.space_labels
  for insert with check (
    public.is_space_member(space_id)
    and dek_epoch = public.space_dek_epoch(space_id)
  );
create policy space_labels_update_member on public.space_labels
  for update using (public.is_space_member(space_id))
  with check (
    public.is_space_member(space_id)
    and dek_epoch = public.space_dek_epoch(space_id)
  );

create policy document_updates_select_member on public.document_updates
  for select using (public.is_space_member(space_id));
create policy document_snapshots_select_member on public.document_snapshots
  for select using (public.is_space_member(space_id));

create policy invitations_select_owner on public.invitations
  for select using (public.is_space_owner(space_id));

create policy join_requests_select_own_or_owner on public.join_requests
  for select using (
    user_id = auth.uid() or public.is_space_owner(space_id)
  );

-- ---------------------------------------------------------------------------
-- Safe member projection (never user_id, public_key or fingerprint)
-- ---------------------------------------------------------------------------

drop view if exists public.space_members;
create or replace view public.space_members with (security_invoker = false) as
select
  m.id as membership_id,
  m.space_id,
  m.alias,
  m.role,
  m.created_at as joined_at
from public.memberships m
where public.is_space_member(m.space_id);

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.user_identity_keys to authenticated;
grant select on public.spaces to authenticated;
grant select on public.memberships to authenticated;
grant select on public.membership_keys to authenticated;
grant select, insert, update on public.documents to authenticated;
grant select, insert, update on public.space_labels to authenticated;
grant select on public.document_updates to authenticated;
grant select on public.document_snapshots to authenticated;
grant select on public.invitations to authenticated;
grant select on public.join_requests to authenticated;
grant select on public.space_members to authenticated;

revoke all on function public.is_space_member(uuid) from public;
revoke all on function public.is_space_owner(uuid) from public;
revoke all on function public.space_dek_epoch(uuid) from public;
grant execute on function public.is_space_member(uuid) to authenticated;
grant execute on function public.is_space_owner(uuid) to authenticated;
grant execute on function public.space_dek_epoch(uuid) to authenticated;

-- down:
-- drop view if exists public.space_members;
-- drop policy if exists join_requests_select_own_or_owner on public.join_requests;
-- drop policy if exists invitations_select_owner on public.invitations;
-- drop policy if exists document_snapshots_select_member on public.document_snapshots;
-- drop policy if exists document_updates_select_member on public.document_updates;
-- drop policy if exists space_labels_update_member on public.space_labels;
-- drop policy if exists space_labels_insert_member on public.space_labels;
-- drop policy if exists space_labels_select_member on public.space_labels;
-- drop policy if exists documents_update_member on public.documents;
-- drop policy if exists documents_insert_member on public.documents;
-- drop policy if exists documents_select_member on public.documents;
-- drop policy if exists membership_keys_select_own on public.membership_keys;
-- drop policy if exists memberships_select_own on public.memberships;
-- drop policy if exists spaces_select_member on public.spaces;
-- drop policy if exists user_identity_keys_update_own on public.user_identity_keys;
-- drop policy if exists user_identity_keys_insert_own on public.user_identity_keys;
-- drop policy if exists user_identity_keys_select_own on public.user_identity_keys;
-- drop policy if exists profiles_update_own on public.profiles;
-- drop policy if exists profiles_insert_own on public.profiles;
-- drop policy if exists profiles_select_own on public.profiles;
-- drop trigger if exists space_labels_immutable on public.space_labels;
-- drop trigger if exists space_labels_set_updated_at on public.space_labels;
-- drop trigger if exists documents_immutable on public.documents;
-- drop trigger if exists documents_set_updated_at on public.documents;
-- drop trigger if exists memberships_set_updated_at on public.memberships;
-- drop trigger if exists spaces_set_updated_at on public.spaces;
-- drop trigger if exists user_identity_keys_set_updated_at on public.user_identity_keys;
-- drop trigger if exists profiles_set_updated_at on public.profiles;
-- drop function if exists public.enforce_content_immutability();
-- drop function if exists public.set_updated_at();
-- drop function if exists public.space_dek_epoch(uuid);
-- drop function if exists public.is_space_owner(uuid);
-- drop function if exists public.is_space_member(uuid);
