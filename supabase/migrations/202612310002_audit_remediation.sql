-- GymKhata Audit Remediation Migration (Cloudflare security-audit-skill pass)
-- Fixes verified findings:
-- 1. secondary-ref-cross-tenant-plan-id: validate p_plan_id in register_member/record_payment
--    and validate member_id/template_id ownership in campaigns & message_logs RLS WITH CHECK
-- 2. incomplete-pii-anonymization-lifecycle: scrub derived PII across message_logs,
--    campaign_recipients, member_status_events, membership_cycles, payments & audit log notes
-- 3. unverified-phone-signup-squatting (identity binding): bind user_profiles.phone to the
--    auth email phone identifier when synthetic @phone.gymkhata.app auth is used

-- ============================================================================
-- 1. Secondary Foreign-Key Tenant Ownership Checks (RLS Policies)
-- ============================================================================

drop policy if exists campaigns_insert on public.campaigns;
create policy campaigns_insert on public.campaigns
  for insert to authenticated
  with check (
    gym_id = (select private.current_user_gym_id())
    and (select private.gym_can_write(gym_id))
    and (
      template_id is null
      or exists (
        select 1 from public.message_templates mt
        where mt.id = template_id and mt.gym_id = campaigns.gym_id
      )
    )
  );

drop policy if exists campaigns_update on public.campaigns;
create policy campaigns_update on public.campaigns
  for update to authenticated
  using (
    gym_id = (select private.current_user_gym_id())
    and (select private.gym_can_write(gym_id))
  )
  with check (
    gym_id = (select private.current_user_gym_id())
    and (
      template_id is null
      or exists (
        select 1 from public.message_templates mt
        where mt.id = template_id and mt.gym_id = campaigns.gym_id
      )
    )
  );

drop policy if exists message_logs_insert on public.message_logs;
create policy message_logs_insert on public.message_logs
  for insert to authenticated
  with check (
    gym_id = (select private.current_user_gym_id())
    and (select private.gym_can_write(gym_id))
    and (
      member_id is null
      or exists (
        select 1 from public.members m
        where m.id = member_id and m.gym_id = message_logs.gym_id
      )
    )
    and (
      template_id is null
      or exists (
        select 1 from public.message_templates mt
        where mt.id = template_id and mt.gym_id = message_logs.gym_id
      )
    )
  );

-- ============================================================================
-- 2. Bind Synthetic Auth Phone to user_profiles.phone During Onboarding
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
  v_auth_phone text;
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
  if v_auth_email is not null and lower(v_auth_email) like '%@phone.gymkhata.app' then
    v_clean_email := null;
    v_auth_phone := '+' || regexp_replace(split_part(v_auth_email, '@', 1), '\D', '', 'g');
  else
    v_clean_email := v_auth_email;
    v_auth_phone := trim(p_phone);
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
    coalesce(nullif(upper(regexp_replace(coalesce(trim(p_member_id_prefix), ''), '[^A-Za-z0-9]', '', 'g')), ''), 'M'),
    greatest(0, coalesce(p_default_fee, 1000)),
    greatest(1, least(730, coalesce(p_default_duration_days, 30))),
    greatest(0, coalesce(p_default_admission_fee, 0)),
    'pending_approval'
  )
  returning id into v_gym_id;

  insert into public.user_profiles (id, role, gym_id, full_name, phone, email)
  values (v_uid, 'gym_owner', v_gym_id, trim(p_owner_name), v_auth_phone, v_clean_email)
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

