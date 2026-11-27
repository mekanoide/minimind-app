-- Migration: Spaces and sharing — Space tombstones
-- Date: 2026-11-27
--
-- Deleting a Space is a local operation: the row keeps `deleted_at` (soft
-- delete), the UI hides it, the sync shares the tombstone, and both sides purge
-- it after the retention window. `delete_space` used to remove the row
-- outright, so the deletion could never travel to another device and a boot
-- re-materialised the Space from the server.

alter table public.spaces
  add column if not exists deleted_at timestamptz;

create index if not exists spaces_deleted_at_idx
  on public.spaces (deleted_at)
  where deleted_at is not null;

-- Owner-only: sets or clears (undo) the tombstone. The row and memberships stay
-- until the purge, so every device can still read the tombstone.
create or replace function public.set_space_deleted(
  p_space_id uuid,
  p_deleted_at timestamptz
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

  update public.spaces
  set deleted_at = p_deleted_at
  where id = p_space_id and owner_id = v_user;
  if not found then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.set_space_deleted(uuid, timestamptz) from public;
grant execute on function public.set_space_deleted(uuid, timestamptz) to authenticated;

-- Keeps its name and owner check, but now soft-deletes. Old clients that still
-- call it leave a tombstone instead of destroying the row.
create or replace function public.delete_space(p_space_id uuid)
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
  set deleted_at = now()
  where id = p_space_id and owner_id = v_user;
  if not found then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
end;
$$;

-- Drops the Spaces whose tombstone outlived the retention window, cascading to
-- memberships, Documents and labels. An authenticated caller only purges its
-- own Spaces; the service role (the scheduled job) purges every account.
create or replace function public.purge_deleted_spaces()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_count integer;
begin
  if v_user is null and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  delete from public.spaces
  where deleted_at is not null
    and deleted_at < now() - interval '7 days'
    and (v_user is null or owner_id = v_user);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.purge_deleted_spaces() from public;
grant execute on function public.purge_deleted_spaces()
  to authenticated, service_role;

-- down:
-- drop function if exists public.purge_deleted_spaces();
-- drop function if exists public.set_space_deleted(uuid, timestamptz);
-- alter table public.spaces drop column if exists deleted_at;
-- (restore delete_space from 20261102_spaces_sharing_03_rpc.sql)
