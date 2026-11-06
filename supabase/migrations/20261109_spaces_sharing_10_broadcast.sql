-- Migration: Spaces and sharing — private Broadcast for shared documents
-- Date: 2026-11-09
-- Spec: mgmt/minimind/scratch/sharing-collaboration/issues/02-research-supabase-realtime-crdt.md
--
-- Live Yjs updates and presence travel over private Broadcast channels:
-- `space:<spaceId>` and `space:<spaceId>:doc:<documentId>`. Realtime authorizes
-- a private channel through RLS on `realtime.messages`; the policy below admits
-- a topic only when the caller belongs to the Space it names.
--
-- The topic is parsed by a function, not inline in the policy, because a cast
-- error inside a policy would break every channel on the project (the v5
-- `minimind-sync` channel does not look like a Space topic). The function
-- returns false for anything it cannot parse.
--
-- Everything here is guarded: an older self-hosted Realtime without
-- `realtime.messages` or `realtime.topic()` keeps working on the update log
-- alone, which is still the source of truth.

create or replace function public.space_topic_allowed(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_space text;
begin
  if p_topic is null or p_topic not like 'space:%' then
    return false;
  end if;
  v_space := split_part(p_topic, ':', 2);
  if v_space !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return false;
  end if;
  return public.is_space_member(v_space::uuid);
exception
  when others then
    return false;
end;
$$;

revoke all on function public.space_topic_allowed(text) from public;
grant execute on function public.space_topic_allowed(text) to authenticated;

do $$
begin
  if to_regclass('realtime.messages') is null then
    raise notice 'realtime.messages is not available; private Broadcast stays unconfigured';
    return;
  end if;
  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'realtime' and p.proname = 'topic'
  ) then
    raise notice 'realtime.topic() is not available; private Broadcast stays unconfigured';
    return;
  end if;

  execute 'alter table realtime.messages enable row level security';
  execute 'drop policy if exists space_broadcast_read on realtime.messages';
  execute 'drop policy if exists space_broadcast_write on realtime.messages';
  execute $policy$
    create policy space_broadcast_read on realtime.messages
      for select to authenticated
      using (public.space_topic_allowed(realtime.topic()))
  $policy$;
  execute $policy$
    create policy space_broadcast_write on realtime.messages
      for insert to authenticated
      with check (public.space_topic_allowed(realtime.topic()))
  $policy$;
  execute 'grant select, insert on realtime.messages to authenticated';
end
$$;

-- down:
-- drop policy if exists space_broadcast_write on realtime.messages;
-- drop policy if exists space_broadcast_read on realtime.messages;
-- drop function if exists public.space_topic_allowed(text);
