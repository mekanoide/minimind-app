-- Migration: email + OTP auth — make a converted account OTP-only
-- Date: 2026-10-19
--
-- Seed accounts authenticate with a derived anonymous email + password.
-- Conversion keeps the same auth.users row (the user id all data is keyed to)
-- and clears the derived password, so the account only authenticates via the
-- email OTP flow. The app changes the email first (via auth.updateUser) and
-- calls this RPC once the new address is confirmed.

CREATE OR REPLACE FUNCTION public.convert_to_otp_only()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE auth.users
  SET
    encrypted_password = '',
    updated_at = now()
  WHERE id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User not found';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.convert_to_otp_only() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.convert_to_otp_only() TO authenticated;

-- down: DROP FUNCTION public.convert_to_otp_only();
