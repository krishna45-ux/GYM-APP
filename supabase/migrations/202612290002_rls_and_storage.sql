-- GymKhata Row-Level Security, Least-Privilege Grants & Storage Policies

-- ============================================================================
-- 1. Private Security Helper Functions
-- ============================================================================

create or replace function private.current_user_gym_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select up.gym_id
  from public.user_profiles up
  where up.id = (select auth.uid())
  limit 1;
$$;

create or replace function private.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_profiles up
    where up.id = (select auth.uid())
      and up.role = 'super_admin'
  );
$$;

create or replace function private.effective_gym_subscription_status(target_gym_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with latest as (
    select gs.status, gs.ends_at, gs.grace_ends_at, g.timezone
    from public.gym_subscriptions gs
    join public.gyms g on g.id = gs.gym_id
    where gs.gym_id = target_gym_id
    order by gs.created_at desc
    limit 1
  ),
  local_today as (
    select (now() at time zone coalesce((select timezone from latest), 'Asia/Kolkata'))::date as d
  )
  select
    case
      when not exists (select 1 from latest) then 'read_only'
      when (select status from latest) = 'cancelled' then 'read_only'
      when (select d from local_today) <= (select ends_at from latest) then (select status from latest)
      when (select d from local_today) <= (select grace_ends_at from latest) then 'grace_warning'
      else 'read_only'
    end;
$$;

create or replace function private.gym_can_write(target_gym_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.gyms g
    where g.id = target_gym_id
      and g.account_status = 'active'
      and private.effective_gym_subscription_status(target_gym_id) in ('trial', 'active', 'grace_warning')
  );
$$;

grant usage on schema private to authenticated;
revoke all on function private.current_user_gym_id() from public, anon;
revoke all on function private.is_super_admin() from public, anon;
revoke all on function private.effective_gym_subscription_status(uuid) from public, anon;
revoke all on function private.gym_can_write(uuid) from public, anon;
grant execute on function private.current_user_gym_id() to authenticated;
grant execute on function private.is_super_admin() to authenticated;
grant execute on function private.effective_gym_subscription_status(uuid) to authenticated;
grant execute on function private.gym_can_write(uuid) to authenticated;

-- ============================================================================
-- 2. Explicit Data API Privileges (2026 Supabase Default Compliance)
-- ============================================================================

grant usage on schema public to anon, authenticated;

revoke all on all tables in schema public from anon, authenticated;

grant select on public.subscription_plans to authenticated;
grant select, update on public.gyms to authenticated;
grant select, update on public.user_profiles to authenticated;
grant select on public.gym_subscriptions to authenticated;
grant select on public.saas_payments to authenticated;

grant select, insert, update on public.membership_plans to authenticated;
grant select, insert, update on public.members to authenticated;
grant select, insert on public.member_status_events to authenticated;
grant select, insert, update on public.membership_cycles to authenticated;
grant select, insert on public.cycle_adjustments to authenticated;
grant select, insert, update on public.payments to authenticated;
grant select on public.payment_allocations to authenticated;
grant select on public.credit_ledger to authenticated;
grant select on public.payment_audit_logs to authenticated;

grant select, insert, update on public.message_templates to authenticated;
grant select, insert, update on public.campaigns to authenticated;
grant select, insert, update on public.campaign_recipients to authenticated;
grant select, insert on public.message_logs to authenticated;
grant select on public.message_credit_ledger to authenticated;

-- ============================================================================
-- 3. Enable & Force Row-Level Security on Every Table
-- ============================================================================

alter table public.subscription_plans enable row level security;
alter table public.gyms enable row level security;
alter table public.user_profiles enable row level security;
alter table public.gym_subscriptions enable row level security;
alter table public.saas_payments enable row level security;
alter table public.membership_plans enable row level security;
alter table public.members enable row level security;
alter table public.member_status_events enable row level security;
alter table public.membership_cycles enable row level security;
alter table public.cycle_adjustments enable row level security;
alter table public.payments enable row level security;
alter table public.payment_allocations enable row level security;
alter table public.credit_ledger enable row level security;
alter table public.payment_audit_logs enable row level security;
alter table public.message_templates enable row level security;
alter table public.campaigns enable row level security;
alter table public.campaign_recipients enable row level security;
alter table public.message_logs enable row level security;
alter table public.message_credit_ledger enable row level security;

-- subscription_plans: readable by any signed-in user; managed by super_admin via RPC
drop policy if exists subscription_plans_select on public.subscription_plans;
create policy subscription_plans_select on public.subscription_plans
  for select to authenticated
  using (is_active = true or (select private.is_super_admin()));

-- user_profiles: own profile or super_admin
drop policy if exists user_profiles_select on public.user_profiles;
create policy user_profiles_select on public.user_profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_super_admin()));

