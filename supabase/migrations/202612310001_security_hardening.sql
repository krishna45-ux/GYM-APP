-- GymKhata Production Security Hardening Migration
-- Fixes:
-- 1. Column-level UPDATE grants on public.members & public.gyms (prevents REST API tampering
--    with credit_balance, member_code, lifecycle_status, is_anonymized, account_status, next_member_seq)
-- 2. Revokes unneeded direct INSERT/UPDATE grants on RPC-only tables and drops permissive
--    membership_cycles_update policy
-- 3. Guards private.effective_gym_subscription_status & private.gym_can_write against UUID oracle probing
-- 4. Closes concurrent member-limit race in register_member, caps CSV batch imports at 1,000 rows,
--    blocks super_admin from overwriting profile via onboard_gym_owner, and clamps admin duration

-- ============================================================================
-- 1. Tighten Table & Column Privileges (Defense-in-Depth over RLS)
-- ============================================================================

revoke insert, update on public.members from authenticated;
grant update (
  full_name,
  phone,
  notes,
  photo_url,
  whatsapp_opt_in,
  sms_opt_in,
  gender,
  date_of_birth,
  default_fee,
  updated_at
) on public.members to authenticated;

revoke update on public.gyms from authenticated;
grant update (
  name,
  logo_url,
  phone,
  address,
  city,
  state,
  member_id_prefix,
  default_fee,
  default_duration_days,
  default_admission_fee,
  reminder_settings_json,
  updated_at
) on public.gyms to authenticated;

revoke insert on public.member_status_events from authenticated;
revoke insert, update on public.membership_cycles from authenticated;
revoke insert on public.cycle_adjustments from authenticated;
revoke insert, update on public.payments from authenticated;
revoke insert, update on public.campaign_recipients from authenticated;

drop policy if exists membership_cycles_update on public.membership_cycles;

-- ============================================================================
-- 2. Prevent Cross-Tenant UUID Probing in Private Helper Functions
-- ============================================================================

create or replace function private.effective_gym_subscription_status(target_gym_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with allowed as (
    select (
      target_gym_id = private.current_user_gym_id()
      or private.is_super_admin()
    ) as ok
  ),
  latest as (
    select gs.status, gs.ends_at, gs.grace_ends_at, g.timezone
    from public.gym_subscriptions gs
    join public.gyms g on g.id = gs.gym_id
    where gs.gym_id = target_gym_id
      and (select ok from allowed)
    order by gs.created_at desc
    limit 1
  ),
  local_today as (
    select (now() at time zone coalesce((select timezone from latest), 'Asia/Kolkata'))::date as d
  )
  select
    case
      when not (select ok from allowed) then 'read_only'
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
      and (
        target_gym_id = private.current_user_gym_id()
        or private.is_super_admin()
      )
      and g.account_status = 'active'
      and private.effective_gym_subscription_status(target_gym_id) in ('trial', 'active', 'grace_warning')
  );
$$;

revoke all on function private.effective_gym_subscription_status(uuid) from public, anon;
revoke all on function private.gym_can_write(uuid) from public, anon;
grant execute on function private.effective_gym_subscription_status(uuid) to authenticated;
grant execute on function private.gym_can_write(uuid) to authenticated;

