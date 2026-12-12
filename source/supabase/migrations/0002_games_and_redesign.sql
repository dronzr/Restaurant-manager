-- Games, table challenges and the redesigned screens.

-- Restaurant settings
alter table restaurants
  add column if not exists address text not null default '',
  add column if not exists games_on boolean not null default true,
  add column if not exists games text[] not null default '{quiz,memory,ttt}',
  add column if not exists challenges_on boolean not null default true,
  add column if not exists prize text not null default '',
  add column if not exists prize_time text not null default '22:00' check (prize_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  add column if not exists pause_on_food boolean not null default true,
  add column if not exists google_review_url text not null default '';

-- Table sessions: optional name, per-table order checks, team name for challenges
alter table table_sessions
  add column if not exists label text not null default '',
  add column if not exists confirm_all boolean not null default false,
  add column if not exists team text not null default '',
  add column if not exists no_challenges boolean not null default false,
  add column if not exists looking_until timestamptz;

-- Call notes and per-dish thumbs on reviews
alter table service_calls add column if not exists note text not null default '';
alter table reviews add column if not exists dish_votes jsonb not null default '{}';

-- One quiz game. The server keeps the answers and the timing, so scores can't be faked.
create table if not exists quiz_runs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  session_id uuid not null references table_sessions(id) on delete cascade,
  guest_id uuid not null references guests(id) on delete cascade,
  questions smallint[] not null,
  idx smallint not null default 0,
  shown_at timestamptz not null default now(),
  points integer not null default 0,
  streak smallint not null default 0,
  correct smallint not null default 0,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists quiz_runs_rest on quiz_runs (restaurant_id, created_at);
create index if not exists quiz_runs_guest on quiz_runs (guest_id);

-- Table vs table challenges
create table if not exists challenges (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  from_session uuid not null references table_sessions(id) on delete cascade,
  to_session uuid not null references table_sessions(id) on delete cascade,
  game text not null check (game in ('quiz', 'ttt', 'race')),
  status text not null default 'pending' check (status in ('pending', 'active', 'done', 'declined', 'expired', 'cancelled')),
  state jsonb not null default '{}',
  winner text check (winner in ('from', 'to', 'draw')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists challenges_from on challenges (from_session);
create index if not exists challenges_to on challenges (to_session);
create index if not exists challenges_rest on challenges (restaurant_id, created_at);

alter table quiz_runs enable row level security;
alter table challenges enable row level security;

-- A short label shown on a dish, such as Popular or Chef's pick
alter table menu_items add column if not exists label text not null default '';
