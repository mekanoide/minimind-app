-- Sharing RLS matrix (ticket 11, P0 "RLS and access").
--
-- Runs every scenario as the `authenticated`/`anon` roles with a JWT claim set
-- from `request.jwt.claims`, exactly as PostgREST does. Each block raises on
-- mismatch and prints PASS otherwise. The whole file runs in one transaction
-- and rolls back, so fixtures stay untouched for a re-run.

begin;

-- ---------------------------------------------------------------------------
-- Helpers and the safe projection shape
-- ---------------------------------------------------------------------------

create function public.assert_count(p_label text, p_actual bigint, p_expected bigint)
returns void
language plpgsql
as $$
begin
  if p_actual <> p_expected then
    raise exception 'FAIL %: expected %, got % (role %, uid %)',
      p_label, p_expected, p_actual, current_user, auth.uid();
  end if;
  raise notice 'PASS %', p_label;
end;
$$;

grant execute on function public.assert_count(text, bigint, bigint) to authenticated, anon;

create function public.assert_bool(p_label text, p_actual boolean, p_expected boolean)
returns void
language plpgsql
as $$
begin
  if p_actual is distinct from p_expected then
    raise exception 'FAIL %: expected %, got % (role %, uid %)',
      p_label, p_expected, p_actual, current_user, auth.uid();
  end if;
  raise notice 'PASS %', p_label;
end;
$$;

grant execute on function public.assert_bool(text, boolean, boolean) to authenticated, anon;

do $$
declare
  v_columns text;
begin
  select string_agg(column_name, ',' order by column_name)
  into v_columns
  from information_schema.columns
  where table_schema = 'public' and table_name = 'space_members';

  if v_columns is distinct from 'alias,joined_at,membership_id,role,space_id' then
    raise exception 'FAIL space_members columns: %', v_columns;
  end if;
  raise notice 'PASS space_members exposes only alias, role, joined_at';
end;
$$;

-- ---------------------------------------------------------------------------
-- Anonymous (no JWT)
-- ---------------------------------------------------------------------------

reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

do $$
begin
  begin
    perform count(*) from public.spaces;
    raise exception 'FAIL anon spaces readable';
  exception when insufficient_privilege then
    raise notice 'PASS anon cannot read spaces';
  end;

  begin
    perform count(*) from public.documents;
    raise exception 'FAIL anon documents readable';
  exception when insufficient_privilege then
    raise notice 'PASS anon cannot read documents';
  end;

  begin
    perform count(*) from public.profiles;
    raise exception 'FAIL anon profiles readable';
  exception when insufficient_privilege then
    raise notice 'PASS anon cannot read profiles';
  end;

  begin
    perform public.is_space_member('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001');
    raise exception 'FAIL anon executed is_space_member';
  exception when insufficient_privilege then
    raise notice 'PASS anon cannot execute is_space_member';
  end;

  begin
    perform public.create_space(gen_random_uuid(), 'meta', 'anon', repeat('A', 44), 'wrapped');
    raise exception 'FAIL anon executed create_space';
  exception when insufficient_privilege then
    raise notice 'PASS anon cannot execute create_space';
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Outsider (no membership)
-- ---------------------------------------------------------------------------

reset role;
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}';

do $$
declare
  n bigint;
begin
  select count(*) into n from public.spaces;
  perform public.assert_count('outsider spaces', n, 0);
  select count(*) into n from public.documents;
  perform public.assert_count('outsider documents', n, 0);
  select count(*) into n from public.space_labels;
  perform public.assert_count('outsider labels', n, 0);
  select count(*) into n from public.document_updates;
  perform public.assert_count('outsider document_updates', n, 0);
  select count(*) into n from public.document_snapshots;
  perform public.assert_count('outsider document_snapshots', n, 0);
  select count(*) into n from public.membership_keys;
  perform public.assert_count('outsider membership_keys', n, 0);
  select count(*) into n from public.invitations;
  perform public.assert_count('outsider invitations', n, 0);
  select count(*) into n from public.join_requests;
  perform public.assert_count('outsider join_requests', n, 0);
  select count(*) into n from public.space_members;
  perform public.assert_count('outsider space_members', n, 0);

  if public.space_dek_epoch('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001') is not null then
    raise exception 'FAIL outsider read the DEK epoch';
  end if;
  raise notice 'PASS outsider space_dek_epoch is null';
end;
$$;

