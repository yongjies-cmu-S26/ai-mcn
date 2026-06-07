// AI·MCN — formulas edge function (Evolution: save & compare formula versions)
// POST { action:'list' } -> { formulas: Formula[] }
// POST { action:'save', formula:{ label, weights, derivedFrom, sourceVideoIds?, channelUrl?, note? } } -> { formula }
import { createClient } from 'npm:@insforge/sdk';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const FACTORS = ['hook', 'retention', 'title', 'thumbnail', 'emotion', 'pacing', 'timing'] as const;

function toFormula(r: any) {
  return {
    id: r.id,
    label: r.label,
    weights: r.weights,
    derivedFrom: r.derived_from,
    sourceVideoIds: r.source_video_ids ?? [],
    channelUrl: r.channel_url ?? undefined,
    note: r.note ?? undefined,
    createdAt: r.created_at,
  };
}

function sanitizeWeights(raw: any): Record<string, number> {
  const w: Record<string, number> = {};
  for (const f of FACTORS) w[f] = Math.max(0, Number(raw?.[f] ?? 0));
  return w;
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

  const client = createClient({
    baseUrl: Deno.env.get('INSFORGE_BASE_URL'),
    anonKey: Deno.env.get('ANON_KEY'),
  });

  const action = body?.action ?? 'list';

  if (action === 'save') {
    const f = body?.formula ?? {};
    if (!f.label || !f.weights) return json({ error: 'bad_request', message: 'label and weights are required' }, 400);
    const row = {
      label: String(f.label).slice(0, 120),
      weights: sanitizeWeights(f.weights),
      derived_from: ['default', 'selection', 'feedback'].includes(f.derivedFrom) ? f.derivedFrom : 'selection',
      source_video_ids: Array.isArray(f.sourceVideoIds) ? f.sourceVideoIds : [],
      channel_url: f.channelUrl ?? null,
      note: f.note ?? null,
    };
    const { data, error } = await client.database.from('formulas').insert([row]).select();
    if (error) return json({ error: 'save_failed', message: String(error.message ?? error) }, 502);
    const saved = Array.isArray(data) ? data[0] : data;
    return json({ formula: toFormula(saved) });
  }

  // default: list (newest first)
  const { data, error } = await client.database.from('formulas').select('*');
  if (error) return json({ error: 'list_failed', message: String(error.message ?? error) }, 502);
  const formulas = (data ?? []).map(toFormula).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return json({ formulas });
}
