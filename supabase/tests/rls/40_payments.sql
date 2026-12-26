-- Payments entitlement RLS matrix (payments ticket 01).
--
-- Runs after the sharing matrices. Covers the owner-pays boundary:
-- active/past_due/grandfathered owners keep access, Free Accounts cannot
-- create or publish Spaces, Free members of active owner Spaces still sync,
-- and a lapsed owner hides the Space and blocks reads/writes for everyone.
-- Runs in one transaction and rolls back.

begin;

create function public.payments_assert_count(
  p_label text, p_actual bigint, p_expected bigint)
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

grant execute on function public.payments_assert_count(text, bigint, bigint)
  to authenticated, anon;

create function public.payments_assert_bool(
  p_label text, p_actual boolean, p_expected boolean)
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

grant execute on function public.payments_assert_bool(text, boolean, boolean)
  to authenticated, anon;

-- ---------------------------------------------------------------------------
-- Payments-specific fixtures
-- ---------------------------------------------------------------------------
-- F        Free Account (no Subscription, no grandfathering)
-- L        owner whose Subscription lapses during the test
-- LM       Free member of L's Space
-- LR       approved requester of L's Space (no membership)
-- PD       past_due owner
-- O / M1 / M2 / R come from 10_seed (O grandfathered, M2 active, others Free).

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000001', 'free-owner@example.test'),
  ('a0000000-0000-4000-8000-000000000002', 'lapsed-owner@example.test'),
  ('a0000000-0000-4000-8000-000000000003', 'lapsed-member@example.test'),
  ('a0000000-0000-4000-8000-000000000004', 'lapsed-requester@example.test'),
  ('a0000000-0000-4000-8000-000000000005', 'past-due@example.test');

insert into public.subscriptions (
  user_id, paddle_customer_id, paddle_subscription_id, paddle_price_id,
  status, current_period_end
) values
  ('a0000000-0000-4000-8000-000000000002', 'ctm_l', 'sub_l', 'pri_annual',
   'active', now() + interval '1 year'),
  ('a0000000-0000-4000-8000-000000000005', 'ctm_pd', 'sub_pd', 'pri_annual',
   'past_due', now() + interval '20 days');

insert into public.spaces (id, owner_id, encrypted_metadata, dek_epoch) values
  ('f0000000-0000-4000-8000-000000000001',
   'a0000000-0000-4000-8000-000000000001', 'meta-free', 1),
  ('f0000000-0000-4000-8000-000000000002',
   'a0000000-0000-4000-8000-000000000002', 'meta-lapsed', 1),
  ('f0000000-0000-4000-8000-000000000003',
   'a0000000-0000-4000-8000-000000000005', 'meta-past-due', 1);

insert into public.memberships
  (id, space_id, user_id, role, alias, public_key, fingerprint_hash)
values
  ('b1000000-0000-4000-8000-000000000001',
   'f0000000-0000-4000-8000-000000000001',
   'a0000000-0000-4000-8000-000000000001', 'owner', 'free owner',
   repeat('F', 44), repeat('a', 64)),
  ('b1000000-0000-4000-8000-000000000002',
   'f0000000-0000-4000-8000-000000000002',
   'a0000000-0000-4000-8000-000000000002', 'owner', 'lapsed owner',
   repeat('L', 44), repeat('b', 64)),
  ('b1000000-0000-4000-8000-000000000003',
   'f0000000-0000-4000-8000-000000000002',
   'a0000000-0000-4000-8000-000000000003', 'member', 'lapsed member',
   repeat('M', 44), repeat('c', 64)),
  ('b1000000-0000-4000-8000-000000000004',
   'f0000000-0000-4000-8000-000000000003',
   'a0000000-0000-4000-8000-000000000005', 'owner', 'past due owner',
   repeat('P', 44), repeat('d', 64));

