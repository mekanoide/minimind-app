-- Migration: Spaces and sharing — client-generated Space ids
-- Date: 2026-11-05
-- Spec: mgmt/minimind/scratch/sharing-collaboration/issues/14-spaces-management-sync-duplication.md
--
-- The local Space id is the identity shared across devices (ticket 14): the
-- client generates it and the server must persist that same id. Publishing is
-- then idempotent — a retry collides on the primary key instead of creating a
-- duplicate Space.

drop function if exists public.create_space(text, text, text, text);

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
    or char_length(v_alias) > 64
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

revoke all on function public.create_space(uuid, text, text, text, text) from public;
grant execute on function public.create_space(uuid, text, text, text, text) to authenticated;

-- down:
-- drop function if exists public.create_space(uuid, text, text, text, text);
-- recreate the previous signature (p_encrypted_metadata, p_alias, p_public_key,
-- p_wrapped_dek) from 20261102_spaces_sharing_03_rpc.sql; existing rows keep
-- their server-generated ids.
