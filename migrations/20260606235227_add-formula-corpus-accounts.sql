-- AI·MCN — self-evolving formula schema
-- formulas      = saved formula versions (Evolution: save & compare over time)
-- corpus_videos = shared viral-video corpus (Library) + topic-generated rows
-- accounts      = Matrix (original channel + cloned accounts and their status)

create table if not exists formulas (
  id               uuid primary key default gen_random_uuid(),
  label            text not null,
  weights          jsonb not null,                       -- {hook,retention,title,thumbnail,emotion,pacing,timing} ~sums 100
  derived_from     text not null default 'default',      -- 'default' | 'selection' | 'feedback'
  source_video_ids jsonb not null default '[]'::jsonb,
  channel_url      text,
  note             text,                                 -- changelog line, e.g. "hook up, pacing down"
  created_at       timestamptz not null default now()
);

create table if not exists corpus_videos (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  niche        text not null,
  format_tag   text not null,
  views        bigint,
  completion   numeric,        -- 0..1 watch-through
  like_rate    numeric,        -- 0..1 like/view
  shares       bigint,
  comments     bigint,
  duration_sec int,
  published_at date,
  scores       jsonb,          -- factor profile
  topic        text,           -- set when generated for a topic
  source       text not null default 'seed',  -- 'seed' | 'generated' | 'shared'
  created_at   timestamptz not null default now()
);

create table if not exists accounts (
  id                    uuid primary key default gen_random_uuid(),
  handle                text not null,
  angle                 text not null default '',
  parent_id             uuid references accounts(id),    -- null = original; set = cloned from that account
  formula_id            uuid references formulas(id),
  followers             bigint,
  views_14d             bigint,
  accuracy              numeric,   -- 0..1
  hit_rate              numeric,   -- 0..1
  avg_viral_probability numeric,   -- 0..100
  days_to_viral         int,
  status                text not null default 'cloned',  -- 'original' | 'cloned'
  created_at            timestamptz not null default now()
);

alter table analyses add column if not exists formula jsonb;
alter table analyses add column if not exists scores  jsonb;

create index if not exists corpus_videos_niche_idx  on corpus_videos (niche);
create index if not exists formulas_created_at_idx  on formulas (created_at desc);
create index if not exists accounts_parent_idx      on accounts (parent_id);

-- Public, no-auth demo: world-readable; writes happen from the edge functions with the anon key.
alter table formulas      enable row level security;
alter table corpus_videos enable row level security;
alter table accounts      enable row level security;

drop policy if exists "formulas_public_read"   on formulas;
drop policy if exists "formulas_public_insert" on formulas;
drop policy if exists "corpus_public_read"     on corpus_videos;
drop policy if exists "corpus_public_insert"   on corpus_videos;
drop policy if exists "accounts_public_read"   on accounts;
drop policy if exists "accounts_public_insert" on accounts;
drop policy if exists "accounts_public_update" on accounts;

create policy "formulas_public_read"   on formulas      for select using (true);
create policy "formulas_public_insert" on formulas      for insert with check (true);
create policy "corpus_public_read"     on corpus_videos for select using (true);
create policy "corpus_public_insert"   on corpus_videos for insert with check (true);
create policy "accounts_public_read"   on accounts      for select using (true);
create policy "accounts_public_insert" on accounts      for insert with check (true);
create policy "accounts_public_update" on accounts      for update using (true) with check (true);