insert into public.membership_keys (space_id, user_id, dek_epoch, wrapped_dek)
values
  ('f0000000-0000-4000-8000-000000000001',
   'a0000000-0000-4000-8000-000000000001', 1, 'wrapped-free'),
  ('f0000000-0000-4000-8000-000000000002',
   'a0000000-0000-4000-8000-000000000002', 1, 'wrapped-l'),
  ('f0000000-0000-4000-8000-000000000002',
   'a0000000-0000-4000-8000-000000000003', 1, 'wrapped-lm'),
  ('f0000000-0000-4000-8000-000000000003',
   'a0000000-0000-4000-8000-000000000005', 1, 'wrapped-pd');

insert into public.invitations
  (id, space_id, created_by, envelope, dek_epoch, max_uses, uses, expires_at)
values
  ('99999999-9999-4999-9999-999999990002',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',
   '11111111-1111-1111-1111-111111111111',
   'sealed-envelope-second', 1, 5, 0, now() + interval '7 days'),
  ('99999999-9999-4999-9999-999999990003',
   'f0000000-0000-4000-8000-000000000002',
   'a0000000-0000-4000-8000-000000000002',
   'sealed-envelope-lapsed', 1, 5, 0, now() + interval '7 days');

-- Content is inserted while L still has an active Subscription, so the
-- immutability trigger can resolve the Space DEK epoch.
set request.jwt.claims =
  '{"sub":"a0000000-0000-4000-8000-000000000002","role":"service_role"}';

insert into public.documents (id, space_id, encrypted_metadata, dek_epoch)
values ('d0000000-0000-4000-8000-000000000001',
        'f0000000-0000-4000-8000-000000000002', 'doc-lapsed', 1);

insert into public.space_labels (id, space_id, encrypted_data, dek_epoch)
values ('e0000000-0000-4000-8000-000000000001',
        'f0000000-0000-4000-8000-000000000002', 'label-lapsed', 1);

set request.jwt.claims =
  '{"sub":"a0000000-0000-4000-8000-000000000005","role":"service_role"}';

insert into public.documents (id, space_id, encrypted_metadata, dek_epoch)
values ('d0000000-0000-4000-8000-000000000002',
        'f0000000-0000-4000-8000-000000000003', 'doc-past-due', 1);

reset request.jwt.claims;

insert into public.document_updates
  (document_id, server_seq, space_id, membership_id, client_id, client_seq,
   encrypted_update, dek_epoch)
values
  ('d0000000-0000-4000-8000-000000000001', 1,
   'f0000000-0000-4000-8000-000000000002',
   'b1000000-0000-4000-8000-000000000003',
   'c1000000-0000-4000-8000-000000000001', 1, 'update-lapsed', 1);

insert into public.document_snapshots
  (document_id, space_id, encrypted_snapshot, sequence, dek_epoch)
values
  ('d0000000-0000-4000-8000-000000000001',
   'f0000000-0000-4000-8000-000000000002', 'snapshot-lapsed', 1, 1);

insert into public.join_requests
  (id, invitation_id, space_id, user_id, alias, public_key, fingerprint_hash,
   status)
values
  ('88888888-8888-4888-8888-888888880002',
   '99999999-9999-4999-9999-999999990003',
   'f0000000-0000-4000-8000-000000000002',
   'a0000000-0000-4000-8000-000000000004', 'lost requester',
   repeat('R', 44), repeat('r', 64), 'approved');

-- Now L's Subscription lapses.
update public.subscriptions
set status = 'canceled',
    current_period_end = now() - interval '1 day',
    canceled_at = now() - interval '1 day'
where user_id = 'a0000000-0000-4000-8000-000000000002';

-- ---------------------------------------------------------------------------
-- Free owner F: no access, cannot create/publish/share a Space
-- ---------------------------------------------------------------------------

reset role;
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}';

do $$
declare
  n bigint;
