-- Migration: Spaces and sharing — atomic identity upsert
-- Date: 2026-11-04
--
-- The client publishes the X25519 public key and the passphrase-wrapped
-- private key together. Two separate client upserts can leave a half identity
-- (public key without the blob), which is unrecoverable; one SECURITY DEFINER
-- function keeps them in the same transaction.

create or replace function public.upsert_sharing_identity(
  p_public_key text,
  p_wrapped_private_key text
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
  if p_public_key is null
    or char_length(p_public_key) < 40
    or p_wrapped_private_key is null
    or char_length(p_wrapped_private_key) < 1
  then
    raise exception 'invalid_argument' using errcode = 'P0001';
  end if;

  insert into public.profiles (user_id, public_key)
  values (v_user, p_public_key)
  on conflict (user_id) do update
  set public_key = excluded.public_key;

  insert into public.user_identity_keys (
    user_id, wrapped_private_key, algorithm, key_version
  ) values (
    v_user, p_wrapped_private_key, 'X25519-PBKDF2-AES-KW', 1
  )
  on conflict (user_id) do update
  set wrapped_private_key = excluded.wrapped_private_key,
      algorithm = excluded.algorithm,
      key_version = excluded.key_version;
end;
$$;

revoke all on function public.upsert_sharing_identity(text, text) from public;
grant execute on function public.upsert_sharing_identity(text, text) to authenticated;

-- down:
-- drop function if exists public.upsert_sharing_identity(text, text);
