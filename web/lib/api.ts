// Thin client for the InsForge edge functions (public, no key needed in the browser).
const FUNCTIONS_BASE =
  process.env.NEXT_PUBLIC_FUNCTIONS_BASE ?? 'https://2t69a2ar.functions.insforge.app';

/* ------------------------------------------------------------------ */
/* The Formula — the shared primitive everything hangs off.            */
/* A video's "profile" is a 0..100 score per factor; a "formula" is a  */
/* weighting over those same factors (sums to 100). predictScore is a  */
/* formula applied to a profile.                                       */
/* ------------------------------------------------------------------ */
export const FACTORS = ['hook', 'retention', 'pacing', 'emotion', 'trendjacking', 'lengthfit', 'timing'] as const;
export type Factor = (typeof FACTORS)[number];
export const FACTOR_LABELS: Record<Factor, string> = {
  hook: 'Hook strength',
  retention: '3s retention',
  pacing: 'Pacing',
  emotion: 'Emotion',
  trendjacking: 'Trend-jacking',
  lengthfit: 'Length fit',
  timing: 'Post timing',
};
export type FactorScores = Record<Factor, number>; // each 0..100 — one video's profile
export type FactorWeights = Record<Factor, number>; // sums to 100 — a formula

// "What we think is best" — the default formula we ship as the starting point.
export const DEFAULT_FORMULA: FactorWeights = {
  hook: 28,
  retention: 20,
  pacing: 12,
  emotion: 12,
  trendjacking: 14,
  lengthfit: 9,
  timing: 5,
};

function zeroScores(): FactorScores {
  return { hook: 0, retention: 0, pacing: 0, emotion: 0, trendjacking: 0, lengthfit: 0, timing: 0 };
}

// Normalize an arbitrary non-negative weight vector so it sums to 100 (rounded, remainder
// pushed onto the largest factor so the bars always total exactly 100).
export function normalizeWeights(raw: Record<Factor, number>): FactorWeights {
  const total = FACTORS.reduce((s, f) => s + Math.max(0, raw[f] || 0), 0) || 1;
  const scaled = FACTORS.map((f) => ({ f, v: (Math.max(0, raw[f] || 0) / total) * 100 }));
  const out = zeroScores();
  let acc = 0;
  scaled.forEach(({ f, v }) => {
    out[f] = Math.round(v);
    acc += out[f];
  });
  const drift = 100 - acc;
  if (drift !== 0) {
    const biggest = scaled.slice().sort((a, b) => b.v - a.v)[0].f;
    out[biggest] = Math.max(0, out[biggest] + drift);
  }
  return out;
}

// A video's predicted viral score against a formula: the formula-weighted average of its
// factor scores. weights sum to 100, scores are 0..100 -> result is 0..100.
export function predictScore(scores: FactorScores, weights: FactorWeights): number {
  const wsum = FACTORS.reduce((s, f) => s + (weights[f] || 0), 0) || 1;
  const dot = FACTORS.reduce((s, f) => s + (weights[f] || 0) * (scores[f] || 0), 0);
  return Math.round(dot / wsum);
}

// Re-derive a formula from the videos the user chose to clone: each factor's weight is the
// mean score of the chosen videos on that factor, blended with the prior (default formula) so
// a small selection stays stable, then renormalized to sum 100. blend=1 -> all selection,
// blend=0 -> all prior. => "the factors your chosen winners over-index on get more weight."
export function deriveFormula(selected: FactorScores[], prior: FactorWeights = DEFAULT_FORMULA, blend = 0.6): FactorWeights {
  if (!selected.length) return { ...prior };
  const mean = zeroScores();
  selected.forEach((s) => FACTORS.forEach((f) => (mean[f] += (s[f] || 0) / selected.length)));
  // prior is on a 0..100 weight scale; mean is on a 0..100 score scale — both comparable as
  // relative emphasis, so a convex blend is meaningful before renormalizing.
  const mixed = zeroScores();
  FACTORS.forEach((f) => (mixed[f] = blend * mean[f] + (1 - blend) * prior[f]));
  return normalizeWeights(mixed);
}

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
  scores?: FactorScores; // per-video factor profile (from the autopsy model; client heuristic fallback)
};
export type ExampleChannel = { handle: string; url: string; title: string; subscriberCount?: string };
export type AnalyzeResult = {
  channel: Channel;
  videos: Video[];
  autopsy: Autopsy;
  source: 'live' | 'cached';
  defaultFormula?: FactorWeights; // the recommended starting formula for this channel
};
export type PlanRow = {
  day: string;
  hook: string;
  scriptOutline: string;
  thumbnailConcept: string;
  postTime: string;
  basedOnPattern: string;
  scores?: FactorScores; // predicted factor profile of this idea
  predictedScore?: number; // = predictScore(scores, formula) the row was engineered against
};

