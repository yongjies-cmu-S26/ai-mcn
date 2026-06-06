// AI·MCN — breakdown edge function
// "Anatomy of the win" + "clone this win" for a single top pop-off video.
// Reads the real thumbnail with a VISION model (so the thumbnail verdict is grounded in the
// actual image, not guessed) plus the title/hook/format metadata, then returns both a
// per-dimension breakdown and a fill-in-the-blank replication kit.
//
// POST { video:{id,title,views,likes,comments,durationSec,publishedAt,transcriptSnippet?},
//        channelTitle, medianDurationSec, pattern? }
//   -> { why, breakdown:{ thumbnail, title, hook, timing, format }, clone:{ titleFormula, thumbnail, hookTemplate, angles[] } }
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const OPENROUTER_KEY = Deno.env.get('OPENROUTER_API_KEY');
// Vision-capable model so it can actually SEE the thumbnail (contrast/face/text/curiosity gap).
const BREAKDOWN_MODEL = Deno.env.get('BREAKDOWN_MODEL') ?? 'anthropic/claude-sonnet-4.6';

// some models wrap JSON in ```json ... ``` fences despite response_format
function stripFence(s: string): string {
  const m = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (m ? m[1] : s).trim();
}

// Real 11-char YouTube ids have a public thumbnail; synthetic demo ids ('vid_07') do not.
function ytThumb(id: string): string | null {
  return /^[A-Za-z0-9_-]{11}$/.test(String(id)) ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
}

const SCHEMA = `Return ONLY valid JSON, no prose, of this exact shape:
{
  "why": "<one punchy sentence: why this specific video popped off>",
  "breakdown": {
    "thumbnail": { "verdict": "<what the thumbnail does right: color contrast, face emotion, text size, curiosity gap>", "tags": ["<=4 short tags, e.g. 'face close-up','high contrast','3-word text'>"] },
    "title":     { "verdict": "<power words, numbers, controversy, search-intent vs curiosity-bait>", "tags": ["<=4 short tags, e.g. 'number','open loop','shock word'>"] },
    "hook":      { "verdict": "<first-30s opening move: bold claim / story / shock stat — or note it is unavailable>", "available": true },
    "timing":    { "verdict": "<did it likely ride a trend/news cycle? clearly hedge if uncertain>", "confidence": "low|med|high" },
    "format":    { "verdict": "<duration vs the channel's usual; longer/shorter; collab/reaction guess>", "durationVsUsual": "<e.g. '+38% longer than usual'>" }
  },
  "clone": {
    "titleFormula": "<fill-in-the-blank formula derived from THIS title, e.g. 'I tried ___ for 30 days (___)'>",
    "thumbnail":    "<concrete direction to recreate the winning thumbnail: composition, colors, emotion>",
    "hookTemplate": "<first-30s script skeleton based on the opening that worked>",
    "angles":       ["<3 topic angles applying the same 'why it won' to the creator's niche>"]
  }
}
Rules: ground the thumbnail verdict in the image if one is provided. If the hook transcript is missing, set hook.available=false and say so plainly instead of inventing it. Keep timing honest — use low confidence unless the title clearly references a dated event. Every string concise.`;

function durationVsUsual(durationSec: number, medianDurationSec: number): string {
  if (!medianDurationSec || !durationSec) return 'unknown vs usual';
  const pct = Math.round(((durationSec - medianDurationSec) / medianDurationSec) * 100);
  if (pct === 0) return 'about the channel\'s usual length';
  return `${pct > 0 ? '+' : ''}${pct}% ${pct > 0 ? 'longer' : 'shorter'} than usual`;
}

async function callBreakdown(video: any, channelTitle: string, medianDurationSec: number, pattern: any) {
  const thumbUrl = ytThumb(video?.id);
  const hook = video?.transcriptSnippet
    ? String(video.transcriptSnippet)
    : '(transcript unavailable — YouTube API exposes none for this video)';
  const facts =
    `Channel: ${channelTitle}\n` +
    `Winning video title: "${video?.title ?? ''}"\n` +
    `Views: ${video?.views ?? 0} | Likes: ${video?.likes ?? 0} | Comments: ${video?.comments ?? 0}\n` +
    `Duration: ${video?.durationSec ?? 0}s (${durationVsUsual(video?.durationSec ?? 0, medianDurationSec)})\n` +
    `Published: ${video?.publishedAt ?? ''}\n` +
    `First-30s hook transcript: ${hook}\n` +
    (pattern ? `Matched winning pattern: ${JSON.stringify(pattern)}\n` : '') +
    (thumbUrl ? 'The thumbnail image is attached — analyze it directly.' : 'No real thumbnail is available; base the thumbnail verdict on the title/concept and say so.');

  const userContent: any[] = [{ type: 'text', text: facts }];
  if (thumbUrl) userContent.push({ type: 'image_url', image_url: { url: thumbUrl } });

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${OPENROUTER_KEY}`, 'Content-Type': 'application/json', 'X-Title': 'AI-MCN' },
    body: JSON.stringify({
      model: BREAKDOWN_MODEL,
      messages: [
        {
          role: 'system',
          content:
            'You are an elite YouTube growth analyst. You explain, in concrete and verifiable terms, why one ' +
            'specific video popped off, then hand the creator a replication kit. ' +
            SCHEMA,
        },
        { role: 'user', content: userContent },
      ],
      response_format: { type: 'json_object' },
      max_tokens: 1400,
    }),
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const parsed = JSON.parse(stripFence(data?.choices?.[0]?.message?.content ?? '{}'));
  // normalize so the frontend can render without defensive checks
  const b = parsed.breakdown ?? {};
  const c = parsed.clone ?? {};
  return {
    why: parsed.why ?? '',
    breakdown: {
      thumbnail: { verdict: b.thumbnail?.verdict ?? '', tags: Array.isArray(b.thumbnail?.tags) ? b.thumbnail.tags : [] },
      title: { verdict: b.title?.verdict ?? '', tags: Array.isArray(b.title?.tags) ? b.title.tags : [] },
      hook: { verdict: b.hook?.verdict ?? '', available: !!video?.transcriptSnippet && b.hook?.available !== false },
      timing: { verdict: b.timing?.verdict ?? '', confidence: ['low', 'med', 'high'].includes(b.timing?.confidence) ? b.timing.confidence : 'low' },
      format: { verdict: b.format?.verdict ?? '', durationVsUsual: b.format?.durationVsUsual ?? durationVsUsual(video?.durationSec ?? 0, medianDurationSec) },
    },
    clone: {
      titleFormula: c.titleFormula ?? '',
      thumbnail: c.thumbnail ?? '',
      hookTemplate: c.hookTemplate ?? '',
      angles: Array.isArray(c.angles) ? c.angles.slice(0, 4) : [],
    },
  };
}

export default async function (req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  let video: any;
  let channelTitle = '';
  let medianDurationSec = 0;
  let pattern: any = null;
  try {
    ({ video, channelTitle = '', medianDurationSec = 0, pattern = null } = await req.json());
  } catch {
    return json({ error: 'invalid body' }, 400);
  }
  if (!video?.title) return json({ error: 'video required' }, 400);

  try {
    if (!OPENROUTER_KEY) throw new Error('no OPENROUTER_API_KEY');
    let out;
    try {
      out = await callBreakdown(video, channelTitle, medianDurationSec, pattern); // A5: retry once
    } catch {
      out = await callBreakdown(video, channelTitle, medianDurationSec, pattern);
    }
    return json(out);
  } catch (e) {
    return json({ error: 'breakdown_unavailable', message: String(e) }, 502);
  }
}
