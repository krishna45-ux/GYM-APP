-- GymKhata Transactional RPCs & FIFO Ledger Engine

-- ============================================================================
-- 1. Internal FIFO Ledger Replay Engine (Private Schema)
-- ============================================================================

create or replace function private.replay_member_ledger(p_member_id uuid)
returns numeric
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_gym_id uuid;
  v_old_credit numeric(10, 2);
  v_new_credit numeric(10, 2) := 0;
  v_payment record;
  v_cycle record;
  v_pool numeric(10, 2);
  v_due numeric(10, 2);
  v_apply numeric(10, 2);
  v_adm_already numeric(10, 2);
  v_adm_rem numeric(10, 2);
  v_adm_apply numeric(10, 2);
  v_fee_apply numeric(10, 2);
  v_last_payment_id uuid := null;
begin
  select gym_id, credit_balance
  into v_gym_id, v_old_credit
  from public.members
  where id = p_member_id
  for update;

  if not found then
    raise exception 'Member not found: %', p_member_id;
  end if;

  delete from public.payment_allocations pa
  using public.payments p
  where pa.payment_id = p.id
    and p.member_id = p_member_id;

  update public.membership_cycles
  set amount_paid = 0
  where member_id = p_member_id;

  -- Replay active payments chronologically, applying unallocated credit pool FIFO
  v_pool := 0;
  for v_payment in
    select id, amount
    from public.payments
    where member_id = p_member_id
      and status = 'active'
    order by payment_date asc, created_at asc
  loop
    v_last_payment_id := v_payment.id;
    v_pool := round(v_pool + v_payment.amount, 2);

    for v_cycle in
      select id, admission_fee, net_total_due, amount_paid
      from public.membership_cycles
      where member_id = p_member_id
      order by cycle_number asc
    loop
      exit when v_pool <= 0;
      v_due := round(greatest(0, v_cycle.net_total_due - v_cycle.amount_paid), 2);
      if v_due <= 0 then
        continue;
      end if;

      v_apply := round(least(v_pool, v_due), 2);
      v_pool := round(v_pool - v_apply, 2);

      -- Split allocation neatly between admission fee and cycle fee for transparent receipts
      v_adm_already := least(v_cycle.amount_paid, v_cycle.admission_fee);
      v_adm_rem := round(greatest(0, v_cycle.admission_fee - v_adm_already), 2);
      v_adm_apply := round(least(v_apply, v_adm_rem), 2);
      v_fee_apply := round(v_apply - v_adm_apply, 2);

      if v_adm_apply > 0 then
        insert into public.payment_allocations (gym_id, payment_id, cycle_id, allocation_type, amount_applied)
        values (v_gym_id, v_payment.id, v_cycle.id, 'admission', v_adm_apply);
      end if;

      if v_fee_apply > 0 then
        insert into public.payment_allocations (gym_id, payment_id, cycle_id, allocation_type, amount_applied)
        values (v_gym_id, v_payment.id, v_cycle.id, 'cycle_fee', v_fee_apply);
      end if;

      update public.membership_cycles
      set amount_paid = round(amount_paid + v_apply, 2)
      where id = v_cycle.id;
    end loop;
  end loop;

  v_new_credit := round(greatest(0, v_pool), 2);

  update public.members
  set credit_balance = v_new_credit,
      updated_at = now()
  where id = p_member_id;

  if v_new_credit <> v_old_credit then
    insert into public.credit_ledger (gym_id, member_id, payment_id, delta_amount, reason)
    values (
      v_gym_id,
      p_member_id,
      v_last_payment_id,
      round(v_new_credit - v_old_credit, 2),
      'Ledger FIFO replay adjustment'
    );
  end if;

  return v_new_credit;
end;
$$;

revoke all on function private.replay_member_ledger(uuid) from public, anon, authenticated;

-- ============================================================================
-- 2. Gym Owner Onboarding & Context RPCs
-- ============================================================================

