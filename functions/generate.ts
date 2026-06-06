// AI·MCN — generate edge function
// ClaudeGateway(next-week plan). POST { autopsy } -> { nextWeek:[{day,hook,scriptOutline,thumbnailConcept,postTime,basedOnPattern}] }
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

// some models wrap JSON in ```json ... ``` fences despite response_format
function stripFence(s: string): string {
  const m = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (m ? m[1] : s).trim();
}

const PLAN_SCHEMA = `Return ONLY valid JSON, no prose:
{"nextWeek":[{"day":"MON","hook":"<scroll-stopping title>","scriptOutline":"<one sentence: cold-open -> beats -> payoff>","thumbnailConcept":"<face/object/text concept>","postTime":"<HH:MM 24h>","basedOnPattern":"<the pattern id this row derives from, e.g. 01>"}]}
Rules: exactly 7 rows, one per day MON..SUN. EVERY row's basedOnPattern MUST be one of the provided pattern ids. Engineer each idea to repeat a winning pattern.`;

async function callPlan(autopsy: any) {
  const ids = (autopsy?.patterns ?? []).map((p: any) => p.id);
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${OPENROUTER_KEY}`, 'Content-Type': 'application/json', 'X-Title': 'AI-MCN' },
    body: JSON.stringify({
      model: PLAN_MODEL,
      messages: [
        {
          role: 'system',
          content:
            'You are a YouTube content strategist. Turn an autopsy of winning patterns into next week\'s slate, each idea engineered to repeat a specific winning pattern. ' +
            PLAN_SCHEMA,
        },
        { role: 'user', content: `Pattern ids available: ${JSON.stringify(ids)}\nAutopsy:\n${JSON.stringify(autopsy)}` },
      ],
      response_format: { type: 'json_object' },
      max_tokens: 1800,
    }),
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const parsed = JSON.parse(stripFence(data?.choices?.[0]?.message?.content ?? '{}'));
  let rows = Array.isArray(parsed.nextWeek) ? parsed.nextWeek : [];
  rows = rows.slice(0, 7).map((r: any, i: number) => ({
    day: r.day ?? DAYS[i] ?? `D${i + 1}`,
    hook: r.hook ?? '',
    scriptOutline: r.scriptOutline ?? '',
    thumbnailConcept: r.thumbnailConcept ?? '',
    postTime: r.postTime ?? '17:00',
    basedOnPattern: r.basedOnPattern ?? (ids[i % Math.max(ids.length, 1)] ?? '01'),
  }));
  if (rows.length < 5) throw new Error('plan too short');
  return rows;
}

export default async function (req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  let autopsy: any;
  try {
    ({ autopsy } = await req.json());
  } catch {
    return json({ error: 'invalid body' }, 400);
  }
  if (!autopsy?.patterns?.length) return json({ error: 'autopsy required' }, 400);

  try {
    if (!OPENROUTER_KEY) throw new Error('no OPENROUTER_API_KEY');
    let nextWeek;
    try {
      nextWeek = await callPlan(autopsy); // A5: retry once
    } catch {
      nextWeek = await callPlan(autopsy);
    }
    return json({ nextWeek });
  } catch (e) {
    return json({ error: 'plan_unavailable', message: String(e) }, 502);
  }
}