drop policy if exists user_profiles_update on public.user_profiles;
create policy user_profiles_update on public.user_profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (
    id = (select auth.uid())
    and role = (select up.role from public.user_profiles up where up.id = (select auth.uid()))
    and gym_id is not distinct from (select up.gym_id from public.user_profiles up where up.id = (select auth.uid()))
  );

-- gyms: owner reads/updates own gym; super_admin reads all
drop policy if exists gyms_select on public.gyms;
create policy gyms_select on public.gyms
  for select to authenticated
  using (id = (select private.current_user_gym_id()) or (select private.is_super_admin()));

drop policy if exists gyms_update on public.gyms;
create policy gyms_update on public.gyms
  for update to authenticated
  using (id = (select private.current_user_gym_id()) and (select private.gym_can_write(id)))
  with check (
    id = (select private.current_user_gym_id())
    and account_status = (select g.account_status from public.gyms g where g.id = gyms.id)
  );

-- gym_subscriptions & saas_payments: read-only to gym owner, full read to super_admin
drop policy if exists gym_subscriptions_select on public.gym_subscriptions;
create policy gym_subscriptions_select on public.gym_subscriptions
  for select to authenticated
  using (gym_id = (select private.current_user_gym_id()) or (select private.is_super_admin()));

drop policy if exists saas_payments_select on public.saas_payments;
create policy saas_payments_select on public.saas_payments
  for select to authenticated
  using (gym_id = (select private.current_user_gym_id()) or (select private.is_super_admin()));

-- Tenant-scoped tables: read own gym (or super_admin), write own gym only when subscription writable
drop policy if exists membership_plans_select on public.membership_plans;
create policy membership_plans_select on public.membership_plans
  for select to authenticated
  using (gym_id = (select private.current_user_gym_id()) or (select private.is_super_admin()));

drop policy if exists membership_plans_insert on public.membership_plans;
create policy membership_plans_insert on public.membership_plans
  for insert to authenticated
  with check (gym_id = (select private.current_user_gym_id()) and (select private.gym_can_write(gym_id)));

drop policy if exists membership_plans_update on public.membership_plans;
create policy membership_plans_update on public.membership_plans
  for update to authenticated
  using (gym_id = (select private.current_user_gym_id()) and (select private.gym_can_write(gym_id)))
  with check (gym_id = (select private.current_user_gym_id()));

drop policy if exists members_select on public.members;
create policy members_select on public.members
  for select to authenticated
  using (gym_id = (select private.current_user_gym_id()) or (select private.is_super_admin()));

drop policy if exists members_update on public.members;
create policy members_update on public.members
  for update to authenticated
  using (gym_id = (select private.current_user_gym_id()) and (select private.gym_can_write(gym_id)))
  with check (gym_id = (select private.current_user_gym_id()));

drop policy if exists member_status_events_select on public.member_status_events;
create policy member_status_events_select on public.member_status_events
  for select to authenticated
  using (gym_id = (select private.current_user_gym_id()) or (select private.is_super_admin()));

drop policy if exists membership_cycles_select on public.membership_cycles;
create policy membership_cycles_select on public.membership_cycles
  for select to authenticated
  using (gym_id = (select private.current_user_gym_id()) or (select private.is_super_admin()));

drop policy if exists membership_cycles_update on public.membership_cycles;
create policy membership_cycles_update on public.membership_cycles
  for update to authenticated
  using (gym_id = (select private.current_user_gym_id()) and (select private.gym_can_write(gym_id)))
  with check (gym_id = (select private.current_user_gym_id()));

drop policy if exists cycle_adjustments_select on public.cycle_adjustments;
create policy cycle_adjustments_select on public.cycle_adjustments
  for select to authenticated
  using (gym_id = (select private.current_user_gym_id()) or (select private.is_super_admin()));

drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments
  for select to authenticated
  using (gym_id = (select private.current_user_gym_id()) or (select private.is_super_admin()));

drop policy if exists payment_allocations_select on public.payment_allocations;
create policy payment_allocations_select on public.payment_allocations
  for select to authenticated
  using (gym_id = (select private.current_user_gym_id()) or (select private.is_super_admin()));

drop policy if exists credit_ledger_select on public.credit_ledger;
create policy credit_ledger_select on public.credit_ledger
  for select to authenticated
  using (gym_id = (select private.current_user_gym_id()) or (select private.is_super_admin()));

drop policy if exists payment_audit_logs_select on public.payment_audit_logs;
create policy payment_audit_logs_select on public.payment_audit_logs
  for select to authenticated
  using (gym_id = (select private.current_user_gym_id()) or (select private.is_super_admin()));

drop policy if exists message_templates_select on public.message_templates;
create policy message_templates_select on public.message_templates
  for select to authenticated
  using (gym_id = (select private.current_user_gym_id()) or (select private.is_super_admin()));

drop policy if exists message_templates_insert on public.message_templates;
create policy message_templates_insert on public.message_templates
  for insert to authenticated
  with check (gym_id = (select private.current_user_gym_id()) and (select private.gym_can_write(gym_id)));

drop policy if exists message_templates_update on public.message_templates;
create policy message_templates_update on public.message_templates
  for update to authenticated
  using (gym_id = (select private.current_user_gym_id()) and (select private.gym_can_write(gym_id)))
  with check (gym_id = (select private.current_user_gym_id()));

drop policy if exists campaigns_select on public.campaigns;
create policy campaigns_select on public.campaigns
  for select to authenticated
  using (gym_id = (select private.current_user_gym_id()) or (select private.is_super_admin()));

drop policy if exists campaigns_insert on public.campaigns;
create policy campaigns_insert on public.campaigns
  for insert to authenticated
  with check (gym_id = (select private.current_user_gym_id()) and (select private.gym_can_write(gym_id)));

drop policy if exists campaigns_update on public.campaigns;
create policy campaigns_update on public.campaigns
  for update to authenticated
  using (gym_id = (select private.current_user_gym_id()) and (select private.gym_can_write(gym_id)))
  with check (gym_id = (select private.current_user_gym_id()));

drop policy if exists campaign_recipients_select on public.campaign_recipients;
create policy campaign_recipients_select on public.campaign_recipients
  for select to authenticated
  using (gym_id = (select private.current_user_gym_id()) or (select private.is_super_admin()));

drop policy if exists message_logs_select on public.message_logs;
create policy message_logs_select on public.message_logs
  for select to authenticated
  using (gym_id = (select private.current_user_gym_id()) or (select private.is_super_admin()));

drop policy if exists message_logs_insert on public.message_logs;
create policy message_logs_insert on public.message_logs
  for insert to authenticated
  with check (gym_id = (select private.current_user_gym_id()) and (select private.gym_can_write(gym_id)));

drop policy if exists message_credit_ledger_select on public.message_credit_ledger;
create policy message_credit_ledger_select on public.message_credit_ledger
  for select to authenticated
  using (gym_id = (select private.current_user_gym_id()) or (select private.is_super_admin()));

-- ============================================================================
-- 4. Storage Bucket & Folder-Isolated Policies ({gym_id}/...)
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'gym-media',
  'gym-media',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists gym_media_select on storage.objects;
create policy gym_media_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'gym-media'
    and (storage.foldername(name))[1] = (select private.current_user_gym_id())::text
  );

drop policy if exists gym_media_insert on storage.objects;
create policy gym_media_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'gym-media'
    and (storage.foldername(name))[1] = (select private.current_user_gym_id())::text
    and (select private.gym_can_write((select private.current_user_gym_id())))
  );

drop policy if exists gym_media_update on storage.objects;
create policy gym_media_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'gym-media'
    and (storage.foldername(name))[1] = (select private.current_user_gym_id())::text
    and (select private.gym_can_write((select private.current_user_gym_id())))
  )
  with check (
    bucket_id = 'gym-media'
    and (storage.foldername(name))[1] = (select private.current_user_gym_id())::text
  );

drop policy if exists gym_media_delete on storage.objects;
create policy gym_media_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'gym-media'
    and (storage.foldername(name))[1] = (select private.current_user_gym_id())::text
  );
