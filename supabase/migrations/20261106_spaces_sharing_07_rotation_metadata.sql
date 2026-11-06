-- Migration: Spaces and sharing — reseal Space metadata on key rotation
-- Date: 2026-11-06
-- Spec: mgmt/minimind/scratch/sharing-collaboration/issues/10-spaces-sharing-ui.md
--
-- remove_member and rotate_space_key bump spaces.dek_epoch. The Space metadata
-- is sealed with the DEK and the epoch as associated data, so bumping the epoch
-- without resealing leaves the name unreadable for anyone who joins afterwards.
-- Both RPCs now take the metadata resealed under the new DEK/epoch and store it
-- in the same transaction as the wraps.

drop function if exists public.remove_member(uuid, integer, jsonb);
drop function if exists public.rotate_space_key(uuid, integer, jsonb);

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

revoke all on function public.remove_member(uuid, integer, jsonb, text) from public;
revoke all on function public.rotate_space_key(uuid, integer, jsonb, text) from public;

grant execute on function public.remove_member(uuid, integer, jsonb, text) to authenticated;
grant execute on function public.rotate_space_key(uuid, integer, jsonb, text) to authenticated;

-- down:
-- drop function if exists public.rotate_space_key(uuid, integer, jsonb, text);
-- drop function if exists public.remove_member(uuid, integer, jsonb, text);
-- (then re-apply 20261102_spaces_sharing_03_rpc.sql for the three-argument forms)