begin
  perform public.payments_assert_bool(
    'free owner has no sync access',
    public.has_sync_access('a0000000-0000-4000-8000-000000000001'),
    false);
  perform public.payments_assert_bool(
    'free owner cannot sync its own Space',
    public.space_sync_access('f0000000-0000-4000-8000-000000000001'),
    false);

  select count(*) into n from public.spaces;
  perform public.payments_assert_count('free owner sees no Spaces', n, 0);
  select count(*) into n from public.subscriptions;
  perform public.payments_assert_count('free owner sees no Subscription', n, 0);
  select count(*) into n from public.grandfathered_accounts;
  perform public.payments_assert_count(
    'free owner sees no grandfathered row', n, 0);

  begin
    perform public.create_space(
      'f0000000-0000-4000-8000-000000000009', 'meta', 'free owner',
      repeat('A', 44), 'wrapped');
    raise exception 'FAIL free owner created a Space';
  exception when others then
    if sqlerrm <> 'sync_access_required' then
      raise exception 'FAIL free create_space: %', sqlerrm;
    end if;
    raise notice 'PASS free owner cannot create a Space';
  end;

  begin
    perform public.enable_space_sharing('f0000000-0000-4000-8000-000000000001');
    raise exception 'FAIL free owner enabled sharing';
  exception when others then
    if sqlerrm <> 'sync_access_required' then
      raise exception 'FAIL free enable_space_sharing: %', sqlerrm;
    end if;
    raise notice 'PASS free owner cannot share a Space';
  end;

  begin
    perform public.create_invitation(
      gen_random_uuid(), 'f0000000-0000-4000-8000-000000000001',
      'envelope', 1, 5, now() + interval '1 day');
    raise exception 'FAIL free owner created an invitation';
  exception when others then
    if sqlerrm <> 'sync_access_required' then
      raise exception 'FAIL free create_invitation: %', sqlerrm;
    end if;
    raise notice 'PASS free owner cannot create invitations';
  end;

  begin
    insert into public.subscriptions (user_id, status)
    values ('a0000000-0000-4000-8000-000000000001', 'active');
    raise exception 'FAIL free account wrote its own Subscription';
  exception when insufficient_privilege then
    raise notice 'PASS free account cannot write subscriptions';
  end;

  begin
    insert into public.grandfathered_accounts (user_id)
    values ('a0000000-0000-4000-8000-000000000001');
    raise exception 'FAIL free account grandfathered itself';
  exception when insufficient_privilege then
    raise notice 'PASS free account cannot write grandfathered_accounts';
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Free member M1: syncs the Space owned by an active (grandfathered) owner
-- ---------------------------------------------------------------------------

reset role;
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

do $$
declare
  n bigint;
  v_result jsonb;
begin
  perform public.payments_assert_bool(
    'free member has no personal sync access',
    public.has_sync_access('22222222-2222-2222-2222-222222222222'),
    false);
  perform public.payments_assert_bool(
    'free member can sync a Space whose owner has access',
    public.space_sync_access('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001'),
    true);
  perform public.payments_assert_bool(
    'free member cannot sync a lapsed owner Space',
    public.space_sync_access('f0000000-0000-4000-8000-000000000002'),
    false);

  select count(*) into n from public.spaces;
  perform public.payments_assert_count('free member sees active owner Space', n, 1);
  select count(*) into n from public.documents;
  perform public.payments_assert_count('free member sees active owner documents', n, 1);

  v_result := public.append_document_updates(
    'dddddddd-dddd-dddd-dddd-dddddddd0001',
    '[{"client_id":"c1000000-0000-4000-8000-000000000009","client_seq":1,"dek_epoch":1,"encrypted_update":"from-free-member"}]'::jsonb);
  if jsonb_array_length(v_result) <> 1 then
    raise exception 'FAIL free member append_document_updates: %', v_result;
  end if;
  raise notice 'PASS free member appends updates to an active owner Space';
end;
$$;

-- ---------------------------------------------------------------------------
-- Lapsed owner L: reads hidden and writes rejected
-- ---------------------------------------------------------------------------

reset role;
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}';

do $$
declare
  n bigint;
