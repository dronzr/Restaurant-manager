-- Restaurant OS · initial schema
-- Every table has row-level security switched ON and no policies, so the browser
-- (anon key) can read or write nothing directly. All access goes through the app's
-- API routes, which use the service-role key and check the guest or staff cookie.


create table restaurants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),
  name text not null,
  tagline text not null default '',
  wifi_ssid text not null default '',
  wifi_pass text not null default '',
  confirm_every boolean not null default true,
  deal_on boolean not null default false,
  deal_item_id uuid,
  deal_price integer not null default 0 check (deal_price >= 0),
  created_at timestamptz not null default now()
);

create table staff (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  name text not null,
  role text not null check (role in ('manager', 'waiter', 'kitchen')),
  pin_hash text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on staff (restaurant_id) where active;

create table dining_tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  number integer not null check (number > 0),
  seats integer not null default 4 check (seats between 1 and 30),
  qr_token text not null,
  active boolean not null default true,
  unique (restaurant_id, number)
);

create table table_sessions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  table_id uuid not null references dining_tables(id) on delete cascade,
  party integer not null default 2 check (party between 1 and 30),
  join_code text not null check (join_code ~ '^[0-9]{4}$'),
  failed_attempts integer not null default 0,
  locked boolean not null default false,
  bill_requested boolean not null default false,
  opened_by uuid references staff(id),
  opened_at timestamptz not null default now(),
  closed_at timestamptz
);
-- at most one open session per table
create unique index one_open_session_per_table on table_sessions (table_id) where closed_at is null;
create index on table_sessions (restaurant_id, opened_at);

create table guests (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  session_id uuid not null references table_sessions(id) on delete cascade,
  name text not null,
  color text not null default '#A63D2F',
  device_id text not null,
  removed boolean not null default false,
  joined_at timestamptz not null default now()
);
create index on guests (session_id);

create table menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  category text not null,
  name text not null,
  description text not null default '',
  price_full integer not null check (price_full > 0),
  price_half integer check (price_half is null or price_half > 0),
  veg boolean not null default true,
  spice smallint not null default 0 check (spice between 0 and 3),
  allergens text[] not null default '{}',
  station text not null default 'curry',
  deal_eligible boolean not null default false,
  hidden boolean not null default false,
  sold_out boolean not null default false,
  photo_url text,
  sort integer not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index on menu_items (restaurant_id) where deleted_at is null;
alter table restaurants add constraint deal_item_fk foreign key (deal_item_id) references menu_items(id) on delete set null;

create table orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  session_id uuid not null references table_sessions(id) on delete cascade,
  guest_id uuid not null references guests(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  reject_reason text,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  confirmed_by text
);
create index on orders (session_id);
create index on orders (restaurant_id, created_at);

create table order_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  order_id uuid not null references orders(id) on delete cascade,
  menu_item_id uuid references menu_items(id) on delete set null,
  name text not null,
  portion text not null default 'full' check (portion in ('full', 'half')),
  qty integer not null check (qty between 1 and 50),
  unit_price integer not null check (unit_price >= 0),
  spice_pref text not null default '',
  note text not null default '',
  station text not null,
  is_deal boolean not null default false,
  status text not null default 'new' check (status in ('new', 'cooking', 'ready', 'served')),
  started_at timestamptz,
  ready_at timestamptz,
  served_at timestamptz
);
create index on order_items (order_id);

create table service_calls (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  session_id uuid not null references table_sessions(id) on delete cascade,
  guest_id uuid references guests(id) on delete set null,
  reason text not null,
  created_at timestamptz not null default now(),
  ack_by text,
  ack_at timestamptz,
  done_at timestamptz
);
create index on service_calls (restaurant_id) where done_at is null;

create table payments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  session_id uuid not null references table_sessions(id) on delete cascade,
  guest_id uuid references guests(id) on delete set null,
  amount integer not null check (amount > 0),
  tip integer not null default 0 check (tip >= 0),
  method text not null,
  status text not null check (status in ('pending', 'paid')),
  gateway_ref text,
  collected_by text,
  created_at timestamptz not null default now()
);
create index on payments (session_id);
create index on payments (restaurant_id, created_at);

create table reviews (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  session_id uuid not null references table_sessions(id) on delete cascade,
  guest_id uuid references guests(id) on delete set null,
  stars smallint not null check (stars between 1 and 5),
  tags text[] not null default '{}',
  comment text not null default '',
  created_at timestamptz not null default now()
);

create table alerts (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  table_id uuid references dining_tables(id) on delete set null,
  kind text not null check (kind in ('security', 'review')),
  message text not null,
  created_at timestamptz not null default now(),
  dismissed_at timestamptz
);
create index on alerts (restaurant_id) where dismissed_at is null;

create table quiz_scores (
  guest_id uuid primary key references guests(id) on delete cascade,
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  session_id uuid not null references table_sessions(id) on delete cascade,
  points integer not null default 0
);

-- Used for rate limits on table-code guesses and PIN logins.
create table attempts (
  id bigserial primary key,
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  kind text not null check (kind in ('join', 'login', 'bad_qr')),
  ip text not null default '',
  device_id text not null default '',
  session_id uuid,
  success boolean not null default false,
  created_at timestamptz not null default now()
);
create index on attempts (restaurant_id, kind, created_at);

-- Lock everything down: no policies = no direct access with the anon key.
alter table restaurants enable row level security;
alter table staff enable row level security;
alter table dining_tables enable row level security;
alter table table_sessions enable row level security;
alter table guests enable row level security;
alter table menu_items enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
alter table service_calls enable row level security;
alter table payments enable row level security;
alter table reviews enable row level security;
alter table alerts enable row level security;
alter table quiz_scores enable row level security;
alter table attempts enable row level security;

-- Public bucket for dish photos (uploads go through the owner API with the service key).
insert into storage.buckets (id, name, public) values ('menu-photos', 'menu-photos', true)
on conflict (id) do nothing;

-- Private server settings (signing secret, setup token, site address). Only the service role can read it.
create table app_config (key text primary key, value text not null);
alter table app_config enable row level security;
insert into app_config (key, value) values
  ('app_secret', encode(extensions.gen_random_bytes(48), 'base64')),
  ('setup_token', encode(extensions.gen_random_bytes(12), 'hex')),
  ('app_url', 'http://localhost:8080');
