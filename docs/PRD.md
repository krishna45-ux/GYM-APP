# GymKhata — Complete Product & Technical Plan

> **Working Name:** `GymKhata` (stored in centralized app config for easy global renaming later).
> **Status:** Approved product & technical specification — Phase 1 implementation baseline.

---

## 1. Finalized Decisions Summary

| Area | Finalized Decision |
| --- | --- |
| **Delivery Scope** | Full 4-phase architecture & PRD finalized; build **Phase 1 (Core)** first with a database schema ready for Phases 2–4 |
| **Market & Locale** | **India-first** (INR `₹`, UPI/Cash/Bank/Other, Udhaar workflows); English UI first, `i18n` keys structured for Hindi/regional languages later |
| **Mobile Platforms** | **Android + iOS** via **React Native (Expo)** |
| **Super Admin Surface** | **Dedicated Super Admin mobile app** (`apps/super-admin-app`) for now; can move to web dashboard later if needed |
| **Repository Layout** | **Monorepo** (`apps/owner-app`, `apps/super-admin-app`, `packages/shared`, `supabase/`) |
| **Backend & Security** | **Supabase** (PostgreSQL + Row-Level Security keyed on `gym_id` + Auth + Storage + Edge Functions) shared by both apps |
| **Owner Auth & Onboarding** | Self-service signup via **Phone OTP** (+ Email/Password fallback); starts on 30-day Free Trial; manual plan activation/upgrade by Super Admin |
| **Offline Strategy** | Online-first with local read cache and graceful retry in Phase 1 (upgradeable to offline write-queue later) |
| **Navigation & UX** | **5 bottom tabs** (`Dashboard`, `Members`, `Fees`, `Reports`, `More`) + prominent **`+` Quick Action** button; clean light theme + dark mode option + optional PIN/biometric app lock |
| **Member IDs** | Sequential per gym with customizable prefix (default `M-0001`, e.g. `GYM-0042`) |
| **Cycle Calculation** | Strict **30-day inclusive** default (Jan 1 → Jan 30; next starts Jan 31), plus optional custom durations (3/6/12 months), per-cycle discounts, and optional one-time admission fee |
| **Late Renewal Anchor** | Default **continuous back-to-back** (Jan 31–Mar 1 even if paid Feb 5) with an **owner toggle** to "Start fresh from payment date" |
| **Color Status Machine** | **Green**: Active + ₹0 due; **Yellow**: Active + ₹0 or partial paid (`Overdue Promise` badge if promised date passed); **Red**: Expired + unpaid or partial |
| **Unpaid Cycle Stacking** | **No ghost-debt stacking** — show 1 pending renewal cycle plus `"Expired X days ago"` until renewed or marked Inactive/Left |
| **Manual Cycle Extensions** | **Included in Phase 1** — owner can extend expiry by `N` days (sick leave / promo) with mandatory reason + audit record |
| **Payment Allocation** | **FIFO** (oldest unpaid balance cleared first), supports **early renewal** (queued next cycle), holds overpayment as **advance credit** |
| **Payment Corrections** | **Never hard-delete**; owner can edit or void/reverse with mandatory reason, writing an immutable before/after audit log |
| **Receipts & Messaging** | **Phase 1**: Free 1-tap WhatsApp (`wa.me`) / SMS share + **shareable payment receipt image** + daily local morning owner summary alert. **Phase 2**: Server-side WhatsApp Business Cloud API & DLT SMS credits |
| **Dashboard KPIs** | **Cash-basis revenue** by `payment_date`; **Udhaar** = active Yellow balance; **Pending** = expired Red balance (**Total Outstanding** = both); **Expiring Soon** = next **5 days** |
| **Members, Dedupe & Import** | Warn on duplicate mobile (allow family sharing); reactivate Left/Inactive profile keeping full history; allow backdated join dates; **CSV bulk import in Phase 1** |
| **Inactive & DPDP Privacy** | Manual Inactive/Left moves only (+ smart nudge for members expired >60 days); optional gender/DOB/WhatsApp marketing opt-in; owner **CSV/PDF export**; **anonymize PII** instead of deleting financial history |
| **SaaS Billing & Lapse** | DB models `free_trial` (30 days, 100 active), `basic` (100), `standard` (500), `premium` (unlimited); Phases 1–3 billed offline (UPI/bank) and activated by Super Admin. On expiry: **7-day soft warning → permanent read-only mode** (view & export preserved) |

---

## 2. Exact Domain Rules & Timezone Invariant

- **Timezone Invariant:** All business dates (`joining_date`, `start_date`, `expiry_date`, `promised_payment_date`, `payment_date`, `inactive_date`, `left_date`) are stored strictly as SQL `DATE` (`YYYY-MM-DD`) evaluated against `gyms.timezone` (default `'Asia/Kolkata'`).
- **Inclusive Duration Formula:** `expiry_date = start_date + (duration_days - 1) days`.
- **Green / Yellow / Red Partition (for `lifecycle_status = 'active'`):**
  - **Green**: Current active cycle covers `today` (`start_date <= today <= expiry_date`) AND `total_open_balance == 0`.
  - **Yellow**: Current active cycle covers `today` AND `total_open_balance > 0` (`Overdue Promise` badge when `promised_payment_date < today`).
  - **Red**: `today > latest_cycle.expiry_date` AND no active paid cycle covers `today`.
- **FIFO Payment Allocation:** Oldest unpaid cycle/admission charge settled first; excess can queue next consecutive cycle (early renewal) or credit `members.credit_balance`.
- **Pending Fees (Red) Formula:** `unpaid_expired_balance + (default_fee when expired cycle balance == 0)`.
- **Audit Trail:** All edits and voids require a reason, preserve immutable `payment_audit_logs`, and replay allocations transactionally.

---

## 3. Phased Development Roadmap

- **Phase 1 (Current Build):** Monorepo, complete 4-phase PostgreSQL schema + RLS + RPCs, shared unit-tested domain engine, Gym Owner mobile app (Auth, Onboarding, Dashboard, Members, Fees, Reports, More, CSV Import/Export, Receipts, Daily Local Alerts), and Super Admin MVP mobile app.
- **Phase 2:** Server-side WhatsApp Business Cloud API + DLT SMS, scheduled automated reminders, promotional campaign builder & delivery webhooks.
- **Phase 3:** Month-over-month comparisons, churn/retention cohorts, leaving-reason charts, udhaar recovery efficiency, monthly report packs.
- **Phase 4:** Full SaaS scaling, automated SaaS billing options, optional SQLite offline write-queue sync, Hindi & regional `i18n` packs.
