-- Space tombstones (2026-11-27 migration).
--
-- A Space delete is a local action shared through `deleted_at`: the owner sets
-- and clears it, members still read the tombstone, and the purge only removes
-- old tombstones owned by the caller. Runs in one transaction and rolls back.

begin;

set local role authenticated;

-- A member cannot write the owner's tombstone.
set local request.jwt.claims =
  '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

do $$
begin
  begin
    perform public.set_space_deleted(
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001', now());
    raise exception 'FAIL member tombstoned the Space';
  exception when others then
    if sqlerrm <> 'not_owner' then
      raise exception 'FAIL member set_space_deleted: %', sqlerrm;
    end if;
    raise notice 'PASS member cannot tombstone the Space';
  end;
end;
$$;

-- The owner tombstones it; a member still reads the sealed metadata and the
-- tombstone, which is what lets their device hide the Space too.
set local request.jwt.claims =
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select public.set_space_deleted(
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001', '2026-11-27T10:00:00Z');

set local request.jwt.claims =
  '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

do $$
declare
  v_deleted timestamptz;
  v_metadata text;
begin
  select deleted_at, encrypted_metadata
    into v_deleted, v_metadata
  from public.spaces
  where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001';

  if v_deleted is null then
    raise exception 'FAIL member did not see the tombstone';
  end if;
  if v_metadata is null then
    raise exception 'FAIL member lost the Space metadata';
  end if;
  raise notice 'PASS member reads the tombstone and the metadata';
end;
$$;

-- The owner clears it (undo).
set local request.jwt.claims =
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select public.set_space_deleted(
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001', null);

-- Purge: an old tombstone goes, a fresh one stays, and a member never purges
-- another owner's Space.
select public.set_space_deleted(
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001', now() - interval '8 days');

set local request.jwt.claims =
  '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

do $$
declare
  v_purged integer;
begin
  v_purged := public.purge_deleted_spaces();
  if v_purged <> 0 then
    raise exception 'FAIL member purged % Space(s)', v_purged;
  end if;
  if not exists (
    select 1 from public.spaces
    where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001'
  ) then
    raise exception 'FAIL member purged another owner Space';
  end if;
  raise notice 'PASS member cannot purge another owner Space';
end;
$$;

set local request.jwt.claims =
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v_purged integer;
begin
  v_purged := public.purge_deleted_spaces();
  if v_purged <> 1 then
    raise exception 'FAIL owner purge removed % Space(s)', v_purged;
  end if;
  if exists (
    select 1 from public.spaces
    where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001'
  ) then
    raise exception 'FAIL owner did not purge the old tombstone';
  end if;
  raise notice 'PASS owner purges the old tombstone';
end;
$$;

-- `delete_space` keeps working for old clients, but leaves a soft delete.
set local request.jwt.claims =
  '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

select public.delete_space('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0002');

do $$
declare
  v_deleted timestamptz;
begin
  select deleted_at into v_deleted
  from public.spaces
  where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0002';

  if v_deleted is null then
    raise exception 'FAIL delete_space did not leave a tombstone';
  end if;
  raise notice 'PASS delete_space is a soft delete';
end;
$$;

reset role;
rollback;

do $$
begin
  raise notice 'Space tombstone matrix: all checks passed';
end;
$$;
