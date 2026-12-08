-- Email ownership and passwords remain managed by Supabase Auth.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

create table public.account_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text unique check (username is null or username ~ '^[a-z][a-z0-9_]{2,23}$'),
  completed_at timestamptz not null default now()
);
alter table public.account_profiles enable row level security;
revoke all on public.account_profiles from anon, authenticated;
grant select on public.account_profiles to authenticated;
grant all on public.account_profiles to service_role;
create policy "Read own account profile" on public.account_profiles
  for select to authenticated using ((select auth.uid()) = user_id);

-- Preserve existing verified password accounts without forcing a new username.
insert into public.account_profiles(user_id)
select id from auth.users
where email_confirmed_at is not null and coalesce(encrypted_password, '') <> '';

create function private.set_account_username(requested_username text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  account_id uuid := auth.uid();
  normalized text := lower(btrim(requested_username));
  existing_username text;
begin
  if account_id is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if normalized is null or normalized !~ '^[a-z][a-z0-9_]{2,23}$' then
    raise exception 'Invalid username' using errcode = '23514';
  end if;
  if not exists (select 1 from auth.users where id = account_id
    and email_confirmed_at is not null and coalesce(encrypted_password, '') <> '') then
    raise exception 'Verify email and set a password first' using errcode = '28000';
  end if;
  -- Serialize concurrent setup attempts for this identity.
  perform 1 from auth.users where id = account_id for update;
  select username into existing_username from public.account_profiles where user_id = account_id;
  if existing_username is not null and existing_username <> normalized then
    raise exception 'Your username is already set' using errcode = '23514';
  end if;
  insert into public.account_profiles(user_id, username) values (account_id, normalized)
  on conflict(user_id) do update set username = excluded.username;
  return normalized;
end;
$$;
revoke all on function private.set_account_username(text) from public, anon;
grant execute on function private.set_account_username(text) to authenticated;
create function public.set_account_username(requested_username text)
returns text language sql security invoker set search_path = '' as $$
  select private.set_account_username(requested_username);
$$;
revoke all on function public.set_account_username(text) from public, anon;
grant execute on function public.set_account_username(text) to authenticated;

create function private.username_email(login_username text)
returns text language sql security definer set search_path = '' as $$
  select u.email from public.account_profiles p join auth.users u on u.id = p.user_id
  where p.username = lower(btrim(login_username)) and u.email_confirmed_at is not null;
$$;
revoke all on function private.username_email(text) from public, anon, authenticated;
grant execute on function private.username_email(text) to service_role;
create function public.username_email(login_username text)
returns text language sql security invoker set search_path = '' as $$
  select private.username_email(login_username);
$$;
revoke all on function public.username_email(text) from public, anon, authenticated;
grant execute on function public.username_email(text) to service_role;

create table private.username_signin_limits (
  bucket text not null,
  window_start timestamptz not null,
  attempts integer not null,
  primary key(bucket, window_start)
);
alter table private.username_signin_limits enable row level security;
revoke all on private.username_signin_limits from public, anon, authenticated;
create index username_signin_limits_expiry on private.username_signin_limits(window_start);
create function private.consume_username_signin_attempt(ip_hash text, identifier_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  ip_count integer;
  identifier_count integer;
  minute_start timestamptz := date_trunc('minute', now());
begin
  if ip_hash !~ '^[a-f0-9]{64}$' or identifier_hash !~ '^[a-f0-9]{64}$'
    or ip_hash is null or identifier_hash is null then
    raise exception 'Invalid rate bucket';
  end if;
  delete from private.username_signin_limits where window_start < minute_start - interval '10 minutes';
  insert into private.username_signin_limits values ('ip:' || ip_hash, minute_start, 1)
    on conflict(bucket, window_start) do update set attempts = private.username_signin_limits.attempts + 1
    returning attempts into ip_count;
  insert into private.username_signin_limits values ('user:' || identifier_hash, minute_start, 1)
    on conflict(bucket, window_start) do update set attempts = private.username_signin_limits.attempts + 1
    returning attempts into identifier_count;
  return ip_count <= 120 and identifier_count <= 6;
end;
$$;
revoke all on function private.consume_username_signin_attempt(text, text) from public, anon, authenticated;
grant execute on function private.consume_username_signin_attempt(text, text) to service_role;
create function public.consume_username_signin_attempt(ip_hash text, identifier_hash text)
returns boolean language sql security invoker set search_path = '' as $$
  select private.consume_username_signin_attempt(ip_hash, identifier_hash);
$$;
revoke all on function public.consume_username_signin_attempt(text, text) from public, anon, authenticated;
grant execute on function public.consume_username_signin_attempt(text, text) to service_role;
