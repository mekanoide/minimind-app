-- Migration: Payments — subscription entitlement, grandfathering and RLS gate
-- Date: 2026-12-26
-- Spec: mgmt/minimind/scratch/payments/issues/01-entitlement-schema-and-rls-gate.md
--
-- Billing facts are written only by the billing service (service role). Clients
-- may read their own rows for UX, but the Space owner's entitlement is enforced
-- in every RLS policy and RPC: a Space and its content exist only while its
-- owner has a Subscription (active/past_due) or is a grandfathered Account.

-- ---------------------------------------------------------------------------
-- Billing tables
-- ---------------------------------------------------------------------------

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  paddle_customer_id text,
  paddle_subscription_id text,
  paddle_price_id text,
  status text not null default 'inactive'
    check (status in (
      'active', 'trialing', 'past_due', 'canceled', 'paused', 'inactive'
    )),
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  canceled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists subscriptions_paddle_subscription_id_idx
  on public.subscriptions (paddle_subscription_id)
  where paddle_subscription_id is not null;
create index if not exists subscriptions_paddle_customer_id_idx
  on public.subscriptions (paddle_customer_id)
  where paddle_customer_id is not null;

-- One-time snapshot: only Accounts that exist when this migration first runs
-- are grandfathered. Checking whether the table exists is the same one-shot
-- guard used by 20261125_spaces_sharing_11_sharing_enabled.sql; moving the
-- create inside the guard keeps the backfill in the same transaction as the
-- table creation, so a re-apply cannot grandfather later Accounts.
do $$
begin
  if to_regclass('public.grandfathered_accounts') is null then
    create table if not exists public.grandfathered_accounts (
      user_id uuid primary key references auth.users(id) on delete cascade,
      created_at timestamptz not null default now()
    );

    insert into public.grandfathered_accounts (user_id)
    select id from auth.users
    on conflict (user_id) do nothing;
  end if;
end;
$$;

alter table public.subscriptions enable row level security;
alter table public.grandfathered_accounts enable row level security;

drop policy if exists subscriptions_select_own on public.subscriptions;
create policy subscriptions_select_own on public.subscriptions
  for select using (user_id = auth.uid());

drop policy if exists grandfathered_accounts_select_own on public.grandfathered_accounts;
create policy grandfathered_accounts_select_own on public.grandfathered_accounts
  for select using (user_id = auth.uid());

revoke all on public.subscriptions from public;
revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;
grant all on public.subscriptions to service_role;

revoke all on public.grandfathered_accounts from public;
revoke all on public.grandfathered_accounts from anon, authenticated;
grant select on public.grandfathered_accounts to authenticated;
grant all on public.grandfathered_accounts to service_role;

drop trigger if exists subscriptions_set_updated_at on public.subscriptions;
create trigger subscriptions_set_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Entitlement helpers
-- ---------------------------------------------------------------------------

create or replace function public.has_sync_access(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (
      select 1
      from public.grandfathered_accounts g
      where g.user_id = p_user_id
    )
    or exists (
      select 1
      from public.subscriptions s
      where s.user_id = p_user_id
        and s.status in ('active', 'past_due')
    );
$$;

create or replace function public.space_owner_has_sync_access(p_space_id uuid)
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
      and public.has_sync_access(s.owner_id)
  );
$$;

-- Client-readable check: the caller is a member of the Space and its owner
-- currently has sync access. Reveals nothing about Paddle data.
create or replace function public.space_sync_access(p_space_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    join public.spaces s on s.id = m.space_id
    where m.space_id = p_space_id
      and m.user_id = auth.uid()
      and public.has_sync_access(s.owner_id)
  );
$$;

revoke all on function public.has_sync_access(uuid) from public;
revoke all on function public.space_owner_has_sync_access(uuid) from public;
revoke all on function public.space_sync_access(uuid) from public;

grant execute on function public.has_sync_access(uuid)
  to authenticated, service_role;
