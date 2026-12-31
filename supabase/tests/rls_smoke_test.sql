-- Cross-Tenant RLS & Read-Only Lapse Verification Script
-- Run against a local Supabase Postgres instance via psql to verify tenant isolation.

begin;

-- Simulate two isolated gyms
insert into public.gyms (id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Alpha Iron Gym'),
  ('22222222-2222-2222-2222-222222222222', 'Beta Fitness');

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'owner1@alpha.test'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'owner2@beta.test')
on conflict (id) do nothing;

insert into public.user_profiles (id, role, gym_id, full_name) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'gym_owner', '11111111-1111-1111-1111-111111111111', 'Owner Alpha'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'gym_owner', '22222222-2222-2222-2222-222222222222', 'Owner Beta');

insert into public.members (id, gym_id, member_code, full_name, phone, joining_date, default_fee)
values
  ('33333333-3333-3333-3333-333333333333', '11111111-1111-1111-1111-111111111111', 'M-0001', 'Alpha Member', '+919999999991', '2026-01-01', 1000),
  ('44444444-4444-4444-4444-444444444444', '22222222-2222-2222-2222-222222222222', 'M-0001', 'Beta Member', '+919999999992', '2026-01-01', 1200);

-- Switch role to authenticated as Owner Alpha
set local role authenticated;
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.members;
  if v_count <> 1 then
    raise exception 'RLS isolation failed: Owner Alpha saw % members instead of 1', v_count;
  end if;
end $$;

rollback;
