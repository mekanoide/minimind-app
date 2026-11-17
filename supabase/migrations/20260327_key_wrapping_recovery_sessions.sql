-- Migration: Key Wrapping, Recovery Backup, and Session Management
-- Date: 2026-03-27
--
-- This migration adds three capabilities to Minimind's auth system:
-- 1. Key wrapping: decouples the encryption key from the seed phrase
-- 2. Recovery backup: encrypted seed backup with passphrase
-- 3. Session management: device tracking and revocation


-- ============================================================
-- 1. USER_KEYS: Stores the wrapped (encrypted) encryption key
-- ============================================================

CREATE TABLE IF NOT EXISTS public.user_keys (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
  wrapped_key text NOT NULL,
  algorithm text NOT NULL DEFAULT 'AES-KW',
  key_version integer NOT NULL DEFAULT 1,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.user_keys ENABLE ROW LEVEL SECURITY;

-- `create policy` fails on a second run: clear this file's names first so the
-- migration can be applied again (partially applied environments, retries).
DO $$
DECLARE
  p record;
BEGIN
  FOR p IN
    SELECT c.relname AS tbl, pol.polname AS pol
    FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname IN ('user_keys', 'recovery_backups', 'user_sessions')
  LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', p.pol, p.tbl);
  END LOOP;
END;
$$;

CREATE POLICY "user_keys_select"
  ON public.user_keys FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "user_keys_insert"
  ON public.user_keys FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "user_keys_update"
  ON public.user_keys FOR UPDATE
  USING (auth.uid() = user_id);


-- ============================================================
-- 2. RECOVERY_BACKUPS: Encrypted seed backups (no user_id)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.recovery_backups (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  recovery_id text NOT NULL UNIQUE,
  encrypted_seed text NOT NULL,
  algorithm text NOT NULL DEFAULT 'PBKDF2-AES-GCM',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE public.recovery_backups ENABLE ROW LEVEL SECURITY;

-- Public access: recovery works without authentication.
-- The recovery_id is a PBKDF2 hash of the passphrase — not guessable.
CREATE POLICY "recovery_insert"
  ON public.recovery_backups FOR INSERT
  WITH CHECK (true);

CREATE POLICY "recovery_select"
  ON public.recovery_backups FOR SELECT
  USING (true);

CREATE POLICY "recovery_update"
  ON public.recovery_backups FOR UPDATE
  USING (true);


-- ============================================================
-- 3. USER_SESSIONS: Device tracking and revocation
-- ============================================================

CREATE TABLE IF NOT EXISTS public.user_sessions (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_name text NOT NULL,
  ua_hash text NOT NULL,
  last_active timestamptz DEFAULT now(),
  created_at timestamptz DEFAULT now(),
  revoked_at timestamptz DEFAULT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON public.user_sessions(user_id);

ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "sessions_select"
  ON public.user_sessions FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "sessions_insert"
  ON public.user_sessions FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "sessions_update"
  ON public.user_sessions FOR UPDATE
  USING (auth.uid() = user_id);


-- ============================================================
-- 4. ROTATE_CREDENTIALS: Updates auth email + password
-- ============================================================

CREATE OR REPLACE FUNCTION public.rotate_credentials(
  new_email text,
  new_password text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE auth.users
  SET
    email = new_email,
    encrypted_password = crypt(new_password, gen_salt('bf')),
    updated_at = now()
  WHERE id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User not found';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.rotate_credentials(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rotate_credentials(text, text) TO authenticated;


-- ============================================================
-- 5. REVOKE_SESSION: Marks a session as revoked
-- ============================================================

CREATE OR REPLACE FUNCTION public.revoke_session(session_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.user_sessions
  SET revoked_at = now()
  WHERE id = session_id
    AND user_id = auth.uid()
    AND revoked_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found or already revoked';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_session(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_session(uuid) TO authenticated;