grant execute on function public.space_owner_has_sync_access(uuid)
  to authenticated, service_role;
grant execute on function public.space_sync_access(uuid)
  to authenticated, service_role;

-- Existing helpers now require the Space owner's entitlement as well.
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
      and public.space_owner_has_sync_access(p_space_id)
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
      and public.has_sync_access(s.owner_id)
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

revoke all on function public.is_space_member(uuid) from public;
revoke all on function public.is_space_owner(uuid) from public;
revoke all on function public.space_dek_epoch(uuid) from public;
grant execute on function public.is_space_member(uuid) to authenticated;
grant execute on function public.is_space_owner(uuid) to authenticated;
grant execute on function public.space_dek_epoch(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS policies that do not go through the shared helpers
-- ---------------------------------------------------------------------------

drop policy if exists memberships_select_own on public.memberships;
create policy memberships_select_own on public.memberships
  for select using (
    user_id = auth.uid()
    and public.is_space_member(space_id)
  );

drop policy if exists membership_keys_select_own on public.membership_keys;
create policy membership_keys_select_own on public.membership_keys
  for select using (
    user_id = auth.uid()
    and public.is_space_member(space_id)
  );

drop policy if exists join_requests_select_own_or_owner on public.join_requests;
create policy join_requests_select_own_or_owner on public.join_requests
  for select using (
    (
      user_id = auth.uid()
      and public.space_owner_has_sync_access(space_id)
    )
    or public.is_space_owner(space_id)
  );

-- ---------------------------------------------------------------------------
-- Spaces and membership RPCs
-- ---------------------------------------------------------------------------

create or replace function public.create_space(
  p_space_id uuid,
  p_encrypted_metadata text,
  p_alias text,
  p_public_key text,
  p_wrapped_dek text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_alias text := trim(p_alias);
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if not public.has_sync_access(v_user) then
    raise exception 'sync_access_required' using errcode = 'P0001';
  end if;
  if p_space_id is null
    or v_alias is null
    or char_length(v_alias) < 1
    or char_length(v_alias) > 16
  then
    raise exception 'invalid_alias' using errcode = 'P0001';
  end if;
  if p_encrypted_metadata is null
    or p_public_key is null
    or char_length(p_public_key) < 40
    or p_wrapped_dek is null
    or char_length(p_wrapped_dek) < 1
  then
    raise exception 'invalid_argument' using errcode = 'P0001';
  end if;

  insert into public.spaces (id, owner_id, encrypted_metadata, dek_epoch)
  values (p_space_id, v_user, p_encrypted_metadata, 1);

  insert into public.memberships (
    space_id, user_id, role, alias, public_key, fingerprint_hash
  ) values (
    p_space_id,
    v_user,
    'owner',
    v_alias,
    p_public_key,
    encode(sha256(convert_to(p_public_key, 'UTF8')), 'hex')
  );

  insert into public.membership_keys (space_id, user_id, dek_epoch, wrapped_dek)
  values (p_space_id, v_user, 1, p_wrapped_dek);

  return p_space_id;
end;
$$;

create or replace function public.update_space_metadata(
  p_space_id uuid,
  p_encrypted_metadata text,
  p_dek_epoch integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_epoch integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if p_encrypted_metadata is null or p_dek_epoch is null then
    raise exception 'invalid_argument' using errcode = 'P0001';
  end if;

  select s.dek_epoch into v_epoch
  from public.spaces s
  where s.id = p_space_id and s.owner_id = v_user
  for update;
  if not found then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
  if not public.has_sync_access(v_user) then
    raise exception 'sync_access_required' using errcode = 'P0001';
  end if;
  if v_epoch <> p_dek_epoch then
    raise exception 'stale_epoch' using errcode = 'P0001';
  end if;

  update public.spaces
  set encrypted_metadata = p_encrypted_metadata
  where id = p_space_id;
end;
$$;

create or replace function public.delete_space(p_space_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  perform 1
  from public.spaces
  where id = p_space_id and owner_id = v_user
  for update;
  if not found then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
  if not public.has_sync_access(v_user) then
    raise exception 'sync_access_required' using errcode = 'P0001';
  end if;

  update public.spaces
  set deleted_at = now()
  where id = p_space_id and owner_id = v_user;
end;
$$;

create or replace function public.set_space_deleted(
  p_space_id uuid,
  p_deleted_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  perform 1
  from public.spaces
  where id = p_space_id and owner_id = v_user
  for update;
  if not found then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
  if not public.has_sync_access(v_user) then
    raise exception 'sync_access_required' using errcode = 'P0001';
  end if;

  update public.spaces
  set deleted_at = p_deleted_at
  where id = p_space_id and owner_id = v_user;
end;
$$;

create or replace function public.purge_deleted_spaces()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_count integer;
begin
  if v_user is null and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if v_user is not null and not public.has_sync_access(v_user) then
    raise exception 'sync_access_required' using errcode = 'P0001';
  end if;

  delete from public.spaces
  where deleted_at is not null
    and deleted_at < now() - interval '7 days'
    and (v_user is null or owner_id = v_user);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.update_alias(
  p_membership_id uuid,
  p_alias text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_alias text := trim(p_alias);
  v_space uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if v_alias is null or char_length(v_alias) < 1 or char_length(v_alias) > 16 then
    raise exception 'invalid_alias' using errcode = 'P0001';
  end if;

  select m.space_id into v_space
  from public.memberships m
  where m.id = p_membership_id and m.user_id = v_user;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if not public.space_owner_has_sync_access(v_space) then
    raise exception 'sync_access_required' using errcode = 'P0001';
  end if;

  begin
    update public.memberships
    set alias = v_alias
    where id = p_membership_id and user_id = v_user;
    if not found then
      raise exception 'not_found' using errcode = 'P0001';
    end if;
  exception when unique_violation then
    raise exception 'alias_taken' using errcode = 'P0001';
  end;
end;
$$;

create or replace function public.enable_space_sharing(p_space_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  perform 1
  from public.spaces
  where id = p_space_id and owner_id = v_user
  for update;
  if not found then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
  if not public.has_sync_access(v_user) then
    raise exception 'sync_access_required' using errcode = 'P0001';
  end if;

  update public.spaces
  set sharing_enabled = true
  where id = p_space_id and owner_id = v_user;
end;
$$;

-- ---------------------------------------------------------------------------
-- Invitations and join requests
-- ---------------------------------------------------------------------------

create or replace function public.create_invitation(
  p_invitation_id uuid,
  p_space_id uuid,
  p_envelope text,
  p_dek_epoch integer,
  p_max_uses integer,
  p_expires_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_epoch integer;
  v_id uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if p_invitation_id is null
    or p_envelope is null
    or char_length(p_envelope) < 1
    or p_max_uses is null
    or p_max_uses < 1
    or p_expires_at is null
    or p_expires_at <= now()
    or p_dek_epoch is null
  then
    raise exception 'invalid_argument' using errcode = 'P0001';
  end if;

  select s.dek_epoch into v_epoch
  from public.spaces s
  where s.id = p_space_id and s.owner_id = v_user
  for update;
  if not found then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
  if not public.has_sync_access(v_user) then
    raise exception 'sync_access_required' using errcode = 'P0001';
  end if;
  if v_epoch <> p_dek_epoch then
    raise exception 'stale_epoch' using errcode = 'P0001';
  end if;

  insert into public.invitations (
    id, space_id, created_by, envelope, dek_epoch, max_uses, expires_at
  ) values (
    p_invitation_id, p_space_id, v_user, p_envelope, p_dek_epoch, p_max_uses, p_expires_at
  )
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.revoke_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  perform 1
  from public.invitations i
  join public.spaces s on s.id = i.space_id
  where i.id = p_invitation_id and s.owner_id = v_user
  for update of i;
  if not found then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
  if not public.has_sync_access(v_user) then
    raise exception 'sync_access_required' using errcode = 'P0001';
  end if;

  update public.invitations
  set status = 'revoked', envelope = null, revoked_at = now()
  where id = p_invitation_id;

  update public.join_requests
  set status = 'revoked', resolved_at = now()
  where invitation_id = p_invitation_id and status in ('pending', 'approved');
end;
$$;

create or replace function public.request_join(
  p_invitation_id uuid,
  p_alias text,
  p_public_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_alias text := trim(p_alias);
  v_inv public.invitations%ROWTYPE;
  v_pending integer;
  v_id uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if v_alias is null or char_length(v_alias) < 1 or char_length(v_alias) > 16 then
    raise exception 'invalid_alias' using errcode = 'P0001';
  end if;
  if p_public_key is null or char_length(p_public_key) < 40 then
    raise exception 'invalid_argument' using errcode = 'P0001';
  end if;

  select * into v_inv from public.invitations where id = p_invitation_id;
  if not found then
    raise exception 'invitation_not_found' using errcode = 'P0001';
  end if;
  if not public.space_owner_has_sync_access(v_inv.space_id) then
    raise exception 'sync_access_required' using errcode = 'P0001';
  end if;
  if v_inv.status <> 'active' then
    raise exception 'invitation_inactive' using errcode = 'P0001';
  end if;
  if v_inv.expires_at <= now() then
    raise exception 'invitation_expired' using errcode = 'P0001';
  end if;
  if v_inv.uses >= v_inv.max_uses then
    raise exception 'invitation_exhausted' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.memberships m
    where m.space_id = v_inv.space_id and m.user_id = v_user
  ) then
    raise exception 'already_member' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.join_requests jr
    where jr.invitation_id = p_invitation_id
      and jr.user_id = v_user
      and jr.status = 'rejected'
  ) then
    raise exception 'rejected' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.join_requests jr
    where jr.invitation_id = p_invitation_id
      and jr.user_id = v_user
      and jr.status in ('pending', 'approved')
  ) then
    raise exception 'already_requested' using errcode = 'P0001';
  end if;

  select count(*) into v_pending
  from public.join_requests
  where user_id = v_user and created_at > now() - interval '1 hour';
  if v_pending >= 10 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into public.join_requests (
    invitation_id, space_id, user_id, alias, public_key, fingerprint_hash
  ) values (
    p_invitation_id,
    v_inv.space_id,
    v_user,
    v_alias,
    p_public_key,
    encode(sha256(convert_to(p_public_key, 'UTF8')), 'hex')
  )
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.set_join_alias(
  p_request_id uuid,
  p_alias text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_alias text := trim(p_alias);
  v_space uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if v_alias is null or char_length(v_alias) < 1 or char_length(v_alias) > 16 then
    raise exception 'invalid_alias' using errcode = 'P0001';
  end if;

  select jr.space_id into v_space
  from public.join_requests jr
  where jr.id = p_request_id
    and jr.user_id = v_user
    and jr.status in ('pending', 'approved');
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if not public.space_owner_has_sync_access(v_space) then
    raise exception 'sync_access_required' using errcode = 'P0001';
  end if;

  update public.join_requests
  set alias = v_alias
  where id = p_request_id
    and user_id = v_user
    and status in ('pending', 'approved');
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.get_join_envelope(p_request_id uuid)
returns table (envelope text, dek_epoch integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  if not exists (
    select 1
    from public.join_requests jr
    join public.invitations i on i.id = jr.invitation_id
    where jr.id = p_request_id
      and jr.user_id = v_user
      and jr.status = 'approved'
      and i.status = 'active'
      and i.envelope is not null
      and public.space_owner_has_sync_access(jr.space_id)
  ) then
    raise exception 'not_approved' using errcode = 'P0001';
  end if;

  return query
  select i.envelope, i.dek_epoch
  from public.join_requests jr
  join public.invitations i on i.id = jr.invitation_id
  where jr.id = p_request_id
    and jr.user_id = v_user
    and jr.status = 'approved'
    and i.status = 'active'
    and i.envelope is not null
    and public.space_owner_has_sync_access(jr.space_id);
end;
$$;

create or replace function public.complete_join(
  p_request_id uuid,
  p_wrapped_dek text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_req public.join_requests%ROWTYPE;
  v_inv public.invitations%ROWTYPE;
  v_space public.spaces%ROWTYPE;
  v_membership uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if p_wrapped_dek is null or char_length(p_wrapped_dek) < 1 then
    raise exception 'invalid_argument' using errcode = 'P0001';
  end if;

  select * into v_req from public.join_requests where id = p_request_id for update;
  if not found then
    raise exception 'request_not_found' using errcode = 'P0001';
  end if;
  if v_req.user_id <> v_user then
    raise exception 'not_requester' using errcode = 'P0001';
  end if;
  if v_req.status <> 'approved' then
    raise exception 'not_approved' using errcode = 'P0001';
  end if;

  select * into v_inv from public.invitations where id = v_req.invitation_id;
  if not found then
    raise exception 'invitation_not_found' using errcode = 'P0001';
  end if;
  select * into v_space from public.spaces where id = v_req.space_id for update;
  if not found then
    raise exception 'space_not_found' using errcode = 'P0001';
  end if;
  if not public.has_sync_access(v_space.owner_id) then
    raise exception 'sync_access_required' using errcode = 'P0001';
  end if;
  if v_inv.dek_epoch <> v_space.dek_epoch then
    raise exception 'stale_invitation' using errcode = 'P0001';
  end if;

  begin
    insert into public.memberships (
      space_id, user_id, role, alias, public_key, fingerprint_hash
    ) values (
      v_req.space_id,
      v_user,
      'member',
      v_req.alias,
      v_req.public_key,
      v_req.fingerprint_hash
    )
    returning id into v_membership;
  exception when unique_violation then
    if exists (
      select 1 from public.memberships
      where space_id = v_req.space_id and user_id = v_user
    ) then
      raise exception 'already_member' using errcode = 'P0001';
    else
      raise exception 'alias_taken' using errcode = 'P0001';
    end if;
  end;

  insert into public.membership_keys (space_id, user_id, dek_epoch, wrapped_dek)
  values (v_req.space_id, v_user, v_space.dek_epoch, p_wrapped_dek);

  update public.join_requests
  set status = 'completed', resolved_at = now(), completed_at = now()
  where id = v_req.id;

  return v_membership;
end;
$$;

-- ---------------------------------------------------------------------------
-- Revocation and rotation
-- ---------------------------------------------------------------------------

create or replace function public.remove_member(
  p_membership_id uuid,
  p_expected_epoch integer,
  p_wraps jsonb,
  p_encrypted_metadata text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_m public.memberships%ROWTYPE;
  v_space public.spaces%ROWTYPE;
  v_new_epoch integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if p_wraps is null
    or jsonb_typeof(p_wraps) <> 'array'
    or p_expected_epoch is null
  then
    raise exception 'invalid_wraps' using errcode = 'P0001';
  end if;
  if p_encrypted_metadata is null
    or char_length(p_encrypted_metadata) < 1
  then
    raise exception 'invalid_argument' using errcode = 'P0001';
  end if;

  select * into v_m from public.memberships where id = p_membership_id;
  if not found then
    raise exception 'membership_not_found' using errcode = 'P0001';
  end if;
  select * into v_space from public.spaces where id = v_m.space_id for update;
  if not found then
    raise exception 'space_not_found' using errcode = 'P0001';
  end if;
  perform 1
  from public.memberships
  where id = p_membership_id
  for update;
  if not found then
    raise exception 'membership_not_found' using errcode = 'P0001';
  end if;
  if v_space.owner_id <> v_user then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
  if not public.has_sync_access(v_user) then
    raise exception 'sync_access_required' using errcode = 'P0001';
  end if;
  if v_m.role = 'owner' then
    raise exception 'cannot_remove_owner' using errcode = 'P0001';
  end if;
  if v_space.dek_epoch <> p_expected_epoch then
    raise exception 'stale_epoch' using errcode = 'P0001';
  end if;

  perform public.assert_wraps_cover(v_m.space_id, p_wraps, p_membership_id);

  v_new_epoch := v_space.dek_epoch + 1;

  insert into public.membership_keys (space_id, user_id, dek_epoch, wrapped_dek)
  select v_m.space_id, m.user_id, v_new_epoch, w->>'wrapped_dek'
  from jsonb_array_elements(p_wraps) w
  join public.memberships m on m.id = (w->>'membership_id')::uuid
  where m.space_id = v_m.space_id;

  update public.spaces
  set dek_epoch = v_new_epoch,
      encrypted_metadata = p_encrypted_metadata
  where id = v_m.space_id;

  delete from public.memberships where id = p_membership_id;

  update public.invitations
  set status = 'revoked', envelope = null, revoked_at = now()
  where space_id = v_m.space_id and status = 'active';

  update public.join_requests
  set status = 'revoked', resolved_at = now()
  where space_id = v_m.space_id and status in ('pending', 'approved');
end;
$$;

create or replace function public.leave_space(p_membership_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_role text;
  v_space uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  select role, space_id into v_role, v_space
  from public.memberships
  where id = p_membership_id and user_id = v_user
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if v_role = 'owner' then
    raise exception 'owner_cannot_leave' using errcode = 'P0001';
  end if;
  if not public.space_owner_has_sync_access(v_space) then
    raise exception 'sync_access_required' using errcode = 'P0001';
  end if;

  delete from public.memberships where id = p_membership_id;
end;
$$;

create or replace function public.rotate_space_key(
  p_space_id uuid,
  p_expected_epoch integer,
  p_wraps jsonb,
  p_encrypted_metadata text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_space public.spaces%ROWTYPE;
  v_new_epoch integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if p_wraps is null
    or jsonb_typeof(p_wraps) <> 'array'
    or p_expected_epoch is null
  then
    raise exception 'invalid_wraps' using errcode = 'P0001';
  end if;
  if p_encrypted_metadata is null
    or char_length(p_encrypted_metadata) < 1
  then
    raise exception 'invalid_argument' using errcode = 'P0001';
  end if;

  select * into v_space from public.spaces where id = p_space_id for update;
  if not found then
    raise exception 'space_not_found' using errcode = 'P0001';
  end if;
  if v_space.owner_id <> v_user then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
  if not public.has_sync_access(v_user) then
    raise exception 'sync_access_required' using errcode = 'P0001';
  end if;
  if v_space.dek_epoch <> p_expected_epoch then
    raise exception 'stale_epoch' using errcode = 'P0001';
  end if;

  perform public.assert_wraps_cover(p_space_id, p_wraps, null);

  v_new_epoch := v_space.dek_epoch + 1;

  insert into public.membership_keys (space_id, user_id, dek_epoch, wrapped_dek)
  select p_space_id, m.user_id, v_new_epoch, w->>'wrapped_dek'
  from jsonb_array_elements(p_wraps) w
  join public.memberships m on m.id = (w->>'membership_id')::uuid
  where m.space_id = p_space_id;

  update public.spaces
  set dek_epoch = v_new_epoch,
      encrypted_metadata = p_encrypted_metadata
  where id = p_space_id;

  update public.invitations
  set status = 'revoked', envelope = null, revoked_at = now()
  where space_id = p_space_id and status = 'active';

  update public.join_requests
  set status = 'revoked', resolved_at = now()
  where space_id = p_space_id and status in ('pending', 'approved');
end;
$$;

-- ---------------------------------------------------------------------------
-- CRDT log
-- ---------------------------------------------------------------------------

create or replace function public.append_document_updates(
  p_document_id uuid,
  p_updates jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_space uuid;
  v_membership uuid;
  v_epoch integer;
  v_owner uuid;
  v_next bigint;
  v_update jsonb;
  v_client uuid;
  v_client_seq bigint;
  v_update_epoch integer;
  v_encrypted text;
  v_existing bigint;
  v_result jsonb := '[]'::jsonb;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if p_updates is null or jsonb_typeof(p_updates) <> 'array' then
    raise exception 'invalid_updates' using errcode = 'P0001';
  end if;

  select d.space_id into v_space
  from public.documents d
  where d.id = p_document_id
  for update;
  if not found then
    raise exception 'document_not_found' using errcode = 'P0001';
  end if;
  select m.id into v_membership
  from public.memberships m
  where m.space_id = v_space and m.user_id = v_user;
  if not found then
    raise exception 'not_member' using errcode = 'P0001';
  end if;

  select s.dek_epoch, s.owner_id into v_epoch, v_owner
  from public.spaces s
  where s.id = v_space;
  if not public.has_sync_access(v_owner) then
    raise exception 'sync_access_required' using errcode = 'P0001';
  end if;

  select greatest(
    coalesce((
      select max(u.server_seq)
      from public.document_updates u
      where u.document_id = p_document_id
    ), 0),
    coalesce((
      select ds.sequence
      from public.document_snapshots ds
      where ds.document_id = p_document_id
    ), 0)
  ) into v_next;

  for v_update in select value from jsonb_array_elements(p_updates) loop
    v_client := (v_update->>'client_id')::uuid;
    v_client_seq := (v_update->>'client_seq')::bigint;
    v_update_epoch := (v_update->>'dek_epoch')::integer;
    v_encrypted := v_update->>'encrypted_update';

    if v_client is null
      or v_client_seq is null
      or v_update_epoch is null
      or v_encrypted is null
    then
      raise exception 'invalid_updates' using errcode = 'P0001';
    end if;
    if v_update_epoch <> v_epoch then
      raise exception 'stale_epoch' using errcode = 'P0001';
    end if;

    select u.server_seq into v_existing
    from public.document_updates u
    where u.document_id = p_document_id
      and u.membership_id = v_membership
      and u.client_id = v_client
      and u.client_seq = v_client_seq;

    if found then
      v_result := v_result || jsonb_build_array(jsonb_build_object(
        'client_id', v_client,
        'client_seq', v_client_seq,
        'server_seq', v_existing
      ));
      continue;
    end if;

    v_next := v_next + 1;
    insert into public.document_updates (
      document_id, server_seq, space_id, membership_id, client_id, client_seq,
      encrypted_update, dek_epoch
    ) values (
      p_document_id, v_next, v_space, v_membership, v_client, v_client_seq,
      v_encrypted, v_update_epoch
    );

    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'client_id', v_client,
      'client_seq', v_client_seq,
      'server_seq', v_next
    ));
  end loop;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants (re-assert for replaced functions)
-- ---------------------------------------------------------------------------

revoke all on function public.create_space(uuid, text, text, text, text) from public;
revoke all on function public.update_space_metadata(uuid, text, integer) from public;
revoke all on function public.delete_space(uuid) from public;
revoke all on function public.set_space_deleted(uuid, timestamptz) from public;
revoke all on function public.purge_deleted_spaces() from public;
revoke all on function public.update_alias(uuid, text) from public;
revoke all on function public.enable_space_sharing(uuid) from public;
revoke all on function public.create_invitation(uuid, uuid, text, integer, integer, timestamptz) from public;
revoke all on function public.revoke_invitation(uuid) from public;
revoke all on function public.request_join(uuid, text, text) from public;
revoke all on function public.set_join_alias(uuid, text) from public;
revoke all on function public.get_join_envelope(uuid) from public;
revoke all on function public.complete_join(uuid, text) from public;
revoke all on function public.remove_member(uuid, integer, jsonb, text) from public;
revoke all on function public.leave_space(uuid) from public;
revoke all on function public.rotate_space_key(uuid, integer, jsonb, text) from public;
revoke all on function public.append_document_updates(uuid, jsonb) from public;

grant execute on function public.create_space(uuid, text, text, text, text) to authenticated;
grant execute on function public.update_space_metadata(uuid, text, integer) to authenticated;
grant execute on function public.delete_space(uuid) to authenticated;
grant execute on function public.set_space_deleted(uuid, timestamptz) to authenticated;
grant execute on function public.purge_deleted_spaces() to authenticated, service_role;
grant execute on function public.update_alias(uuid, text) to authenticated;
grant execute on function public.enable_space_sharing(uuid) to authenticated;
grant execute on function public.create_invitation(uuid, uuid, text, integer, integer, timestamptz) to authenticated;
grant execute on function public.revoke_invitation(uuid) to authenticated;
grant execute on function public.request_join(uuid, text, text) to authenticated;
grant execute on function public.set_join_alias(uuid, text) to authenticated;
grant execute on function public.get_join_envelope(uuid) to authenticated;
grant execute on function public.complete_join(uuid, text) to authenticated;
grant execute on function public.remove_member(uuid, integer, jsonb, text) to authenticated;
grant execute on function public.leave_space(uuid) to authenticated;
grant execute on function public.rotate_space_key(uuid, integer, jsonb, text) to authenticated;
grant execute on function public.append_document_updates(uuid, jsonb) to authenticated;

-- down:
-- drop trigger if exists subscriptions_set_updated_at on public.subscriptions;
-- drop function if exists public.append_document_updates(uuid, jsonb);
-- drop function if exists public.rotate_space_key(uuid, integer, jsonb, text);
-- drop function if exists public.leave_space(uuid);
-- drop function if exists public.remove_member(uuid, integer, jsonb, text);
-- drop function if exists public.complete_join(uuid, text);
-- drop function if exists public.get_join_envelope(uuid);
-- drop function if exists public.set_join_alias(uuid, text);
-- drop function if exists public.request_join(uuid, text, text);
-- drop function if exists public.revoke_invitation(uuid);
-- drop function if exists public.create_invitation(uuid, uuid, text, integer, integer, timestamptz);
-- drop function if exists public.enable_space_sharing(uuid);
-- drop function if exists public.update_alias(uuid, text);
-- drop function if exists public.purge_deleted_spaces();
-- drop function if exists public.set_space_deleted(uuid, timestamptz);
-- drop function if exists public.delete_space(uuid);
-- drop function if exists public.update_space_metadata(uuid, text, integer);
-- drop function if exists public.create_space(uuid, text, text, text, text);
-- drop function if exists public.space_sync_access(uuid);
-- drop function if exists public.space_owner_has_sync_access(uuid);
-- drop function if exists public.has_sync_access(uuid);
-- (then restore the Space helpers and RPCs from the sharing migrations, and
-- re-apply the policy definitions from 20261102_spaces_sharing_02_rls.sql)
-- drop policy if exists join_requests_select_own_or_owner on public.join_requests;
-- drop policy if exists membership_keys_select_own on public.membership_keys;
-- drop policy if exists memberships_select_own on public.memberships;
-- drop policy if exists grandfathered_accounts_select_own on public.grandfathered_accounts;
-- drop policy if exists subscriptions_select_own on public.subscriptions;
-- drop table if exists public.grandfathered_accounts cascade;
-- drop table if exists public.subscriptions cascade;