do $$
begin
  begin
    perform public.list_space_members_with_keys('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001');
    raise exception 'FAIL outsider listed member keys';
  exception when others then
    if sqlerrm <> 'not_owner' then
      raise exception 'FAIL outsider list keys: %', sqlerrm;
    end if;
    raise notice 'PASS outsider cannot list member keys';
  end;

  begin
    perform public.get_join_envelope('88888888-8888-8888-8888-888888880001');
    raise exception 'FAIL outsider read the join envelope';
  exception when others then
    if sqlerrm <> 'not_approved' then
      raise exception 'FAIL outsider envelope: %', sqlerrm;
    end if;
    raise notice 'PASS outsider cannot read the join envelope';
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Member (M1): reads, writes, owner-only denials
-- ---------------------------------------------------------------------------

reset role;
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

do $$
declare
  n bigint;
begin
  select count(*) into n from public.spaces;
  perform public.assert_count('member spaces (S only)', n, 1);
  select count(*) into n from public.documents;
  perform public.assert_count('member documents (S only)', n, 1);
  select count(*) into n from public.space_labels;
  perform public.assert_count('member labels', n, 1);
  select count(*) into n from public.document_updates;
  perform public.assert_count('member document_updates', n, 1);
  select count(*) into n from public.document_snapshots;
  perform public.assert_count('member document_snapshots', n, 1);
  select count(*) into n from public.memberships;
  perform public.assert_count('member memberships (own row only)', n, 1);
  select count(*) into n from public.membership_keys;
  perform public.assert_count('member membership_keys (own row only)', n, 1);
  select count(*) into n from public.space_members;
  perform public.assert_count('member space_members projection', n, 3);
  select count(*) into n from public.invitations;
  perform public.assert_count('member invitations (owner-only)', n, 0);
  select count(*) into n from public.join_requests;
  perform public.assert_count('member join_requests', n, 0);

  if public.space_dek_epoch('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001') <> 1 then
    raise exception 'FAIL member read the wrong DEK epoch';
  end if;
  raise notice 'PASS member reads the current DEK epoch';

  if public.space_dek_epoch('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0002') is not null then
    raise exception 'FAIL member read another Space epoch';
  end if;
  raise notice 'PASS member cannot read another Space epoch';
end;
$$;

