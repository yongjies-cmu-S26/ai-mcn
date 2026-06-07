// AI·MCN — library edge function
// The shared, popular viral-video corpus (the Library), readable by everyone.
// POST { niche?, q?, sort? } -> { videos: CorpusVideo[] }  (filter/sort applied server-side)
import { createClient } from 'npm:@insforge/sdk';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// snake_case row -> camelCase CorpusVideo the client expects
function toCorpusVideo(r: any) {
  return {
    id: r.id,
    title: r.title,
    niche: r.niche,
    formatTag: r.format_tag,
    views: r.views ?? undefined,
    completion: r.completion != null ? Number(r.completion) : undefined,
    likeRate: r.like_rate != null ? Number(r.like_rate) : undefined,
    shares: r.shares ?? undefined,
    comments: r.comments ?? undefined,
    durationSec: r.duration_sec ?? undefined,
    publishedAt: r.published_at ?? undefined,
    scores: r.scores ?? undefined,
    topic: r.topic ?? undefined,
    source: r.source ?? 'seed',
  };
}

export default async function (req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    /* allow empty body */
  }
  const niche: string | undefined = typeof body?.niche === 'string' && body.niche ? body.niche : undefined;
  const q: string | undefined = typeof body?.q === 'string' && body.q.trim() ? body.q.trim().toLowerCase() : undefined;
  const sort: string = ['views', 'completion', 'likeRate', 'shares'].includes(body?.sort) ? body.sort : 'views';

  const client = createClient({
    baseUrl: Deno.env.get('INSFORGE_BASE_URL'),
    anonKey: Deno.env.get('ANON_KEY'),
  });

  const { data, error } = await client.database.from('corpus_videos').select('*');
  if (error) return json({ error: 'library_unavailable', message: String(error.message ?? error) }, 502);

  let videos = (data ?? []).map(toCorpusVideo);
  if (niche && niche !== 'all') videos = videos.filter((v) => v.niche === niche);
  if (q) videos = videos.filter((v) => v.title.toLowerCase().includes(q) || v.formatTag.toLowerCase().includes(q) || v.niche.toLowerCase().includes(q));
  const key = sort as 'views' | 'completion' | 'likeRate' | 'shares';
  videos.sort((a, b) => (Number(b[key] ?? 0)) - (Number(a[key] ?? 0)));

  return json({ videos });
}