-- ============================================================================
-- 3. RPC Guards: Super Admin Protection, Race Serialization & Batch Limits
-- ============================================================================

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

  select * into v_existing from public.user_profiles where id = v_uid;
  if found and v_existing.role = 'super_admin' then
    raise exception 'Super Admin accounts cannot onboard a gym workspace';
  end if;
  if found and v_existing.gym_id is not null then
    return public.get_my_gym_context();
  end if;

  select email into v_auth_email from auth.users where id = v_uid;
  v_clean_email := case
    when v_auth_email is null or lower(v_auth_email) like '%@phone.gymkhata.app' then null
    else v_auth_email
  end;

  insert into public.gyms (
    name, phone, email, city, member_id_prefix,
    default_fee, default_duration_days, default_admission_fee, account_status
  )
  values (
    trim(p_gym_name),
    trim(p_phone),
    v_clean_email,
    nullif(trim(coalesce(p_city, '')), ''),
    coalesce(nullif(upper(regexp_replace(coalesce(trim(p_member_id_prefix), ''), '[^A-Za-z0-9]', '', 'g')), ''), 'M'),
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

  insert into public.membership_plans (gym_id, name, duration_days, fee_amount, is_default)
  values
    (v_gym_id, 'Monthly (30 Days)', greatest(1, least(730, coalesce(p_default_duration_days, 30))), greatest(0, coalesce(p_default_fee, 1000)), true),
    (v_gym_id, 'Quarterly (90 Days)', 90, round(greatest(0, coalesce(p_default_fee, 1000)) * 2.7, 0), false),
    (v_gym_id, 'Half-Yearly (180 Days)', 180, round(greatest(0, coalesce(p_default_fee, 1000)) * 5.0, 0), false),
    (v_gym_id, 'Annual (365 Days)', 365, round(greatest(0, coalesce(p_default_fee, 1000)) * 9.5, 0), false);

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

create or replace function public.register_member(
  p_full_name text,
  p_phone text,
  p_joining_date date,
  p_monthly_fee numeric,
  p_duration_days integer default 30,
  p_admission_fee numeric default 0,
  p_discount_amount numeric default 0,
  p_amount_paid numeric default 0,
  p_payment_method text default 'cash',
  p_promised_payment_date date default null,
  p_gender text default null,
  p_date_of_birth date default null,
  p_whatsapp_opt_in boolean default true,
  p_sms_opt_in boolean default true,
  p_notes text default null,
  p_plan_id uuid default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_gym_id uuid;
  v_prefix text;
  v_seq integer;
  v_code text;
  v_member_id uuid;
  v_cycle_id uuid;
  v_expiry date;
  v_payment_id uuid := null;
  v_idem text;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  v_gym_id := private.current_user_gym_id();
  if v_gym_id is null then raise exception 'No gym associated with account'; end if;
  if not private.gym_can_write(v_gym_id) then
    raise exception 'Subscription expired (read-only mode). Renew your plan to add members.';
  end if;

  -- Lock gym row first to serialize concurrent registrations & member-cap checks
  select member_id_prefix, next_member_seq
  into v_prefix, v_seq
  from public.gyms
  where id = v_gym_id
  for update;

  perform private.assert_member_limit_not_exceeded(v_gym_id, 1);

  v_code := v_prefix || '-' || lpad(v_seq::text, 4, '0');
  update public.gyms set next_member_seq = v_seq + 1, updated_at = now() where id = v_gym_id;

  insert into public.members (
    gym_id, member_code, full_name, phone, joining_date,
    default_fee, default_duration_days, gender, date_of_birth,
    notes, whatsapp_opt_in, sms_opt_in, lifecycle_status
  )
  values (
    v_gym_id, v_code, trim(p_full_name), trim(p_phone), p_joining_date,
    greatest(0, p_monthly_fee), greatest(1, least(730, p_duration_days)), p_gender, p_date_of_birth,
    nullif(trim(coalesce(p_notes, '')), ''), coalesce(p_whatsapp_opt_in, true), coalesce(p_sms_opt_in, true), 'active'
  )
  returning id into v_member_id;

  insert into public.member_status_events (gym_id, member_id, from_status, to_status, event_date, reason, created_by)
  values (v_gym_id, v_member_id, null, 'active', p_joining_date, 'Initial registration', v_uid);

  v_expiry := p_joining_date + (greatest(1, least(730, p_duration_days)) - 1);

  insert into public.membership_cycles (
    gym_id, member_id, plan_id, cycle_number,
    start_date, original_expiry_date, expiry_date, duration_days,
    base_fee, discount_amount, admission_fee, promised_payment_date, anchor_type
  )
  values (
    v_gym_id, v_member_id, p_plan_id, 1,
    p_joining_date, v_expiry, v_expiry, greatest(1, least(730, p_duration_days)),
    greatest(0, p_monthly_fee), greatest(0, coalesce(p_discount_amount, 0)), greatest(0, coalesce(p_admission_fee, 0)),
    p_promised_payment_date, 'initial'
  )
  returning id into v_cycle_id;

  if coalesce(p_amount_paid, 0) > 0 then
    v_idem := coalesce(nullif(trim(coalesce(p_idempotency_key, '')), ''), gen_random_uuid()::text);
    insert into public.payments (
      gym_id, member_id, amount, payment_date, method, status, notes, idempotency_key, created_by
    )
    values (
      v_gym_id, v_member_id, round(p_amount_paid, 2), p_joining_date,
      coalesce(p_payment_method, 'cash'), 'active', 'Initial registration payment', v_idem, v_uid
    )
    returning id into v_payment_id;

    insert into public.payment_audit_logs (gym_id, payment_id, action, after_json, reason, actor_id)
    values (
      v_gym_id, v_payment_id, 'created',
      jsonb_build_object('amount', round(p_amount_paid, 2), 'payment_date', p_joining_date, 'method', coalesce(p_payment_method, 'cash')),
      'Initial registration payment', v_uid
    );

    perform private.replay_member_ledger(v_member_id);
  end if;

  return jsonb_build_object(
    'member_id', v_member_id,
    'member_code', v_code,
    'cycle_id', v_cycle_id,
    'payment_id', v_payment_id
  );
end;
$$;

create or replace function public.import_members_batch(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_gym_id uuid;
  v_count integer;
  v_row jsonb;
  v_imported integer := 0;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  v_gym_id := private.current_user_gym_id();
  if v_gym_id is null then raise exception 'No gym associated with account'; end if;
  if not private.gym_can_write(v_gym_id) then
    raise exception 'Subscription expired (read-only mode).';
  end if;

  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'p_rows must be a JSON array';
  end if;

  v_count := jsonb_array_length(p_rows);
  if v_count > 1000 then
    raise exception 'Maximum 1,000 members allowed per CSV import batch';
  end if;

  perform 1 from public.gyms where id = v_gym_id for update;
  perform private.assert_member_limit_not_exceeded(v_gym_id, v_count);

  for v_row in select * from jsonb_array_elements(p_rows)
  loop
    perform public.register_member(
      p_full_name := v_row->>'fullName',
      p_phone := v_row->>'phone',
      p_joining_date := (v_row->>'joiningDate')::date,
      p_monthly_fee := (v_row->>'monthlyFee')::numeric,
      p_duration_days := coalesce((v_row->>'durationDays')::integer, 30),
      p_admission_fee := coalesce((v_row->>'admissionFee')::numeric, 0),
      p_discount_amount := 0,
      p_amount_paid := coalesce((v_row->>'amountPaid')::numeric, 0),
      p_payment_method := coalesce(v_row->>'paymentMethod', 'cash'),
      p_promised_payment_date := nullif(v_row->>'promisedPaymentDate', '')::date,
      p_notes := v_row->>'notes'
    );
    v_imported := v_imported + 1;
  end loop;

  return jsonb_build_object('imported_count', v_imported);
end;
$$;

create or replace function public.admin_activate_subscription(
  p_gym_id uuid,
  p_plan_code text,
  p_duration_days integer default 30,
  p_amount_paid_inr numeric default 0,
  p_payment_method text default 'upi',
  p_reference_no text default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_plan_id uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_ends date;
  v_sub_id uuid;
begin
  if not private.is_super_admin() then raise exception 'Forbidden: Super Admin only'; end if;

  select id into v_plan_id from public.subscription_plans where code = p_plan_code limit 1;
  if not found then raise exception 'Unknown plan code: %', p_plan_code; end if;

  v_ends := v_today + (greatest(1, least(730, coalesce(p_duration_days, 30))) - 1);

  insert into public.gym_subscriptions (
    gym_id, plan_id, status, starts_at, ends_at, grace_ends_at, activated_by, notes
  )
  values (
    p_gym_id,
    v_plan_id,
    case when p_plan_code = 'free_trial' then 'trial' else 'active' end,
    v_today,
    v_ends,
    v_ends + 7,
    v_uid,
    p_notes
  )
  returning id into v_sub_id;

  if coalesce(p_amount_paid_inr, 0) > 0 then
    insert into public.saas_payments (
      gym_id, subscription_id, amount_inr, payment_date, method, reference_no, recorded_by, notes
    )
    values (
      p_gym_id, v_sub_id, round(p_amount_paid_inr, 2), v_today,
      coalesce(p_payment_method, 'upi'), p_reference_no, v_uid, p_notes
    );
  end if;

  update public.gyms set account_status = 'active', updated_at = now() where id = p_gym_id;

  return jsonb_build_object('ok', true, 'subscription_id', v_sub_id, 'ends_at', v_ends);
end;
$$;

revoke all on function public.onboard_gym_owner(text, text, text, text, numeric, integer, numeric, text) from public, anon;
revoke all on function public.register_member(text, text, date, numeric, integer, numeric, numeric, numeric, text, date, text, date, boolean, boolean, text, uuid, text) from public, anon;
revoke all on function public.import_members_batch(jsonb) from public, anon;
revoke all on function public.admin_activate_subscription(uuid, text, integer, numeric, text, text, text) from public, anon;

grant execute on function public.onboard_gym_owner(text, text, text, text, numeric, integer, numeric, text) to authenticated;
grant execute on function public.register_member(text, text, date, numeric, integer, numeric, numeric, numeric, text, date, text, date, boolean, boolean, text, uuid, text) to authenticated;
grant execute on function public.import_members_batch(jsonb) to authenticated;
grant execute on function public.admin_activate_subscription(uuid, text, integer, numeric, text, text, text) to authenticated;
