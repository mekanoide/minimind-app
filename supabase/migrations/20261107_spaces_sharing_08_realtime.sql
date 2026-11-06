-- Migration: Spaces and sharing — publish join requests for Realtime
-- Date: 2026-11-07
-- Spec: mgmt/minimind/scratch/sharing-collaboration/issues/10-spaces-sharing-ui.md
--
-- The invitee learns about approval and the owner's selector shows the pending
-- count: both read `join_requests` over Realtime instead of polling. RLS still
-- filters the rows (join_requests_select_own_or_owner), so each subscriber only
-- receives its own request or the requests of the Spaces it owns.
--
-- `replica identity full` is required so the OLD row of an UPDATE carries the
-- columns the policy needs to decide whether the subscriber may see the change.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'join_requests'
    ) then
      alter publication supabase_realtime add table public.join_requests;
    end if;
  end if;
end
$$;

alter table public.join_requests replica identity full;

-- down:
-- alter table public.join_requests replica identity default;
-- alter publication supabase_realtime drop table public.join_requests;
