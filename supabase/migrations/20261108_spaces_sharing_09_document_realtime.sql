-- Migration: Spaces and sharing — publish document content for Realtime
-- Date: 2026-11-08
-- Spec: mgmt/minimind/scratch/sharing-collaboration/issues/10-spaces-sharing-ui.md
--
-- Shared content syncs by pulling: the ciphertext arrives over Realtime, but the
-- client re-reads the Space's `documents`, `document_updates` and
-- `document_snapshots` to decrypt the newest row. RLS scopes every row to the
-- Space's members, so a subscriber only hears about Spaces it belongs to.
--
-- `replica identity full` is required for the tables that are UPDATEd
-- (`documents` on delete/rename, `document_snapshots` on compaction) so the OLD
-- row carries the columns the policy needs. `document_updates` is append-only.

do $$
declare
  target text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;

  foreach target in array array[
    'documents', 'document_updates', 'document_snapshots'
  ]
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = target
    ) then
      execute format(
        'alter publication supabase_realtime add table public.%I', target
      );
    end if;
  end loop;
end
$$;

alter table public.documents replica identity full;
alter table public.document_snapshots replica identity full;

-- down:
-- alter table public.document_snapshots replica identity default;
-- alter table public.documents replica identity default;
-- alter publication supabase_realtime drop table public.document_snapshots;
-- alter publication supabase_realtime drop table public.document_updates;
-- alter publication supabase_realtime drop table public.documents;
