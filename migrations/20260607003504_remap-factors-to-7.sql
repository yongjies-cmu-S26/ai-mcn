-- Factor taxonomy changed to 7: hook, retention, pacing, emotion, trendjacking, lengthfit, timing
-- (dropped title/thumbnail, added trendjacking/lengthfit). Remap already-seeded rows so the
-- shared corpus profiles and saved formula versions speak the new factor language.
-- Idempotent: only touches rows still carrying the old "title" key.

update corpus_videos
set scores = jsonb_build_object(
  'hook',         coalesce(scores->'hook',      '60'::jsonb),
  'retention',    coalesce(scores->'retention', '60'::jsonb),
  'pacing',       coalesce(scores->'pacing',    '60'::jsonb),
  'emotion',      coalesce(scores->'emotion',   '60'::jsonb),
  'trendjacking', coalesce(scores->'timing',    '60'::jsonb),  -- old "timing" was trend/recency fit
  'lengthfit',    coalesce(scores->'pacing',    '60'::jsonb),  -- length fit tracks pacing/density
  'timing',       coalesce(scores->'timing',    '60'::jsonb)
)
where scores ? 'title';

-- Re-seed the two demo formula versions with the new 7-factor weights (each sums to 100).
delete from formulas where derived_from in ('default', 'selection') and weights ? 'title';
insert into formulas (label, weights, derived_from, note) values
('v1 · default', '{"hook":28,"retention":20,"pacing":12,"emotion":12,"trendjacking":14,"lengthfit":9,"timing":5}'::jsonb, 'default', 'Shipped default — balanced across the 7 viral factors.'),
('v2 · cloned @PeakPerformer winners', '{"hook":36,"retention":22,"pacing":8,"emotion":10,"trendjacking":16,"lengthfit":4,"timing":4}'::jsonb, 'selection', 'hook + trend-jacking up — leaned into first-3s open loops on trending formats.');
