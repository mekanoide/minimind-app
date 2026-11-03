-- STAGING ONLY — destructive cleanup for the discarded v6 schema.
--
-- Drops the legacy content tables so the sharing migration can create its own.
-- public.profiles is compatible and is kept; the migration replaces its old
-- policies and adds the timestamps.
--
-- Run once against staging before 20261102_spaces_sharing_01_schema.sql.
-- Do not run against production.

drop table if exists public.memberships cascade;
drop table if exists public.documents cascade;
drop table if exists public.labels cascade;
drop table if exists public.spaces cascade;

-- If you also want a clean profiles table (instead of reusing the existing
-- one), uncomment the next line. It deletes any legacy profile rows.
-- drop table if exists public.profiles cascade;
