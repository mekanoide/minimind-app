-- STAGING ONLY — destructive cleanup for the discarded v6 schema.
--
-- Drops the legacy content tables so the sharing migration can create its own.
-- public.profiles is compatible and is kept; the migration replaces its old
-- policies and adds the timestamps.
--
-- public.labels is the v5 per-account label table (id, user_id, context_id,
-- name, encrypted_data, ...) and the v5 sync still writes it. It is NOT a
-- legacy v6 table: the shared-Space labels live in public.space_labels. Never
-- drop public.labels here.
--
-- Run once against staging before 20261102_spaces_sharing_01_schema.sql.
-- Do not run against production.

drop table if exists public.memberships cascade;
drop table if exists public.documents cascade;
drop table if exists public.spaces cascade;

-- If you also want a clean profiles table (instead of reusing the existing
-- one), uncomment the next line. It deletes any legacy profile rows.
-- drop table if exists public.profiles cascade;
