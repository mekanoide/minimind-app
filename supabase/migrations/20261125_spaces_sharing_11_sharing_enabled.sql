-- Migration: Spaces and sharing — the sharing_enabled boundary
-- Date: 2026-11-25
-- Spec: mgmt/minimind/scratch/v6-implementation/synced-migration-plan.md
--
-- Ticket 08 publishes every Space of an account as a v6 Space so a second
-- device can materialise it. Publishing is not sharing: a personal Space has
-- only the owner's membership. This flag separates "migrated to v6" (false)
-- from "another person can read it" (true), so bootstrap does not present a
-- migrated personal Space as shared and the sharing UI stays opt-in.

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'spaces'
      and column_name = 'sharing_enabled'
  ) then
    alter table public.spaces
      add column sharing_enabled boolean not null default false;

    -- Every Space that exists before this migration was created by the
    -- sharing flow, so it is shared. The guard makes the backfill run once:
    -- re-applying the file must not turn published personal Spaces on.
    update public.spaces set sharing_enabled = true;
  end if;
end;
$$;

create or replace function public.enable_space_sharing(p_space_id uuid)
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

  update public.spaces
  set sharing_enabled = true
  where id = p_space_id and owner_id = v_user;
  if not found then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.enable_space_sharing(uuid) from public;
grant execute on function public.enable_space_sharing(uuid) to authenticated;

-- down:
-- drop function if exists public.enable_space_sharing(uuid);
-- alter table public.spaces drop column if exists sharing_enabled;