do $$
begin
  begin
    perform public.update_space_metadata(
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001', 'meta', 1);
    raise exception 'FAIL member updated Space metadata';
  exception when others then
    if sqlerrm <> 'not_owner' then
      raise exception 'FAIL member update_space_metadata: %', sqlerrm;
    end if;
    raise notice 'PASS member cannot update Space metadata';
  end;

  begin
    perform public.delete_space('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001');
    raise exception 'FAIL member deleted the Space';
  exception when others then
    if sqlerrm <> 'not_owner' then
      raise exception 'FAIL member delete_space: %', sqlerrm;
    end if;
    raise notice 'PASS member cannot delete the Space';
  end;

  begin
    perform public.create_invitation(
      gen_random_uuid(), 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',
      'envelope', 1, 5, now() + interval '1 day');
    raise exception 'FAIL member created an invitation';
  exception when others then
    if sqlerrm <> 'not_owner' then
      raise exception 'FAIL member create_invitation: %', sqlerrm;
    end if;
    raise notice 'PASS member cannot create an invitation';
  end;

  begin
    perform public.revoke_invitation('99999999-9999-9999-9999-999999990001');
    raise exception 'FAIL member revoked the invitation';
  exception when others then
    if sqlerrm <> 'not_owner' then
      raise exception 'FAIL member revoke_invitation: %', sqlerrm;
    end if;
    raise notice 'PASS member cannot revoke the invitation';
  end;

  begin
    perform public.list_space_members_with_keys('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001');
    raise exception 'FAIL member listed member keys';
  exception when others then
    if sqlerrm <> 'not_owner' then
      raise exception 'FAIL member list keys: %', sqlerrm;
    end if;
    raise notice 'PASS member cannot list member keys';
  end;

  begin
    perform public.approve_join_request('88888888-8888-8888-8888-888888880001');
    raise exception 'FAIL member approved a request';
  exception when others then
    if sqlerrm <> 'not_owner' then
      raise exception 'FAIL member approve: %', sqlerrm;
    end if;
    raise notice 'PASS member cannot approve a request';
  end;

  begin
    perform public.reject_join_request('88888888-8888-8888-8888-888888880001');
    raise exception 'FAIL member rejected a request';
  exception when others then
    if sqlerrm <> 'not_owner' then
      raise exception 'FAIL member reject: %', sqlerrm;
    end if;
    raise notice 'PASS member cannot reject a request';
  end;

  begin
    perform public.remove_member(
      'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0003', 1, '[]'::jsonb,
      'sealed-metadata');
    raise exception 'FAIL member removed another member';
  exception when others then
    if sqlerrm <> 'not_owner' then
      raise exception 'FAIL member remove_member: %', sqlerrm;
    end if;
    raise notice 'PASS member cannot remove another member';
  end;

  begin
    perform public.rotate_space_key(
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001', 1, '[]'::jsonb,
      'sealed-metadata');
    raise exception 'FAIL member rotated the Space key';
  exception when others then
    if sqlerrm <> 'not_owner' then
      raise exception 'FAIL member rotate_space_key: %', sqlerrm;
    end if;
    raise notice 'PASS member cannot rotate the Space key';
  end;

  begin
    perform public.set_join_alias(
      '88888888-8888-8888-8888-888888880001', 'hijacked');
    raise exception 'FAIL member edited another request';
  exception when others then
    if sqlerrm <> 'not_found' then
      raise exception 'FAIL member set_join_alias: %', sqlerrm;
    end if;
    raise notice 'PASS member cannot edit another request';
  end;

  begin
    perform public.update_alias('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0003', 'hijacked');
    raise exception 'FAIL member renamed another member';
  exception when others then
    if sqlerrm <> 'not_found' then
      raise exception 'FAIL member update_alias: %', sqlerrm;
    end if;
    raise notice 'PASS member cannot rename another member';
  end;

  begin
    perform public.get_join_envelope('88888888-8888-8888-8888-888888880001');
    raise exception 'FAIL member read the join envelope';
  exception when others then
    if sqlerrm <> 'not_approved' then
      raise exception 'FAIL member envelope: %', sqlerrm;
    end if;
    raise notice 'PASS member cannot read the join envelope';
  end;
end;
$$;

-- Direct writes that must go through RPCs.
do $$
begin
  begin
    insert into public.membership_keys (space_id, user_id, dek_epoch, wrapped_dek)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',
            '22222222-2222-2222-2222-222222222222', 2, 'forged');
    raise exception 'FAIL member inserted a membership key';
  exception when insufficient_privilege then
    raise notice 'PASS member cannot insert membership_keys';
  end;

  begin
    insert into public.invitations
      (space_id, created_by, envelope, dek_epoch, max_uses, expires_at)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',
            '22222222-2222-2222-2222-222222222222', 'forged', 1, 5,
            now() + interval '1 day');
    raise exception 'FAIL member inserted an invitation';
  exception when insufficient_privilege then
    raise notice 'PASS member cannot insert invitations';
  end;

  begin
    insert into public.document_updates
      (document_id, server_seq, space_id, membership_id, client_id, client_seq,
       encrypted_update, dek_epoch)
    values ('dddddddd-dddd-dddd-dddd-dddddddd0001', 99,
            'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',
            'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0002',
            gen_random_uuid(), 99, 'forged', 1);
    raise exception 'FAIL member inserted document_updates';
  exception when insufficient_privilege then
    raise notice 'PASS member cannot insert document_updates';
  end;

  begin
    insert into public.document_snapshots
      (document_id, space_id, encrypted_snapshot, sequence, dek_epoch)
    values ('dddddddd-dddd-dddd-dddd-dddddddd0001',
            'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001', 'forged', 99, 1);
    raise exception 'FAIL member inserted document_snapshots';
  exception when insufficient_privilege then
    raise notice 'PASS member cannot insert document_snapshots';
  end;

  begin
    delete from public.documents
    where id = 'dddddddd-dddd-dddd-dddd-dddddddd0001';
    raise exception 'FAIL member hard-deleted a document';
  exception when insufficient_privilege then
    raise notice 'PASS member cannot hard-delete documents';
  end;
end;
$$;