begin
  perform public.payments_assert_bool(
    'lapsed owner has no sync access',
    public.has_sync_access('a0000000-0000-4000-8000-000000000002'),
    false);
  perform public.payments_assert_bool(
    'lapsed owner cannot sync its Space',
    public.space_sync_access('f0000000-0000-4000-8000-000000000002'),
    false);

  select count(*) into n from public.subscriptions;
  perform public.payments_assert_count('lapsed owner still sees own Subscription', n, 1);
  select count(*) into n from public.spaces;
  perform public.payments_assert_count('lapsed owner sees no Spaces', n, 0);
  select count(*) into n from public.documents;
  perform public.payments_assert_count('lapsed owner sees no documents', n, 0);
  select count(*) into n from public.space_labels;
  perform public.payments_assert_count('lapsed owner sees no labels', n, 0);
  select count(*) into n from public.document_updates;
  perform public.payments_assert_count('lapsed owner sees no document_updates', n, 0);
  select count(*) into n from public.document_snapshots;
  perform public.payments_assert_count('lapsed owner sees no snapshots', n, 0);
  select count(*) into n from public.memberships;
  perform public.payments_assert_count('lapsed owner sees no memberships', n, 0);
  select count(*) into n from public.membership_keys;
  perform public.payments_assert_count('lapsed owner sees no membership_keys', n, 0);
  select count(*) into n from public.space_members;
  perform public.payments_assert_count('lapsed owner sees no space_members', n, 0);
  select count(*) into n from public.invitations;
  perform public.payments_assert_count('lapsed owner sees no invitations', n, 0);
  select count(*) into n from public.join_requests;
  perform public.payments_assert_count('lapsed owner sees no join_requests', n, 0);

  begin
    perform public.update_space_metadata(
      'f0000000-0000-4000-8000-000000000002', 'meta', 1);
    raise exception 'FAIL lapsed owner updated metadata';
  exception when others then
    if sqlerrm <> 'sync_access_required' then
      raise exception 'FAIL lapsed update_space_metadata: %', sqlerrm;
    end if;
    raise notice 'PASS lapsed owner cannot update Space metadata';
  end;

  begin
    perform public.set_space_deleted(
      'f0000000-0000-4000-8000-000000000002', now());
    raise exception 'FAIL lapsed owner tombstoned a Space';
  exception when others then
    if sqlerrm <> 'sync_access_required' then
      raise exception 'FAIL lapsed set_space_deleted: %', sqlerrm;
    end if;
    raise notice 'PASS lapsed owner cannot tombstone a Space';
  end;

  begin
    perform public.delete_space('f0000000-0000-4000-8000-000000000002');
    raise exception 'FAIL lapsed owner deleted a Space';
  exception when others then
    if sqlerrm <> 'sync_access_required' then
      raise exception 'FAIL lapsed delete_space: %', sqlerrm;
    end if;
    raise notice 'PASS lapsed owner cannot delete a Space';
  end;

  begin
    perform public.create_invitation(
      gen_random_uuid(), 'f0000000-0000-4000-8000-000000000002',
      'envelope', 1, 5, now() + interval '1 day');
    raise exception 'FAIL lapsed owner created an invitation';
  exception when others then
    if sqlerrm <> 'sync_access_required' then
      raise exception 'FAIL lapsed create_invitation: %', sqlerrm;
    end if;
    raise notice 'PASS lapsed owner cannot create invitations';
  end;

  begin
    perform public.revoke_invitation('99999999-9999-4999-9999-999999990003');
    raise exception 'FAIL lapsed owner revoked an invitation';
  exception when others then
    if sqlerrm <> 'sync_access_required' then
      raise exception 'FAIL lapsed revoke_invitation: %', sqlerrm;
    end if;
    raise notice 'PASS lapsed owner cannot revoke invitations';
  end;

  begin
    perform public.enable_space_sharing('f0000000-0000-4000-8000-000000000002');
    raise exception 'FAIL lapsed owner enabled sharing';
  exception when others then
    if sqlerrm <> 'sync_access_required' then
      raise exception 'FAIL lapsed enable_space_sharing: %', sqlerrm;
    end if;
    raise notice 'PASS lapsed owner cannot enable sharing';
  end;

  begin
    perform public.list_space_members_with_keys(
      'f0000000-0000-4000-8000-000000000002');
    raise exception 'FAIL lapsed owner listed member keys';
  exception when others then
    if sqlerrm <> 'not_owner' then
      raise exception 'FAIL lapsed list_space_members_with_keys: %', sqlerrm;
    end if;
    raise notice 'PASS lapsed owner cannot list member keys';
  end;

  begin
    perform public.rotate_space_key(
      'f0000000-0000-4000-8000-000000000002', 1,
      '[{"membership_id":"b1000000-0000-4000-8000-000000000002","wrapped_dek":"w"},{"membership_id":"b1000000-0000-4000-8000-000000000003","wrapped_dek":"w"}]'::jsonb,
      'sealed-metadata');
    raise exception 'FAIL lapsed owner rotated the Space key';
  exception when others then
    if sqlerrm <> 'sync_access_required' then
      raise exception 'FAIL lapsed rotate_space_key: %', sqlerrm;
    end if;
    raise notice 'PASS lapsed owner cannot rotate the Space key';
  end;

  begin
    perform public.remove_member(
      'b1000000-0000-4000-8000-000000000003', 1, '[]'::jsonb,
      'sealed-metadata');
    raise exception 'FAIL lapsed owner removed a member';
  exception when others then
    if sqlerrm <> 'sync_access_required' then
      raise exception 'FAIL lapsed remove_member: %', sqlerrm;
    end if;
    raise notice 'PASS lapsed owner cannot remove members';
  end;

  begin
    perform public.update_alias(
      'b1000000-0000-4000-8000-000000000002', 'renamed');
    raise exception 'FAIL lapsed owner renamed its membership';
  exception when others then
    if sqlerrm <> 'sync_access_required' then
      raise exception 'FAIL lapsed update_alias: %', sqlerrm;
    end if;
    raise notice 'PASS lapsed owner cannot update its alias';
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Lapsed member LM: reads hidden, writes rejected
-- ---------------------------------------------------------------------------

