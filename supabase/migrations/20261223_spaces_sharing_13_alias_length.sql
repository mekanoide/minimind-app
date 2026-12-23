-- Migration: Spaces and sharing — cap member aliases at 16 characters
-- Date: 2026-12-23
--
-- The alias is the only name other members see, so the UI now limits it to 16
-- characters. Enforce the same bound across every RPC that accepts one:
-- create_space, update_alias, request_join and set_join_alias.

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
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if v_alias is null or char_length(v_alias) < 1 or char_length(v_alias) > 16 then
    raise exception 'invalid_alias' using errcode = 'P0001';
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
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if v_alias is null or char_length(v_alias) < 1 or char_length(v_alias) > 16 then
    raise exception 'invalid_alias' using errcode = 'P0001';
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

revoke all on function public.create_space(uuid, text, text, text, text) from public;
revoke all on function public.update_alias(uuid, text) from public;
revoke all on function public.request_join(uuid, text, text) from public;
revoke all on function public.set_join_alias(uuid, text) from public;

grant execute on function public.create_space(uuid, text, text, text, text) to authenticated;
grant execute on function public.update_alias(uuid, text) to authenticated;
grant execute on function public.request_join(uuid, text, text) to authenticated;
grant execute on function public.set_join_alias(uuid, text) to authenticated;

-- down:
-- re-apply the same functions from 20261102_spaces_sharing_03_rpc.sql and
-- 20261105_spaces_sharing_06_client_space_id.sql to restore the 64-character cap.
