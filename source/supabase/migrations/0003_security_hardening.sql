-- Security hardening (review of 12 Dec 2026).
-- Safe to run on the live database: it only adds a column and three functions, and clears the setup token
-- once the restaurant exists. Run it BEFORE deploying the matching server code.

-- 1. Staff sign-ins made before this time stop working. Set when a PIN changes or a person is removed.
alter table staff add column if not exists tokens_valid_after timestamptz not null default 'epoch';

-- 2. Joining a table, checked one guess at a time per table session.
-- The row lock makes parallel guesses wait their turn, so a burst of guesses can't get past the 5-try lock.
create or replace function rm_join_attempt(p_session uuid, p_code text, p_ip text, p_device text,
  p_max_device int default 3, p_max_table int default 5, p_max_ip int default 12)
returns json language plpgsql set search_path = public as $$
declare
  s record; ip_fails int; dev_fails int; failed int; now_locked boolean;
begin
  select id, restaurant_id, table_id, join_code, failed_attempts, locked, closed_at
    into s from table_sessions where id = p_session for update;
  if not found or s.closed_at is not null then return json_build_object('result', 'not_open'); end if;
  if s.locked then return json_build_object('result', 'locked'); end if;
  select count(*) into ip_fails from attempts
    where restaurant_id = s.restaurant_id and kind = 'join' and not success and ip = p_ip and created_at > now() - interval '15 minutes';
  if ip_fails >= p_max_ip then return json_build_object('result', 'ip_limit'); end if;
  select count(*) into dev_fails from attempts
    where restaurant_id = s.restaurant_id and kind = 'join' and not success and device_id = p_device and session_id = s.id;
  if dev_fails >= p_max_device then return json_build_object('result', 'device_limit', 'left', 0); end if;
  if s.join_code = p_code then
    insert into attempts (restaurant_id, kind, ip, device_id, session_id, success) values (s.restaurant_id, 'join', p_ip, p_device, s.id, true);
    return json_build_object('result', 'ok');
  end if;
  insert into attempts (restaurant_id, kind, ip, device_id, session_id, success) values (s.restaurant_id, 'join', p_ip, p_device, s.id, false);
  failed := s.failed_attempts + 1;
  now_locked := failed >= p_max_table;
  update table_sessions set failed_attempts = failed, locked = now_locked where id = s.id;
  return json_build_object('result', 'wrong', 'failed', failed, 'locked', now_locked, 'left', greatest(0, p_max_device - dev_fails - 1));
end $$;

-- 3. Staff PIN sign-in: reserve a try before the PIN is checked, one restaurant at a time.
-- Caps wrong PINs per network address and for the whole restaurant, so changing addresses doesn't help.
-- Returns the try's id (mark it successful afterwards), or 'ip_limit' / 'restaurant_limit'.
create or replace function rm_login_gate(p_restaurant uuid, p_ip text, p_max_ip int default 10, p_max_restaurant int default 30)
returns json language plpgsql set search_path = public as $$
declare ip_fails int; all_fails int; new_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext('rm_login:' || p_restaurant::text));
  select count(*) filter (where ip = p_ip), count(*) into ip_fails, all_fails from attempts
    where restaurant_id = p_restaurant and kind = 'login' and not success and created_at > now() - interval '15 minutes';
  if ip_fails >= p_max_ip then return json_build_object('result', 'ip_limit'); end if;
  if all_fails >= p_max_restaurant then return json_build_object('result', 'restaurant_limit', 'first', all_fails = p_max_restaurant); end if;
  insert into attempts (restaurant_id, kind, ip, success) values (p_restaurant, 'login', p_ip, false) returning id into new_id;
  return json_build_object('result', 'go', 'attempt', new_id);
end $$;

-- 4. One-time setup token: takes it out of app_config if it matches. Returns true if it did.
create or replace function rm_take_setup_token(p_token text)
returns boolean language plpgsql set search_path = public as $$
declare n int;
begin
  delete from app_config where key = 'setup_token' and value = p_token;
  get diagnostics n = row_count;
  return n = 1;
end $$;

-- Only the server (service role) may call these. Without this, anyone with the public key could call them.
revoke all on function rm_join_attempt(uuid, text, text, text, int, int, int) from public;
revoke all on function rm_login_gate(uuid, text, int, int) from public;
revoke all on function rm_take_setup_token(text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function rm_join_attempt(uuid, text, text, text, int, int, int) from anon, authenticated';
    execute 'revoke all on function rm_login_gate(uuid, text, int, int) from anon, authenticated';
    execute 'revoke all on function rm_take_setup_token(text) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function rm_join_attempt(uuid, text, text, text, int, int, int) to service_role';
    execute 'grant execute on function rm_login_gate(uuid, text, int, int) to service_role';
    execute 'grant execute on function rm_take_setup_token(text) to service_role';
  end if;
end $$;

-- 5. The setup link has done its job once the restaurant exists: switch it off.
delete from app_config where key = 'setup_token' and exists (select 1 from restaurants where slug = 'sudamakuti');

-- 6. Helps the rate-limit counts stay fast as the attempts table grows.
create index if not exists attempts_login_recent on attempts (restaurant_id, created_at) where kind = 'login' and not success;