reset role;
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}';

do $$
declare
  n bigint;
  v_rows integer;
begin
  perform public.payments_assert_bool(
    'lapsed member has no sync access',
    public.has_sync_access('a0000000-0000-4000-8000-000000000003'),
    false);
  perform public.payments_assert_bool(
    'lapsed member cannot sync the Space',
    public.space_sync_access('f0000000-0000-4000-8000-000000000002'),
    false);

  select count(*) into n from public.spaces;
  perform public.payments_assert_count('lapsed member sees no Spaces', n, 0);
  select count(*) into n from public.documents;
  perform public.payments_assert_count('lapsed member sees no documents', n, 0);
  select count(*) into n from public.space_labels;
  perform public.payments_assert_count('lapsed member sees no labels', n, 0);
  select count(*) into n from public.document_updates;
  perform public.payments_assert_count('lapsed member sees no document_updates', n, 0);
  select count(*) into n from public.document_snapshots;
  perform public.payments_assert_count('lapsed member sees no snapshots', n, 0);
  select count(*) into n from public.memberships;
  perform public.payments_assert_count('lapsed member sees no memberships', n, 0);
  select count(*) into n from public.membership_keys;
  perform public.payments_assert_count('lapsed member sees no membership_keys', n, 0);
  select count(*) into n from public.space_members;
  perform public.payments_assert_count('lapsed member sees no space_members', n, 0);

  begin
    perform public.append_document_updates(
      'd0000000-0000-4000-8000-000000000001',
      '[{"client_id":"c1000000-0000-4000-8000-000000000001","client_seq":2,"dek_epoch":1,"encrypted_update":"blocked"}]'::jsonb);
    raise exception 'FAIL lapsed member appended an update';
  exception when others then
    if sqlerrm <> 'sync_access_required' then
      raise exception 'FAIL lapsed append_document_updates: %', sqlerrm;
    end if;
    raise notice 'PASS lapsed member cannot append document updates';
  end;

  begin
    insert into public.documents (id, space_id, encrypted_metadata, dek_epoch)
    values (gen_random_uuid(), 'f0000000-0000-4000-8000-000000000002',
            'blocked', 1);
    raise exception 'FAIL lapsed member inserted a document';
  exception
    when insufficient_privilege then
      raise notice 'PASS lapsed member cannot insert documents';
    when raise_exception then
      if sqlerrm <> 'stale_epoch' then
        raise exception 'FAIL lapsed document insert: %', sqlerrm;
      end if;
      raise notice 'PASS lapsed member cannot insert documents';
  end;

  begin
    update public.documents
    set encrypted_metadata = 'blocked'
    where id = 'd0000000-0000-4000-8000-000000000001';
    get diagnostics v_rows = row_count;
    if v_rows <> 0 then
      raise exception 'FAIL lapsed member updated a document';
    end if;
    raise notice 'PASS lapsed member cannot update documents';
  exception
    when insufficient_privilege then
      raise notice 'PASS lapsed member cannot update documents';
    when raise_exception then
      if sqlerrm <> 'stale_epoch' then
        raise exception 'FAIL lapsed document update: %', sqlerrm;
      end if;
      raise notice 'PASS lapsed member cannot update documents';
  end;

  begin
    perform public.update_alias(
      'b1000000-0000-4000-8000-000000000003', 'renamed');
    raise exception 'FAIL lapsed member renamed its membership';
  exception when others then
    if sqlerrm <> 'sync_access_required' then
      raise exception 'FAIL lapsed member update_alias: %', sqlerrm;
    end if;
    raise notice 'PASS lapsed member cannot update its alias';
  end;

  begin
    perform public.leave_space('b1000000-0000-4000-8000-000000000003');
    raise exception 'FAIL lapsed member left the Space';
  exception when others then
    if sqlerrm <> 'sync_access_required' then
      raise exception 'FAIL lapsed member leave_space: %', sqlerrm;
    end if;
    raise notice 'PASS lapsed member cannot leave the lapsed Space';
  end;

  begin
    perform public.compact_document(
      'd0000000-0000-4000-8000-000000000001', 1, 'snapshot', 1);
    raise exception 'FAIL lapsed member compacted a document';
  exception when others then
    if sqlerrm <> 'not_member' then
      raise exception 'FAIL lapsed compact_document: %', sqlerrm;
    end if;
    raise notice 'PASS lapsed member cannot compact documents';
  end;

  begin
    perform public.purge_deleted_documents(
      'f0000000-0000-4000-8000-000000000002');
    raise exception 'FAIL lapsed member purged deleted documents';
  exception when others then
    if sqlerrm <> 'not_member' then
      raise exception 'FAIL lapsed purge_deleted_documents: %', sqlerrm;
    end if;
    raise notice 'PASS lapsed member cannot purge deleted documents';
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Lapsed requester LR: join requests hidden and blocked
-- ---------------------------------------------------------------------------