-- Stale epoch and cross-Space writes. The immutability trigger resolves the
-- epoch through the caller's membership, so it raises `stale_epoch` before the
-- RLS policy rejects the row.
do $$
begin
  begin
    insert into public.documents (id, space_id, encrypted_metadata, dek_epoch)
    values (gen_random_uuid(), 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',
            'stale', 2);
    raise exception 'FAIL member wrote a stale epoch';
  exception
    when insufficient_privilege then
      raise notice 'PASS stale-epoch document write rejected';
    when raise_exception then
      if sqlerrm <> 'stale_epoch' then
        raise exception 'FAIL stale-epoch document: %', sqlerrm;
      end if;
      raise notice 'PASS stale-epoch document write rejected';
  end;

  begin
    insert into public.space_labels (id, space_id, encrypted_data, dek_epoch)
    values (gen_random_uuid(), 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',
            'stale', 2);
    raise exception 'FAIL member wrote a stale label epoch';
  exception
    when insufficient_privilege then
      raise notice 'PASS stale-epoch label write rejected';
    when raise_exception then
      if sqlerrm <> 'stale_epoch' then
        raise exception 'FAIL stale-epoch label: %', sqlerrm;
      end if;
      raise notice 'PASS stale-epoch label write rejected';
  end;

  begin
    update public.documents
    set encrypted_metadata = 'stale', dek_epoch = 2
    where id = 'dddddddd-dddd-dddd-dddd-dddddddd0001';
    raise exception 'FAIL member updated to a stale epoch';
  exception
    when insufficient_privilege then
      raise notice 'PASS stale-epoch document update rejected';
    when raise_exception then
      if sqlerrm <> 'stale_epoch' then
        raise exception 'FAIL stale-epoch update: %', sqlerrm;
      end if;
      raise notice 'PASS stale-epoch document update rejected';
  end;

  begin
    insert into public.documents (id, space_id, encrypted_metadata, dek_epoch)
    values (gen_random_uuid(), 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0002',
            'intruder', 1);
    raise exception 'FAIL member wrote into another Space';
  exception
    when insufficient_privilege then
      raise notice 'PASS cross-Space document write rejected';
    when raise_exception then
      if sqlerrm <> 'stale_epoch' then
        raise exception 'FAIL cross-Space write: %', sqlerrm;
      end if;
      raise notice 'PASS cross-Space document write rejected';
  end;
end;
$$;

-- Positive member paths.
do $$
begin
  insert into public.documents (id, space_id, encrypted_metadata, dek_epoch)
  values ('dddddddd-dddd-dddd-dddd-dddddddd0003',
          'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001', 'member-doc', 1);
  raise notice 'PASS member inserts a document at the current epoch';

  update public.documents
  set encrypted_metadata = 'member-edited'
  where id = 'dddddddd-dddd-dddd-dddd-dddddddd0001';
  raise notice 'PASS member updates a document at the current epoch';

  insert into public.space_labels (id, space_id, encrypted_data, dek_epoch)
  values ('eeeeeeee-eeee-eeee-eeee-eeeeeeee0002',
          'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001', 'member-label', 1);
  raise notice 'PASS member inserts a label at the current epoch';

  perform public.update_alias('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0002', 'member uno');
  raise notice 'PASS member renames its own alias';

  begin
    perform public.update_alias('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0002', 'member alias too long');
    raise exception 'FAIL member set an alias over 16 characters';
  exception when others then
    if sqlerrm <> 'invalid_alias' then
      raise exception 'FAIL long alias: %', sqlerrm;
    end if;
    raise notice 'PASS alias length is capped at 16 characters';
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- M2: owner of S2 only
-- ---------------------------------------------------------------------------

reset role;
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

do $$
declare
  n bigint;
begin
  select count(*) into n from public.spaces;
  perform public.assert_count('M2 spaces (member of S, owner of S2)', n, 2);
  select count(*) into n from public.space_members;
  perform public.assert_count('M2 space_members spans both Spaces', n, 4);

  begin
    perform public.list_space_members_with_keys('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001');
    raise exception 'FAIL M2 listed keys of a Space it does not own';
  exception when others then
    if sqlerrm <> 'not_owner' then
      raise exception 'FAIL M2 list keys: %', sqlerrm;
    end if;
    raise notice 'PASS M2 cannot list keys of another Space';
  end;

  begin
    perform public.delete_space('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001');
    raise exception 'FAIL M2 deleted another owner Space';
  exception when others then
    if sqlerrm <> 'not_owner' then
      raise exception 'FAIL M2 delete_space: %', sqlerrm;
    end if;
    raise notice 'PASS M2 cannot delete another owner Space';
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Owner (O)
-- ---------------------------------------------------------------------------

