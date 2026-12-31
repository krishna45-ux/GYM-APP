-- Enrich Super Admin gym visibility with owner contact, profile defaults,
-- aggregate member/usage metrics (no member PII), plan limits, and subscription history.

create or replace function public.admin_list_gyms()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_cutoff_date date := (now() at time zone 'Asia/Kolkata')::date - 29;
begin
  if not private.is_super_admin() then raise exception 'Forbidden: Super Admin only'; end if;

  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.created_at desc)
    from (
      select
        g.id,
        g.name,
        g.phone,
        g.email,
        g.address,
        g.city,
        g.state,
        g.timezone,
        g.currency,
        g.member_id_prefix,
        g.default_fee,
        g.default_duration_days,
        g.default_admission_fee,
        g.account_status,
        g.created_at,
        owner.owner_name,
        owner.owner_phone,
        owner.owner_email,
        (select count(*)::integer from public.members m where m.gym_id = g.id and m.lifecycle_status = 'active') as active_members,
        (select count(*)::integer from public.members m where m.gym_id = g.id and m.lifecycle_status = 'inactive') as inactive_members,
        (select count(*)::integer from public.members m where m.gym_id = g.id and m.lifecycle_status = 'left') as left_members,
        (select count(*)::integer from public.members m where m.gym_id = g.id) as total_members,
        (select count(*)::integer from public.members m where m.gym_id = g.id and m.joining_date >= v_cutoff_date) as new_members_30d,
        (select count(*)::integer from public.payments p where p.gym_id = g.id and p.status = 'active' and p.payment_date >= v_cutoff_date) as payments_count_30d,
        greatest(
          (select max(m.created_at) from public.members m where m.gym_id = g.id),
          (select max(p.created_at) from public.payments p where p.gym_id = g.id)
        ) as last_activity_at,
        private.effective_gym_subscription_status(g.id) as effective_subscription_status,
        sub.plan_code,
        sub.plan_name,
        case
          when jsonb_typeof(sub.limits_json->'max_active_members') = 'number'
            then (sub.limits_json->>'max_active_members')::integer
          else null
        end as max_active_members,
        sub.starts_at,
        sub.ends_at,
        sub.grace_ends_at,
        (select coalesce(sum(spay.amount_inr), 0) from public.saas_payments spay where spay.gym_id = g.id) as saas_total_paid_inr,
        (select count(*)::integer from public.saas_payments spay where spay.gym_id = g.id) as saas_payment_count,
        (select max(spay.payment_date) from public.saas_payments spay where spay.gym_id = g.id) as last_saas_payment_date
      from public.gyms g
      left join lateral (
        select up.full_name as owner_name, up.phone as owner_phone, up.email as owner_email
        from public.user_profiles up
        where up.gym_id = g.id
          and up.role = 'gym_owner'
        order by up.created_at asc
        limit 1
      ) owner on true
      left join lateral (
        select
          sp.code as plan_code,
          sp.name as plan_name,
          sp.limits_json,
          gs.starts_at,
          gs.ends_at,
          gs.grace_ends_at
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

create or replace function public.admin_get_gym_detail(p_gym_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_gym public.gyms%rowtype;
  v_owner record;
  v_sub record;
  v_cutoff_date date := (now() at time zone 'Asia/Kolkata')::date - 29;
  v_active integer;
  v_inactive integer;
  v_left integer;
  v_total integer;
  v_new_30d integer;
  v_payments_30d integer;
  v_last_member_at timestamptz;
  v_last_payment_at timestamptz;
  v_saas_total numeric(12, 2);
  v_saas_count integer;
  v_last_saas_date date;
  v_sub_history jsonb;
begin
  if not private.is_super_admin() then raise exception 'Forbidden: Super Admin only'; end if;

  select * into v_gym from public.gyms where id = p_gym_id;
  if not found then raise exception 'Gym not found'; end if;

  select up.full_name, up.phone, up.email, up.created_at
  into v_owner
  from public.user_profiles up
  where up.gym_id = p_gym_id
    and up.role = 'gym_owner'
  order by up.created_at asc
  limit 1;

  select
    sp.code as plan_code,
    sp.name as plan_name,
    sp.monthly_price_inr,
    sp.limits_json,
    gs.starts_at,
    gs.ends_at,
    gs.grace_ends_at,
    gs.notes,
    gs.status as raw_status
  into v_sub
  from public.gym_subscriptions gs
  join public.subscription_plans sp on sp.id = gs.plan_id
  where gs.gym_id = p_gym_id
  order by gs.created_at desc
  limit 1;

  select
    count(*) filter (where lifecycle_status = 'active')::integer,
    count(*) filter (where lifecycle_status = 'inactive')::integer,
    count(*) filter (where lifecycle_status = 'left')::integer,
    count(*)::integer,
    count(*) filter (where joining_date >= v_cutoff_date)::integer,
    max(created_at)
  into v_active, v_inactive, v_left, v_total, v_new_30d, v_last_member_at
  from public.members
  where gym_id = p_gym_id;

  select
    count(*) filter (where status = 'active' and payment_date >= v_cutoff_date)::integer,
    max(created_at)
  into v_payments_30d, v_last_payment_at
  from public.payments
  where gym_id = p_gym_id;

  select
    coalesce(sum(amount_inr), 0),
    count(*)::integer,
    max(payment_date)
  into v_saas_total, v_saas_count, v_last_saas_date
  from public.saas_payments
  where gym_id = p_gym_id;

  select coalesce(jsonb_agg(row_to_json(h) order by h.created_at desc), '[]'::jsonb)
  into v_sub_history
  from (
    select
      gs.id,
      sp.code as plan_code,
      sp.name as plan_name,
      gs.status,
      gs.starts_at,
      gs.ends_at,
      gs.grace_ends_at,
      gs.notes,
      gs.created_at
    from public.gym_subscriptions gs
    join public.subscription_plans sp on sp.id = gs.plan_id
    where gs.gym_id = p_gym_id
    order by gs.created_at desc
    limit 10
  ) h;

  return jsonb_build_object(
    'id', v_gym.id,
    'name', v_gym.name,
    'phone', v_gym.phone,
    'email', v_gym.email,
    'address', v_gym.address,
    'city', v_gym.city,
    'state', v_gym.state,
    'timezone', v_gym.timezone,
    'currency', v_gym.currency,
    'member_id_prefix', v_gym.member_id_prefix,
    'default_fee', v_gym.default_fee,
    'default_duration_days', v_gym.default_duration_days,
    'default_admission_fee', v_gym.default_admission_fee,
    'account_status', v_gym.account_status,
    'created_at', v_gym.created_at,
    'owner_name', v_owner.full_name,
    'owner_phone', v_owner.phone,
    'owner_email', v_owner.email,
    'active_members', coalesce(v_active, 0),
    'inactive_members', coalesce(v_inactive, 0),
    'left_members', coalesce(v_left, 0),
    'total_members', coalesce(v_total, 0),
    'new_members_30d', coalesce(v_new_30d, 0),
    'payments_count_30d', coalesce(v_payments_30d, 0),
    'last_member_added_at', v_last_member_at,
    'last_payment_at', v_last_payment_at,
    'last_activity_at', greatest(v_last_member_at, v_last_payment_at),
    'effective_subscription_status', private.effective_gym_subscription_status(p_gym_id),
    'plan_code', v_sub.plan_code,
    'plan_name', v_sub.plan_name,
    'plan_monthly_price_inr', v_sub.monthly_price_inr,
    'limits_json', v_sub.limits_json,
    'max_active_members', case
      when jsonb_typeof(v_sub.limits_json->'max_active_members') = 'number'
        then (v_sub.limits_json->>'max_active_members')::integer
      else null
    end,
    'starts_at', v_sub.starts_at,
    'ends_at', v_sub.ends_at,
    'grace_ends_at', v_sub.grace_ends_at,
    'subscription_notes', v_sub.notes,
    'saas_total_paid_inr', v_saas_total,
    'saas_payment_count', v_saas_count,
    'last_saas_payment_date', v_last_saas_date,
    'subscription_history', v_sub_history
  );
end;
$$;

revoke all on function public.admin_list_gyms() from public, anon;
grant execute on function public.admin_list_gyms() to authenticated;

revoke all on function public.admin_get_gym_detail(uuid) from public, anon;
grant execute on function public.admin_get_gym_detail(uuid) to authenticated;
