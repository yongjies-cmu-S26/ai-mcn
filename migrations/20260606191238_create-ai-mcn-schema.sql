-- AI·MCN schema
-- cached_channels = CachedChannelLibrary (seeded examples + prebaked autopsy/plan = A1/A5 safety net)
-- analyses        = saved runs (live or cached)

create table if not exists cached_channels (
  id                uuid primary key default gen_random_uuid(),
  slug              text unique not null,
  handle            text not null,
  url               text not null,
  title             text not null,
  subscriber_count  text,
  thumbnail_url     text,
  is_example        boolean not null default true,
  videos            jsonb not null default '[]'::jsonb,
  prebaked_autopsy  jsonb,
  prebaked_plan     jsonb,
  created_at        timestamptz not null default now()
);

create table if not exists analyses (
  id           uuid primary key default gen_random_uuid(),
  channel_url  text not null,
  source       text not null default 'live',   -- 'live' | 'cached'
  channel      jsonb,
  videos       jsonb,
  autopsy      jsonb,
  next_week    jsonb,
  created_at   timestamptz not null default now()
);

create index if not exists analyses_created_at_idx on analyses (created_at desc);

alter table cached_channels enable row level security;
alter table analyses enable row level security;

-- Public, no-auth demo: examples are world-readable; analyses are world read/insert.
-- (No user data; writes happen from the edge functions with the anon key.)
create policy "cached_channels_public_read" on cached_channels for select using (true);
create policy "analyses_public_read"        on analyses        for select using (true);
create policy "analyses_public_insert"      on analyses        for insert with check (true);