// Input to the (now formula-aware) generator. A topic makes it generate against that subject;
// an autopsy ties rows to a real channel's winning patterns; both are optional.
export type GenerateInput = {
  formula: FactorWeights;
  topic?: string;
  autopsy?: Autopsy;
  corpus?: CorpusVideo[];
};

// A viral exemplar — both the shared Library rows and topic-generated corpus use this shape.
export type CorpusVideo = {
  id: string;
  title: string;
  niche: string;
  formatTag: string; // POV | stat-drop | before/after | story | listicle | question hook | strong-conflict opener
  views?: number;
  completion?: number; // 0..1 watch-through
  likeRate?: number; // 0..1 like/view
  shares?: number;
  comments?: number;
  durationSec?: number;
  publishedAt?: string;
  scores?: FactorScores;
  predictedScore?: number;
  topic?: string;
  source: 'seed' | 'generated' | 'shared';
};

// A saved formula version (for the Evolution view).
export type Formula = {
  id: string;
  label: string;
  weights: FactorWeights;
  derivedFrom: 'default' | 'selection' | 'feedback';
  sourceVideoIds?: string[];
  channelUrl?: string;
  note?: string; // changelog line, e.g. "hook up, pacing down"
  createdAt: string;
};

// A tracked account in the Matrix (one creator running an original + cloned accounts).
export type Account = {
  id: string;
  handle: string;
  angle: string;
  parentId?: string | null; // null/undefined = original; set = cloned from that account
  formulaId?: string | null;
  followers?: number;
  views14d?: number;
  accuracy?: number; // 0..1
  hitRate?: number; // 0..1
  avgViralProbability?: number; // 0..100
  daysToViral?: number;
  status: 'original' | 'cloned';
  createdAt: string;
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

// Formula-aware generator: engineers a 7-day plan to maximize `formula`, optionally for a
// `topic` and/or tied to a channel `autopsy`. Each row comes back with a predicted factor
// profile + predictedScore. Back-compat: callers can pass a bare Autopsy.
export async function generate(input: GenerateInput | Autopsy): Promise<PlanRow[]> {
  const payload: GenerateInput =
    'formula' in input ? input : { formula: DEFAULT_FORMULA, autopsy: input };
  const res = await fetch(`${FUNCTIONS_BASE}/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body?.message ?? 'Could not generate next week.');
  return (body.nextWeek ?? []) as PlanRow[];
}

// Topic-driven viral corpus: given a topic + the chosen formula, generate exemplar viral
// video concepts (title, format, factor profile, predicted score) engineered for that topic.
export async function generateCorpus(topic: string, formula: FactorWeights, niche?: string): Promise<CorpusVideo[]> {
  const res = await fetch(`${FUNCTIONS_BASE}/corpus`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic, formula, niche }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body?.message ?? 'Could not generate a corpus for that topic.');
  return (body.videos ?? []) as CorpusVideo[];
}

// Shared, popular viral-video corpus (the Library). Filter/sort happen server-side.
export async function listCorpus(opts?: {
  niche?: string;
  q?: string;
  sort?: 'views' | 'completion' | 'likeRate' | 'shares';
}): Promise<CorpusVideo[]> {
  const res = await fetch(`${FUNCTIONS_BASE}/library`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(opts ?? {}),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body?.message ?? 'Could not load the library.');
  return (body.videos ?? []) as CorpusVideo[];
}

// Save a formula version (Evolution). Returns the persisted row (with id + createdAt).
export async function saveFormula(f: Omit<Formula, 'id' | 'createdAt'>): Promise<Formula> {
  const res = await fetch(`${FUNCTIONS_BASE}/formulas`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'save', formula: f }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.formula) throw new ApiError(body?.message ?? 'Could not save the formula.');
  return body.formula as Formula;
}

export async function listFormulas(): Promise<Formula[]> {
  const res = await fetch(`${FUNCTIONS_BASE}/formulas`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'list' }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body?.message ?? 'Could not load saved formulas.');
  return (body.formulas ?? []) as Formula[];
}

// The Matrix: list tracked accounts (original + cloned).
export async function listAccounts(): Promise<Account[]> {
  const res = await fetch(`${FUNCTIONS_BASE}/accounts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'list' }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body?.message ?? 'Could not load accounts.');
  return (body.accounts ?? []) as Account[];
}

// Clone the winning formula into a new account that inherits the parent's learnings.
export async function cloneAccount(input: {
  parentId: string;
  formulaId: string;
  angle: string;
  handle: string;
}): Promise<Account> {
  const res = await fetch(`${FUNCTIONS_BASE}/accounts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'clone', ...input }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.account) throw new ApiError(body?.message ?? 'Could not clone the account.');
  return body.account as Account;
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