-- ============================================================================
-- 3. Validate p_plan_id Tenant Ownership in register_member & record_payment
-- ============================================================================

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

  if p_plan_id is not null and not exists (
    select 1 from public.membership_plans mp
    where mp.id = p_plan_id and mp.gym_id = v_gym_id
  ) then
    raise exception 'Plan not found for this gym';
  end if;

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

  if p_plan_id is not null and not exists (
    select 1 from public.membership_plans mp
    where mp.id = p_plan_id and mp.gym_id = v_gym_id
  ) then
    raise exception 'Plan not found for this gym';
  end if;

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

    v_expiry_date := v_start_date + (greatest(1, least(730, coalesce(p_renewal_duration_days, v_member.default_duration_days, 30))) - 1);
    v_fee := greatest(0, coalesce(p_renewal_fee, v_member.default_fee));

    insert into public.membership_cycles (
      gym_id, member_id, plan_id, cycle_number,
      start_date, original_expiry_date, expiry_date, duration_days,
      base_fee, discount_amount, admission_fee, promised_payment_date, anchor_type
    )
    values (
      v_gym_id, p_member_id, p_plan_id, v_new_cycle_num,
      v_start_date, v_expiry_date, v_expiry_date,
      greatest(1, least(730, coalesce(p_renewal_duration_days, v_member.default_duration_days, 30))),
      v_fee, greatest(0, coalesce(p_renewal_discount, 0)), 0,
      p_promised_payment_date, v_anchor_type
    );
  elsif p_promised_payment_date is not null then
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

-- ============================================================================
-- 4. Deep PII Redaction on anonymize_member (Retains Numeric Ledger Totals)
-- ============================================================================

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
      inactive_reason = null,
      left_date = coalesce(left_date, (now() at time zone 'Asia/Kolkata')::date),
      left_reason = 'Anonymized',
      is_anonymized = true,
      anonymized_at = now(),
      updated_at = now()
  where id = p_member_id;

  -- Scrub derived PII copies while keeping financial totals & status timeline intact
  update public.message_logs
  set rendered_body = '[Redacted — member anonymized]'
  where gym_id = v_gym_id and member_id = p_member_id;

  update public.campaign_recipients
  set phone = 'REDACTED'
  where gym_id = v_gym_id and member_id = p_member_id;

  update public.member_status_events
  set notes = null,
      reason = case when to_status = 'left' then 'Anonymized' else null end
  where gym_id = v_gym_id and member_id = p_member_id;

  update public.membership_cycles
  set notes = null
  where gym_id = v_gym_id and member_id = p_member_id;

  update public.payments
  set notes = null
  where gym_id = v_gym_id and member_id = p_member_id;

  update public.payment_audit_logs pal
  set before_json = case when pal.before_json is null then null else pal.before_json - 'notes' end,
      after_json = case when pal.after_json is null then null else pal.after_json - 'notes' end
  from public.payments p
  where pal.payment_id = p.id
    and p.gym_id = v_gym_id
    and p.member_id = p_member_id;

  insert into public.member_status_events (gym_id, member_id, from_status, to_status, event_date, reason, created_by)
  values (v_gym_id, p_member_id, v_member.lifecycle_status, 'left', (now() at time zone 'Asia/Kolkata')::date, 'Anonymized', v_uid);

  return jsonb_build_object('ok', true, 'member_id', p_member_id);
end;
$$;

revoke all on function public.onboard_gym_owner(text, text, text, text, numeric, integer, numeric, text) from public, anon;
revoke all on function public.register_member(text, text, date, numeric, integer, numeric, numeric, numeric, text, date, text, date, boolean, boolean, text, uuid, text) from public, anon;
revoke all on function public.record_payment(uuid, numeric, date, text, text, boolean, text, numeric, numeric, integer, date, text, uuid) from public, anon;
revoke all on function public.anonymize_member(uuid, text) from public, anon;

grant execute on function public.onboard_gym_owner(text, text, text, text, numeric, integer, numeric, text) to authenticated;
grant execute on function public.register_member(text, text, date, numeric, integer, numeric, numeric, numeric, text, date, text, date, boolean, boolean, text, uuid, text) to authenticated;
grant execute on function public.record_payment(uuid, numeric, date, text, text, boolean, text, numeric, numeric, integer, date, text, uuid) to authenticated;
grant execute on function public.anonymize_member(uuid, text) to authenticated;
