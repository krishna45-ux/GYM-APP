-- Consolidate Admin Console to a single active paid subscription plan.
-- Keeps 'free_trial' intact for internal gym approval trials and preserves
-- 'standard'/'premium' rows (marked inactive) so historical foreign keys stay valid.

update public.subscription_plans
set is_active = false,
    updated_at = now()
where code in ('standard', 'premium');

update public.subscription_plans
set is_active = true,
    updated_at = now()
where code = 'basic';
