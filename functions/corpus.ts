// AI·MCN — corpus edge function (topic-driven viral-video corpus for "Next Week")
// POST { topic, formula, niche? } -> { videos: CorpusVideo[] }
//   Generates exemplar viral video concepts for the topic, engineered to score high on the
//   chosen formula. Best-effort persists them to the shared Library (source='generated').
import { createClient } from 'npm:@insforge/sdk';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const OPENROUTER_KEY = Deno.env.get('OPENROUTER_API_KEY');
const MODEL = 'anthropic/claude-sonnet-4.6';

const FACTORS = ['hook', 'retention', 'pacing', 'emotion', 'trendjacking', 'lengthfit', 'timing'] as const;
type Factor = (typeof FACTORS)[number];
const DEFAULT_FORMULA: Record<Factor, number> = { hook: 28, retention: 20, pacing: 12, emotion: 12, trendjacking: 14, lengthfit: 9, timing: 5 };

function stripFence(s: string): string {
  const m = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (m ? m[1] : s).trim();
}
function normFormula(raw: any): Record<Factor, number> {
  const f: Record<Factor, number> = { ...DEFAULT_FORMULA };
  if (raw && typeof raw === 'object') for (const k of FACTORS) if (typeof raw[k] === 'number') f[k] = Math.max(0, raw[k]);
  const sum = FACTORS.reduce((s, k) => s + f[k], 0) || 1;
  for (const k of FACTORS) f[k] = (f[k] / sum) * 100;
  return f;
}
function clampScores(raw: any): Record<Factor, number> {
  const s: Record<Factor, number> = { hook: 0, retention: 0, pacing: 0, emotion: 0, trendjacking: 0, lengthfit: 0, timing: 0 };
  if (raw && typeof raw === 'object') for (const k of FACTORS) s[k] = Math.max(0, Math.min(100, Math.round(Number(raw[k] ?? 0))));
  return s;
}
function predictScore(scores: Record<Factor, number>, weights: Record<Factor, number>): number {
  const wsum = FACTORS.reduce((s, k) => s + weights[k], 0) || 1;
  const dot = FACTORS.reduce((s, k) => s + weights[k] * scores[k], 0);
  return Math.round(dot / wsum);
}
function topFactors(weights: Record<Factor, number>, n = 3): string {
  return [...FACTORS].sort((a, b) => weights[b] - weights[a]).slice(0, n).map((f) => `${f} (${Math.round(weights[f])}%)`).join(', ');
}

const SCHEMA = `Return ONLY valid JSON, no prose:
{"videos":[{
  "title":"<scroll-stopping video title about the topic>",
  "formatTag":"<one of: POV | stat-drop | before/after | story | listicle | question hook | strong-conflict opener>",
  "durationSec":<int>,
  "scores":{"hook":0-100,"retention":0-100,"pacing":0-100,"emotion":0-100,"trendjacking":0-100,"lengthfit":0-100,"timing":0-100}
}]}
Rules: exactly 8 videos, all about the given topic, all distinct angles/formats. "scores" is the honest predicted factor profile. Engineer titles + formats to score HIGH on the formula's heavily-weighted factors.`;

async function callCorpus(topic: string, formula: Record<Factor, number>, niche: string) {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${OPENROUTER_KEY}`, 'Content-Type': 'application/json', 'X-Title': 'AI-MCN' },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: 'system', content: 'You are a viral content researcher. You produce a corpus of exemplar viral video concepts for a topic. ' + SCHEMA },
        {
          role: 'user',
          content:
            `Topic: "${topic}"\nNiche: ${niche}\nFormula (factor importance %): ${JSON.stringify(formula)}\n` +
            `Prioritize these factors: ${topFactors(formula)}.`,
        },
      ],
      response_format: { type: 'json_object' },
      max_tokens: 2200,
    }),
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const parsed = JSON.parse(stripFence(data?.choices?.[0]?.message?.content ?? '{}'));
  const rows = Array.isArray(parsed.videos) ? parsed.videos : [];
  return rows.slice(0, 8).map((r: any) => {
    const scores = clampScores(r.scores);
    return {
      title: String(r.title ?? '').slice(0, 160),
      formatTag: String(r.formatTag ?? 'story'),
      durationSec: Number.isFinite(Number(r.durationSec)) ? Math.round(Number(r.durationSec)) : 600,
      scores,
      predictedScore: predictScore(scores, formula),
    };
  });
}

export default async function (req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid body' }, 400);
  }
  const topic: string = typeof body?.topic === 'string' ? body.topic.trim() : '';
  if (!topic) return json({ error: 'topic_required', message: 'A topic is required.' }, 400);
  const formula = normFormula(body?.formula);
  const niche: string = typeof body?.niche === 'string' && body.niche ? body.niche : 'general';

  let generated: any[];
  try {
    if (!OPENROUTER_KEY) throw new Error('no OPENROUTER_API_KEY');
    try {
      generated = await callCorpus(topic, formula, niche);
    } catch {
      generated = await callCorpus(topic, formula, niche); // A5: retry once
    }
  } catch (e) {
    return json({ error: 'corpus_unavailable', message: String(e) }, 502);
  }

  // Best-effort persist into the shared Library so generated corpora compound over time.
  const client = createClient({
    baseUrl: Deno.env.get('INSFORGE_BASE_URL'),
    anonKey: Deno.env.get('ANON_KEY'),
  });
  try {
    await client.database.from('corpus_videos').insert(
      generated.map((v) => ({
        title: v.title,
        niche,
        format_tag: v.formatTag,
        duration_sec: v.durationSec,
        scores: v.scores,
        topic,
        source: 'generated',
      })),
    );
  } catch (_) {
    /* ignore — generation still returns to the user */
  }

  // Return with client-shaped ids (the persisted rows get their own uuids; the client just renders).
  const videos = generated.map((v, i) => ({
    id: `gen_${i}`,
    title: v.title,
    niche,
    formatTag: v.formatTag,
    durationSec: v.durationSec,
    scores: v.scores,
    predictedScore: v.predictedScore,
    topic,
    source: 'generated' as const,
  }));
  return json({ videos });
}
