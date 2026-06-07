// AI·MCN — analyze edge function
// AnalysisController + YouTubeGateway(cache) + ClaudeGateway(autopsy)
// POST { channelUrl } -> { channel, videos, autopsy:{patterns:[{id,tag,claim,metric,unit,dir,detail,evidenceVideoIds}]}, source }
import { createClient } from 'npm:@insforge/sdk';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const OPENROUTER_KEY = Deno.env.get('OPENROUTER_API_KEY');
const AUTOPSY_MODEL = 'anthropic/claude-opus-4.8';
const SCORES_MODEL = 'anthropic/claude-sonnet-4.6'; // cheaper/faster model for the per-video factor scoring
const YT_KEY = Deno.env.get('YOUTUBE_API_KEY');

// The shared viral factors + the default formula we ship ("what we think is best").
const FACTORS = ['hook', 'retention', 'pacing', 'emotion', 'trendjacking', 'lengthfit', 'timing'] as const;
type Factor = (typeof FACTORS)[number];
const DEFAULT_FORMULA: Record<Factor, number> = { hook: 28, retention: 20, pacing: 12, emotion: 12, trendjacking: 14, lengthfit: 9, timing: 5 };

// some models wrap JSON in ```json ... ``` fences despite response_format
function stripFence(s: string): string {
  const m = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (m ? m[1] : s).trim();
}

