-- Seed the CachedChannelLibrary: two example channels, each with realistic videos
-- (the input to the live autopsy) plus a prebaked autopsy + plan (the A5 safety net).

insert into cached_channels (slug, handle, url, title, subscriber_count, is_example, videos, prebaked_autopsy, prebaked_plan)
values
(
  'peakperformer',
  '@PeakPerformer',
  'https://youtube.com/@PeakPerformer',
  'Peak Performer',
  '1.21M',
  true,
  $json$[
    {"id":"vid_01","title":"My honest thoughts on motivation","views":41200,"likes":1900,"comments":210,"publishedAt":"2026-03-02","durationSec":640,"transcriptSnippet":"Hey everyone, welcome back. Today I just wanted to talk a little about how I've been feeling lately and motivation in general..."},
    {"id":"vid_02","title":"7 morning habits that rewired my brain","views":1480000,"likes":92000,"comments":5400,"publishedAt":"2026-03-09","durationSec":712,"transcriptSnippet":"Habit number one starts before you even open your eyes. By the end of this video you'll have all seven, and number four doubled my focus..."},
    {"id":"vid_03","title":"A quick life update","views":53000,"likes":2400,"comments":180,"publishedAt":"2026-03-16","durationSec":520,"transcriptSnippet":"So a lot has happened this month, let me catch you up on everything going on..."},
    {"id":"vid_04","title":"I tried the 5AM club for 30 days (shocking)","views":2310000,"likes":141000,"comments":8800,"publishedAt":"2026-03-23","durationSec":840,"transcriptSnippet":"Day one I almost quit. I did not expect what happened by day twelve. Here is exactly what 30 days of 5AM mornings did to me..."},
    {"id":"vid_05","title":"Thoughts on discipline","views":47800,"likes":2100,"comments":160,"publishedAt":"2026-03-30","durationSec":495,"transcriptSnippet":"Discipline is something I think about a lot, let me share some reflections..."},
    {"id":"vid_06","title":"3 books that completely changed how I think","views":1180000,"likes":76000,"comments":4100,"publishedAt":"2026-04-06","durationSec":668,"transcriptSnippet":"The first book I almost didn't finish. By the third one my whole framework flipped. Here are the three..."},
    {"id":"vid_07","title":"Why you feel tired all the time (the real reason)","views":1920000,"likes":118000,"comments":7300,"publishedAt":"2026-04-13","durationSec":756,"transcriptSnippet":"You're going to want to hear this. The real reason isn't sleep. Stay until minute four because that's where it clicks..."},
    {"id":"vid_08","title":"Some updates and a thank you","views":38900,"likes":1700,"comments":140,"publishedAt":"2026-04-20","durationSec":430,"transcriptSnippet":"Just wanted to say thanks and share a few small updates with you all..."}
  ]$json$::jsonb,
  $json$ {"patterns":[
    {"id":"01","tag":"TITLE","claim":"Your 4 breakouts all open the title with a number or a curiosity bracket — your flops open with hedging words ('thoughts on', 'a quick update').","metric":"+312%","unit":"vs channel avg views","dir":"up","detail":"Winners: '7 morning habits', '3 books', 'I tried...(shocking)'. Flops: 'My honest thoughts on...', 'A quick life update'.","evidenceVideoIds":["vid_02","vid_04","vid_06","vid_07"]},
    {"id":"02","tag":"HOOK","claim":"Winners plant an open loop in the first 8 seconds ('I did not expect what happened by day twelve'); flops front-load throat-clearing context.","metric":"+58%","unit":"est. avg view duration","dir":"up","detail":"Flop intros average ~15s of 'let me catch you up' before any payoff.","evidenceVideoIds":["vid_04","vid_07","vid_02"]},
    {"id":"03","tag":"PROMISE","claim":"Breakouts name a concrete, countable payoff ('rewired my brain', 'changed how I think'); flops promise vague 'reflections'.","metric":"2.9x","unit":"likes-per-1k-views","dir":"up","detail":"Specific transformation promises convert ~3x better into likes than reflective titles.","evidenceVideoIds":["vid_02","vid_06","vid_04"]}
  ]} $json$::jsonb,
  $json$ {"nextWeek":[
    {"day":"MON","hook":"7 evening habits that fix a tired morning","scriptOutline":"Cold-open the worst habit, count down 7 with proof clips, save the best for #4.","thumbnailConcept":"Tight face close-up, giant '7', dark-to-light split","postTime":"16:00","basedOnPattern":"01"},
    {"day":"TUE","hook":"I quit caffeine for 30 days (didn't expect this)","scriptOutline":"Open loop on day 12, compress the month, reveal the unexpected turn.","thumbnailConcept":"Reaction face + crossed-out coffee cup","postTime":"17:30","basedOnPattern":"02"},
    {"day":"WED","hook":"3 frameworks that rewired how I focus","scriptOutline":"Number hook, 3 fast frameworks, best one last, CTA to try.","thumbnailConcept":"Face + single bold '3', high-contrast bg","postTime":"16:30","basedOnPattern":"03"},
    {"day":"THU","hook":"The real reason you procrastinate","scriptOutline":"Tease the real reason, debunk the obvious one, land it at minute 4.","thumbnailConcept":"Close-up, wide eyes, one red word","postTime":"18:00","basedOnPattern":"02"},
    {"day":"FRI","hook":"5 books that changed my decisions","scriptOutline":"Number + transformation promise, 5 books, the third flips your view.","thumbnailConcept":"Face + 3 stacked books, big '5'","postTime":"17:00","basedOnPattern":"01"},
    {"day":"SAT","hook":"I tried 'monk mode' for a week","scriptOutline":"Open loop on the hardest day, montage the week, concrete results.","thumbnailConcept":"Determined face, calendar '7'","postTime":"11:00","basedOnPattern":"02"},
    {"day":"SUN","hook":"3 habits that doubled my deep work","scriptOutline":"Promise a countable payoff, 3 before/afters, recap.","thumbnailConcept":"Split before/after, big '3'","postTime":"10:00","basedOnPattern":"03"}
  ]} $json$::jsonb
),
(
  'buildwithcode',
  '@BuildWithCode',
  'https://youtube.com/@BuildWithCode',
  'Build With Code',
  '542K',
  true,
  $json$[
    {"id":"vid_01","title":"Some thoughts on the new framework","views":22100,"likes":900,"comments":120,"publishedAt":"2026-02-28","durationSec":900,"transcriptSnippet":"I've been playing with this for a bit and wanted to share some general thoughts and impressions..."},
    {"id":"vid_02","title":"I built a SaaS in 7 days (full process)","views":740000,"likes":41000,"comments":3200,"publishedAt":"2026-03-07","durationSec":1320,"transcriptSnippet":"By the end it was making money. Day 3 nearly broke me. Here's the entire build, start to finish..."},
    {"id":"vid_03","title":"Quick update on the channel","views":18700,"likes":640,"comments":70,"publishedAt":"2026-03-14","durationSec":410,"transcriptSnippet":"Hey all, small update on what's coming and a bit of housekeeping..."},
    {"id":"vid_04","title":"I rebuilt my startup's stack for $0 (it works)","views":1020000,"likes":63000,"comments":4900,"publishedAt":"2026-03-21","durationSec":1185,"transcriptSnippet":"Everyone said this wouldn't scale. Watch what happens at the load test. Full migration to a zero-cost stack..."},
    {"id":"vid_05","title":"My take on clean code","views":26400,"likes":1100,"comments":150,"publishedAt":"2026-03-28","durationSec":740,"transcriptSnippet":"Clean code means different things to different people, here are some reflections from my career..."},
    {"id":"vid_06","title":"5 VS Code tricks that feel illegal","views":880000,"likes":58000,"comments":3700,"publishedAt":"2026-04-04","durationSec":612,"transcriptSnippet":"Trick number five I only found last month. Stick around, the last one changed my whole workflow..."},
    {"id":"vid_07","title":"I shipped an app live on stream (it broke)","views":690000,"likes":39000,"comments":5100,"publishedAt":"2026-04-11","durationSec":1410,"transcriptSnippet":"Everything was fine until it wasn't. You're going to want to see the moment it all fell apart at minute eight..."},
    {"id":"vid_08","title":"Reflections on 5 years of coding","views":31200,"likes":1500,"comments":210,"publishedAt":"2026-04-18","durationSec":820,"transcriptSnippet":"Five years in, here are some loose thoughts and lessons I've gathered along the way..."}
  ]$json$::jsonb,
  $json$ {"patterns":[
    {"id":"01","tag":"FORMAT","claim":"Every breakout is a build-in-public 'I built/rebuilt/shipped X' story; flops are opinion essays ('my take on', 'some thoughts').","metric":"+34x","unit":"vs flop median views","dir":"up","detail":"Project videos average ~830k views; opinion videos average ~24k. Format is the single biggest lever.","evidenceVideoIds":["vid_02","vid_04","vid_07"]},
    {"id":"02","tag":"TITLE","claim":"Winners pair a number or constraint with a contrarian payoff ('for $0 (it works)', '5 tricks that feel illegal'); flops use soft 'thoughts/update' titles.","metric":"+289%","unit":"vs channel avg views","dir":"up","detail":"Constraint + 'it works/illegal' framing outperforms reflective titles by ~3x.","evidenceVideoIds":["vid_04","vid_06","vid_02"]},
    {"id":"03","tag":"HOOK","claim":"Winners point to a specific in-video moment ('watch what happens at the load test', 'minute eight'); flops have no anchored payoff.","metric":"+61%","unit":"est. avg view duration","dir":"up","detail":"Naming the exact timestamp of the payoff lifts retention past the 50% mark.","evidenceVideoIds":["vid_04","vid_07","vid_06"]}
  ]} $json$::jsonb,
  $json$ {"nextWeek":[
    {"day":"MON","hook":"I built a full app in one weekend","scriptOutline":"Tease the shipped result, day-by-day build, the part that nearly broke it.","thumbnailConcept":"Face + one screen, big 'WEEKEND', green check","postTime":"16:00","basedOnPattern":"01"},
    {"day":"TUE","hook":"I cut my cloud bill to $0 (here's how)","scriptOutline":"Constraint hook, the migration, the load test that proves it works.","thumbnailConcept":"Shocked face + '$0' + falling graph","postTime":"17:30","basedOnPattern":"02"},
    {"day":"WED","hook":"5 terminal tricks that feel illegal","scriptOutline":"Number hook, 5 fast demos, the last one changed my workflow.","thumbnailConcept":"Face + terminal, bold '5', neon accent","postTime":"16:30","basedOnPattern":"02"},
    {"day":"THU","hook":"I shipped to prod live (watch minute 9)","scriptOutline":"Anchor the payoff timestamp up front, the live build, the break + fix.","thumbnailConcept":"Tense face, red 'LIVE', clock at 9:00","postTime":"18:00","basedOnPattern":"03"},
    {"day":"FRI","hook":"I rebuilt my SaaS in 7 days","scriptOutline":"Project format, day-by-day, the day it nearly died, the result.","thumbnailConcept":"Face + 'DAY 7', progress bar","postTime":"17:00","basedOnPattern":"01"},
    {"day":"SAT","hook":"This config makes any app 3x faster","scriptOutline":"Constraint + payoff, the change, the benchmark moment.","thumbnailConcept":"Face + '3x', before/after bars","postTime":"11:00","basedOnPattern":"02"},
    {"day":"SUN","hook":"I automated my whole deploy (watch the end)","scriptOutline":"Anchor the reveal at the end, the pipeline build, the one-click finish.","thumbnailConcept":"Face + pipeline diagram, 'ONE CLICK'","postTime":"10:00","basedOnPattern":"03"}
  ]} $json$::jsonb
);