create or replace function public.get_my_gym_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile public.user_profiles%rowtype;
  v_gym public.gyms%rowtype;
  v_sub record;
  v_effective_status text;
  v_active_count integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_profile from public.user_profiles where id = v_uid;
  if not found then
    return jsonb_build_object('profile', null, 'gym', null, 'subscription', null);
  end if;

  if v_profile.gym_id is null then
    return jsonb_build_object(
      'profile', to_jsonb(v_profile),
      'gym', null,
      'subscription', null
    );
  end if;

  select * into v_gym from public.gyms where id = v_profile.gym_id;

  select
    gs.*,
    sp.code as plan_code,
    sp.name as plan_name,
    sp.limits_json as limits_json
  into v_sub
  from public.gym_subscriptions gs
  join public.subscription_plans sp on sp.id = gs.plan_id
  where gs.gym_id = v_profile.gym_id
  order by gs.created_at desc
  limit 1;

  v_effective_status := private.effective_gym_subscription_status(v_profile.gym_id);

  select count(*)::integer into v_active_count
  from public.members
  where gym_id = v_profile.gym_id
    and lifecycle_status = 'active';

  return jsonb_build_object(
    'profile', to_jsonb(v_profile),
    'gym', to_jsonb(v_gym),
    'active_member_count', v_active_count,
    'subscription', case when v_sub is null then null else jsonb_build_object(
      'id', v_sub.id,
      'gym_id', v_sub.gym_id,
      'plan_id', v_sub.plan_id,
      'plan_code', v_sub.plan_code,
      'plan_name', v_sub.plan_name,
      'limits_json', v_sub.limits_json,
      'status', v_effective_status,
      'raw_status', v_sub.status,
      'starts_at', v_sub.starts_at,
      'ends_at', v_sub.ends_at,
      'grace_ends_at', v_sub.grace_ends_at,
      'can_write', private.gym_can_write(v_profile.gym_id)
    ) end
  );
end;
$$;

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
  v_email text;
  v_existing public.user_profiles%rowtype;
  v_gym_id uuid;
  v_trial_plan_id uuid;
  v_today date;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select email into v_email from auth.users where id = v_uid;

  select * into v_existing from public.user_profiles where id = v_uid;
  if found and v_existing.gym_id is not null then
    return public.get_my_gym_context();
  end if;

  insert into public.gyms (
    name, phone, email, city, member_id_prefix,
    default_fee, default_duration_days, default_admission_fee
  )
  values (
    trim(p_gym_name),
    trim(p_phone),
    v_email,
    nullif(trim(coalesce(p_city, '')), ''),
    upper(regexp_replace(coalesce(nullif(trim(p_member_id_prefix), ''), 'M'), '[^A-Za-z0-9]', '', 'g')),
    greatest(0, coalesce(p_default_fee, 1000)),
    greatest(1, least(730, coalesce(p_default_duration_days, 30))),
    greatest(0, coalesce(p_default_admission_fee, 0))
  )
  returning id into v_gym_id;

  insert into public.user_profiles (id, role, gym_id, full_name, phone, email)
  values (v_uid, 'gym_owner', v_gym_id, trim(p_owner_name), trim(p_phone), v_email)
  on conflict (id) do update
  set gym_id = excluded.gym_id,
      full_name = excluded.full_name,
      phone = excluded.phone,
      updated_at = now();

  -- Seed default membership plans
  insert into public.membership_plans (gym_id, name, duration_days, fee_amount, is_default)
  values
    (v_gym_id, 'Monthly (30 Days)', greatest(1, coalesce(p_default_duration_days, 30)), greatest(0, coalesce(p_default_fee, 1000)), true),
    (v_gym_id, 'Quarterly (90 Days)', 90, round(greatest(0, coalesce(p_default_fee, 1000)) * 2.7, 0), false),
    (v_gym_id, 'Half-Yearly (180 Days)', 180, round(greatest(0, coalesce(p_default_fee, 1000)) * 5.0, 0), false),
    (v_gym_id, 'Annual (365 Days)', 365, round(greatest(0, coalesce(p_default_fee, 1000)) * 9.5, 0), false);

  -- Start 30-day free trial
  select id into v_trial_plan_id from public.subscription_plans where code = 'free_trial' limit 1;
  if v_trial_plan_id is null then
    raise exception 'Subscription plans are not seeded';
  end if;

  v_today := (now() at time zone 'Asia/Kolkata')::date;
  insert into public.gym_subscriptions (gym_id, plan_id, status, starts_at, ends_at, grace_ends_at, notes)
  values (v_gym_id, v_trial_plan_id, 'trial', v_today, v_today + 29, v_today + 36, 'Auto-provisioned 30-day free trial');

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

