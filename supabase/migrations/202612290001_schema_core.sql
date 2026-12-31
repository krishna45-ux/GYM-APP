-- GymKhata Phase 1-4 Core Schema
-- Enforces strict multi-tenant isolation, DATE invariants (Asia/Kolkata), and immutable ledger logs.

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

create schema if not exists private;
revoke all on schema private from public;

-- ============================================================================
-- 1. SaaS Platform & Gym Configuration
-- ============================================================================

create table if not exists public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code in ('free_trial', 'basic', 'standard', 'premium')),
  name text not null check (length(name) <= 100),
  monthly_price_inr numeric(10, 2) not null default 0 check (monthly_price_inr >= 0),
  limits_json jsonb not null default '{}'::jsonb check (jsonb_typeof(limits_json) = 'object'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.gyms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) >= 2 and length(name) <= 120),
  logo_url text,
  phone text check (phone is null or length(phone) <= 25),
  email text check (email is null or length(email) <= 160),
  address text check (address is null or length(address) <= 300),
  city text check (city is null or length(city) <= 80),
  state text check (state is null or length(state) <= 80),
  timezone text not null default 'Asia/Kolkata',
  currency text not null default 'INR' check (length(currency) <= 10),
  member_id_prefix text not null default 'M' check (member_id_prefix ~ '^[A-Za-z0-9]{1,6}$'),
  next_member_seq integer not null default 1 check (next_member_seq >= 1),
  default_fee numeric(10, 2) not null default 1000 check (default_fee >= 0),
  default_duration_days integer not null default 30 check (default_duration_days between 1 and 730),
  default_admission_fee numeric(10, 2) not null default 0 check (default_admission_fee >= 0),
  reminder_settings_json jsonb not null default '{
    "daily_summary_enabled": true,
    "daily_summary_hour": 9,
    "daily_summary_minute": 0,
    "expiring_soon_days": 5
  }'::jsonb check (jsonb_typeof(reminder_settings_json) = 'object'),
  account_status text not null default 'active' check (account_status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'gym_owner' check (role in ('gym_owner', 'super_admin')),
  gym_id uuid references public.gyms (id) on delete set null,
  full_name text not null check (length(trim(full_name)) >= 2 and length(full_name) <= 120),
  phone text check (phone is null or length(phone) <= 25),
  email text check (email is null or length(email) <= 160),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_profile_role_gym_check check (
    (role = 'super_admin') or (role = 'gym_owner')
  )
);

create index if not exists user_profiles_gym_id_idx on public.user_profiles (gym_id);

