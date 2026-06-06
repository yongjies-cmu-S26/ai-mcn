// AI·MCN — visualize edge function
// ImageGateway(thumbnail mockup). POST { hook, thumbnailConcept } -> { imageUrl }  (base64 data URL)
// Turns a planned day's text thumbnail-concept into a real, generated thumbnail mockup so the
// next-week plan "makes sense" visually. Image gen runs server-side (key never touches the browser),
// mirroring analyze/generate. The frontend degrades to its gradient tile if this is unavailable.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const OPENROUTER_KEY = Deno.env.get('OPENROUTER_API_KEY');
// Any OpenRouter model that lists "image" in its output modalities works here.
// Override with the IMAGE_MODEL secret if your key has access to a different one.
const IMAGE_MODEL = Deno.env.get('IMAGE_MODEL') ?? 'google/gemini-2.5-flash-image';

// OpenRouter returns generated images on the assistant message as data URLs.
function extractImageUrl(data: any): string | null {
  const msg = data?.choices?.[0]?.message;
  const imgs = msg?.images;
  if (Array.isArray(imgs) && imgs.length) {
    const u = imgs[0]?.image_url?.url ?? imgs[0]?.imageUrl?.url;
    if (typeof u === 'string' && u.startsWith('data:')) return u;
  }
  return null;
}

async function callImage(hook: string, concept: string): Promise<string> {
  const prompt =
    'A photorealistic YouTube thumbnail, 16:9, high contrast, bold and clickable. ' +
    `Concept: ${concept}. Video title: "${hook}". ` +
    'Punchy composition with a clear focal subject and room for large text. No watermarks.';
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${OPENROUTER_KEY}`, 'Content-Type': 'application/json', 'X-Title': 'AI-MCN' },
    body: JSON.stringify({
      model: IMAGE_MODEL,
      messages: [{ role: 'user', content: prompt }],
      modalities: ['image', 'text'],
    }),
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const url = extractImageUrl(data);
  if (!url) throw new Error('no image in response');
  return url;
}

export default async function (req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  let hook = '';
  let thumbnailConcept = '';
  try {
    ({ hook = '', thumbnailConcept = '' } = await req.json());
  } catch {
    return json({ error: 'invalid body' }, 400);
  }
  if (!thumbnailConcept && !hook) return json({ error: 'hook or thumbnailConcept required' }, 400);

  try {
    if (!OPENROUTER_KEY) throw new Error('no OPENROUTER_API_KEY');
    let imageUrl: string;
    try {
      imageUrl = await callImage(hook, thumbnailConcept); // A5: retry once
    } catch {
      imageUrl = await callImage(hook, thumbnailConcept);
    }
    return json({ imageUrl });
  } catch (e) {
    return json({ error: 'image_unavailable', message: String(e) }, 502);
  }
}
