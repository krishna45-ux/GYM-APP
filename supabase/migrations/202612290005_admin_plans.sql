-- Additional Super Admin Plan Management RPC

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

  return to_jsonb(v_plan);
end;
$$;

revoke all on function public.admin_upsert_plan(text, text, numeric, integer, integer, integer, boolean, boolean, boolean, boolean) from public, anon;
grant execute on function public.admin_upsert_plan(text, text, numeric, integer, integer, integer, boolean, boolean, boolean, boolean) to authenticated;