create table if not exists public.gym_subscriptions (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  plan_id uuid not null references public.subscription_plans (id) on delete restrict,
  status text not null default 'trial' check (status in ('trial', 'active', 'grace_warning', 'read_only', 'cancelled')),
  starts_at date not null,
  ends_at date not null,
  grace_ends_at date not null,
  activated_by uuid references public.user_profiles (id) on delete set null,
  notes text check (notes is null or length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gym_sub_dates_check check (ends_at >= starts_at and grace_ends_at >= ends_at)
);

create index if not exists gym_subscriptions_gym_id_idx on public.gym_subscriptions (gym_id, created_at desc);
create index if not exists gym_subscriptions_plan_id_idx on public.gym_subscriptions (plan_id);

create table if not exists public.saas_payments (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  subscription_id uuid references public.gym_subscriptions (id) on delete set null,
  amount_inr numeric(10, 2) not null check (amount_inr >= 0),
  payment_date date not null,
  method text not null default 'upi' check (method in ('upi', 'bank_transfer', 'cash', 'other')),
  reference_no text check (reference_no is null or length(reference_no) <= 100),
  recorded_by uuid references public.user_profiles (id) on delete set null,
  notes text check (notes is null or length(notes) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists saas_payments_gym_id_idx on public.saas_payments (gym_id, payment_date desc);
create index if not exists saas_payments_sub_id_idx on public.saas_payments (subscription_id);

-- ============================================================================
-- 2. Gym Membership Plans & Members
-- ============================================================================

create table if not exists public.membership_plans (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  name text not null check (length(trim(name)) >= 1 and length(name) <= 80),
  duration_days integer not null check (duration_days between 1 and 730),
  fee_amount numeric(10, 2) not null check (fee_amount >= 0),
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists membership_plans_gym_id_idx on public.membership_plans (gym_id);

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  member_code text not null check (length(member_code) <= 30),
  full_name text not null check (length(trim(full_name)) >= 2 and length(full_name) <= 120),
  phone text not null check (length(phone) <= 30),
  joining_date date not null,
  default_fee numeric(10, 2) not null check (default_fee >= 0),
  default_duration_days integer not null default 30 check (default_duration_days between 1 and 730),
  photo_url text,
  gender text check (gender is null or gender in ('male', 'female', 'other', 'prefer_not_to_say')),
  date_of_birth date,
  notes text check (notes is null or length(notes) <= 1000),
  whatsapp_opt_in boolean not null default true,
  sms_opt_in boolean not null default true,
  lifecycle_status text not null default 'active' check (lifecycle_status in ('active', 'inactive', 'left')),
  inactive_date date,
  inactive_reason text check (inactive_reason is null or length(inactive_reason) <= 150),
  left_date date,
  left_reason text check (left_reason is null or length(left_reason) <= 150),
  credit_balance numeric(10, 2) not null default 0 check (credit_balance >= 0),
  is_anonymized boolean not null default false,
  anonymized_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint members_gym_code_unique unique (gym_id, member_code)
);

create index if not exists members_gym_status_idx on public.members (gym_id, lifecycle_status);
create index if not exists members_gym_phone_idx on public.members (gym_id, phone);
create index if not exists members_gym_join_idx on public.members (gym_id, joining_date desc);
create index if not exists members_full_name_trgm_idx on public.members using gin (full_name gin_trgm_ops);

create table if not exists public.member_status_events (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  from_status text check (from_status is null or from_status in ('active', 'inactive', 'left')),
  to_status text not null check (to_status in ('active', 'inactive', 'left')),
  event_date date not null,
  reason text check (reason is null or length(reason) <= 150),
  notes text check (notes is null or length(notes) <= 500),
  created_by uuid references public.user_profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists member_status_events_member_idx on public.member_status_events (gym_id, member_id, created_at desc);

-- ============================================================================
-- 3. Membership Cycles, Extensions, Payments & Immutable Audit Ledger
-- ============================================================================

create table if not exists public.membership_cycles (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  plan_id uuid references public.membership_plans (id) on delete set null,
  cycle_number integer not null check (cycle_number >= 1),
  start_date date not null,
  original_expiry_date date not null,
  expiry_date date not null,
  duration_days integer not null check (duration_days between 1 and 730),
  base_fee numeric(10, 2) not null check (base_fee >= 0),
  discount_amount numeric(10, 2) not null default 0 check (discount_amount >= 0),
  admission_fee numeric(10, 2) not null default 0 check (admission_fee >= 0),
  net_total_due numeric(10, 2) generated always as (greatest(0, base_fee - discount_amount + admission_fee)) stored,
  amount_paid numeric(10, 2) not null default 0 check (amount_paid >= 0),
  balance_due numeric(10, 2) generated always as (greatest(0, greatest(0, base_fee - discount_amount + admission_fee) - amount_paid)) stored,
  promised_payment_date date,
  anchor_type text not null default 'initial' check (anchor_type in ('initial', 'continuous', 'fresh', 'rejoin', 'early_renewal')),
  notes text check (notes is null or length(notes) <= 500),
  created_at timestamptz not null default now(),
  constraint cycles_member_number_unique unique (member_id, cycle_number),
  constraint cycles_expiry_check check (expiry_date >= start_date and original_expiry_date >= start_date)
);

create index if not exists membership_cycles_gym_member_idx on public.membership_cycles (gym_id, member_id, cycle_number desc);
create index if not exists membership_cycles_gym_expiry_idx on public.membership_cycles (gym_id, expiry_date desc);
create index if not exists membership_cycles_plan_idx on public.membership_cycles (plan_id);

create table if not exists public.cycle_adjustments (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  cycle_id uuid not null references public.membership_cycles (id) on delete cascade,
  days_added integer not null check (days_added between 1 and 365),
  old_expiry_date date not null,
  new_expiry_date date not null,
  reason text not null check (length(trim(reason)) >= 3 and length(reason) <= 300),
  created_by uuid references public.user_profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists cycle_adjustments_cycle_idx on public.cycle_adjustments (gym_id, cycle_id, created_at desc);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  amount numeric(10, 2) not null check (amount > 0),
  payment_date date not null,
  method text not null check (method in ('cash', 'upi', 'bank_transfer', 'other')),
  status text not null default 'active' check (status in ('active', 'voided')),
  notes text check (notes is null or length(notes) <= 500),
  void_reason text check (void_reason is null or length(void_reason) <= 300),
  voided_at timestamptz,
  idempotency_key text not null check (length(idempotency_key) <= 100),
  created_by uuid references public.user_profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payments_gym_idempotency_unique unique (gym_id, idempotency_key)
);

create index if not exists payments_gym_date_idx on public.payments (gym_id, payment_date desc) where status = 'active';
create index if not exists payments_member_idx on public.payments (gym_id, member_id, payment_date desc);

create table if not exists public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  payment_id uuid not null references public.payments (id) on delete cascade,
  cycle_id uuid not null references public.membership_cycles (id) on delete cascade,
  allocation_type text not null default 'cycle_fee' check (allocation_type in ('admission', 'cycle_fee')),
  amount_applied numeric(10, 2) not null check (amount_applied > 0),
  created_at timestamptz not null default now()
);

create index if not exists payment_allocations_payment_idx on public.payment_allocations (payment_id);
create index if not exists payment_allocations_cycle_idx on public.payment_allocations (cycle_id);
create index if not exists payment_allocations_gym_idx on public.payment_allocations (gym_id);

create table if not exists public.credit_ledger (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  payment_id uuid references public.payments (id) on delete set null,
  cycle_id uuid references public.membership_cycles (id) on delete set null,
  delta_amount numeric(10, 2) not null,
  reason text not null check (length(reason) <= 300),
  created_at timestamptz not null default now()
);

create index if not exists credit_ledger_member_idx on public.credit_ledger (gym_id, member_id, created_at desc);

create table if not exists public.payment_audit_logs (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  payment_id uuid not null references public.payments (id) on delete cascade,
  action text not null check (action in ('created', 'edited', 'voided')),
  before_json jsonb,
  after_json jsonb,
  reason text check (reason is null or length(reason) <= 300),
  actor_id uuid references public.user_profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists payment_audit_logs_payment_idx on public.payment_audit_logs (gym_id, payment_id, created_at desc);

-- ============================================================================
-- 4. Phase 2 Messaging & Retention Tables (Pre-Modeled, RLS Protected)
-- ============================================================================

create table if not exists public.message_templates (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  category text not null check (category in ('utility', 'marketing')),
  event_key text not null check (event_key in (
    'welcome', 'upcoming_due', 'udhaar_reminder', 'expired_renewal',
    'payment_receipt', 'renewal_confirm', 'comeback_offer', 'custom'
  )),
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'sms')),
  title text not null check (length(title) <= 100),
  body_template text not null check (length(body_template) <= 1200),
  provider_template_id text,
  approval_status text not null default 'local_only' check (approval_status in ('local_only', 'pending', 'approved', 'rejected')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists message_templates_gym_idx on public.message_templates (gym_id, event_key);

create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  name text not null check (length(name) <= 120),
  target_filter_json jsonb not null default '{}'::jsonb,
  template_id uuid references public.message_templates (id) on delete set null,
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'sms')),
  scheduled_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'sending', 'completed', 'cancelled')),
  stats_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists campaigns_gym_idx on public.campaigns (gym_id, created_at desc);