-- ---------------------------------------------------------------------------
-- Seed the shared Library corpus (proven viral exemplars across niches).
insert into corpus_videos (title, niche, format_tag, views, completion, like_rate, shares, comments, duration_sec, published_at, scores, source) values
('I tried every productivity app for 30 days', 'productivity', 'before/after', 2410000, 0.58, 0.061, 41000, 8800, 720, '2026-02-12', '{"hook":88,"retention":82,"title":86,"thumbnail":80,"emotion":70,"pacing":78,"timing":62}'::jsonb, 'seed'),
('The 2-minute rule that fixed my focus', 'productivity', 'listicle', 1180000, 0.61, 0.072, 22000, 5100, 480, '2026-02-19', '{"hook":84,"retention":80,"title":82,"thumbnail":72,"emotion":66,"pacing":83,"timing":55}'::jsonb, 'seed'),
('Why your to-do list keeps failing', 'productivity', 'question hook', 940000, 0.55, 0.058, 14000, 6200, 540, '2026-03-01', '{"hook":86,"retention":74,"title":83,"thumbnail":70,"emotion":72,"pacing":71,"timing":58}'::jsonb, 'seed'),
('I quit my 9-5 with $0 saved (what happened)', 'solo-business', 'story', 3120000, 0.52, 0.066, 58000, 12400, 840, '2026-01-28', '{"hook":91,"retention":78,"title":89,"thumbnail":83,"emotion":88,"pacing":69,"timing":64}'::jsonb, 'seed'),
('How I made $10k with one Notion template', 'solo-business', 'before/after', 1760000, 0.57, 0.069, 33000, 7700, 660, '2026-02-08', '{"hook":85,"retention":79,"title":88,"thumbnail":78,"emotion":74,"pacing":75,"timing":60}'::jsonb, 'seed'),
('The boring business that prints money', 'solo-business', 'strong-conflict opener', 2230000, 0.5, 0.063, 47000, 9300, 600, '2026-02-22', '{"hook":90,"retention":76,"title":87,"thumbnail":81,"emotion":80,"pacing":72,"timing":66}'::jsonb, 'seed'),
('This $200 phone beats the flagships', 'mobile-tech', 'strong-conflict opener', 2870000, 0.49, 0.058, 52000, 14900, 510, '2026-03-05', '{"hook":89,"retention":75,"title":85,"thumbnail":88,"emotion":76,"pacing":80,"timing":84}'::jsonb, 'seed'),
('I used only a foldable for a week', 'mobile-tech', 'before/after', 1390000, 0.54, 0.061, 21000, 6600, 600, '2026-03-12', '{"hook":82,"retention":77,"title":80,"thumbnail":85,"emotion":68,"pacing":78,"timing":80}'::jsonb, 'seed'),
('The truth about phone camera specs', 'mobile-tech', 'question hook', 1020000, 0.51, 0.055, 12000, 7100, 540, '2026-03-18', '{"hook":80,"retention":72,"title":81,"thumbnail":79,"emotion":64,"pacing":74,"timing":78}'::jsonb, 'seed'),
('I did 100 pushups a day for a month', 'fitness', 'before/after', 4010000, 0.6, 0.075, 71000, 15200, 480, '2026-01-15', '{"hook":90,"retention":85,"title":86,"thumbnail":87,"emotion":83,"pacing":82,"timing":58}'::jsonb, 'seed'),
('The one stretch that fixed my back', 'fitness', 'listicle', 1610000, 0.63, 0.07, 26000, 4900, 360, '2026-02-02', '{"hook":83,"retention":81,"title":82,"thumbnail":76,"emotion":71,"pacing":84,"timing":54}'::jsonb, 'seed'),
('Why you are always tired (real reason)', 'health', 'question hook', 2540000, 0.56, 0.064, 39000, 11800, 600, '2026-02-18', '{"hook":88,"retention":79,"title":85,"thumbnail":74,"emotion":82,"pacing":73,"timing":61}'::jsonb, 'seed'),
('I invested $1000 in index funds (1 year)', 'finance', 'before/after', 1980000, 0.53, 0.059, 31000, 9100, 720, '2026-01-22', '{"hook":84,"retention":76,"title":86,"thumbnail":77,"emotion":70,"pacing":71,"timing":59}'::jsonb, 'seed'),
('The money mistake keeping you broke', 'finance', 'strong-conflict opener', 1340000, 0.5, 0.057, 19000, 8300, 540, '2026-02-14', '{"hook":87,"retention":73,"title":84,"thumbnail":75,"emotion":78,"pacing":70,"timing":57}'::jsonb, 'seed'),
('15-minute dinners that go viral', 'cooking', 'listicle', 2210000, 0.59, 0.073, 44000, 5600, 300, '2026-02-26', '{"hook":81,"retention":83,"title":80,"thumbnail":86,"emotion":69,"pacing":85,"timing":63}'::jsonb, 'seed'),
('I cooked like a 3-star chef for a week', 'cooking', 'story', 1450000, 0.55, 0.066, 23000, 4200, 540, '2026-03-08', '{"hook":83,"retention":78,"title":82,"thumbnail":84,"emotion":75,"pacing":79,"timing":56}'::jsonb, 'seed'),
('AI tools that feel illegal to know', 'ai-tools', 'listicle', 3460000, 0.52, 0.062, 88000, 17400, 600, '2026-03-02', '{"hook":89,"retention":77,"title":88,"thumbnail":82,"emotion":76,"pacing":81,"timing":90}'::jsonb, 'seed'),
('I let AI run my business for 7 days', 'ai-tools', 'before/after', 2090000, 0.5, 0.06, 51000, 12100, 720, '2026-03-14', '{"hook":86,"retention":74,"title":85,"thumbnail":80,"emotion":79,"pacing":75,"timing":88}'::jsonb, 'seed'),
('The dark side of going viral', 'creator', 'strong-conflict opener', 1270000, 0.54, 0.058, 17000, 7800, 600, '2026-02-20', '{"hook":85,"retention":76,"title":83,"thumbnail":73,"emotion":84,"pacing":72,"timing":60}'::jsonb, 'seed'),
('How I edit a video in 20 minutes', 'creator', 'before/after', 980000, 0.57, 0.064, 12000, 3900, 480, '2026-03-09', '{"hook":80,"retention":79,"title":79,"thumbnail":75,"emotion":66,"pacing":83,"timing":55}'::jsonb, 'seed');

-- Seed two formula versions so Evolution has something to compare immediately.
insert into formulas (label, weights, derived_from, note) values
('v1 · default', '{"hook":30,"retention":20,"title":16,"thumbnail":12,"emotion":10,"pacing":7,"timing":5}'::jsonb, 'default', 'Shipped default — balanced across factors.'),
('v2 · cloned @PeakPerformer winners', '{"hook":38,"retention":22,"title":14,"thumbnail":10,"emotion":9,"pacing":4,"timing":3}'::jsonb, 'selection', 'hook ↑, pacing ↓ — leaned into first-3s open-loop hooks.');

-- Seed the Matrix: one original channel + two cloned accounts that inherit the learnings.
with orig as (
  insert into accounts (handle, angle, status, followers, views_14d, accuracy, hit_rate, avg_viral_probability, days_to_viral)
  values ('@PeakPerformer', 'self-improvement', 'original', 1210000, 4200000, 0.71, 0.38, 64, 14)
  returning id
)
insert into accounts (handle, angle, parent_id, status, followers, views_14d, accuracy, hit_rate, avg_viral_probability, days_to_viral)
select v.handle, v.angle, orig.id, 'cloned', v.followers, v.views_14d, v.accuracy, v.hit_rate, v.avg, v.dtv
from orig, (values
  ('@PeakReels',  'short-form clips',  180000, 2600000, 0.69, 0.44, 71, 9),
  ('@PeakDeepDive','long-form essays',  54000,  410000, 0.66, 0.29, 58, 21)
) as v(handle, angle, followers, views_14d, accuracy, hit_rate, avg, dtv);
