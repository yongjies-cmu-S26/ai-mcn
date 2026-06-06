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

// some models wrap JSON in ```json ... ``` fences despite response_format
function stripFence(s: string): string {
  const m = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (m ? m[1] : s).trim();
}

// --- entity helpers ---------------------------------------------------------
// Video.toAnalysisSummary() — degrades gracefully when transcript is missing (A4)
function toAnalysisSummary(v: any) {
  const hasTranscript = !!v.transcriptSnippet;
  return {
    id: v.id,
    title: v.title,
    views: v.views,
    likes: v.likes,
    comments: v.comments,
    publishedAt: v.publishedAt,
    durationSec: v.durationSec,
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
{"patterns":[{"id":"01","tag":"TITLE|THUMBNAIL|HOOK|FORMAT|TIMING|PROMISE","claim":"<one quantified, COMPARATIVE sentence: what winners do that flops don't>","metric":"<e.g. +312% , 2.4x , +58%>","unit":"<what the metric measures, e.g. vs channel avg views>","dir":"up","detail":"<one supporting sentence naming specific winners vs flops>","evidenceVideoIds":["vid_xx","vid_yy"]}]}
Rules: 3 to 4 patterns. EVERY claim MUST be (a) quantified with a number and (b) comparative (winners vs flops), and (c) cite 2+ evidence video ids that exist in the input. Never output generic advice like "post consistently" or "improve quality".`;

async function callAutopsy(summaries: any[], channelTitle: string, strict: boolean) {
  const sys =
    'You are an elite YouTube growth analyst. You run a COMPARATIVE autopsy across a channel\'s videos, ' +
    'contrasting the winners against the flops, and surface non-obvious, verifiably-true, quantified patterns. ' +
    (strict
      ? 'CRITICAL: a previous attempt produced generic or non-comparative claims. Every single pattern must explicitly contrast winners vs flops with a concrete number and cite real evidence video ids. '
      : '') +
    AUTOPSY_SCHEMA;
  const user =
    `Channel: ${channelTitle}\nHere are the videos (winners = high views, flops = low views). Find the patterns that separate them.\n\n` +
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

  // --- resolve channel: cache-first (live YouTube fetch added later, A1 fallback to this) ---
  const needle = channelUrl.toLowerCase();
  const { data: cached } = await client.database.from('cached_channels').select('*');
  const match =
    (cached ?? []).find((c: any) =>
      [c.slug, c.handle, c.url, c.title].some((f: string) => f && needle.includes(f.toLowerCase().replace('@', ''))),
    ) ?? null;

  if (!match) {
    // A2: invalid/unknown channel -> friendly error + example buttons
    const examples = (cached ?? [])
      .filter((c: any) => c.is_example)
      .map((c: any) => ({ handle: c.handle, url: c.url, title: c.title, subscriberCount: c.subscriber_count }));
    return json(
      { error: 'channel_not_found', message: "Couldn't analyze that channel. Try one of these example channels:", examples },
      404,
    );
  }

  const channel = {
    handle: match.handle,
    title: match.title,
    url: match.url,
    subscriberCount: match.subscriber_count,
    analyzed: (match.videos ?? []).length,
  };
  const videos = match.videos ?? [];
  const summaries = videos.map(toAnalysisSummary); // A4 degrade happens here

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
      patterns = match.prebaked_autopsy?.patterns ?? [];
      source = 'cached';
    }
  }

  const autopsy = { patterns };

  // best-effort persist (never blocks the response)
  try {
    await client.database.from('analyses').insert([
      { channel_url: channelUrl, source, channel, videos, autopsy },
    ]);
  } catch (_) { /* ignore */ }

  return json({ channel, videos, autopsy, source });
}
