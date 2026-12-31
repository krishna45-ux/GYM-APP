-- Supabase Security Advisor Fixes
-- 1. Resolves extension_in_public by moving pg_trgm out of public into extensions schema
--    and updating public.search_gym_members_fuzzy to qualify extensions.similarity().
-- 2. Converts read-only Super Admin reporting RPCs to SECURITY INVOKER (RLS already grants
--    super_admin SELECT on all referenced tables, reducing lint 0029 surface).
--
-- Note: Write/ledger RPCs (register_member, record_payment, edit_payment, void_payment,
-- extend_cycle, anonymize_member, update_member_lifecycle, import_members_batch,
-- onboard_gym_owner, get_my_gym_context, admin_approve_gym, admin_activate_subscription,
-- admin_toggle_gym_status, admin_upsert_plan) are INTENTIONALLY SECURITY DEFINER because
-- direct table writes are revoked for authenticated users and get_my_gym_context reads
-- auth.users. Every one revokes PUBLIC/anon execute, pins search_path, and checks auth.uid()
-- + gym_id or is_super_admin().

-- ============================================================================
-- 1. Move pg_trgm to extensions schema
-- ============================================================================

create schema if not exists extensions;
grant usage on schema extensions to authenticated;

do $$
declare
  v_ext_schema text;
begin
  select n.nspname into v_ext_schema
  from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pg_trgm';

  if v_ext_schema = 'public' then
    execute 'alter extension pg_trgm set schema extensions';
  end if;
end $$;

create or replace function public.search_gym_members_fuzzy(
  p_query text,
  p_limit integer default 50
)
returns table (
  member_id uuid,
  rank_score double precision
)
language plpgsql
stable
security invoker
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_gym_id uuid := private.current_user_gym_id();
  v_clean text := trim(coalesce(p_query, ''));
begin
  if v_gym_id is null or v_clean = '' then
    return;
  end if;

  return query
  select
    m.id as member_id,
    (
      case when lower(m.member_code) = lower(v_clean) then 100.0 else 0.0 end +
      case when m.phone like '%' || regexp_replace(v_clean, '\D', '', 'g') || '%'
                and length(regexp_replace(v_clean, '\D', '', 'g')) >= 3 then 80.0 else 0.0 end +
      coalesce(ts_rank_cd(m.search_tsv, websearch_to_tsquery('english', v_clean)), 0.0) * 50.0 +
      greatest(
        extensions.similarity(lower(m.full_name), lower(v_clean)),
        extensions.similarity(lower(m.member_code), lower(v_clean))
      ) * 40.0
    )::double precision as rank_score
  from public.members m
  where m.gym_id = v_gym_id
    and (
      m.search_tsv @@ websearch_to_tsquery('english', v_clean)
      or m.full_name ilike '%' || v_clean || '%'
      or m.member_code ilike '%' || v_clean || '%'
      or m.phone ilike '%' || v_clean || '%'
      or extensions.similarity(lower(m.full_name), lower(v_clean)) >= 0.25
    )
  order by rank_score desc, m.created_at desc
  limit greatest(1, least(200, p_limit));
end;
$$;

revoke all on function public.search_gym_members_fuzzy(text, integer) from public, anon;
grant execute on function public.search_gym_members_fuzzy(text, integer) to authenticated;

-- ============================================================================
-- 2. Convert Read-Only Super Admin RPCs to SECURITY INVOKER
-- ============================================================================

alter function public.admin_get_platform_overview() security invoker;
alter function public.admin_list_gyms() security invoker;
alter function public.admin_get_gym_detail(uuid) security invoker;