reset role;
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  n bigint;
begin
  select count(*) into n from public.spaces;
  perform public.assert_count('owner spaces', n, 1);
  select count(*) into n from public.invitations;
  perform public.assert_count('owner invitations', n, 1);
  select count(*) into n from public.join_requests;
  perform public.assert_count('owner join_requests', n, 1);
  select count(*) into n from public.space_members;
  perform public.assert_count('owner space_members projection', n, 3);

  select count(*) into n from public.list_space_members_with_keys(
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001');
  perform public.assert_count('owner lists member keys', n, 3);

  declare
    created uuid;
  begin
    created := public.create_space(
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0003', 'meta', 'owner two',
      repeat('E', 44), 'wrapped');
    if created <> 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0003' then
      raise exception 'FAIL create_space returned %', created;
    end if;
    if not exists (
      select 1 from public.spaces
      where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0003'
    ) then
      raise exception 'FAIL create_space did not persist the client id';
    end if;
    raise notice 'PASS create_space honours the client id';
  end;

  begin
    insert into public.spaces (owner_id, encrypted_metadata)
    values ('11111111-1111-1111-1111-111111111111', 'direct');
    raise exception 'FAIL owner inserted a Space directly';
  exception when insufficient_privilege then
    raise notice 'PASS owner cannot insert Spaces directly';
  end;

  begin
    update public.spaces set dek_epoch = 2
    where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001';
    raise exception 'FAIL owner updated a Space directly';
  exception when insufficient_privilege then
    raise notice 'PASS owner cannot update Spaces directly';
  end;

  begin
    update public.memberships set alias = 'hijacked'
    where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0002';
    raise exception 'FAIL owner updated a membership directly';
  exception when insufficient_privilege then
    raise notice 'PASS owner cannot update memberships directly';
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Requester (R): own request, no Space access
-- ---------------------------------------------------------------------------

reset role;
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}';

do $$
declare
  n bigint;
begin
  select count(*) into n from public.spaces;
  perform public.assert_count('requester spaces before approval', n, 0);
  select count(*) into n from public.join_requests;
  perform public.assert_count('requester sees its own request', n, 1);
  select count(*) into n from public.invitations;
  perform public.assert_count('requester invitations', n, 0);

  begin
    perform public.get_join_envelope('88888888-8888-8888-8888-888888880001');
    raise exception 'FAIL requester read the envelope before approval';
  exception when others then
    if sqlerrm <> 'not_approved' then
      raise exception 'FAIL requester envelope: %', sqlerrm;
    end if;
    raise notice 'PASS envelope is sealed before approval';
  end;

  perform public.set_join_alias(
    '88888888-8888-8888-8888-888888880001', 'MEMBER TWO');
  raise notice 'PASS requester edits its own pending alias';
end;
$$;

-- Alias collision: owner cannot approve a request whose alias matches a member
-- case-insensitively.
reset role;
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
begin
  begin
    perform public.approve_join_request('88888888-8888-8888-8888-888888880001');
    raise exception 'FAIL owner approved a colliding alias';
  exception when others then
    if sqlerrm <> 'alias_taken' then
      raise exception 'FAIL alias collision: %', sqlerrm;
    end if;
    raise notice 'PASS alias collision blocks approval';
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Removed member with a stale JWT
-- ---------------------------------------------------------------------------

reset role;
delete from public.memberships
where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0002';

set local role authenticated;
set local request.jwt.claims =
  '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

do $$
declare
  n bigint;
begin
  select count(*) into n from public.spaces;
  perform public.assert_count('removed member spaces', n, 0);
  select count(*) into n from public.documents;
  perform public.assert_count('removed member documents', n, 0);
  select count(*) into n from public.space_members;
  perform public.assert_count('removed member space_members', n, 0);
end;
$$;

-- Private Broadcast: a topic is only usable by a member of the Space it names.
set local request.jwt.claims =
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
begin
  perform public.assert_bool(
    'owner may use the doc topic of their Space',
    public.space_topic_allowed(
      'space:aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001:doc:dddddddd-dddd-dddd-dddd-dddddddd0001'
    ),
    true);
  perform public.assert_bool(
    'owner may use the coarse Space topic',
    public.space_topic_allowed('space:aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001'),
    true);
  perform public.assert_bool(
    'owner may not use another Space topic',
    public.space_topic_allowed('space:aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0002'),
    false);
  perform public.assert_bool(
    'the v5 sync topic is not a Space topic',
    public.space_topic_allowed('minimind-sync'),
    false);
  perform public.assert_bool(
    'a malformed Space topic is refused',
    public.space_topic_allowed('space:not-a-uuid'),
    false);
end;
$$;

set local request.jwt.claims =
  '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}';

do $$
begin
  perform public.assert_bool(
    'outsider may not use a Space topic',
    public.space_topic_allowed('space:aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001'),
    false);
end;
$$;

reset role;
rollback;

do $$
begin
  raise notice 'RLS matrix: all checks passed';
end;
$$;
