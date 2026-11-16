-- Migration: Spaces and sharing — revoke anon access
-- Date: 2026-11-03
--
-- RLS already returns no rows to anon, but the Supabase default grants still
-- let anon reach the tables. Least privilege: sharing tables are for
-- authenticated accounts only.

revoke all on public.profiles from anon;
revoke all on public.user_identity_keys from anon;
revoke all on public.spaces from anon;
revoke all on public.memberships from anon;
revoke all on public.membership_keys from anon;
revoke all on public.documents from anon;
revoke all on public.space_labels from anon;
revoke all on public.document_updates from anon;
revoke all on public.document_snapshots from anon;
revoke all on public.invitations from anon;
revoke all on public.join_requests from anon;
revoke all on public.space_members from anon;

-- down: intentionally a no-op; anonymous access is not restored.
