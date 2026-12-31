-- Super Admin Approval Flow for Self-Service Gyms (Zero-OTP Mobile+Password Support)
-- New gyms enter account_status = 'pending_approval' until explicitly approved by Super Admin.

do $$
declare
  v_conname text;
begin
  select c.conname into v_conname
  from pg_constraint c
  where c.conrelid = 'public.gyms'::regclass
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) ilike '%account_status%';

  if v_conname is not null then
    execute format('alter table public.gyms drop constraint %I', v_conname);
  end if;
end $$;

alter table public.gyms
  alter column account_status set default 'pending_approval';

alter table public.gyms
  add constraint gyms_account_status_check
  check (account_status in ('pending_approval', 'active', 'suspended', 'rejected'));

-- Update onboard_gym_owner:
-- 1. Leaves new gym in 'pending_approval' (trial starts on Super Admin approval)
-- 2. Masks synthetic @phone.gymkhata.app auth emails from gym/profile contact email fields
create or replace function public.onboard_gym_owner(
  p_gym_name text,
  p_owner_name text,
  p_phone text,
  p_city text default null,
  p_default_fee numeric default 1000,
  p_default_duration_days integer default 30,
  p_default_admission_fee numeric default 0,
  p_member_id_prefix text default 'M'
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_auth_email text;
  v_clean_email text;
  v_existing public.user_profiles%rowtype;
  v_gym_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select email into v_auth_email from auth.users where id = v_uid;
  v_clean_email := case
    when v_auth_email is null or lower(v_auth_email) like '%@phone.gymkhata.app' then null
    else v_auth_email
  end;

  select * into v_existing from public.user_profiles where id = v_uid;
  if found and v_existing.gym_id is not null then
    return public.get_my_gym_context();
  end if;

  insert into public.gyms (
    name, phone, email, city, member_id_prefix,
    default_fee, default_duration_days, default_admission_fee, account_status
  )
  values (
    trim(p_gym_name),
    trim(p_phone),
    v_clean_email,
    nullif(trim(coalesce(p_city, '')), ''),
    upper(regexp_replace(coalesce(nullif(trim(p_member_id_prefix), ''), 'M'), '[^A-Za-z0-9]', '', 'g')),
    greatest(0, coalesce(p_default_fee, 1000)),
    greatest(1, least(730, coalesce(p_default_duration_days, 30))),
    greatest(0, coalesce(p_default_admission_fee, 0)),
    'pending_approval'
  )
  returning id into v_gym_id;

  insert into public.user_profiles (id, role, gym_id, full_name, phone, email)
  values (v_uid, 'gym_owner', v_gym_id, trim(p_owner_name), trim(p_phone), v_clean_email)
  on conflict (id) do update
  set gym_id = excluded.gym_id,
      full_name = excluded.full_name,
      phone = excluded.phone,
      email = coalesce(excluded.email, public.user_profiles.email),
      updated_at = now();

  -- Seed default membership plans
  insert into public.membership_plans (gym_id, name, duration_days, fee_amount, is_default)
  values
    (v_gym_id, 'Monthly (30 Days)', greatest(1, coalesce(p_default_duration_days, 30)), greatest(0, coalesce(p_default_fee, 1000)), true),
    (v_gym_id, 'Quarterly (90 Days)', 90, round(greatest(0, coalesce(p_default_fee, 1000)) * 2.7, 0), false),
    (v_gym_id, 'Half-Yearly (180 Days)', 180, round(greatest(0, coalesce(p_default_fee, 1000)) * 5.0, 0), false),
    (v_gym_id, 'Annual (365 Days)', 365, round(greatest(0, coalesce(p_default_fee, 1000)) * 9.5, 0), false);

  -- Seed Phase 1/2 message templates
  insert into public.message_templates (gym_id, category, event_key, channel, title, body_template)
  values
    (v_gym_id, 'utility', 'welcome', 'whatsapp', 'Welcome Message',
     'Welcome to {{gym_name}}, {{member_name}}! Your membership ({{member_id}}) starts on {{start_date}} and is valid till {{expiry_date}}. Fee: {{fee_amount}}.'),
    (v_gym_id, 'utility', 'upcoming_due', 'whatsapp', 'Upcoming Expiry Reminder',
     'Hi {{member_name}}, your membership at {{gym_name}} expires on {{expiry_date}}. Renew on time to continue uninterrupted workouts. Renewal fee: {{fee_amount}}.'),
    (v_gym_id, 'utility', 'udhaar_reminder', 'whatsapp', 'Udhaar Fee Reminder',
     'Hi {{member_name}}, friendly reminder from {{gym_name}}: your pending udhaar balance is {{due_amount}} (promised date: {{due_date}}). Kindly clear at your convenience.'),
    (v_gym_id, 'utility', 'expired_renewal', 'whatsapp', 'Expired Membership Renewal',
     'Hi {{member_name}}, your membership at {{gym_name}} expired on {{expiry_date}}. Pending renewal amount: {{due_amount}}. Visit the desk to renew today!'),
    (v_gym_id, 'utility', 'payment_receipt', 'whatsapp', 'Payment Receipt Confirmation',
     'Thank you {{member_name}}! Received {{paid_amount}} at {{gym_name}} on {{payment_date}}. Valid till {{expiry_date}}. Balance due: {{due_amount}}.'),
    (v_gym_id, 'marketing', 'comeback_offer', 'whatsapp', 'Comeback Offer',
     'We miss you at {{gym_name}}, {{member_name}}! Restart your fitness journey with our special comeback offer: {{offer}}. Reply or visit us today!');

  return public.get_my_gym_context();
end;
$$;

-- Super Admin approves a pending gym and starts its 30-day free trial (if not yet provisioned)
create or replace function public.admin_approve_gym(
  p_gym_id uuid,
  p_trial_days integer default 30,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_gym public.gyms%rowtype;
  v_trial_plan_id uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_ends date;
  v_has_sub boolean;
begin
  if not private.is_super_admin() then raise exception 'Forbidden: Super Admin only'; end if;

  select * into v_gym from public.gyms where id = p_gym_id for update;
  if not found then raise exception 'Gym not found'; end if;

  update public.gyms
  set account_status = 'active',
      updated_at = now()
  where id = p_gym_id;

  select exists (select 1 from public.gym_subscriptions where gym_id = p_gym_id) into v_has_sub;
  if not v_has_sub then
    select id into v_trial_plan_id from public.subscription_plans where code = 'free_trial' limit 1;
    if v_trial_plan_id is null then
      raise exception 'Subscription plans are not seeded';
    end if;
    v_ends := v_today + (greatest(1, coalesce(p_trial_days, 30)) - 1);
    insert into public.gym_subscriptions (
      gym_id, plan_id, status, starts_at, ends_at, grace_ends_at, activated_by, notes
    )
    values (
      p_gym_id,
      v_trial_plan_id,
      'trial',
      v_today,
      v_ends,
      v_ends + 7,
      v_uid,
      coalesce(nullif(trim(coalesce(p_notes, '')), ''), 'Approved by Super Admin — 30-day free trial')
    );
  end if;

  return jsonb_build_object('ok', true, 'gym_id', p_gym_id, 'account_status', 'active');
end;
$$;

create or replace function public.admin_toggle_gym_status(
  p_gym_id uuid,
  p_account_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  if not private.is_super_admin() then raise exception 'Forbidden: Super Admin only'; end if;
  if p_account_status not in ('pending_approval', 'active', 'suspended', 'rejected') then
    raise exception 'Invalid account_status';
  end if;

  update public.gyms set account_status = p_account_status, updated_at = now() where id = p_gym_id;
  return jsonb_build_object('ok', true, 'account_status', p_account_status);
end;
$$;

create or replace function public.admin_get_platform_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_total_gyms integer;
  v_active_gyms integer;
  v_pending_gyms integer;
  v_total_members integer;
  v_saas_mrr numeric(12, 2);
  v_month_start date := date_trunc('month', (now() at time zone 'Asia/Kolkata')::date)::date;
begin
  if not private.is_super_admin() then raise exception 'Forbidden: Super Admin only'; end if;

  select count(*)::integer into v_total_gyms from public.gyms;
  select count(*)::integer into v_active_gyms from public.gyms where account_status = 'active';
  select count(*)::integer into v_pending_gyms from public.gyms where account_status = 'pending_approval';
  select count(*)::integer into v_total_members from public.members where lifecycle_status = 'active';
  select coalesce(sum(amount_inr), 0) into v_saas_mrr from public.saas_payments where payment_date >= v_month_start;

  return jsonb_build_object(
    'total_gyms', v_total_gyms,
    'active_gyms', v_active_gyms,
    'pending_approval_gyms', v_pending_gyms,
    'total_active_members', v_total_members,
    'current_month_saas_revenue_inr', v_saas_mrr
  );
end;
$$;

revoke all on function public.admin_approve_gym(uuid, integer, text) from public, anon;
grant execute on function public.admin_approve_gym(uuid, integer, text) to authenticated;

revoke all on function public.admin_toggle_gym_status(uuid, text) from public, anon;
grant execute on function public.admin_toggle_gym_status(uuid, text) to authenticated;

revoke all on function public.admin_get_platform_overview() from public, anon;
grant execute on function public.admin_get_platform_overview() to authenticated;
