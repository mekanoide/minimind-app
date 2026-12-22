-- Migration: atomic passphrase rotation for OTP accounts
-- Date: 2026-12-22
--
-- Re-wraps the account DEK under a new passphrase and, when the account has a
-- sharing identity, re-wraps its X25519 private key under the same new
-- passphrase in one transaction. The DEK and the identity keypair do not
-- change, so no content or shared Space keys need to be re-encrypted.

create or replace function public.rotate_passphrase_keys(
  p_wrapped_key text,
  p_wrapped_private_key text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_identity_exists boolean;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if p_wrapped_key is null or char_length(p_wrapped_key) < 1 then
    raise exception 'invalid_argument' using errcode = 'P0001';
  end if;

  select exists (
    select 1 from public.user_identity_keys where user_id = v_user
  ) into v_identity_exists;

  if v_identity_exists
    and (p_wrapped_private_key is null
      or char_length(p_wrapped_private_key) < 1)
  then
    raise exception 'identity_required' using errcode = 'P0001';
  end if;

  update public.user_keys
  set wrapped_key = p_wrapped_key,
      algorithm = 'PBKDF2-AES-KW',
      key_version = 4,
      updated_at = now()
  where user_id = v_user;

  if not found then
    raise exception 'key_not_found' using errcode = 'P0001';
  end if;

  if v_identity_exists then
    update public.user_identity_keys
    set wrapped_private_key = p_wrapped_private_key,
        updated_at = now()
    where user_id = v_user;
  end if;
end;
$$;

revoke all on function public.rotate_passphrase_keys(text, text) from public;
grant execute on function public.rotate_passphrase_keys(text, text) to authenticated;

-- down: DROP FUNCTION public.rotate_passphrase_keys(text, text);