create table if not exists public.campaign_recipients (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  phone text not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'delivered', 'read', 'failed', 'opted_out')),
  provider_message_id text,
  error_message text,
  sent_at timestamptz
);

create index if not exists campaign_recipients_campaign_idx on public.campaign_recipients (campaign_id, status);
create index if not exists campaign_recipients_gym_idx on public.campaign_recipients (gym_id);

create table if not exists public.message_logs (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  member_id uuid references public.members (id) on delete set null,
  template_id uuid references public.message_templates (id) on delete set null,
  channel text not null check (channel in ('whatsapp', 'sms')),
  category text not null check (category in ('utility', 'marketing')),
  mode text not null check (mode in ('deep_link', 'cloud_api')),
  rendered_body text not null,
  status text not null default 'opened' check (status in ('opened', 'queued', 'sent', 'delivered', 'read', 'failed')),
  sent_at timestamptz not null default now()
);

create index if not exists message_logs_gym_idx on public.message_logs (gym_id, sent_at desc);
create index if not exists message_logs_member_idx on public.message_logs (member_id, sent_at desc);

create table if not exists public.message_credit_ledger (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  channel text not null check (channel in ('whatsapp', 'sms')),
  delta_credits integer not null,
  reason text not null check (length(reason) <= 200),
  created_at timestamptz not null default now()
);

create index if not exists message_credit_ledger_gym_idx on public.message_credit_ledger (gym_id, created_at desc);
