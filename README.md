# GymKhata — Mobile-First Gym Management SaaS

Monorepo containing the **Gym Owner** Expo mobile app, dedicated **Super Admin** Expo mobile app, shared domain engine, and multi-tenant PostgreSQL/Supabase migrations.

See [docs/PRD.md](./docs/PRD.md) for the complete approved 4-phase product & technical plan.

## Workspace Layout

- `apps/owner-app` — Gym Owner mobile app (Android + iOS via Expo SDK 58 + Expo Router)
- `apps/super-admin-app` — Dedicated Super Admin mobile app
- `packages/shared` — Shared domain logic (`deriveMemberStatus`, inclusive 30-day date math, FIFO payment allocation, KPI/monthly report calculators, CSV import/export, Zod schemas) + unit tests
- `supabase/migrations` — Multi-tenant PostgreSQL schema, `private` RLS helpers, storage policies, transactional RPCs, and subscription plans seed

## Quick Start

1. **Install dependencies:**
   ```bash
   pnpm install
   ```

2. **Set up Supabase:**
   - Create a Supabase project (or start local Supabase via CLI) and run the SQL migrations in `supabase/migrations/` in order (`202612290001` through `202612290005`).
   - Copy `.env.example` to `apps/owner-app/.env` and `apps/super-admin-app/.env` with your `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
   - For Phone OTP in production India, configure your SMS provider (e.g., MSG91 / Twilio) in Supabase Auth settings.
   - To promote a signed-up user to Super Admin:
     ```sql
     update public.user_profiles set role = 'super_admin', gym_id = null where email = 'you@domain.com';
     ```

3. **Run tests & type checks:**
   ```bash
   pnpm test
   pnpm typecheck
   ```

4. **Start the mobile apps in Expo Go:**
   ```bash
   pnpm owner   # Gym Owner app
   pnpm admin   # Super Admin app
   ```
