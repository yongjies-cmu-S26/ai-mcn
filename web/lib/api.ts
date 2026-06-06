// Thin client for the InsForge edge functions (public, no key needed in the browser).
const FUNCTIONS_BASE =
  process.env.NEXT_PUBLIC_FUNCTIONS_BASE ?? 'https://2t69a2ar.functions.insforge.app';

export type Pattern = {
  id: string;
  tag: string;
  claim: string;
  metric: string;
  unit: string;
  dir: 'up' | 'down';
  detail: string;
  evidenceVideoIds: string[];
};
export type Autopsy = { patterns: Pattern[] };
export type Channel = {
  handle: string;
  title: string;
  url: string;
  subscriberCount?: string;
  analyzed: number;
};
export type Video = {
  id: string;
  title: string;
  views: number;
  likes: number;
  comments: number;
  durationSec: number;
  publishedAt: string;
  transcriptSnippet?: string;
};
export type ExampleChannel = { handle: string; url: string; title: string; subscriberCount?: string };
export type AnalyzeResult = {
  channel: Channel;
  videos: Video[];
  autopsy: Autopsy;
  source: 'live' | 'cached';
};
export type PlanRow = {
  day: string;
  hook: string;
  scriptOutline: string;
  thumbnailConcept: string;
  postTime: string;
  basedOnPattern: string;
};

// "Anatomy of the win" + replication kit for a single top pop-off video.
export type WinBreakdown = {
  why: string;
  breakdown: {
    thumbnail: { verdict: string; tags: string[] };
    title: { verdict: string; tags: string[] };
    hook: { verdict: string; available: boolean };
    timing: { verdict: string; confidence: 'low' | 'med' | 'high' };
    format: { verdict: string; durationVsUsual: string };
  };
  clone: { titleFormula: string; thumbnail: string; hookTemplate: string; angles: string[] };
};

export class ApiError extends Error {
  examples?: ExampleChannel[];
  constructor(message: string, examples?: ExampleChannel[]) {
    super(message);
    this.examples = examples;
  }
}

export async function analyze(channelUrl: string): Promise<AnalyzeResult> {
  const res = await fetch(`${FUNCTIONS_BASE}/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ channelUrl }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(body?.message ?? 'Analysis failed. Try again.', body?.examples);
  }
  return body as AnalyzeResult;
}

export async function generate(autopsy: Autopsy): Promise<PlanRow[]> {
  const res = await fetch(`${FUNCTIONS_BASE}/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ autopsy }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body?.message ?? 'Could not generate next week.');
  return (body.nextWeek ?? []) as PlanRow[];
}

// On-demand: explain why the top pop-off won (vision-grounded on its thumbnail) + a clone kit.
// Requires the `breakdown` edge function; callers should fall back to a local heuristic on error.
export async function breakdown(
  video: Video,
  channelTitle: string,
  medianDurationSec: number,
  pattern?: Pattern,
): Promise<WinBreakdown> {
  const res = await fetch(`${FUNCTIONS_BASE}/breakdown`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ video, channelTitle, medianDurationSec, pattern }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.breakdown) throw new ApiError(body?.message ?? 'Could not analyze this win.');
  return body as WinBreakdown;
}

// Optional, on-demand: turn a day's text thumbnail-concept into a generated image mockup.
// Requires the `visualize` edge function to be deployed; callers should treat a thrown error
// as "no image" and keep their fallback tile.
export async function visualize(hook: string, thumbnailConcept: string): Promise<string> {
  const res = await fetch(`${FUNCTIONS_BASE}/visualize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hook, thumbnailConcept }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.imageUrl) throw new ApiError(body?.message ?? 'Could not visualize thumbnail.');
  return body.imageUrl as string;
}
