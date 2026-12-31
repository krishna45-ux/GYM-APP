-- In-App APK Release Config & Force-Update Gate (Free / 0-cost)
-- Allows Super Admin to publish latest APK download URL + minimum supported versionCode.
-- Owners & Admins read this pre-login via anon/authenticated SELECT, and only Super Admin can update via RPC.

create table if not exists public.app_release_config (
  app_key text primary key
    check (app_key in ('owner_app', 'super_admin_app')),
  latest_version_code integer not null default 1
    check (latest_version_code >= 1),
  latest_version_name text not null default '0.1.0'
    check (char_length(trim(latest_version_name)) between 1 and 40),
  min_supported_version_code integer not null default 1
    check (min_supported_version_code >= 1 and min_supported_version_code <= latest_version_code),
  force_update boolean not null default false,
  apk_download_url text
    check (apk_download_url is null or apk_download_url ~* '^https?://'),
  update_title text not null default 'New Update Available'
    check (char_length(trim(update_title)) between 1 and 120),
  update_message text not null default 'A newer version of GymKhata is ready. Download and install the latest APK for fixes and improvements.'
    check (char_length(trim(update_message)) between 1 and 600),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_app_release_config_updated_by
  on public.app_release_config(updated_by)
  where updated_by is not null;

alter table public.app_release_config enable row level security;

revoke all on table public.app_release_config from public, anon, authenticated;
grant select on table public.app_release_config to anon, authenticated;

drop policy if exists "app_release_config_public_read" on public.app_release_config;
create policy "app_release_config_public_read"
  on public.app_release_config
  for select
  to anon, authenticated
  using (true);

insert into public.app_release_config (
  app_key,
  latest_version_code,
  latest_version_name,
  min_supported_version_code,
  force_update,
  apk_download_url,
  update_title,
  update_message
)
values
  (
    'owner_app',
    1,
    '0.1.0',
    1,
    false,
    null,
    'GymKhata Owner Update Available',
    'A newer version of GymKhata is ready. Download and install the latest APK to keep using all features smoothly.'
  ),
  (
    'super_admin_app',
    1,
    '0.1.0',
    1,
    false,
    null,
    'Super Admin Update Available',
    'A newer version of GymKhata Admin is ready. Download and install the latest APK.'
  )
on conflict (app_key) do nothing;

-- Optional free APK hosting bucket (up to 50 MB per file on Supabase free tier;
-- larger APKs can use any GitHub Releases or Google Drive link in apk_download_url).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'app-releases',
  'app-releases',
  true,
  52428800,
  array['application/vnd.android.package-archive', 'application/octet-stream']
)
on conflict (id) do nothing;

drop policy if exists "app_releases_public_read" on storage.objects;
create policy "app_releases_public_read"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'app-releases');

drop policy if exists "app_releases_super_admin_insert" on storage.objects;
create policy "app_releases_super_admin_insert"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'app-releases' and (select private.is_super_admin()));

drop policy if exists "app_releases_super_admin_update" on storage.objects;
create policy "app_releases_super_admin_update"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'app-releases' and (select private.is_super_admin()))
  with check (bucket_id = 'app-releases' and (select private.is_super_admin()));

drop policy if exists "app_releases_super_admin_delete" on storage.objects;
create policy "app_releases_super_admin_delete"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'app-releases' and (select private.is_super_admin()));

create or replace function public.admin_upsert_app_release(
  p_app_key text,
  p_latest_version_code integer,
  p_latest_version_name text,
  p_min_supported_version_code integer,
  p_force_update boolean,
  p_apk_download_url text,
  p_update_title text,
  p_update_message text
)
returns public.app_release_config
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_latest_code integer;
  v_min_code integer;
  v_version_name text;
  v_url text;
  v_title text;
  v_message text;
  v_row public.app_release_config;
begin
  if not private.is_super_admin() then
    raise exception 'Super admin privileges required';
  end if;

  if p_app_key not in ('owner_app', 'super_admin_app') then
    raise exception 'Unsupported app_key: %', coalesce(p_app_key, '<null>');
  end if;

  v_latest_code := coalesce(p_latest_version_code, 1);
  v_min_code := coalesce(p_min_supported_version_code, 1);
  if v_latest_code < 1 or v_min_code < 1 then
    raise exception 'Version codes must be >= 1';
  end if;
  if v_min_code > v_latest_code then
    raise exception 'Minimum supported version code cannot exceed latest version code';
  end if;

  v_version_name := trim(coalesce(p_latest_version_name, ''));
  if char_length(v_version_name) = 0 or char_length(v_version_name) > 40 then
    raise exception 'Version name must be between 1 and 40 characters';
  end if;

  v_url := nullif(trim(coalesce(p_apk_download_url, '')), '');
  if v_url is not null and v_url !~* '^https?://' then
    raise exception 'APK download URL must start with https:// or http://';
  end if;
  if coalesce(p_force_update, false) and v_url is null then
    raise exception 'APK download URL is required before turning on Force Update';
  end if;

  v_title := trim(coalesce(p_update_title, ''));
  if char_length(v_title) = 0 or char_length(v_title) > 120 then
    raise exception 'Update title must be between 1 and 120 characters';
  end if;

  v_message := trim(coalesce(p_update_message, ''));
  if char_length(v_message) = 0 or char_length(v_message) > 600 then
    raise exception 'Update message must be between 1 and 600 characters';
  end if;

  insert into public.app_release_config (
    app_key,
    latest_version_code,
    latest_version_name,
    min_supported_version_code,
    force_update,
    apk_download_url,
    update_title,
    update_message,
    updated_by,
    updated_at
  )
  values (
    p_app_key,
    v_latest_code,
    v_version_name,
    v_min_code,
    coalesce(p_force_update, false),
    v_url,
    v_title,
    v_message,
    auth.uid(),
    now()
  )
  on conflict (app_key) do update set
    latest_version_code = excluded.latest_version_code,
    latest_version_name = excluded.latest_version_name,
    min_supported_version_code = excluded.min_supported_version_code,
    force_update = excluded.force_update,
    apk_download_url = excluded.apk_download_url,
    update_title = excluded.update_title,
    update_message = excluded.update_message,
    updated_by = excluded.updated_by,
    updated_at = excluded.updated_at
  returning * into v_row;

  insert into public.admin_audit_logs (actor_id, action, metadata_json)
  values (
    auth.uid(),
    'upsert_app_release',
    jsonb_build_object(
      'app_key', v_row.app_key,
      'latest_version_code', v_row.latest_version_code,
      'latest_version_name', v_row.latest_version_name,
      'min_supported_version_code', v_row.min_supported_version_code,
      'force_update', v_row.force_update,
      'has_download_url', v_row.apk_download_url is not null
    )
  );

  return v_row;
end;
$$;

revoke all on function public.admin_upsert_app_release(text, integer, text, integer, boolean, text, text, text) from public, anon;
grant execute on function public.admin_upsert_app_release(text, integer, text, integer, boolean, text, text, text) to authenticated;