reset role;
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}';

do $$
declare
  n bigint;
begin
  select count(*) into n from public.join_requests;
  perform public.payments_assert_count('lapsed requester sees no join_requests', n, 0);

  begin
    perform public.set_join_alias(
      '88888888-8888-4888-8888-888888880002', 'renamed');
    raise exception 'FAIL lapsed requester edited its request';
  exception when others then
    if sqlerrm <> 'sync_access_required' then
      raise exception 'FAIL lapsed requester set_join_alias: %', sqlerrm;
    end if;
    raise notice 'PASS lapsed requester cannot edit its join request';
  end;

  begin
    perform public.get_join_envelope('88888888-8888-4888-8888-888888880002');
    raise exception 'FAIL lapsed requester read the envelope';
  exception when others then
    if sqlerrm <> 'not_approved' then
      raise exception 'FAIL lapsed requester get_join_envelope: %', sqlerrm;
    end if;
    raise notice 'PASS lapsed requester cannot read the join envelope';
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grandfathered owner O: full access without a Subscription
-- ---------------------------------------------------------------------------

reset role;
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  n bigint;
begin
  perform public.payments_assert_bool(
    'grandfathered owner has sync access',
    public.has_sync_access('11111111-1111-1111-1111-111111111111'),
    true);
  perform public.payments_assert_bool(
    'grandfathered owner can sync its Space',
    public.space_sync_access('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001'),
    true);

  select count(*) into n from public.grandfathered_accounts;
  perform public.payments_assert_count(
    'grandfathered owner sees own grandfathered row', n, 1);
  select count(*) into n from public.subscriptions;
  perform public.payments_assert_count(
    'grandfathered owner has no Subscription row', n, 0);

  perform public.update_space_metadata(
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001', 'meta-owner-gf', 1);
  raise notice 'PASS grandfathered owner can write Space metadata';
end;
$$;

-- ---------------------------------------------------------------------------
-- Active Subscription owner M2: access and client write restrictions
-- ---------------------------------------------------------------------------

reset role;
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

do $$
declare
  n bigint;
begin
  perform public.payments_assert_bool(
    'active owner has sync access',
    public.has_sync_access('33333333-3333-3333-3333-333333333333'),
    true);
  perform public.payments_assert_bool(
    'active owner can sync its Space',
    public.space_sync_access('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0002'),
    true);

  select count(*) into n from public.subscriptions;
  perform public.payments_assert_count('active owner sees own Subscription', n, 1);
  select count(*) into n from public.grandfathered_accounts;
  perform public.payments_assert_count('active owner is not grandfathered', n, 0);

  select count(*) into n from public.documents
  where space_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0002';
  perform public.payments_assert_count('active owner sees S2 documents', n, 1);

  perform public.update_space_metadata(
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0002', 'meta-active-owner', 1);
  raise notice 'PASS active owner can write Space metadata';

  begin
    update public.subscriptions
    set status = 'active'
    where user_id = '33333333-3333-3333-3333-333333333333';
    raise exception 'FAIL active owner updated its own Subscription';
  exception when insufficient_privilege then
    raise notice 'PASS client cannot update subscriptions';
  end;

  begin
    delete from public.subscriptions
    where user_id = '33333333-3333-3333-3333-333333333333';
    raise exception 'FAIL active owner deleted its own Subscription';
  exception when insufficient_privilege then
    raise notice 'PASS client cannot delete subscriptions';
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- past_due owner PD: access continues
-- ---------------------------------------------------------------------------

reset role;
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}';

do $$
declare
  n bigint;
  v_status text;
begin
  perform public.payments_assert_bool(
    'past_due owner has sync access',
    public.has_sync_access('a0000000-0000-4000-8000-000000000005'),
    true);
  perform public.payments_assert_bool(
    'past_due owner can sync its Space',
    public.space_sync_access('f0000000-0000-4000-8000-000000000003'),
    true);

  select status into v_status
  from public.subscriptions
  where user_id = 'a0000000-0000-4000-8000-000000000005';
  if v_status is distinct from 'past_due' then
    raise exception 'FAIL past_due owner status: %', v_status;
  end if;
  raise notice 'PASS past_due owner reads own Subscription status';

  select count(*) into n from public.spaces;
  perform public.payments_assert_count('past_due owner sees its Space', n, 1);
  select count(*) into n from public.documents;
  perform public.payments_assert_count('past_due owner sees its documents', n, 1);

  perform public.update_space_metadata(
    'f0000000-0000-4000-8000-000000000003', 'meta-past-due-edited', 1);
  raise notice 'PASS past_due owner can write Space metadata';
end;
$$;

-- ---------------------------------------------------------------------------
-- Free Account F can still request to join an active owner's Space
-- ---------------------------------------------------------------------------

reset role;
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}';

do $$
declare
  v_request uuid;
begin
  v_request := public.request_join(
    '99999999-9999-4999-9999-999999990002', 'free joiner',
    repeat('J', 44));
  if v_request is null then
    raise exception 'FAIL free request_join returned null';
  end if;
  raise notice 'PASS Free Account can request to join an active owner Space';

  begin
    perform public.request_join(
      '99999999-9999-4999-9999-999999990003', 'free lapsed',
      repeat('K', 44));
    raise exception 'FAIL free account requested to join a lapsed Space';
  exception when others then
    if sqlerrm <> 'sync_access_required' then
      raise exception 'FAIL free request_join lapsed: %', sqlerrm;
    end if;
    raise notice 'PASS Free Account cannot request to join a lapsed owner Space';
  end;
end;
$$;

reset role;
rollback;

do $$
begin
  raise notice 'Payments RLS matrix: all checks passed';
end;
$$;