// --- entity helpers ---------------------------------------------------------
function median(nums: number[]): number {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// Age-aware pace: views/day since publish, scored against the channel's median pace. Raw views
// reward older videos, so the autopsy reasons on this multiple instead (a fresh breakout wins).
function scorePace(videos: any[]): Map<string, { ageDays: number; vpd: number; multiple: number }> {
  const now = Date.now();
  const rows = videos.map((v) => {
    const published = Date.parse(v.publishedAt);
    const ageDays = Number.isFinite(published) ? Math.max(1, (now - published) / 86_400_000) : 1;
    return { id: v.id, ageDays, vpd: (Number(v.views) || 0) / ageDays };
  });
  const medVpd = median(rows.map((r) => r.vpd)) || 1;
  return new Map(rows.map((r) => [r.id, { ageDays: r.ageDays, vpd: r.vpd, multiple: r.vpd / medVpd }]));
}

// Video.toAnalysisSummary() — degrades gracefully when transcript is missing (A4).
// Includes age-normalized pace so Claude separates winners by daily rate, not raw totals.
function toAnalysisSummary(v: any, pace?: { ageDays: number; vpd: number; multiple: number }) {
  const hasTranscript = !!v.transcriptSnippet;
  return {
    id: v.id,
    title: v.title,
    views: v.views,
    likes: v.likes,
    comments: v.comments,
    publishedAt: v.publishedAt,
    durationSec: v.durationSec,
    ageDays: pace ? Math.round(pace.ageDays) : undefined,
    viewsPerDay: pace ? Math.round(pace.vpd) : undefined,
    paceMultiple: pace ? Number(pace.multiple.toFixed(2)) : undefined,
    hook: hasTranscript ? v.transcriptSnippet : '(transcript unavailable — metadata only)',
  };
}

// Pattern.isQuantifiedAndComparative() — A3 guardrail predicate
function isQuantifiedAndComparative(p: any): boolean {
  if (!p || typeof p.claim !== 'string' || typeof p.metric !== 'string') return false;
  const hasNumber = /\d/.test(p.metric) || /\d/.test(p.claim);
  const comparativeWord =
    /\b(vs|versus|than|compared|whereas|while|but|flop|winner|breakout|average|avg|outperform|more|less|higher|lower|x\b)\b/i.test(
      (p.claim + ' ' + (p.detail ?? '') + ' ' + (p.unit ?? '')),
    );
  const hasEvidence = Array.isArray(p.evidenceVideoIds) && p.evidenceVideoIds.length > 0;
  return hasNumber && comparativeWord && hasEvidence;
}

const AUTOPSY_SCHEMA = `Return ONLY valid JSON, no prose, of the form:
{"patterns":[{"id":"01","tag":"HOOK|RETENTION|PACING|EMOTION|TRENDJACKING|LENGTHFIT|TIMING","claim":"<one quantified, COMPARATIVE sentence: what winners do that flops don't>","metric":"<e.g. +312% , 2.4x , +58%>","unit":"<what the metric measures, e.g. vs channel avg views>","dir":"up","detail":"<one supporting sentence naming specific winners vs flops>","evidenceVideoIds":["vid_xx","vid_yy"]}]}
Rules: 3 to 4 patterns. Each pattern's "tag" MUST be the single viral factor it is about, from exactly this set: HOOK (first-3s open loop), RETENTION (holding the first 30s), PACING (density/cut rhythm), EMOTION (emotional charge/curiosity), TRENDJACKING (riding a current trend/format), LENGTHFIT (duration fits the format/payoff), TIMING (post-timing/recency). EVERY claim MUST be (a) quantified with a number and (b) comparative (winners vs flops), and (c) cite 2+ evidence video ids that exist in the input. Never output generic advice like "post consistently" or "improve quality".`;

async function callAutopsy(summaries: any[], channelTitle: string, strict: boolean) {
  const sys =
    'You are an elite YouTube growth analyst. You run a COMPARATIVE autopsy across a channel\'s videos, ' +
    'contrasting the winners against the flops, and surface non-obvious, verifiably-true, quantified patterns. ' +
    (strict
      ? 'CRITICAL: a previous attempt produced generic or non-comparative claims. Every single pattern must explicitly contrast winners vs flops with a concrete number and cite real evidence video ids. '
      : '') +
    AUTOPSY_SCHEMA;
  const user =
    `Channel: ${channelTitle}\n` +
    'Here are the videos. Rank winners vs flops by `paceMultiple` (views/day vs the channel median, ' +
    'age-normalized) — NOT by raw view totals, since older videos accumulate more views just from age. ' +
    'A high paceMultiple (>~2) is a winner; a low one (<~0.5) is a flop. Find the patterns that separate them.\n\n' +
    JSON.stringify(summaries);

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${OPENROUTER_KEY}`,
      'Content-Type': 'application/json',
      'X-Title': 'AI-MCN',
    },
    body: JSON.stringify({
      model: AUTOPSY_MODEL,
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: user },
      ],
      response_format: { type: 'json_object' },
      max_tokens: 2000,
    }),
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const content = stripFence(data?.choices?.[0]?.message?.content ?? '{}');
  const parsed = JSON.parse(content);
  const patterns = Array.isArray(parsed.patterns) ? parsed.patterns : [];
  // normalize ids
  return patterns.map((p: any, i: number) => ({
    id: p.id ?? String(i + 1).padStart(2, '0'),
    tag: (p.tag ?? 'PATTERN').toString().toUpperCase(),
    claim: p.claim ?? '',
    metric: p.metric ?? '',
    unit: p.unit ?? '',
    dir: p.dir === 'down' ? 'down' : 'up',
    detail: p.detail ?? '',
    evidenceVideoIds: Array.isArray(p.evidenceVideoIds) ? p.evidenceVideoIds : [],
  }));
}

// --- per-video factor scoring -------------------------------------------------
// Scores every video 0..100 on each viral factor so the client can show a profile and the user
// can pick videos to clone (which re-derives the formula). Runs in parallel with the autopsy.
const SCORES_SCHEMA = `Return ONLY valid JSON, no prose, of the form:
{"scores":{"<videoId>":{"hook":0-100,"retention":0-100,"pacing":0-100,"emotion":0-100,"trendjacking":0-100,"lengthfit":0-100,"timing":0-100}}}
Factors: hook=strength of the first-3s open loop; retention=how well it likely holds the first 30s; pacing=density/cut rhythm vs the channel's norm; emotion=emotional charge/curiosity; trendjacking=how well it rides a current trend/format/topic; lengthfit=how well the duration fits the format and payoff; timing=post-timing/recency fit. Score EVERY provided video id. A bigger paceMultiple should generally mean higher scores on the factors that video exemplifies.`;

function clampScores(raw: any): Record<Factor, number> {
  const s: Record<Factor, number> = { hook: 0, retention: 0, pacing: 0, emotion: 0, trendjacking: 0, lengthfit: 0, timing: 0 };
  if (raw && typeof raw === 'object') for (const k of FACTORS) s[k] = Math.max(0, Math.min(100, Math.round(Number(raw[k] ?? 0))));
  return s;
}

async function callFactorScores(summaries: any[], channelTitle: string): Promise<Record<string, Record<Factor, number>>> {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${OPENROUTER_KEY}`, 'Content-Type': 'application/json', 'X-Title': 'AI-MCN' },
    body: JSON.stringify({
      model: SCORES_MODEL,
      messages: [
        { role: 'system', content: 'You score YouTube videos on the factors that drive virality. ' + SCORES_SCHEMA },
        { role: 'user', content: `Channel: ${channelTitle}\nVideos:\n${JSON.stringify(summaries)}` },
      ],
      response_format: { type: 'json_object' },
      max_tokens: 1500,
    }),
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const parsed = JSON.parse(stripFence(data?.choices?.[0]?.message?.content ?? '{}'));
  const raw = parsed?.scores ?? {};
  const out: Record<string, Record<Factor, number>> = {};
  for (const v of summaries) out[v.id] = clampScores(raw[v.id]);
  return out;
}

// Heuristic factor scores from metadata alone — the server-side safety net so videos always
// carry a profile even if the scoring model call fails (mirrors the client fallback).
function heuristicFactorScores(v: any, pace?: { multiple: number }, medianDurationSec = 0): Record<Factor, number> {
  const title: string = String(v.title ?? '');
  const mult = pace?.multiple ?? 1;
  const paceScore = Math.max(8, Math.min(100, Math.round(40 + Math.log2(Math.max(mult, 0.1)) * 22)));
  const hasNumber = /\d/.test(title);
  const hasBracket = /[\(\[]/.test(title);
  const titleScore = Math.min(100, 45 + (hasNumber ? 25 : 0) + (hasBracket ? 18 : 0) + (title.length <= 55 ? 8 : 0));
  const views = Number(v.views) || 0;
  const engagement = views ? (Number(v.likes || 0) + Number(v.comments || 0)) / views : 0;
  const emotionScore = Math.max(10, Math.min(100, Math.round(engagement * 1600 + (hasBracket ? 12 : 0))));
  const dur = Number(v.durationSec) || 0;
  const pacingScore = medianDurationSec && dur ? Math.max(20, Math.min(100, Math.round(100 - (Math.abs(dur - medianDurationSec) / medianDurationSec) * 60))) : 55;
  return {
    hook: paceScore,
    retention: Math.round((paceScore + emotionScore) / 2),
    pacing: pacingScore,
    emotion: emotionScore,
    trendjacking: Math.round((paceScore + titleScore) / 2),
    lengthfit: pacingScore,
    timing: Math.max(15, Math.min(90, paceScore - 10)),
  };
}

// --- YouTubeGateway (live) ----------------------------------------------------
// resolveChannel + fetchRecentVideos, all under a single ~4s deadline (A1).
function parseChannelInput(url: string): { type: 'id' | 'handle' | 'username'; value: string } | null {
  const s = url.trim();
  let m = s.match(/channel\/(UC[\w-]{20,})/i);
  if (m) return { type: 'id', value: m[1] };
  m = s.match(/(?:youtube\.com\/)?@([A-Za-z0-9._-]+)/);
  if (m) return { type: 'handle', value: m[1] };
  m = s.match(/youtube\.com\/(?:c\/|user\/)([A-Za-z0-9._-]+)/i);
  if (m) return { type: 'username', value: m[1] };
  m = s.match(/^@?([A-Za-z0-9._-]+)$/);
  if (m) return { type: 'handle', value: m[1] };
  return null;
}

async function ytGet(path: string, params: Record<string, string | number>, signal: AbortSignal) {
  const u = new URL('https://www.googleapis.com/youtube/v3/' + path);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
  u.searchParams.set('key', YT_KEY as string);
  const r = await fetch(u.toString(), { signal });
  if (!r.ok) throw new Error(`yt_${r.status}: ${(await r.text()).slice(0, 160)}`); // 403 = quota/forbidden
  return r.json();
}

function isoToSec(iso: string): number {
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || '');
  if (!m) return 0;
  return (+(m[1] || 0)) * 3600 + (+(m[2] || 0)) * 60 + (+(m[3] || 0));
}

// Returns { channel, videos } from the live API, or null on miss/quota/timeout (A1 -> cache).
async function tryLiveFetch(channelUrl: string): Promise<{ channel: any; videos: any[] } | null> {
  if (!YT_KEY) return null;
  const parsed = parseChannelInput(channelUrl);
  if (!parsed) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const chParams: Record<string, string> = { part: 'snippet,contentDetails,statistics' };
    if (parsed.type === 'id') chParams.id = parsed.value;
    else if (parsed.type === 'handle') chParams.forHandle = '@' + parsed.value;
    else chParams.forUsername = parsed.value;
    let chResp = await ytGet('channels', chParams, ctrl.signal);
    let item = chResp.items?.[0];
    if (!item && parsed.type !== 'id') {
      // username miss -> try as a handle before giving up
      chResp = await ytGet('channels', { part: 'snippet,contentDetails,statistics', forHandle: '@' + parsed.value }, ctrl.signal);
      item = chResp.items?.[0];
    }
    const uploads = item?.contentDetails?.relatedPlaylists?.uploads;
    if (!uploads) return null;
    const pl = await ytGet('playlistItems', { part: 'contentDetails', maxResults: 20, playlistId: uploads }, ctrl.signal);
    const ids: string[] = (pl.items ?? []).map((i: any) => i.contentDetails?.videoId).filter(Boolean);
    if (ids.length < 4) return null;
    const vresp = await ytGet('videos', { part: 'snippet,statistics,contentDetails', id: ids.join(',') }, ctrl.signal);
    const videos = (vresp.items ?? []).map((v: any) => ({
      id: v.id,
      title: v.snippet?.title ?? '(untitled)',
      views: Number(v.statistics?.viewCount ?? 0),
      likes: Number(v.statistics?.likeCount ?? 0),
      comments: Number(v.statistics?.commentCount ?? 0),
      durationSec: isoToSec(v.contentDetails?.duration),
      publishedAt: v.snippet?.publishedAt ?? '',
      // YouTube Data API exposes no transcript -> toAnalysisSummary() degrades (A4)
    }));
    if (videos.length < 4) return null;
    return {
      channel: {
        handle: item.snippet?.customUrl ?? ('@' + String(item.snippet?.title ?? '').replace(/\s+/g, '')),
        title: item.snippet?.title ?? '',
        url: channelUrl,
        subscriberCount: Number(item.statistics?.subscriberCount ?? 0),
      },
      videos,
    };
  } catch (_e) {
    return null; // A1: timeout / quota / any error -> caller falls back to cache
  } finally {
    clearTimeout(timer);
  }
}

export default async function (req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  let channelUrl = '';
  try {
    ({ channelUrl } = await req.json());
  } catch {
    return json({ error: 'invalid body' }, 400);
  }
  if (!channelUrl) return json({ error: 'channelUrl required' }, 400);

  const client = createClient({
    baseUrl: Deno.env.get('INSFORGE_BASE_URL'),
    anonKey: Deno.env.get('ANON_KEY'),
  });

  // --- resolve channel: LIVE YouTube first, cached channel as the A1 fallback ---
  const needle = channelUrl.toLowerCase();
  const { data: cached } = await client.database.from('cached_channels').select('*');
  const match =
    (cached ?? []).find((c: any) =>
      [c.slug, c.handle, c.url, c.title].some((f: string) => f && needle.includes(f.toLowerCase().replace('@', ''))),
    ) ?? null;

  // Known example channels are curated demo fixtures (each with a pre-baked autopsy as the
  // safety net), so we serve them from cache; any OTHER channel is fetched LIVE from YouTube
  // (~4s deadline; quota/error/too-few -> A2). Deterministic demo + real pastes go live.
  let channel: any;
  let videos: any[];
  let dataOrigin: 'youtube' | 'cache';
  if (match) {
    channel = {
      handle: match.handle,
      title: match.title,
      url: match.url,
      subscriberCount: match.subscriber_count,
      analyzed: (match.videos ?? []).length,
    };
    videos = match.videos ?? [];
    dataOrigin = 'cache';
  } else {
    // A1: live fetch (≤4s); quota/error/too-few videos -> null -> A2 below.
    const live = await tryLiveFetch(channelUrl);
    if (live && live.videos.length >= 4) {
      channel = { ...live.channel, analyzed: live.videos.length };
      videos = live.videos;
      dataOrigin = 'youtube';
    } else {
      // A2: invalid/unknown channel (and nothing cached) -> friendly error + example buttons
      const examples = (cached ?? [])
        .filter((c: any) => c.is_example)
        .map((c: any) => ({ handle: c.handle, url: c.url, title: c.title, subscriberCount: c.subscriber_count }));
      return json(
        { error: 'channel_not_found', message: "Couldn't analyze that channel. Try one of these example channels:", examples },
        404,
      );
    }
  }
  const pace = scorePace(videos); // age-normalized views/day, scored vs the channel median
  const summaries = videos.map((v) => toAnalysisSummary(v, pace.get(v.id))); // A4 degrade happens here
  const medianDurationSec = median(videos.map((v) => Number(v.durationSec) || 0).filter((d) => d > 0));
  // expose the same pace fields on the returned videos so the client can render server-consistent scores
  videos = videos.map((v) => {
    const p = pace.get(v.id);
    return p ? { ...v, viewsPerDay: Math.round(p.vpd), paceMultiple: Number(p.multiple.toFixed(2)) } : v;
  });

  // Per-video factor scores, in parallel with the autopsy. Falls back to a metadata heuristic so
  // every video always carries a profile (the client can pick videos to clone -> derive a formula).
  const scoresPromise: Promise<Record<string, Record<Factor, number>>> = (async () => {
    try {
      if (!OPENROUTER_KEY) throw new Error('no key');
      return await callFactorScores(summaries, channel.title);
    } catch (_) {
      const out: Record<string, Record<Factor, number>> = {};
      for (const v of videos) out[v.id] = heuristicFactorScores(v, pace.get(v.id), medianDurationSec);
      return out;
    }
  })();

  // --- comparative autopsy via Claude, with A3 guardrail + A5 retry-once ---
  let patterns: any[] = [];
  let source = 'live';
  try {
    if (!OPENROUTER_KEY) throw new Error('no OPENROUTER_API_KEY');
    patterns = await callAutopsy(summaries, channel.title, false);

    // A3: every pattern must be quantified AND comparative
    if (patterns.filter(isQuantifiedAndComparative).length < patterns.length) {
      const strict = await callAutopsy(summaries, channel.title, true);
      patterns = strict;
    }
    patterns = patterns.filter(isQuantifiedAndComparative);
    if (patterns.length === 0) throw new Error('all patterns failed guardrail');
  } catch (_e1) {
    // A5: retry once, then fall back to the prebaked autopsy (cached channels ship one)
    try {
      if (!OPENROUTER_KEY) throw new Error('no key');
      patterns = (await callAutopsy(summaries, channel.title, true)).filter(isQuantifiedAndComparative);
      if (patterns.length === 0) throw new Error('retry empty');
    } catch (_e2) {
      // A5 final safety net: cached channels ship a pre-baked autopsy; a live channel has none.
      if (dataOrigin === 'cache' && match?.prebaked_autopsy?.patterns?.length) {
        patterns = match.prebaked_autopsy.patterns;
        source = 'cached';
      } else {
        return json({ error: 'analysis_unavailable', message: 'Analysis temporarily unavailable — please try again.' }, 503);
      }
    }
  }

  const autopsy = { patterns };

  // attach per-video factor scores (awaited here so it overlaps the autopsy latency above)
  const scoresById = await scoresPromise;
  videos = videos.map((v) => ({ ...v, scores: scoresById[v.id] }));

  // best-effort persist (never blocks the response)
  try {
    await client.database.from('analyses').insert([
      { channel_url: channelUrl, source, channel, videos, autopsy, formula: DEFAULT_FORMULA, scores: scoresById },
    ]);
  } catch (_) { /* ignore */ }

  return json({ channel, videos, autopsy, source, defaultFormula: DEFAULT_FORMULA });
}
