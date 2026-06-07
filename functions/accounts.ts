// AI·MCN — accounts edge function (the Matrix: original + cloned accounts)
// POST { action:'list' } -> { accounts: Account[] }
// POST { action:'clone', parentId, formulaId, angle, handle } -> { account }
//   A cloned account starts fresh on its own metrics but INHERITS the parent's accuracy
//   (the compounding story: each clone launches with the learnings already baked in).
import { createClient } from 'npm:@insforge/sdk';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

function toAccount(r: any) {
  return {
    id: r.id,
    handle: r.handle,
    angle: r.angle,
    parentId: r.parent_id ?? null,
    formulaId: r.formula_id ?? null,
    followers: r.followers ?? 0,
    views14d: r.views_14d ?? 0,
    accuracy: r.accuracy != null ? Number(r.accuracy) : undefined,
    hitRate: r.hit_rate != null ? Number(r.hit_rate) : undefined,
    avgViralProbability: r.avg_viral_probability != null ? Number(r.avg_viral_probability) : undefined,
    daysToViral: r.days_to_viral ?? undefined,
    status: r.status ?? 'cloned',
    createdAt: r.created_at,
  };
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

  if (action === 'clone') {
    const { parentId, formulaId, angle, handle } = body ?? {};
    if (!parentId || !handle) return json({ error: 'bad_request', message: 'parentId and handle are required' }, 400);

    // Inherit the parent's accuracy so the clone launches "smart" from day one.
    const { data: parents } = await client.database.from('accounts').select('*');
    const parent = (parents ?? []).find((a: any) => a.id === parentId);
    const inheritedAccuracy = parent?.accuracy != null ? Number(parent.accuracy) : 0.62;

    const row = {
      handle: String(handle).slice(0, 60),
      angle: String(angle ?? '').slice(0, 80),
      parent_id: parentId,
      formula_id: formulaId ?? null,
      followers: 0,
      views_14d: 0,
      accuracy: inheritedAccuracy, // inherited learnings
      hit_rate: 0,
      avg_viral_probability: Math.round(inheritedAccuracy * 100), // launches at the inherited skill level
      days_to_viral: null,
      status: 'cloned',
    };
    const { data, error } = await client.database.from('accounts').insert([row]).select();
    if (error) return json({ error: 'clone_failed', message: String(error.message ?? error) }, 502);
    const saved = Array.isArray(data) ? data[0] : data;
    return json({ account: toAccount(saved) });
  }

  // default: list (originals first, then their clones; newest within each group)
  const { data, error } = await client.database.from('accounts').select('*');
  if (error) return json({ error: 'list_failed', message: String(error.message ?? error) }, 502);
  const accounts = (data ?? []).map(toAccount).sort((a, b) => {
    if (a.status !== b.status) return a.status === 'original' ? -1 : 1;
    return String(a.createdAt).localeCompare(String(b.createdAt));
  });
  return json({ accounts });
}
