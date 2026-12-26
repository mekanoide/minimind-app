-- Fixtures for the sharing RLS matrix. Inserted as the database superuser, so
-- every row is a known-good starting point; the matrix then switches to the
-- `authenticated`/`anon` roles and asserts what each account can see and do.
--
-- Space S (owner O) has members O, M1 and M2, one Document, one Label, one
-- update and one snapshot, an active invitation, and a pending request by R.
-- Space S2 (owner M2) exists to prove owner isolation.

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'owner@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'member1@example.test'),
  ('33333333-3333-3333-3333-333333333333', 'member2@example.test'),
  ('44444444-4444-4444-4444-444444444444', 'outsider@example.test'),
  ('55555555-5555-5555-5555-555555555555', 'requester@example.test');

-- Entitlement fixtures (payments ticket 01): O is a Grandfathered Account,
-- M2 owns S2 through an active Subscription, and M1 / outsider / requester
-- are Free Accounts. M1 still reads and writes S because its owner has access.
insert into public.grandfathered_accounts (user_id) values
  ('11111111-1111-1111-1111-111111111111');

insert into public.subscriptions (
  user_id, paddle_customer_id, paddle_subscription_id, paddle_price_id,
  status, current_period_end
) values (
  '33333333-3333-3333-3333-333333333333',
  'ctm_seed_m2', 'sub_seed_m2', 'pri_seed_annual', 'active',
  now() + interval '1 year'
);

insert into public.spaces (id, owner_id, encrypted_metadata, dek_epoch) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',
   '11111111-1111-1111-1111-111111111111', 'encrypted-meta-s', 1),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0002',
   '33333333-3333-3333-3333-333333333333', 'encrypted-meta-s2', 1);

insert into public.memberships
  (id, space_id, user_id, role, alias, public_key, fingerprint_hash)
values
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0001',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',
   '11111111-1111-1111-1111-111111111111', 'owner', 'owner one',
   repeat('A', 44), repeat('1', 64)),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0002',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',
   '22222222-2222-2222-2222-222222222222', 'member', 'member one',
   repeat('B', 44), repeat('2', 64)),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0003',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',
   '33333333-3333-3333-3333-333333333333', 'member', 'member two',
   repeat('C', 44), repeat('3', 64)),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0004',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0002',
   '33333333-3333-3333-3333-333333333333', 'owner', 'member two',
   repeat('C', 44), repeat('3', 64));

insert into public.membership_keys (space_id, user_id, dek_epoch, wrapped_dek)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',
   '11111111-1111-1111-1111-111111111111', 1, 'wrapped-o'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',
   '22222222-2222-2222-2222-222222222222', 1, 'wrapped-m1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',
   '33333333-3333-3333-3333-333333333333', 1, 'wrapped-m2');

-- The content triggers resolve the DEK epoch through `auth.uid()`, so a
-- superuser insert must carry a member JWT claim (a service-role client cannot
-- insert Documents/Labels without one).
set request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"service_role"}';

insert into public.documents
  (id, space_id, encrypted_metadata, dek_epoch)
values
  ('dddddddd-dddd-dddd-dddd-dddddddd0001',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001', 'encrypted-doc-s', 1);

insert into public.space_labels (id, space_id, encrypted_data, dek_epoch)
values
  ('eeeeeeee-eeee-eeee-eeee-eeeeeeee0001',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001', 'encrypted-label-s', 1);

set request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"service_role"}';

insert into public.documents
  (id, space_id, encrypted_metadata, dek_epoch)
values
  ('dddddddd-dddd-dddd-dddd-dddddddd0002',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0002', 'encrypted-doc-s2', 1);

reset request.jwt.claims;

insert into public.document_updates
  (document_id, server_seq, space_id, membership_id, client_id, client_seq,
   encrypted_update, dek_epoch)
values
  ('dddddddd-dddd-dddd-dddd-dddddddd0001', 1,
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',
   'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0002',
   'cccccccc-cccc-cccc-cccc-cccccccc0001', 1, 'encrypted-update', 1);

insert into public.document_snapshots
  (document_id, space_id, encrypted_snapshot, sequence, dek_epoch)
values
  ('dddddddd-dddd-dddd-dddd-dddddddd0001',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001', 'encrypted-snapshot', 1, 1);

insert into public.invitations
  (id, space_id, created_by, envelope, dek_epoch, max_uses, uses, expires_at)
values
  ('99999999-9999-9999-9999-999999990001',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',
   '11111111-1111-1111-1111-111111111111', 'sealed-envelope', 1, 5, 0,
   now() + interval '7 days');

insert into public.join_requests
  (id, invitation_id, space_id, user_id, alias, public_key, fingerprint_hash,
   status)
values
  ('88888888-8888-8888-8888-888888880001',
   '99999999-9999-9999-9999-999999990001',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',
   '55555555-5555-5555-5555-555555555555', 'blue owl',
   repeat('D', 44), repeat('4', 64), 'pending');
