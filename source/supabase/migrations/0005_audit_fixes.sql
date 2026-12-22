-- Fixes from the 22 Dec 2026 audit.
--
-- Staff sign-in limits. Until now the whole restaurant shared one limit of 30 wrong PINs per 15 minutes from
-- anywhere: enough to guess a 4-digit PIN in about a day, and while someone tried, real staff were locked out too.
-- Now:
--   * a device that signed in here before (it carries a signed "trusted device" token) has its own limit;
--   * all other devices share a tight limit per hour and per day (and per network address).
-- device_id '' means "a device that never signed in here".
create or replace function rm_login_gate2(p_restaurant uuid, p_ip text, p_device text, p_max_device int, p_max_ip int,
                                          p_max_unknown_hour int, p_max_unknown_day int)
returns json language plpgsql set search_path = public as $$
declare d_fails int; ip_fails int; h_fails int; day_fails int; new_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext('rm_login:' || p_restaurant::text));
  if coalesce(p_device, '') <> '' then
    select count(*) into d_fails from attempts
     where restaurant_id = p_restaurant and kind = 'login' and not success and device_id = p_device
       and created_at > now() - interval '15 minutes';
    if d_fails >= p_max_device then return json_build_object('result', 'device_limit'); end if;
  else
    select count(*) filter (where ip = p_ip and created_at > now() - interval '15 minutes'),
           count(*) filter (where created_at > now() - interval '1 hour'),
           count(*)
      into ip_fails, h_fails, day_fails
      from attempts
     where restaurant_id = p_restaurant and kind = 'login' and not success and device_id = ''
       and created_at > now() - interval '24 hours';
    if h_fails >= p_max_unknown_hour or day_fails >= p_max_unknown_day then
      return json_build_object('result', 'restaurant_limit', 'first', h_fails = p_max_unknown_hour or day_fails = p_max_unknown_day);
    end if;
    if ip_fails >= p_max_ip then return json_build_object('result', 'ip_limit'); end if;
  end if;
  insert into attempts (restaurant_id, kind, ip, device_id, success)
  values (p_restaurant, 'login', p_ip, coalesce(p_device, ''), false) returning id into new_id;
  return json_build_object('result', 'go', 'attempt', new_id);
end $$;

-- Only the server (service role) may call it.
revoke all on function rm_login_gate2(uuid, text, text, int, int, int, int) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function rm_login_gate2(uuid, text, text, int, int, int, int) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function rm_login_gate2(uuid, text, text, int, int, int, int) to service_role';
  end if;
end $$;

create index if not exists attempts_login_device on attempts (restaurant_id, device_id, created_at) where kind = 'login' and not success;
