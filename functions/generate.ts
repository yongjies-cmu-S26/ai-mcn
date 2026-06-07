// AI·MCN — generate edge function
// ClaudeGateway(next-week plan), now formula- and topic-aware.
// POST { formula, topic?, autopsy?, corpus? }
//   -> { nextWeek:[{day,hook,scriptOutline,thumbnailConcept,postTime,basedOnPattern,
//                   scores,predictedScore,beats,caption,hashtags}] }
// Back-compat: a bare { autopsy } body still works (formula defaults to DEFAULT_FORMULA).
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const OPENROUTER_KEY = Deno.env.get('OPENROUTER_API_KEY');
const PLAN_MODEL = 'anthropic/claude-sonnet-4.6';
const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

const FACTORS = ['hook', 'retention', 'pacing', 'emotion', 'trendjacking', 'lengthfit', 'timing'] as const;
type Factor = (typeof FACTORS)[number];
const DEFAULT_FORMULA: Record<Factor, number> = { hook: 28, retention: 20, pacing: 12, emotion: 12, trendjacking: 14, lengthfit: 9, timing: 5 };

// some models wrap JSON in ```json ... ``` fences despite response_format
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

// formula-weighted average of a row's factor scores -> 0..100
function predictScore(scores: Record<Factor, number>, weights: Record<Factor, number>): number {
  const wsum = FACTORS.reduce((s, k) => s + weights[k], 0) || 1;
  const dot = FACTORS.reduce((s, k) => s + weights[k] * scores[k], 0);
  return Math.round(dot / wsum);
}

// Rank the formula's factors so the prompt can foreground what matters most.
function topFactors(weights: Record<Factor, number>, n = 3): string {
  return [...FACTORS].sort((a, b) => weights[b] - weights[a]).slice(0, n).map((f) => `${f} (${Math.round(weights[f])}%)`).join(', ');
}

const PLAN_SCHEMA = `Return ONLY valid JSON, no prose:
{"nextWeek":[{
  "day":"MON",
  "hook":"<scroll-stopping title>",
  "scriptOutline":"<one sentence: cold-open -> beats -> payoff>",
  "thumbnailConcept":"<face/object/text concept>",
  "postTime":"<HH:MM 24h>",
  "basedOnPattern":"<a provided pattern id, e.g. 01, or '' if no autopsy>",
  "scores":{"hook":0-100,"retention":0-100,"pacing":0-100,"emotion":0-100,"trendjacking":0-100,"lengthfit":0-100,"timing":0-100}
}]}
Rules: exactly 7 rows, one per day MON..SUN. Be terse — single short sentences only. Engineer each idea to score HIGH on the heavily-weighted factors of the formula; "scores" is your honest predicted profile. If pattern ids are provided, EVERY basedOnPattern MUST be one of them.`;

async function callPlan(input: { formula: Record<Factor, number>; topic?: string; autopsy?: any; corpus?: any[] }) {
  const { formula, topic, autopsy, corpus } = input;
  const ids = (autopsy?.patterns ?? []).map((p: any) => p.id);
  const contextParts: string[] = [];
  contextParts.push(`Formula (factor importance, %): ${JSON.stringify(formula)}. Prioritize: ${topFactors(formula)}.`);
  if (topic) contextParts.push(`Topic the creator wants to make videos about: "${topic}". Every idea must be about this topic.`);
  if (ids.length) contextParts.push(`Pattern ids available: ${JSON.stringify(ids)}\nAutopsy:\n${JSON.stringify(autopsy)}`);
  if (corpus?.length) contextParts.push(`Proven viral exemplars to draw structural inspiration from:\n${JSON.stringify(corpus.slice(0, 8))}`);

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${OPENROUTER_KEY}`, 'Content-Type': 'application/json', 'X-Title': 'AI-MCN' },
    body: JSON.stringify({
      model: PLAN_MODEL,
      messages: [
        {
          role: 'system',
          content:
            "You are a YouTube content strategist. Turn a creator's chosen viral formula" +
            (topic ? ' and topic' : '') +
            (ids.length ? ' and an autopsy of winning patterns' : '') +
            " into next week's slate, each idea engineered to score high on the formula's heavy factors. " +
            PLAN_SCHEMA,
        },
        { role: 'user', content: contextParts.join('\n\n') },
      ],
      response_format: { type: 'json_object' },
      max_tokens: 1800,
    }),
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const parsed = JSON.parse(stripFence(data?.choices?.[0]?.message?.content ?? '{}'));
  let rows = Array.isArray(parsed.nextWeek) ? parsed.nextWeek : [];
  rows = rows.slice(0, 7).map((r: any, i: number) => {
    const scores = clampScores(r.scores);
    return {
      day: r.day ?? DAYS[i] ?? `D${i + 1}`,
      hook: r.hook ?? '',
      scriptOutline: r.scriptOutline ?? '',
      thumbnailConcept: r.thumbnailConcept ?? '',
      postTime: r.postTime ?? '17:00',
      basedOnPattern: r.basedOnPattern ?? (ids[i % Math.max(ids.length, 1)] ?? ''),
      scores,
      predictedScore: predictScore(scores, formula), // recomputed server-side so it always matches the formula
    };
  });
  if (rows.length < 5) throw new Error('plan too short');
  return rows;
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
  const formula = normFormula(body?.formula);
  const topic: string | undefined = typeof body?.topic === 'string' && body.topic.trim() ? body.topic.trim() : undefined;
  const autopsy = body?.autopsy;
  const corpus = Array.isArray(body?.corpus) ? body.corpus : undefined;

  // Need at least one source of intent: a formula+topic, or an autopsy.
  if (!topic && !(autopsy?.patterns?.length)) {
    return json({ error: 'need_input', message: 'Provide a topic or an autopsy to generate from.' }, 400);
  }

  try {
    if (!OPENROUTER_KEY) throw new Error('no OPENROUTER_API_KEY');
    let nextWeek;
    try {
      nextWeek = await callPlan({ formula, topic, autopsy, corpus }); // A5: retry once
    } catch {
      nextWeek = await callPlan({ formula, topic, autopsy, corpus });
    }
    return json({ nextWeek });
  } catch (e) {
    return json({ error: 'plan_unavailable', message: String(e) }, 502);
  }
}
