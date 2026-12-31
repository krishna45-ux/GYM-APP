-- Seed Default SaaS Subscription Plans

insert into public.subscription_plans (code, name, monthly_price_inr, limits_json, is_active)
values
  (
    'free_trial',
    'Free Trial (30 Days)',
    0,
    '{
      "max_active_members": 100,
      "wa_credits_monthly": 0,
      "sms_credits_monthly": 0,
      "csv_export": true,
      "advanced_reports": true,
      "campaigns": false
    }'::jsonb,
    true
  ),
  (
    'basic',
    'Basic',
    299,
    '{
      "max_active_members": 100,
      "wa_credits_monthly": 0,
      "sms_credits_monthly": 0,
      "csv_export": true,
      "advanced_reports": false,
      "campaigns": false
    }'::jsonb,
    true
  ),
  (
    'standard',
    'Standard',
    599,
    '{
      "max_active_members": 500,
      "wa_credits_monthly": 300,
      "sms_credits_monthly": 100,
      "csv_export": true,
      "advanced_reports": true,
      "campaigns": true
    }'::jsonb,
    true
  ),
  (
    'premium',
    'Premium',
    999,
    '{
      "max_active_members": null,
      "wa_credits_monthly": 1500,
      "sms_credits_monthly": 500,
      "csv_export": true,
      "advanced_reports": true,
      "campaigns": true
    }'::jsonb,
    true
  )
on conflict (code) do update
set name = excluded.name,
    monthly_price_inr = excluded.monthly_price_inr,
    limits_json = excluded.limits_json,
    is_active = excluded.is_active,
    updated_at = now();
