-- Postgres Elastic-style Fuzzy + Full-Text Search Support for Large Gyms (1,000+ members)

alter table public.members
  add column if not exists search_tsv tsvector generated always as (
    setweight(to_tsvector('english', coalesce(full_name, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(member_code, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(phone, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(notes, '')), 'C')
  ) stored;

create index if not exists members_search_tsv_gin_idx on public.members using gin (search_tsv);
create index if not exists members_code_trgm_idx on public.members using gin (member_code gin_trgm_ops);
create index if not exists members_phone_trgm_idx on public.members using gin (phone gin_trgm_ops);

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
set search_path = public, private, pg_temp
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
        similarity(lower(m.full_name), lower(v_clean)),
        similarity(lower(m.member_code), lower(v_clean))
      ) * 40.0
    )::double precision as rank_score
  from public.members m
  where m.gym_id = v_gym_id
    and (
      m.search_tsv @@ websearch_to_tsquery('english', v_clean)
      or m.full_name ilike '%' || v_clean || '%'
      or m.member_code ilike '%' || v_clean || '%'
      or m.phone ilike '%' || v_clean || '%'
      or similarity(lower(m.full_name), lower(v_clean)) >= 0.25
    )
  order by rank_score desc, m.created_at desc
  limit greatest(1, least(200, p_limit));
end;
$$;

revoke all on function public.search_gym_members_fuzzy(text, integer) from public, anon;
grant execute on function public.search_gym_members_fuzzy(text, integer) to authenticated;
