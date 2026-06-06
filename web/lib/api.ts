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
