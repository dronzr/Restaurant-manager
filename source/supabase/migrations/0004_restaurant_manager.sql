-- Restaurant Manager: GST bills, reward points, online payments, emailed receipts, waiting display.
-- Adds columns and tables only; the current live code keeps working after it runs.

-- GST on the bill
alter table restaurants
  add column if not exists gstin text not null default '',
  add column if not exists gst_rate numeric(4,2) not null default 5 check (gst_rate between 0 and 28),
  add column if not exists gst_included boolean not null default true,
  add column if not exists receipt_note text not null default 'Thank you for dining with us!',
  add column if not exists phone text not null default '';

-- Reward points: 1 point per ₹10 by default, 200 points = ₹50 off
alter table restaurants
  add column if not exists rewards_on boolean not null default true,
  add column if not exists points_per_10 integer not null default 1 check (points_per_10 between 0 and 10),
  add column if not exists reward_points integer not null default 200 check (reward_points > 0),
  add column if not exists reward_value integer not null default 50 check (reward_value > 0),
  add column if not exists display_on boolean not null default true;

create table if not exists members (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  name text not null default '',
  points integer not null default 0 check (points >= 0),
  lifetime integer not null default 0,
  created_at timestamptz not null default now(),
  unique (restaurant_id, phone)
);
create table if not exists member_points (
  id bigserial primary key,
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  payment_id uuid references payments(id) on delete set null,
  points integer not null,
  kind text not null check (kind in ('earn', 'redeem')),
  created_at timestamptz not null default now()
);
create index if not exists member_points_member on member_points (member_id, created_at);
create unique index if not exists member_points_once on member_points (payment_id, kind) where payment_id is not null;

alter table guests add column if not exists member_id uuid references members(id) on delete set null;

-- Payments: online gateway reference, and rewards used as part of the bill
alter table payments
  add column if not exists gateway_order text,
  add column if not exists member_id uuid references members(id) on delete set null;
create unique index if not exists payments_gateway_order on payments (gateway_order) where gateway_order is not null;

-- Emailed receipts, at most a few per guest
create table if not exists receipt_emails (
  id bigserial primary key,
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  session_id uuid not null references table_sessions(id) on delete cascade,
  guest_id uuid references guests(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Order numbers the kitchen and staff can call out ("Order 27")
alter table orders add column if not exists number integer;
create or replace function rm_order_number() returns trigger language plpgsql set search_path = public as $$
begin
  if new.number is null then
    perform pg_advisory_xact_lock(hashtext('rm_order_no:' || new.restaurant_id::text));
    select coalesce(max(number), 0) + 1 into new.number from orders
      where restaurant_id = new.restaurant_id and created_at >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
  end if;
  return new;
end $$;
drop trigger if exists orders_number on orders;
create trigger orders_number before insert on orders for each row execute function rm_order_number();

-- Credit or spend points exactly once per confirmed payment.
create or replace function rm_points_for_payment(p_payment uuid)
returns json language plpgsql set search_path = public as $$
declare p record; r record; pts integer;
begin
  select pay.*, g.member_id as guest_member into p from payments pay left join guests g on g.id = pay.guest_id where pay.id = p_payment for update of pay;
  if not found or p.status <> 'paid' then return json_build_object('result', 'skip'); end if;
  select rewards_on, points_per_10, reward_points into r from restaurants where id = p.restaurant_id;
  if p.method = 'Reward' then
    if p.member_id is null then return json_build_object('result', 'skip'); end if;
    update members set points = points - r.reward_points where id = p.member_id and points >= r.reward_points;
    if not found then return json_build_object('result', 'not_enough'); end if;
    insert into member_points (restaurant_id, member_id, payment_id, points, kind) values (p.restaurant_id, p.member_id, p.id, -r.reward_points, 'redeem') on conflict do nothing;
    return json_build_object('result', 'redeemed');
  end if;
  if not r.rewards_on or coalesce(p.member_id, p.guest_member) is null then return json_build_object('result', 'skip'); end if;
  pts := (p.amount / 10) * r.points_per_10;
  if pts <= 0 then return json_build_object('result', 'skip'); end if;
  insert into member_points (restaurant_id, member_id, payment_id, points, kind) values (p.restaurant_id, coalesce(p.member_id, p.guest_member), p.id, pts, 'earn') on conflict do nothing;
  if not found then return json_build_object('result', 'already'); end if;
  update members set points = points + pts, lifetime = lifetime + pts where id = coalesce(p.member_id, p.guest_member);
  return json_build_object('result', 'earned', 'points', pts);
end $$;

alter table members enable row level security;
alter table member_points enable row level security;
alter table receipt_emails enable row level security;

revoke all on function rm_points_for_payment(uuid) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function rm_points_for_payment(uuid) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function rm_points_for_payment(uuid) to service_role';
  end if;
end $$;

-- Each restaurant's own keys for online payments (Razorpay) and emailed receipts (Resend).
-- Only the server reads them; the owner can replace them but never read them back.
create table if not exists restaurant_secrets (
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  key text not null check (key in ('razorpay_key_id', 'razorpay_key_secret', 'razorpay_webhook_secret', 'resend_api_key', 'receipt_from')),
  value text not null,
  updated_at timestamptz not null default now(),
  primary key (restaurant_id, key)
);
alter table restaurant_secrets enable row level security;
