-- Pre-Launch PDF Audit Fixes (Check 10.5 Admin Audit Logs + Checks 12.3 / 13.6 In-App Account Deletion)

-- ============================================================================
-- 1. Immutable Super Admin Audit Logs (Check 10.5)
-- ============================================================================

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users (id) on delete set null,
  action text not null check (length(action) <= 80),
  target_gym_id uuid,
  target_plan_code text,
  metadata_json jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata_json) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_logs_created_idx on public.admin_audit_logs (created_at desc);
create index if not exists admin_audit_logs_gym_idx on public.admin_audit_logs (target_gym_id, created_at desc);

alter table public.admin_audit_logs enable row level security;
revoke all on public.admin_audit_logs from anon, authenticated;
grant select on public.admin_audit_logs to authenticated;

drop policy if exists admin_audit_logs_select on public.admin_audit_logs;
create policy admin_audit_logs_select on public.admin_audit_logs
  for select to authenticated
  using ((select private.is_super_admin()));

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
  v_days integer := greatest(1, least(365, coalesce(p_trial_days, 30)));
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
    v_ends := v_today + (v_days - 1);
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
      coalesce(nullif(trim(coalesce(p_notes, '')), ''), 'Approved by Super Admin — free trial')
    );
  end if;

  insert into public.admin_audit_logs (actor_id, action, target_gym_id, metadata_json)
  values (
    v_uid,
    'approve_gym',
    p_gym_id,
    jsonb_build_object('trial_days', v_days, 'provisioned_trial', not v_has_sub)
  );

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
declare
  v_uid uuid := (select auth.uid());
  v_prev text;
begin
  if not private.is_super_admin() then raise exception 'Forbidden: Super Admin only'; end if;
  if p_account_status not in ('pending_approval', 'active', 'suspended', 'rejected') then
    raise exception 'Invalid account_status';
  end if;

  select account_status into v_prev from public.gyms where id = p_gym_id for update;
  if not found then raise exception 'Gym not found'; end if;

  update public.gyms set account_status = p_account_status, updated_at = now() where id = p_gym_id;

  insert into public.admin_audit_logs (actor_id, action, target_gym_id, metadata_json)
  values (
    v_uid,
    'toggle_gym_status',
    p_gym_id,
    jsonb_build_object('from', v_prev, 'to', p_account_status)
  );

  return jsonb_build_object('ok', true, 'account_status', p_account_status);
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
  v_days integer := greatest(1, least(730, coalesce(p_duration_days, 30)));
begin
  if not private.is_super_admin() then raise exception 'Forbidden: Super Admin only'; end if;

  select id into v_plan_id from public.subscription_plans where code = p_plan_code limit 1;
  if not found then raise exception 'Unknown plan code: %', p_plan_code; end if;

  v_ends := v_today + (v_days - 1);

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

  insert into public.admin_audit_logs (actor_id, action, target_gym_id, target_plan_code, metadata_json)
  values (
    v_uid,
    'activate_subscription',
    p_gym_id,
    p_plan_code,
    jsonb_build_object(
      'duration_days', v_days,
      'amount_paid_inr', round(greatest(0, coalesce(p_amount_paid_inr, 0)), 2),
      'method', coalesce(p_payment_method, 'upi'),
      'ends_at', v_ends
    )
  );

  return jsonb_build_object('ok', true, 'subscription_id', v_sub_id, 'ends_at', v_ends);
end;
$$;

create or replace function public.admin_upsert_plan(
  p_code text,
  p_name text,
  p_monthly_price_inr numeric,
  p_max_active_members integer default null,
  p_wa_credits_monthly integer default 0,
  p_sms_credits_monthly integer default 0,
  p_csv_export boolean default true,
  p_advanced_reports boolean default false,
  p_campaigns boolean default false,
  p_is_active boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_plan public.subscription_plans%rowtype;
begin
  if not private.is_super_admin() then raise exception 'Forbidden: Super Admin only'; end if;

  insert into public.subscription_plans (code, name, monthly_price_inr, limits_json, is_active)
  values (
    p_code,
    trim(p_name),
    greatest(0, p_monthly_price_inr),
    jsonb_build_object(
      'max_active_members', p_max_active_members,
      'wa_credits_monthly', greatest(0, p_wa_credits_monthly),
      'sms_credits_monthly', greatest(0, p_sms_credits_monthly),
      'csv_export', p_csv_export,
      'advanced_reports', p_advanced_reports,
      'campaigns', p_campaigns
    ),
    p_is_active
  )
  on conflict (code) do update
  set name = excluded.name,
      monthly_price_inr = excluded.monthly_price_inr,
      limits_json = excluded.limits_json,
      is_active = excluded.is_active,
      updated_at = now()
  returning * into v_plan;

  insert into public.admin_audit_logs (actor_id, action, target_plan_code, metadata_json)
  values (
    v_uid,
    'upsert_plan',
    p_code,
    jsonb_build_object(
      'monthly_price_inr', v_plan.monthly_price_inr,
      'is_active', v_plan.is_active,
      'max_active_members', p_max_active_members
    )
  );

  return to_jsonb(v_plan);
end;
$$;

-- ============================================================================
-- 2. In-App Gym Owner Account & Data Deletion (App Store / Play Store + DPDP)
-- ============================================================================

create or replace function public.delete_my_owner_account(
  p_confirm_text text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, auth, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile public.user_profiles%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if upper(trim(coalesce(p_confirm_text, ''))) <> 'DELETE' then
    raise exception 'Confirmation text must be DELETE';
  end if;

  select * into v_profile from public.user_profiles where id = v_uid;
  if found and v_profile.role = 'super_admin' then
    raise exception 'Super Admin accounts cannot be deleted from the owner app';
  end if;

  if found and v_profile.gym_id is not null then
    -- Cascades members, cycles, payments, allocations, audit logs, plans, templates, campaigns & logs
    delete from public.gyms where id = v_profile.gym_id;
  end if;

  delete from auth.users where id = v_uid;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.admin_approve_gym(uuid, integer, text) from public, anon;
revoke all on function public.admin_toggle_gym_status(uuid, text) from public, anon;
revoke all on function public.admin_activate_subscription(uuid, text, integer, numeric, text, text, text) from public, anon;
revoke all on function public.admin_upsert_plan(text, text, numeric, integer, integer, integer, boolean, boolean, boolean, boolean) from public, anon;
revoke all on function public.delete_my_owner_account(text) from public, anon;

grant execute on function public.admin_approve_gym(uuid, integer, text) to authenticated;
grant execute on function public.admin_toggle_gym_status(uuid, text) to authenticated;
grant execute on function public.admin_activate_subscription(uuid, text, integer, numeric, text, text, text) to authenticated;
grant execute on function public.admin_upsert_plan(text, text, numeric, integer, integer, integer, boolean, boolean, boolean, boolean) to authenticated;
grant execute on function public.delete_my_owner_account(text) to authenticated;