-- ============================================================================
-- 3. Member Registration, Bulk CSV Import, Lifecycle & Anonymization
-- ============================================================================

create or replace function private.assert_member_limit_not_exceeded(p_gym_id uuid, p_adding integer default 1)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_limit_text text;
  v_max_members integer;
  v_current integer;
begin
  select sp.limits_json->>'max_active_members'
  into v_limit_text
  from public.gym_subscriptions gs
  join public.subscription_plans sp on sp.id = gs.plan_id
  where gs.gym_id = p_gym_id
  order by gs.created_at desc
  limit 1;

  if v_limit_text is null or v_limit_text = '' or v_limit_text = 'null' then
    return;
  end if;

  v_max_members := v_limit_text::integer;
  select count(*)::integer into v_current
  from public.members
  where gym_id = p_gym_id and lifecycle_status = 'active';

  if v_current + p_adding > v_max_members then
    raise exception 'Active member limit (%) reached for your current plan. Contact support to upgrade.', v_max_members;
  end if;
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

  perform private.assert_member_limit_not_exceeded(v_gym_id, 1);

  select member_id_prefix, next_member_seq
  into v_prefix, v_seq
  from public.gyms
  where id = v_gym_id
  for update;

  v_code := v_prefix || '-' || lpad(v_seq::text, 4, '0');
  update public.gyms set next_member_seq = v_seq + 1, updated_at = now() where id = v_gym_id;

  insert into public.members (
    gym_id, member_code, full_name, phone, joining_date,
    default_fee, default_duration_days, gender, date_of_birth,
    notes, whatsapp_opt_in, sms_opt_in, lifecycle_status
  )
  values (
    v_gym_id, v_code, trim(p_full_name), trim(p_phone), p_joining_date,
    greatest(0, p_monthly_fee), greatest(1, p_duration_days), p_gender, p_date_of_birth,
    nullif(trim(coalesce(p_notes, '')), ''), coalesce(p_whatsapp_opt_in, true), coalesce(p_sms_opt_in, true), 'active'
  )
  returning id into v_member_id;

  insert into public.member_status_events (gym_id, member_id, from_status, to_status, event_date, reason, created_by)
  values (v_gym_id, v_member_id, null, 'active', p_joining_date, 'Initial registration', v_uid);

  v_expiry := p_joining_date + (greatest(1, p_duration_days) - 1);

  insert into public.membership_cycles (
    gym_id, member_id, plan_id, cycle_number,
    start_date, original_expiry_date, expiry_date, duration_days,
    base_fee, discount_amount, admission_fee, promised_payment_date, anchor_type
  )
  values (
    v_gym_id, v_member_id, p_plan_id, 1,
    p_joining_date, v_expiry, v_expiry, greatest(1, p_duration_days),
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

create or replace function public.update_member_lifecycle(
  p_member_id uuid,
  p_target_status text,
  p_event_date date,
  p_reason text default null,
  p_notes text default null,
  p_rejoin_fee numeric default null,
  p_rejoin_duration_days integer default 30,
  p_rejoin_amount_paid numeric default 0,
  p_rejoin_method text default 'cash',
  p_rejoin_promised_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_gym_id uuid;
  v_member public.members%rowtype;
  v_next_cycle integer;
  v_expiry date;
  v_payment_id uuid := null;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  v_gym_id := private.current_user_gym_id();
  if not private.gym_can_write(v_gym_id) then
    raise exception 'Subscription expired (read-only mode).';
  end if;

  select * into v_member from public.members where id = p_member_id and gym_id = v_gym_id for update;
  if not found then raise exception 'Member not found'; end if;

  if p_target_status not in ('active', 'inactive', 'left') then
    raise exception 'Invalid lifecycle status';
  end if;

  if p_target_status = 'active' and v_member.lifecycle_status <> 'active' then
    perform private.assert_member_limit_not_exceeded(v_gym_id, 1);
  end if;

  update public.members
  set lifecycle_status = p_target_status,
      inactive_date = case when p_target_status = 'inactive' then p_event_date else inactive_date end,
      inactive_reason = case when p_target_status = 'inactive' then p_reason else inactive_reason end,
      left_date = case when p_target_status = 'left' then p_event_date else left_date end,
      left_reason = case when p_target_status = 'left' then p_reason else left_reason end,
      updated_at = now()
  where id = p_member_id;

  insert into public.member_status_events (gym_id, member_id, from_status, to_status, event_date, reason, notes, created_by)
  values (v_gym_id, p_member_id, v_member.lifecycle_status, p_target_status, p_event_date, p_reason, p_notes, v_uid);

  if p_target_status = 'active' and p_rejoin_fee is not null then
    select coalesce(max(cycle_number), 0) + 1 into v_next_cycle
    from public.membership_cycles where member_id = p_member_id;

    v_expiry := p_event_date + (greatest(1, coalesce(p_rejoin_duration_days, 30)) - 1);

    insert into public.membership_cycles (
      gym_id, member_id, cycle_number, start_date, original_expiry_date, expiry_date,
      duration_days, base_fee, promised_payment_date, anchor_type
    )
    values (
      v_gym_id, p_member_id, v_next_cycle, p_event_date, v_expiry, v_expiry,
      greatest(1, coalesce(p_rejoin_duration_days, 30)), greatest(0, p_rejoin_fee),
      p_rejoin_promised_date, 'rejoin'
    );

    if coalesce(p_rejoin_amount_paid, 0) > 0 then
      insert into public.payments (
        gym_id, member_id, amount, payment_date, method, status, notes, idempotency_key, created_by
      )
      values (
        v_gym_id, p_member_id, round(p_rejoin_amount_paid, 2), p_event_date,
        coalesce(p_rejoin_method, 'cash'), 'active', 'Rejoin payment', gen_random_uuid()::text, v_uid
      )
      returning id into v_payment_id;

      insert into public.payment_audit_logs (gym_id, payment_id, action, after_json, reason, actor_id)
      values (
        v_gym_id, v_payment_id, 'created',
        jsonb_build_object('amount', round(p_rejoin_amount_paid, 2), 'payment_date', p_event_date, 'method', coalesce(p_rejoin_method, 'cash')),
        'Rejoin payment', v_uid
      );
    end if;

    perform private.replay_member_ledger(p_member_id);
  end if;

  return jsonb_build_object('ok', true, 'lifecycle_status', p_target_status);
end;
$$;

create or replace function public.anonymize_member(
  p_member_id uuid,
  p_reason text default 'Member requested data erasure'
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_gym_id uuid;
  v_member public.members%rowtype;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  v_gym_id := private.current_user_gym_id();
  if not private.gym_can_write(v_gym_id) then
    raise exception 'Subscription expired (read-only mode).';
  end if;

  select * into v_member from public.members where id = p_member_id and gym_id = v_gym_id for update;
  if not found then raise exception 'Member not found'; end if;

  update public.members
  set full_name = 'Deleted Member ' || member_code,
      phone = 'REDACTED-' || substr(id::text, 1, 8),
      photo_url = null,
      gender = null,
      date_of_birth = null,
      notes = null,
      whatsapp_opt_in = false,
      sms_opt_in = false,
      lifecycle_status = 'left',
      left_date = coalesce(left_date, (now() at time zone 'Asia/Kolkata')::date),
      left_reason = coalesce(left_reason, 'Anonymized'),
      is_anonymized = true,
      anonymized_at = now(),
      updated_at = now()
  where id = p_member_id;

  insert into public.member_status_events (gym_id, member_id, from_status, to_status, event_date, reason, created_by)
  values (v_gym_id, p_member_id, v_member.lifecycle_status, 'left', (now() at time zone 'Asia/Kolkata')::date, coalesce(p_reason, 'Anonymized'), v_uid);

  return jsonb_build_object('ok', true, 'member_id', p_member_id);
end;
$$;

-- ============================================================================
-- 4. Payment Recording, FIFO Allocation, Edit, Void & Cycle Extension RPCs
-- ============================================================================

create or replace function public.record_payment(
  p_member_id uuid,
  p_amount numeric,
  p_payment_date date,
  p_method text,
  p_idempotency_key text,
  p_create_renewal_cycle boolean default false,
  p_renewal_anchor text default 'continuous',
  p_renewal_fee numeric default null,
  p_renewal_discount numeric default 0,
  p_renewal_duration_days integer default 30,
  p_promised_payment_date date default null,
  p_notes text default null,
  p_plan_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_gym_id uuid;
  v_member public.members%rowtype;
  v_existing_payment public.payments%rowtype;
  v_payment_id uuid;
  v_latest_cycle public.membership_cycles%rowtype;
  v_has_latest boolean := false;
  v_new_cycle_num integer := 1;
  v_start_date date;
  v_expiry_date date;
  v_anchor_type text;
  v_fee numeric(10, 2);
  v_new_credit numeric(10, 2);
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  v_gym_id := private.current_user_gym_id();
  if v_gym_id is null then raise exception 'No gym associated with account'; end if;
  if not private.gym_can_write(v_gym_id) then
    raise exception 'Subscription expired (read-only mode). Renew your plan to record payments.';
  end if;

  if coalesce(p_amount, 0) <= 0 then
    raise exception 'Payment amount must be greater than 0';
  end if;

  -- Idempotency check
  select * into v_existing_payment
  from public.payments
  where gym_id = v_gym_id and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object(
      'payment_id', v_existing_payment.id,
      'idempotent_replay', true
    );
  end if;

  select * into v_member from public.members where id = p_member_id and gym_id = v_gym_id for update;
  if not found then raise exception 'Member not found'; end if;

  if p_create_renewal_cycle then
    select * into v_latest_cycle
    from public.membership_cycles
    where member_id = p_member_id
    order by cycle_number desc
    limit 1;
    v_has_latest := found;

    v_new_cycle_num := case when v_has_latest then v_latest_cycle.cycle_number + 1 else 1 end;
    if coalesce(p_renewal_anchor, 'continuous') = 'continuous' and v_has_latest then
      v_start_date := v_latest_cycle.expiry_date + 1;
      v_anchor_type := case when v_latest_cycle.expiry_date >= p_payment_date then 'early_renewal' else 'continuous' end;
    else
      v_start_date := p_payment_date;
      v_anchor_type := case when v_has_latest then 'fresh' else 'initial' end;
    end if;

    v_expiry_date := v_start_date + (greatest(1, coalesce(p_renewal_duration_days, v_member.default_duration_days, 30)) - 1);
    v_fee := greatest(0, coalesce(p_renewal_fee, v_member.default_fee));

    insert into public.membership_cycles (
      gym_id, member_id, plan_id, cycle_number,
      start_date, original_expiry_date, expiry_date, duration_days,
      base_fee, discount_amount, admission_fee, promised_payment_date, anchor_type
    )
    values (
      v_gym_id, p_member_id, p_plan_id, v_new_cycle_num,
      v_start_date, v_expiry_date, v_expiry_date,
      greatest(1, coalesce(p_renewal_duration_days, v_member.default_duration_days, 30)),
      v_fee, greatest(0, coalesce(p_renewal_discount, 0)), 0,
      p_promised_payment_date, v_anchor_type
    );
  elsif p_promised_payment_date is not null then
    -- Update promised payment date on the latest open cycle if provided
    update public.membership_cycles
    set promised_payment_date = p_promised_payment_date
    where id = (
      select id from public.membership_cycles
      where member_id = p_member_id and balance_due > 0
      order by cycle_number asc
      limit 1
    );
  end if;

  insert into public.payments (
    gym_id, member_id, amount, payment_date, method, status, notes, idempotency_key, created_by
  )
  values (
    v_gym_id, p_member_id, round(p_amount, 2), p_payment_date, p_method, 'active',
    nullif(trim(coalesce(p_notes, '')), ''), p_idempotency_key, v_uid
  )
  returning id into v_payment_id;

  insert into public.payment_audit_logs (gym_id, payment_id, action, after_json, reason, actor_id)
  values (
    v_gym_id, v_payment_id, 'created',
    jsonb_build_object('amount', round(p_amount, 2), 'payment_date', p_payment_date, 'method', p_method, 'notes', p_notes),
    'Recorded by owner', v_uid
  );

  v_new_credit := private.replay_member_ledger(p_member_id);

  return jsonb_build_object(
    'payment_id', v_payment_id,
    'credit_balance', v_new_credit,
    'idempotent_replay', false
  );
end;
$$;

create or replace function public.edit_payment(
  p_payment_id uuid,
  p_amount numeric,
  p_payment_date date,
  p_method text,
  p_notes text,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_gym_id uuid;
  v_payment public.payments%rowtype;
  v_before jsonb;
  v_after jsonb;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  v_gym_id := private.current_user_gym_id();
  if not private.gym_can_write(v_gym_id) then
    raise exception 'Subscription expired (read-only mode).';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Edit reason is required for audit trail';
  end if;

  select * into v_payment from public.payments where id = p_payment_id and gym_id = v_gym_id for update;
  if not found then raise exception 'Payment not found'; end if;
  if v_payment.status = 'voided' then raise exception 'Cannot edit a voided payment'; end if;

  v_before := jsonb_build_object(
    'amount', v_payment.amount,
    'payment_date', v_payment.payment_date,
    'method', v_payment.method,
    'notes', v_payment.notes
  );

  update public.payments
  set amount = round(p_amount, 2),
      payment_date = p_payment_date,
      method = p_method,
      notes = nullif(trim(coalesce(p_notes, '')), ''),
      updated_at = now()
  where id = p_payment_id;

  v_after := jsonb_build_object(
    'amount', round(p_amount, 2),
    'payment_date', p_payment_date,
    'method', p_method,
    'notes', nullif(trim(coalesce(p_notes, '')), '')
  );

  insert into public.payment_audit_logs (gym_id, payment_id, action, before_json, after_json, reason, actor_id)
  values (v_gym_id, p_payment_id, 'edited', v_before, v_after, trim(p_reason), v_uid);

  perform private.replay_member_ledger(v_payment.member_id);

  return jsonb_build_object('ok', true, 'payment_id', p_payment_id);
end;
$$;

create or replace function public.void_payment(
  p_payment_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_gym_id uuid;
  v_payment public.payments%rowtype;
  v_before jsonb;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  v_gym_id := private.current_user_gym_id();
  if not private.gym_can_write(v_gym_id) then
    raise exception 'Subscription expired (read-only mode).';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Void reason is required';
  end if;

  select * into v_payment from public.payments where id = p_payment_id and gym_id = v_gym_id for update;
  if not found then raise exception 'Payment not found'; end if;
  if v_payment.status = 'voided' then return jsonb_build_object('ok', true, 'already_voided', true); end if;

  v_before := jsonb_build_object(
    'amount', v_payment.amount,
    'payment_date', v_payment.payment_date,
    'method', v_payment.method,
    'status', v_payment.status
  );

  update public.payments
  set status = 'voided',
      void_reason = trim(p_reason),
      voided_at = now(),
      updated_at = now()
  where id = p_payment_id;

  insert into public.payment_audit_logs (gym_id, payment_id, action, before_json, after_json, reason, actor_id)
  values (
    v_gym_id, p_payment_id, 'voided', v_before,
    jsonb_build_object('status', 'voided', 'void_reason', trim(p_reason)),
    trim(p_reason), v_uid
  );

  perform private.replay_member_ledger(v_payment.member_id);

  return jsonb_build_object('ok', true, 'payment_id', p_payment_id);
end;
$$;

create or replace function public.extend_cycle(
  p_cycle_id uuid,
  p_days_added integer,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_gym_id uuid;
  v_cycle public.membership_cycles%rowtype;
  v_new_expiry date;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  v_gym_id := private.current_user_gym_id();
  if not private.gym_can_write(v_gym_id) then
    raise exception 'Subscription expired (read-only mode).';
  end if;
  if p_days_added < 1 or p_days_added > 365 then
    raise exception 'Days added must be between 1 and 365';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Extension reason is required';
  end if;

  select * into v_cycle from public.membership_cycles where id = p_cycle_id and gym_id = v_gym_id for update;
  if not found then raise exception 'Membership cycle not found'; end if;

  v_new_expiry := v_cycle.expiry_date + p_days_added;

  insert into public.cycle_adjustments (gym_id, cycle_id, days_added, old_expiry_date, new_expiry_date, reason, created_by)
  values (v_gym_id, p_cycle_id, p_days_added, v_cycle.expiry_date, v_new_expiry, trim(p_reason), v_uid);

  update public.membership_cycles
  set expiry_date = v_new_expiry
  where id = p_cycle_id;

  return jsonb_build_object('ok', true, 'old_expiry_date', v_cycle.expiry_date, 'new_expiry_date', v_new_expiry);
end;
$$;

-- ============================================================================
-- 5. Super Admin RPCs (Strictly Guarded by private.is_super_admin())
-- ============================================================================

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
  v_total_members integer;
  v_saas_mrr numeric(12, 2);
  v_month_start date := date_trunc('month', (now() at time zone 'Asia/Kolkata')::date)::date;
begin
  if not private.is_super_admin() then raise exception 'Forbidden: Super Admin only'; end if;

  select count(*)::integer into v_total_gyms from public.gyms;
  select count(*)::integer into v_active_gyms from public.gyms where account_status = 'active';
  select count(*)::integer into v_total_members from public.members where lifecycle_status = 'active';
  select coalesce(sum(amount_inr), 0) into v_saas_mrr from public.saas_payments where payment_date >= v_month_start;

  return jsonb_build_object(
    'total_gyms', v_total_gyms,
    'active_gyms', v_active_gyms,
    'total_active_members', v_total_members,
    'current_month_saas_revenue_inr', v_saas_mrr
  );
end;
$$;

create or replace function public.admin_list_gyms()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $$
begin
  if not private.is_super_admin() then raise exception 'Forbidden: Super Admin only'; end if;

  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.created_at desc)
    from (
      select
        g.id,
        g.name,
        g.phone,
        g.city,
        g.account_status,
        g.created_at,
        (select count(*)::integer from public.members m where m.gym_id = g.id and m.lifecycle_status = 'active') as active_members,
        (select count(*)::integer from public.members m where m.gym_id = g.id) as total_members,
        private.effective_gym_subscription_status(g.id) as effective_subscription_status,
        sub.plan_code,
        sub.plan_name,
        sub.ends_at,
        sub.grace_ends_at
      from public.gyms g
      left join lateral (
        select sp.code as plan_code, sp.name as plan_name, gs.ends_at, gs.grace_ends_at
        from public.gym_subscriptions gs
        join public.subscription_plans sp on sp.id = gs.plan_id
        where gs.gym_id = g.id
        order by gs.created_at desc
        limit 1
      ) sub on true
    ) t
  ), '[]'::jsonb);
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

  v_ends := v_today + (greatest(1, p_duration_days) - 1);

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
  if p_account_status not in ('active', 'suspended') then
    raise exception 'Invalid account_status';
  end if;

  update public.gyms set account_status = p_account_status, updated_at = now() where id = p_gym_id;
  return jsonb_build_object('ok', true, 'account_status', p_account_status);
end;
$$;

-- Lock down RPC execution grants strictly to authenticated users
revoke all on function public.get_my_gym_context() from public, anon;
revoke all on function public.onboard_gym_owner(text, text, text, text, numeric, integer, numeric, text) from public, anon;
revoke all on function private.assert_member_limit_not_exceeded(uuid, integer) from public, anon, authenticated;
revoke all on function public.register_member(text, text, date, numeric, integer, numeric, numeric, numeric, text, date, text, date, boolean, boolean, text, uuid, text) from public, anon;
revoke all on function public.import_members_batch(jsonb) from public, anon;
revoke all on function public.update_member_lifecycle(uuid, text, date, text, text, numeric, integer, numeric, text, date) from public, anon;
revoke all on function public.anonymize_member(uuid, text) from public, anon;
revoke all on function public.record_payment(uuid, numeric, date, text, text, boolean, text, numeric, numeric, integer, date, text, uuid) from public, anon;
revoke all on function public.edit_payment(uuid, numeric, date, text, text, text) from public, anon;
revoke all on function public.void_payment(uuid, text) from public, anon;
revoke all on function public.extend_cycle(uuid, integer, text) from public, anon;
revoke all on function public.admin_get_platform_overview() from public, anon;
revoke all on function public.admin_list_gyms() from public, anon;
revoke all on function public.admin_activate_subscription(uuid, text, integer, numeric, text, text, text) from public, anon;
revoke all on function public.admin_toggle_gym_status(uuid, text) from public, anon;

grant execute on function public.get_my_gym_context() to authenticated;
grant execute on function public.onboard_gym_owner(text, text, text, text, numeric, integer, numeric, text) to authenticated;
grant execute on function public.register_member(text, text, date, numeric, integer, numeric, numeric, numeric, text, date, text, date, boolean, boolean, text, uuid, text) to authenticated;
grant execute on function public.import_members_batch(jsonb) to authenticated;
grant execute on function public.update_member_lifecycle(uuid, text, date, text, text, numeric, integer, numeric, text, date) to authenticated;
grant execute on function public.anonymize_member(uuid, text) to authenticated;
grant execute on function public.record_payment(uuid, numeric, date, text, text, boolean, text, numeric, numeric, integer, date, text, uuid) to authenticated;
grant execute on function public.edit_payment(uuid, numeric, date, text, text, text) to authenticated;
grant execute on function public.void_payment(uuid, text) to authenticated;
grant execute on function public.extend_cycle(uuid, integer, text) to authenticated;
grant execute on function public.admin_get_platform_overview() to authenticated;
grant execute on function public.admin_list_gyms() to authenticated;
grant execute on function public.admin_activate_subscription(uuid, text, integer, numeric, text, text, text) to authenticated;
grant execute on function public.admin_toggle_gym_status(uuid, text) to authenticated;
