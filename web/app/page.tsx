'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  analyze,
  generate,
  generateCorpus,
  listCorpus,
  saveFormula,
  listFormulas,
  listAccounts,
  cloneAccount,
  visualize,
  breakdown,
  ApiError,
  DEFAULT_FORMULA,
  deriveFormula,
  type AnalyzeResult,
  type Pattern,
  type PlanRow,
  type Video,
  type WinBreakdown,
  type ExampleChannel,
  type FactorWeights,
  type CorpusVideo,
  type Formula,
  type Account,
} from '@/lib/api';
import {
  FormulaTab,
  LibraryTab,
  EvolutionTab,
  MatrixTab,
  MiniProfile,
} from './formula-ui';

const EXAMPLE_FALLBACK: ExampleChannel[] = [
  { handle: '@PeakPerformer', url: 'https://youtube.com/@PeakPerformer', title: 'Peak Performer', subscriberCount: '1.21M' },
  { handle: '@BuildWithCode', url: 'https://youtube.com/@BuildWithCode', title: 'Build With Code', subscriberCount: '542K' },
];

function fmtViews(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 2).replace(/\.?0+$/, '') + 'M';
  if (n >= 1_000) return Math.round(n / 1_000) + 'K';
  return String(n);
}

function fmtMultiple(m: number): string {
  if (m >= 10) return Math.round(m) + '×';
  return (Math.round(m * 10) / 10).toFixed(1).replace(/\.0$/, '') + '×';
}

function fmtAge(days: number): string {
  if (days >= 365) return Math.round(days / 365) + 'y';
  if (days >= 30) return Math.round(days / 30) + 'mo';
  if (days >= 7) return Math.round(days / 7) + 'w';
  return Math.max(1, Math.round(days)) + 'd';
}

/* Age-aware ranking. Raw views reward age (an old video had months to accumulate), so instead
   we score each video by its *daily pace* — views per day since publish — relative to the
   channel's own median pace. `multiple` = "this video pulls N× the channel's typical daily rate",
   a fair outlier signal where a fresh breakout can outrank an old high-total video. */
export type Scored = Video & { ageDays: number; vpd: number; multiple: number; engagement: number };

function median(nums: number[]): number {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function scoreVideos(videos: Video[]): {
  byId: Map<string, Scored>;
  ranked: Scored[];
  isWin: (id: string) => boolean;
  isBreakout: (id: string) => boolean;
  topWin: Scored | null;
} {
  const now = Date.now();
  const scored: Scored[] = videos.map((v) => {
    const published = Date.parse(v.publishedAt);
    const ageDays = Number.isFinite(published) ? Math.max(1, (now - published) / 86_400_000) : 1;
    const vpd = v.views / ageDays;
    const engagement = v.views > 0 ? (v.likes + v.comments) / v.views : 0;
    return { ...v, ageDays, vpd, engagement, multiple: 0 };
  });
  const medVpd = median(scored.map((s) => s.vpd)) || 1;
  scored.forEach((s) => (s.multiple = s.vpd / medVpd));
  const byId = new Map<string, Scored>(scored.map((s) => [s.id, s]));
  const ranked = [...scored].sort((a, b) => b.multiple - a.multiple);
  return {
    byId,
    ranked,
    isWin: (id: string) => (byId.get(id)?.multiple ?? 0) >= 1,
    isBreakout: (id: string) => (byId.get(id)?.multiple ?? 0) >= 3,
    topWin: ranked[0] ?? null,
  };
}

// Live channels carry real 11-char YouTube ids → public thumbnails (i.ytimg, free + instant).
// Seeded demo fixtures use synthetic ids ('vid_07') → no real image, so we render a tile instead.
function ytThumb(id: string): string | null {
  return /^[A-Za-z0-9_-]{11}$/.test(id) ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
}

/* A video thumbnail with a winner/flop ring; falls back to a colored tile when there is no
   real image (demo fixtures) or the image 404s. */
function Thumb({ video, win, className = '' }: { video?: Video; win: boolean; className?: string }) {
  const [err, setErr] = useState(false);
  const url = video ? ytThumb(video.id) : null;
  const ring = win ? 'ring-lime/60' : 'ring-coral/60';
  if (url && !err) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt={video?.title ?? ''}
        loading="lazy"
        onError={() => setErr(true)}
        className={`object-cover bg-panel2 ring-1 ${ring} ${className}`}
      />
    );
  }
  return (
    <div
      className={`ring-1 ${ring} ${className} flex items-center justify-center overflow-hidden`}
      style={{ background: win ? 'linear-gradient(135deg,#1b2a1a,#0c0e11)' : 'linear-gradient(135deg,#2a1614,#0c0e11)' }}
    >
      <span className={'font-mono text-[8px] ' + (win ? 'text-lime/70' : 'text-coral/70')}>{win ? 'WIN' : 'FLOP'}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Performance ladder — age-aware pace ranking, winners vs flops       */
/* ------------------------------------------------------------------ */
type LadderSort = 'pace' | 'views';

function PerformanceLadder({
  scored,
  sortBy,
  onSortChange,
  isWin,
  isBreakout,
  picks,
  onTogglePick,
}: {
  scored: Scored[];
  sortBy: LadderSort;
  onSortChange: (s: LadderSort) => void;
  isWin: (id: string) => boolean;
  isBreakout: (id: string) => boolean;
  picks: Set<string>;
  onTogglePick: (id: string) => void;
}) {
  const ranked = [...scored].sort((a, b) => (sortBy === 'views' ? b.views - a.views : b.multiple - a.multiple));
  const maxViews = Math.max(1, ...ranked.map((v) => v.views));
  const maxMult = Math.max(0.001, ...ranked.map((v) => v.multiple));
  // Color follows the metric being sorted: in views mode, above-median views = winner
  // (so the top of the list isn't red); in pace mode, above-median pace = winner.
  const medViews = median(ranked.map((v) => v.views)) || 1;
  const colorWin = (v: Scored) => (sortBy === 'views' ? v.views >= medViews : isWin(v.id));
  return (
    <div className="rounded-2xl border border-line bg-panel/60 backdrop-blur-sm overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-line gap-3">
        <span className="font-mono text-[11px] tracking-[0.2em] text-faint">
          {sortBy === 'pace' ? 'Pace · views/day vs channel median' : 'Views · raw totals'}
        </span>
        <div className="flex items-center gap-4">
          {/* sort toggle — pace de-biases age; raw views is the old, age-biased view */}
          <div className="flex items-center rounded-full border border-line overflow-hidden font-mono text-[10px] tracking-[0.1em]">
            {(['pace', 'views'] as LadderSort[]).map((s) => (
              <button
                key={s}
                onClick={() => onSortChange(s)}
                className={'px-2.5 py-1 transition ' + (sortBy === s ? 'bg-lime text-ink' : 'text-muted hover:text-text')}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="hidden sm:flex items-center gap-4 font-mono text-[10px] tracking-[0.12em]">
            <span className="text-faint">tick to clone →</span>
            <span className="flex items-center gap-1.5 text-lime"><i className="w-2.5 h-2.5 rounded-full bg-lime" /> winners</span>
            <span className="flex items-center gap-1.5 text-coral"><i className="w-2.5 h-2.5 rounded-full bg-coral" /> flops</span>
          </div>
        </div>
      </div>
      <div className="p-5 space-y-2.5">
        {ranked.map((v, i) => {
          const win = colorWin(v);
          const breakout = isBreakout(v.id);
          const pct = sortBy === 'views' ? Math.max(2, (v.views / maxViews) * 100) : Math.max(2, (v.multiple / maxMult) * 100);
          return (
            <div key={v.id} className="group grid grid-cols-[1fr] sm:grid-cols-[minmax(0,260px)_1fr_auto_auto] items-center gap-x-4 gap-y-1">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  onClick={() => onTogglePick(v.id)}
                  aria-label={picks.has(v.id) ? 'Unclone' : 'Clone this video'}
                  title={picks.has(v.id) ? 'Selected to clone — drives the formula' : 'Select to clone (re-derives the formula)'}
                  className={
                    'w-4 h-4 rounded-[5px] shrink-0 border transition flex items-center justify-center font-mono text-[9px] ' +
                    (picks.has(v.id) ? 'bg-lime border-lime text-ink' : 'border-line text-transparent hover:border-lime/60')
                  }
                >
                  ✓
                </button>
                <span className="font-mono text-[11px] text-faint w-5 shrink-0">{String(i + 1).padStart(2, '0')}</span>
                <Thumb video={v} win={win} className="w-12 h-7 rounded-md shrink-0 hidden sm:block" />
                <span className="truncate text-[13px] text-muted group-hover:text-text transition flex items-center gap-1.5" title={v.title}>
                  {breakout ? <span className="font-mono text-[9px] text-ink bg-lime rounded-full px-1.5 py-0.5 shrink-0">POP-OFF</span> : null}
                  <span className="truncate">{v.title}</span>
                </span>
              </div>
              <div className="h-6 rounded-full bg-line/30 relative overflow-hidden">
                <div
                  className="h-full rounded-full bar-grow"
                  style={{
                    width: `${pct}%`,
                    animationDelay: `${i * 70}ms`,
                    background: win
                      ? 'linear-gradient(90deg, rgba(200,250,75,0.55), #c8fa4b)'
                      : 'linear-gradient(90deg, rgba(255,107,74,0.35), #ff6b4a)',
                  }}
                />
              </div>
              <div className="hidden sm:block"><MiniProfile scores={v.scores} /></div>
              <div className="text-right leading-tight">
                <span className={'font-mono text-[12px] tabular-nums block ' + (win ? 'text-lime' : 'text-coral')}>
                  {sortBy === 'pace' ? fmtMultiple(v.multiple) + ' pace' : fmtViews(v.views)}
                </span>
                <span className="font-mono text-[9px] tabular-nums text-faint">
                  {sortBy === 'pace' ? `${fmtViews(v.views)} · ${fmtAge(v.ageDays)}` : `${fmtMultiple(v.multiple)} pace · ${fmtAge(v.ageDays)}`}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Pattern card — metric-forward; the verbose math hides behind "why"  */
/* ------------------------------------------------------------------ */
function PatternCard({
  p,
  idx,
  videoById,
  isWin,
  channelMax,
}: {
  p: Pattern;
  idx: number;
  videoById: Map<string, Scored>;
  isWin: (id: string) => boolean;
  channelMax: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="card-hover reveal rounded-2xl border border-line bg-panel p-5 flex flex-col h-full"
      style={{ animationDelay: `${idx * 90}ms` }}
    >
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] tracking-[0.18em] text-faint">Pattern {p.id}</span>
        <span className="font-mono text-[10px] tracking-[0.15em] text-ink bg-lime rounded-full px-2.5 py-0.5">{p.tag}</span>
      </div>

      <div className="mt-4 flex items-end gap-2">
        <span className="font-display text-5xl leading-none text-lime">{p.metric}</span>
        <span className={'font-mono text-base mb-1 ' + (p.dir === 'up' ? 'text-lime' : 'text-coral')}>
          {p.dir === 'up' ? '▲' : '▼'}
        </span>
        <span className="font-mono text-[11px] text-muted mb-1.5">{p.unit}</span>
      </div>

      <p className="mt-3 text-[15px] leading-snug text-text clamp-2">{p.claim}</p>

      <div className="mt-auto pt-5">
        <div className="font-mono text-[10px] tracking-[0.18em] text-faint mb-2">Evidence</div>
        <div className="space-y-1.5">
          {p.evidenceVideoIds.map((id) => {
            const v = videoById.get(id);
            const win = isWin(id);
            const pct = v ? Math.max(3, (v.views / channelMax) * 100) : 0;
            return (
              <div key={id} className="flex items-center gap-2" title={v?.title}>
                <Thumb video={v} win={win} className="w-9 h-[22px] rounded shrink-0" />
                <div className="flex-1 h-2 rounded-full bg-line/30 overflow-hidden">
                  <div
                    className="h-full rounded-full bar-grow"
                    style={{ width: `${pct}%`, background: win ? '#c8fa4b' : '#ff6b4a' }}
                  />
                </div>
                <span className={'font-mono text-[10px] tabular-nums w-10 text-right ' + (win ? 'text-lime' : 'text-coral')}>
                  {v ? fmtViews(v.views) : '—'}
                </span>
              </div>
            );
          })}
        </div>

        {p.detail ? (
          <>
            <button
              onClick={() => setOpen((o) => !o)}
              className="mt-4 font-mono text-[11px] text-muted hover:text-lime transition inline-flex items-center gap-1"
              aria-expanded={open}
            >
              {open ? 'hide' : 'why'} <span className={'transition-transform ' + (open ? 'rotate-90' : '')}>→</span>
            </button>
            {open ? (
              <p className="mt-2 text-[12px] leading-relaxed text-faint reveal">{p.detail}</p>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Anatomy of the win — why the #1 pop-off won + a clone kit           */
/* ------------------------------------------------------------------ */
const POWER_WORDS = ['shocking', 'secret', 'truth', 'real reason', 'never', 'stop', 'best', 'worst',
  'ultimate', 'changed', 'killed', 'nobody', 'everyone', 'finally', 'insane', 'crazy', 'mistake', 'proof'];

function titleTags(title: string): string[] {
  const t = title.toLowerCase();
  const tags: string[] = [];
  if (/\d/.test(title)) tags.push('number');
  if (/\([^)]+\)/.test(title)) tags.push('parenthetical');
  if (/\b(the real reason|what happened|why|how|this is)\b/.test(t)) tags.push('open loop');
  if (POWER_WORDS.some((w) => t.includes(w))) tags.push('power word');
  if (title.length <= 55) tags.push('tight (<55c)');
  return tags.slice(0, 4);
}

function titleFormula(title: string): string {
  return title.replace(/\d[\d,]*/g, '___').replace(/\(([^)]+)\)/g, '(___)').trim();
}

function durationVsUsualClient(durationSec: number, medianDurationSec: number): string {
  if (!medianDurationSec || !durationSec) return 'unknown vs usual';
  const pct = Math.round(((durationSec - medianDurationSec) / medianDurationSec) * 100);
  if (pct === 0) return "about the channel's usual length";
  return `${pct > 0 ? '+' : ''}${pct}% ${pct > 0 ? 'longer' : 'shorter'} than usual`;
}

// Local fallback so the panel is never empty when the `breakdown` function isn't deployed yet.
// (No image vision here — that upgrade only arrives once the edge function is live.)
function heuristicBreakdown(v: Scored, medianDurationSec: number, pattern?: Pattern): WinBreakdown {
  const hookText = v.transcriptSnippet?.trim();
  const firstLine = hookText ? hookText.split(/(?<=[.!?])\s/)[0] : '';
  return {
    why: pattern
      ? `Pulls ${fmtMultiple(v.multiple)} the channel's daily pace — it executes the "${pattern.tag.toLowerCase()}" pattern: ${pattern.claim}`
      : `Pulls ${fmtMultiple(v.multiple)} the channel's typical daily pace — a clear outlier vs its own baseline.`,
    breakdown: {
      thumbnail: {
        verdict: 'Deploy the breakdown function to read the real thumbnail (contrast, face emotion, text size, curiosity gap).',
        tags: [],
      },
      title: { verdict: `Title leans on: ${titleTags(v.title).join(', ') || 'plain phrasing'}.`, tags: titleTags(v.title) },
      hook: {
        verdict: firstLine ? `Opens with: "${firstLine}"` : 'Transcript unavailable for this video (the YouTube API exposes none).',
        available: !!firstLine,
      },
      timing: { verdict: 'Trend/news timing needs a deploy to assess — treat as unknown for now.', confidence: 'low' },
      format: {
        verdict: `Runtime is ${durationVsUsualClient(v.durationSec, medianDurationSec)}.`,
        durationVsUsual: durationVsUsualClient(v.durationSec, medianDurationSec),
      },
    },
    clone: {
      titleFormula: titleFormula(v.title),
      thumbnail: 'Recreate a high-contrast frame with one clear focal subject and 2–3 words of bold text.',
      hookTemplate: firstLine
        ? 'Open mid-action like the winner — no greeting, state the promise, tease the payoff in the first two sentences.'
        : 'Open with a bold claim or a "stay until ___" loop in the first 10 seconds — skip the greeting.',
      angles: [],
    },
  };
}

function Dim({ label, verdict, tags, note }: { label: string; verdict: string; tags?: string[]; note?: string }) {
  return (
    <div className="rounded-xl border border-line bg-panel2/40 p-3">
      <div className="flex items-center justify-between mb-1.5">
        <span className="font-mono text-[10px] tracking-[0.18em] text-faint">{label}</span>
        {note ? <span className="font-mono text-[9px] text-muted">{note}</span> : null}
      </div>
      <p className="text-[12.5px] leading-snug text-muted">{verdict}</p>
      {tags && tags.length ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {tags.map((t) => (
            <span key={t} className="font-mono text-[9px] tracking-[0.08em] text-lime/90 border border-lime/30 rounded-full px-2 py-0.5">{t}</span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function WinBreakdown({ video, channelTitle, medianDurationSec, pattern }: {
  video: Scored;
  channelTitle: string;
  medianDurationSec: number;
  pattern?: Pattern;
}) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<WinBreakdown | null>(null);
  const [src, setSrc] = useState<'ai' | 'heuristic' | null>(null);
  const [loading, setLoading] = useState(false);

  async function toggle() {
    if (open) { setOpen(false); return; }
    setOpen(true);
    if (data) return;
    setLoading(true);
    try {
      setData(await breakdown(video, channelTitle, medianDurationSec, pattern));
      setSrc('ai');
    } catch {
      setData(heuristicBreakdown(video, medianDurationSec, pattern)); // function not deployed -> local heuristic
      setSrc('heuristic');
    } finally {
      setLoading(false);
    }
  }

  const thumbUrl = ytThumb(video.id);
  return (
    <div className="rounded-2xl border border-lime/30 bg-panel/60 backdrop-blur-sm overflow-hidden">
      <div className="flex items-stretch gap-4 p-4">
        <div className="relative w-40 sm:w-56 shrink-0 aspect-video rounded-xl overflow-hidden border border-line">
          {thumbUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl} alt={video.title} className="absolute inset-0 w-full h-full object-cover" />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center" style={{ background: 'linear-gradient(135deg,#1b2a1a,#0c0e11)' }}>
              <span className="font-mono text-[10px] text-lime/70">WIN</span>
            </div>
          )}
          <span className="absolute top-1.5 left-1.5 font-mono text-[9px] text-ink bg-lime rounded-full px-1.5 py-0.5">{fmtMultiple(video.multiple)} pace</span>
        </div>
        <div className="min-w-0 flex flex-col justify-center">
          <span className="font-mono text-[10px] tracking-[0.2em] text-lime">TOP POP-OFF · ANATOMY OF THE WIN</span>
          <p className="mt-1.5 text-[15px] leading-snug text-text clamp-2" title={video.title}>{video.title}</p>
          <span className="mt-1 font-mono text-[11px] text-faint">{fmtViews(video.views)} views · {fmtAge(video.ageDays)} old</span>
          <button
            onClick={toggle}
            disabled={loading}
            className="mt-3 self-start font-mono text-[11px] tracking-[0.1em] rounded-full px-3 py-1.5 bg-lime text-ink hover:opacity-90 transition disabled:opacity-70"
            aria-expanded={open}
          >
            {loading ? 'breaking down…' : open ? 'hide breakdown' : 'break down this win ✦'}
          </button>
        </div>
      </div>

      {open && data ? (
        <div className="border-t border-line p-4 reveal">
          <p className="text-[14px] leading-snug text-text mb-3"><span className="text-lime">Why it won — </span>{data.why}</p>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
            <Dim label="THUMBNAIL" verdict={data.breakdown.thumbnail.verdict} tags={data.breakdown.thumbnail.tags} note={src === 'ai' && thumbUrl ? 'from image' : undefined} />
            <Dim label="TITLE" verdict={data.breakdown.title.verdict} tags={data.breakdown.title.tags} />
            <Dim label="HOOK · FIRST 30s" verdict={data.breakdown.hook.verdict} note={data.breakdown.hook.available ? undefined : 'no transcript'} />
            <Dim label="TIMING" verdict={data.breakdown.timing.verdict} note={`${data.breakdown.timing.confidence} confidence`} />
            <Dim label="FORMAT" verdict={data.breakdown.format.verdict} note={data.breakdown.format.durationVsUsual} />
          </div>

          <div className="mt-4 rounded-xl border border-lime/25 bg-lime/5 p-3.5">
            <div className="font-mono text-[10px] tracking-[0.2em] text-lime mb-2.5">CLONE THIS WIN</div>
            <div className="space-y-2 text-[12.5px] leading-snug">
              <p><span className="font-mono text-[10px] text-faint">TITLE FORMULA </span><span className="text-text">{data.clone.titleFormula}</span></p>
              <p><span className="font-mono text-[10px] text-faint">THUMBNAIL </span><span className="text-muted">{data.clone.thumbnail}</span></p>
              <p><span className="font-mono text-[10px] text-faint">HOOK TEMPLATE </span><span className="text-muted">{data.clone.hookTemplate}</span></p>
              {data.clone.angles.length ? (
                <div>
                  <span className="font-mono text-[10px] text-faint">ANGLES</span>
                  <ul className="mt-1 space-y-1">
                    {data.clone.angles.map((a, i) => (
                      <li key={i} className="text-muted flex gap-2"><span className="text-lime">→</span>{a}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </div>

          {src === 'heuristic' ? (
            <p className="mt-3 font-mono text-[10px] text-amber/80">
              Heuristic preview — deploy the <span className="text-amber">breakdown</span> function for the vision-grounded thumbnail read + AI clone kit.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Week plan — visual day cards; the script outline hides behind a tap */
/* ------------------------------------------------------------------ */
const THUMB_GRADIENTS = [
  'linear-gradient(135deg, #1b2a1a, #0c0e11)',
  'linear-gradient(135deg, #2a1c14, #0c0e11)',
  'linear-gradient(135deg, #14202a, #0c0e11)',
  'linear-gradient(135deg, #241a2a, #0c0e11)',
  'linear-gradient(135deg, #2a2414, #0c0e11)',
  'linear-gradient(135deg, #14292a, #0c0e11)',
  'linear-gradient(135deg, #2a1420, #0c0e11)',
];

function DayCard({ r, idx }: { r: PlanRow; idx: number }) {
  const [open, setOpen] = useState(false);
  const [img, setImg] = useState<string | null>(null);
  const [imgLoading, setImgLoading] = useState(false);
  const [imgErr, setImgErr] = useState(false);

  async function runVisualize() {
    if (imgLoading) return;
    setImgErr(false);
    setImgLoading(true);
    try {
      setImg(await visualize(r.hook, r.thumbnailConcept));
    } catch {
      setImgErr(true); // edge function not deployed / no image model -> keep the gradient tile
    } finally {
      setImgLoading(false);
    }
  }

  return (
    <div
      className="card-hover reveal rounded-2xl border border-line bg-panel flex flex-col overflow-hidden"
      style={{ animationDelay: `${idx * 80}ms` }}
    >
      <div className="flex items-center justify-between px-3.5 pt-3.5">
        <span className="font-mono text-[11px] tracking-[0.18em] text-lime">{r.day}</span>
        <div className="flex items-center gap-2">
          {typeof r.predictedScore === 'number' ? (
            <span
              className="font-mono text-[10px] rounded-full px-2 py-0.5 border"
              style={{ color: r.predictedScore >= 75 ? '#c8fa4b' : r.predictedScore >= 55 ? '#f5c451' : '#ff6b4a', borderColor: 'currentColor' }}
              title="predicted viral score under your formula"
            >
              ⚡ {r.predictedScore}
            </span>
          ) : null}
          <span className="font-mono text-[10px] text-muted border border-line rounded-full px-2 py-0.5">{r.postTime}</span>
        </div>
      </div>

      {/* thumbnail tile — text concept by default; an AI mockup once 'visualize' is tapped */}
      <div
        className="mx-3.5 mt-3 aspect-video relative overflow-hidden rounded-xl border border-line"
        style={{ background: THUMB_GRADIENTS[idx % THUMB_GRADIENTS.length] }}
      >
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt={r.thumbnailConcept} className="absolute inset-0 w-full h-full object-cover" />
        ) : (
          <div className="absolute inset-0 p-3 flex items-end">
            <p className="font-display text-[15px] leading-tight text-text clamp-2">{r.thumbnailConcept}</p>
          </div>
        )}
        <span className="absolute top-2 left-2 font-mono text-[9px] tracking-[0.18em] text-faint">thumbnail</span>
        <button
          onClick={runVisualize}
          disabled={imgLoading}
          className="absolute top-2 right-2 font-mono text-[9px] tracking-[0.12em] rounded-full px-2 py-1 bg-ink/70 backdrop-blur-sm text-lime hover:bg-ink/90 transition disabled:opacity-70"
          aria-label="Generate an AI thumbnail mockup"
        >
          {imgLoading ? 'generating…' : img ? 'redo ✦' : 'visualize ✦'}
        </button>
        {imgErr ? (
          <span className="absolute bottom-2 right-2 font-mono text-[8px] text-coral/80">image unavailable</span>
        ) : null}
      </div>

      <div className="px-3.5 pt-3 pb-4 flex flex-col flex-1">
        <p className="font-display text-[18px] leading-[1.15] text-text clamp-2">{r.hook}</p>

        <div className="mt-auto pt-3 flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] text-lime border border-lime/30 bg-lime/5 rounded-full px-2.5 py-0.5">
            {r.basedOnPattern ? `from P${r.basedOnPattern}` : 'topic-driven'}
          </span>
          <button
            onClick={() => setOpen((o) => !o)}
            className="font-mono text-[11px] text-muted hover:text-lime transition inline-flex items-center gap-1"
            aria-expanded={open}
          >
            {open ? 'hide' : 'outline'} <span className={'transition-transform ' + (open ? 'rotate-90' : '')}>→</span>
          </button>
        </div>

        {open ? (
          <p className="mt-3 text-[12px] leading-relaxed text-faint reveal">{r.scriptOutline}</p>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

type Tab = 'autopsy' | 'formula' | 'plan' | 'library' | 'evolution' | 'matrix';
type SortKey = 'views' | 'completion' | 'likeRate' | 'shares';

export default function Page() {
  const [url, setUrl] = useState('youtube.com/@PeakPerformer');
  const [phase, setPhase] = useState<'idle' | 'analyzing' | 'done'>('idle');
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [plan, setPlan] = useState<PlanRow[] | null>(null);
  const [genLoading, setGenLoading] = useState(false);
  const [error, setError] = useState<{ message: string; examples?: ExampleChannel[] } | null>(null);
  const [tab, setTab] = useState<Tab>('autopsy');
  const [ladderSort, setLadderSort] = useState<LadderSort>('pace');

  // --- self-evolving formula state ---
  const [picks, setPicks] = useState<Set<string>>(new Set()); // video ids selected to clone
  const [formula, setFormula] = useState<FactorWeights>(DEFAULT_FORMULA);
  // when a saved formula version is the active one (drives Next Week); null = the picks-derived/default formula
  const [activeFormulaId, setActiveFormulaId] = useState<string | null>(null);
  const [topic, setTopic] = useState('');
  const [savingFormula, setSavingFormula] = useState(false);
  const [saveNote, setSaveNote] = useState<string | null>(null);

  // --- library / evolution / matrix data (lazy-loaded on first tab open) ---
  const [corpus, setCorpus] = useState<CorpusVideo[] | null>(null);
  const [corpusLoading, setCorpusLoading] = useState(false);
  const [libNiche, setLibNiche] = useState('all');
  const [libQ, setLibQ] = useState('');
  const [libSort, setLibSort] = useState<SortKey>('views');
  const [formulas, setFormulas] = useState<Formula[] | null>(null);
  const [formulasLoading, setFormulasLoading] = useState(false);
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [cloning, setCloning] = useState(false);

  const defaultFormula = result?.defaultFormula ?? DEFAULT_FORMULA;

  async function runAnalyze(target?: string) {
    const channelUrl = (target ?? url).trim();
    if (!channelUrl) return;
    setUrl(channelUrl);
    setError(null);
    setPlan(null);
    setResult(null);
    setPicks(new Set());
    setTab('autopsy');
    setPhase('analyzing');
    try {
      const r = await analyze(channelUrl);
      setResult(r);
      setFormula(r.defaultFormula ?? DEFAULT_FORMULA);
      setPhase('done');
    } catch (e) {
      const err = e as ApiError;
      setError({ message: err.message, examples: err.examples ?? EXAMPLE_FALLBACK });
      setPhase('idle');
    }
  }

  // Derive the formula from a set of picked video ids (blended with the channel default).
  function formulaFromPicks(ids: Set<string>): FactorWeights {
    const selectedScores = (result?.videos ?? [])
      .filter((v) => ids.has(v.id) && v.scores)
      .map((v) => v.scores!);
    return selectedScores.length ? deriveFormula(selectedScores, defaultFormula) : defaultFormula;
  }

  // Selecting videos to clone re-derives the formula from their factor profiles (blended with
  // the channel's default), exactly the "the formula learns from what you pick" loop. Picking
  // always leaves the picks-derived formula active (clears any applied saved version).
  function togglePick(id: string) {
    setPicks((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      setFormula(formulaFromPicks(next));
      setActiveFormulaId(null);
      return next;
    });
  }

  function resetFormula() {
    setPicks(new Set());
    setFormula(defaultFormula);
    setActiveFormulaId(null);
  }

  // Make a saved version the active formula (Next Week generates against it).
  function applySavedFormula(f: Formula) {
    setFormula(f.weights);
    setActiveFormulaId(f.id);
  }

  // Next Week formula picker: '__current__' = the picks-derived/default formula, else a saved id.
  function selectFormula(id: string) {
    if (id === '__current__') {
      setActiveFormulaId(null);
      setFormula(formulaFromPicks(picks));
      return;
    }
    const f = (formulas ?? []).find((x) => x.id === id);
    if (f) applySavedFormula(f);
  }

  async function runGenerate() {
    setGenLoading(true);
    setError(null);
    try {
      const rows = await generate({
        formula,
        topic: topic.trim() || undefined,
        autopsy: result?.autopsy,
        corpus: corpus ?? undefined,
      });
      setPlan(rows);
      setTab('plan');
    } catch (e) {
      setError({ message: (e as Error).message });
    } finally {
      setGenLoading(false);
    }
  }

  async function onSaveFormula(label: string, note: string) {
    setSavingFormula(true);
    setSaveNote(null);
    try {
      const saved = await saveFormula({
        label,
        weights: formula,
        derivedFrom: picks.size ? 'selection' : 'default',
        sourceVideoIds: [...picks],
        channelUrl: result?.channel.url,
        note,
      });
      setSaveNote(`saved "${saved.label}" — now your active formula`);
      setFormulas((prev) => (prev ? [saved, ...prev] : [saved]));
      setActiveFormulaId(saved.id);
    } catch (e) {
      setSaveNote((e as Error).message);
    } finally {
      setSavingFormula(false);
    }
  }

  async function loadCorpus() {
    setCorpusLoading(true);
    try {
      setCorpus(await listCorpus({ niche: libNiche, q: libQ, sort: libSort }));
    } catch {
      setCorpus([]);
    } finally {
      setCorpusLoading(false);
    }
  }

  // filter + sort the loaded corpus instantly client-side (server `loadCorpus` is only for refresh)
  const visibleCorpus = useMemo(() => {
    let rows = corpus ?? [];
    if (libNiche !== 'all') rows = rows.filter((v) => v.niche === libNiche);
    const needle = libQ.trim().toLowerCase();
    if (needle) rows = rows.filter((v) => (v.title + ' ' + v.formatTag + ' ' + v.niche).toLowerCase().includes(needle));
    return [...rows].sort((a, b) => (b[libSort] ?? 0) - (a[libSort] ?? 0));
  }, [corpus, libNiche, libQ, libSort]);

  async function genTopicCorpus() {
    if (!topic.trim()) return;
    setCorpusLoading(true);
    try {
      const gen = await generateCorpus(topic.trim(), formula, libNiche !== 'all' ? libNiche : undefined);
      setCorpus((prev) => [...gen, ...(prev ?? [])]);
    } catch (e) {
      setError({ message: (e as Error).message });
    } finally {
      setCorpusLoading(false);
    }
  }

  async function loadFormulas() {
    setFormulasLoading(true);
    try {
      setFormulas(await listFormulas());
    } catch {
      setFormulas([]);
    } finally {
      setFormulasLoading(false);
    }
  }

  async function loadAccounts() {
    setAccountsLoading(true);
    try {
      setAccounts(await listAccounts());
    } catch {
      setAccounts([]);
    } finally {
      setAccountsLoading(false);
    }
  }

  async function onClone(parentId: string) {
    setCloning(true);
    try {
      const handle = `@clone-${Math.random().toString(36).slice(2, 6)}`;
      await cloneAccount({ parentId, formulaId: '', angle: 'spun from the winning formula', handle });
      await loadAccounts();
    } catch (e) {
      setError({ message: (e as Error).message });
    } finally {
      setCloning(false);
    }
  }

  // Lazy-load each data tab the first time it's opened.
  useEffect(() => {
    if (tab === 'library' && corpus === null && !corpusLoading) loadCorpus();
    if ((tab === 'evolution' || tab === 'formula' || tab === 'plan') && formulas === null && !formulasLoading) loadFormulas();
    if (tab === 'matrix' && accounts === null && !accountsLoading) loadAccounts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const patterns = result?.autopsy.patterns ?? [];
  const videos = result?.videos ?? [];

  // Shared, age-aware winner/flop split: rank + colour by daily pace vs the channel median,
  // not by raw views (which just reward older videos).
  const { byId, scored, isWin, isBreakout, topWin, channelMax, medianDurationSec } = useMemo(() => {
    const s = scoreVideos(videos);
    return {
      ...s,
      scored: [...s.byId.values()],
      channelMax: Math.max(1, ...videos.map((v) => v.views)),
      medianDurationSec: median(videos.map((v) => v.durationSec).filter((d) => d > 0)),
    };
  }, [videos]);

  // The pattern the top pop-off best demonstrates (cited as evidence), else the first pattern.
  const topWinPattern = useMemo(
    () => (topWin ? patterns.find((p) => p.evidenceVideoIds.includes(topWin.id)) ?? patterns[0] : undefined),
    [patterns, topWin],
  );

  const showResults = result && phase === 'done';

  return (
    <div className="min-h-screen">
      {/* top bar */}
      <header className="sticky top-0 z-20 border-b border-line bg-ink/80 backdrop-blur-md">
        <div className="max-w-[1200px] mx-auto px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="inline-block w-3.5 h-3.5 rounded-[4px] bg-lime" />
            <span className="font-mono text-sm tracking-[0.25em] text-text">AI·MCN</span>
            <span className="hidden sm:inline font-mono text-[11px] tracking-[0.2em] text-faint">/ creator intel</span>
          </div>
          <div className="flex items-center gap-3">
            {result ? (
              <span
                className={
                  'font-mono text-[11px] tracking-[0.12em] rounded-full px-2.5 py-1 border ' +
                  (result.source === 'live' ? 'border-lime/40 text-lime bg-lime/5' : 'border-amber/40 text-amber bg-amber/5')
                }
              >
                {result.source === 'live' ? 'LIVE' : 'CACHED'}
              </span>
            ) : (
              <span className="font-mono text-[11px] tracking-[0.12em] rounded-full px-2.5 py-1 border border-line text-muted">READY</span>
            )}
            <span className="font-mono text-[11px] tracking-wide text-muted flex items-center gap-1.5">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-lime pulse-dot" /> ONLINE
            </span>
          </div>
        </div>
      </header>

      <main className="max-w-[1200px] mx-auto px-6 pb-28">
        {/* hero — full only before there are results */}
        {!showResults ? (
          <section className="pt-16 pb-10">
            <p className="font-mono text-[11px] tracking-[0.3em] text-lime">COMPARATIVE CHANNEL AUTOPSY</p>
            <h1 className="mt-4 font-display text-[2.9rem] sm:text-[4.4rem] leading-[0.98] tracking-tight max-w-4xl">
              See <span className="italic text-lime">why the wins won</span>.
              <br className="hidden sm:block" /> Then ship next week.
            </h1>
          </section>
        ) : null}

        {/* search bar — always available, compact once results show */}
        <section className={showResults ? 'pt-8' : 'pb-2'}>
          <form
            className="flex flex-col sm:flex-row gap-3 max-w-2xl"
            onSubmit={(e) => {
              e.preventDefault();
              runAnalyze();
            }}
          >
            <div className="flex-1 flex items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3.5 focus-within:border-lime/50 transition">
              <span className="font-mono text-lime text-sm">▸</span>
              <input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="youtube.com/@channel"
                className="flex-1 bg-transparent outline-none font-mono text-sm text-text placeholder:text-faint"
              />
              <span className="font-mono text-[11px] text-faint">⏎</span>
            </div>
            <button
              type="submit"
              disabled={phase === 'analyzing'}
              className="glow rounded-xl bg-lime text-ink font-semibold text-sm px-8 py-3.5 hover:brightness-95 transition disabled:opacity-60"
            >
              {phase === 'analyzing' ? 'Analyzing…' : 'Analyze →'}
            </button>
          </form>

          {/* error / A2 example buttons */}
          {error ? (
            <div className="mt-6 rounded-xl border border-coral/30 bg-coral/5 p-4 max-w-2xl reveal">
              <p className="text-[14px] text-text">{error.message}</p>
              {error.examples?.length ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {error.examples.map((ex) => (
                    <button
                      key={ex.url}
                      onClick={() => runAnalyze(ex.url)}
                      className="font-mono text-[12px] text-lime border border-lime/30 bg-lime/5 rounded-full px-3 py-1.5 hover:bg-lime/10 transition"
                    >
                      {ex.handle} <span className="text-faint">· {ex.subscriberCount}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </section>

        {/* loading state */}
        {phase === 'analyzing' ? (
          <div className="mt-10 rounded-2xl border border-line py-20 text-center">
            <div className="relative mx-auto w-72 h-px bg-line overflow-hidden scanbar" />
            <p className="mt-6 font-mono text-[12px] tracking-[0.2em] text-muted">
              Reading titles · hooks · retention — winners vs flops
            </p>
          </div>
        ) : null}

        {/* results */}
        {showResults ? (
          <>
            {/* channel meta strip */}
            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-2 font-mono text-[12px] text-muted reveal">
              <span className="text-text">{result.channel.handle}</span>
              {result.channel.subscriberCount ? (
                <span>subs <span className="text-text">{result.channel.subscriberCount}</span></span>
              ) : null}
              <span>analyzed <span className="text-text">{result.channel.analyzed}</span> videos</span>
              <span className="ml-auto text-faint">{result.source === 'cached' ? 'safety-net data' : 'live analysis'}</span>
            </div>

            {/* tab bar */}
            <nav className="mt-5 flex items-center gap-1 border-b border-line overflow-x-auto">
              <TabButton active={tab === 'autopsy'} onClick={() => setTab('autopsy')} label="Autopsy" hint={`${patterns.length} patterns`} />
              <TabButton active={tab === 'formula'} onClick={() => setTab('formula')} label="Formula" hint={picks.size ? `${picks.size} cloned` : 'default'} />
              <TabButton active={tab === 'plan'} onClick={() => setTab('plan')} label="Next Week" hint={plan ? '7 days' : 'generate'} />
              <TabButton active={tab === 'library'} onClick={() => setTab('library')} label="Library" hint="shared corpus" />
              <TabButton active={tab === 'evolution'} onClick={() => setTab('evolution')} label="Evolution" hint="versions" />
              <TabButton active={tab === 'matrix'} onClick={() => setTab('matrix')} label="Matrix" hint="accounts" />
            </nav>

            {/* tab: autopsy */}
            {tab === 'autopsy' ? (
              <div className="pt-7 space-y-7">
                {videos.length ? (
                  <div className="reveal space-y-3">
                    <PerformanceLadder scored={scored} sortBy={ladderSort} onSortChange={setLadderSort} isWin={isWin} isBreakout={isBreakout} picks={picks} onTogglePick={togglePick} />
                    {picks.size ? (
                      <div className="flex items-center justify-between rounded-xl border border-lime/30 bg-lime/5 px-4 py-3 reveal">
                        <span className="font-mono text-[12px] text-lime">{picks.size} video{picks.size === 1 ? '' : 's'} cloned → formula re-derived</span>
                        <button onClick={() => setTab('formula')} className="font-mono text-[11px] text-ink bg-lime rounded-full px-3 py-1.5 hover:brightness-95 transition">
                          see the new formula →
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {topWin ? (
                  <div className="reveal">
                    <WinBreakdown
                      video={topWin}
                      channelTitle={result?.channel.title ?? ''}
                      medianDurationSec={medianDurationSec}
                      pattern={topWinPattern}
                    />
                  </div>
                ) : null}

                <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
                  {patterns.map((p, i) => (
                    <PatternCard key={p.id} p={p} idx={i} videoById={byId} isWin={isWin} channelMax={channelMax} />
                  ))}
                </div>

                {!plan ? (
                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <button
                      onClick={runGenerate}
                      disabled={genLoading}
                      className="glow rounded-xl bg-lime text-ink font-semibold text-sm px-8 py-3.5 hover:brightness-95 transition disabled:opacity-60"
                    >
                      {genLoading ? 'Engineering next week…' : 'Generate next week →'}
                    </button>
                    <span className="font-mono text-[11px] text-faint">turns these patterns into a 7-day plan</span>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* tab: formula */}
            {tab === 'formula' ? (
              <FormulaTab
                formula={formula}
                defaultFormula={defaultFormula}
                pickedCount={picks.size}
                onReset={resetFormula}
                onSave={onSaveFormula}
                saving={savingFormula}
                savedNote={saveNote}
                saved={formulas ?? []}
                savedLoading={formulasLoading && formulas === null}
                activeFormulaId={activeFormulaId}
                onApplySaved={applySavedFormula}
              />
            ) : null}

            {/* tab: next week */}
            {tab === 'plan' ? (
              <div className="pt-7 space-y-6">
                {/* topic + formula control strip — every row is engineered against THIS formula */}
                <div className="rounded-2xl border border-line bg-panel/60 p-5 flex flex-col lg:flex-row lg:items-center gap-4">
                  <div className="flex-1">
                    <p className="font-mono text-[10px] tracking-[0.2em] text-faint mb-2">TOPIC (optional)</p>
                    <input
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      placeholder="e.g. a mobile tech intro video"
                      className="w-full bg-transparent border border-line rounded-lg px-3 py-2.5 font-mono text-[13px] text-text placeholder:text-faint outline-none focus:border-lime/50"
                    />
                  </div>
                  <div className="lg:w-72">
                    <p className="font-mono text-[10px] tracking-[0.2em] text-faint mb-2">USING FORMULA</p>
                    <select
                      value={activeFormulaId ?? '__current__'}
                      onChange={(e) => selectFormula(e.target.value)}
                      className="w-full bg-panel border border-lime/30 text-lime rounded-lg px-3 py-2.5 font-mono text-[12px] outline-none focus:border-lime/60 cursor-pointer"
                    >
                      <option value="__current__">{picks.size ? `current · ${picks.size} cloned` : 'default formula'}</option>
                      {(formulas ?? []).map((f) => (
                        <option key={f.id} value={f.id}>{f.label}</option>
                      ))}
                    </select>
                    <button onClick={() => setTab('formula')} className="mt-1.5 font-mono text-[10px] text-muted hover:text-lime transition">
                      edit / save versions →
                    </button>
                  </div>
                  <button
                    onClick={runGenerate}
                    disabled={genLoading}
                    className="glow rounded-xl bg-lime text-ink font-semibold text-sm px-7 py-3 hover:brightness-95 transition disabled:opacity-60 lg:self-end"
                  >
                    {genLoading ? 'Engineering…' : plan ? 'Regenerate →' : 'Generate next week →'}
                  </button>
                </div>

                {plan ? (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {plan.map((r, i) => (
                      <DayCard key={r.day + i} r={r} idx={i} />
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-line bg-panel/40 py-16 px-6 text-center">
                    <p className="font-display text-2xl text-text">Your next week, engineered</p>
                    <p className="mt-2 text-[14px] text-muted max-w-md mx-auto">
                      Pick a topic (or leave blank to use the channel autopsy), then generate a 7-day plan where each idea is engineered to score high on your chosen formula.
                    </p>
                  </div>
                )}
              </div>
            ) : null}

            {/* tab: library — shared viral-video corpus */}
            {tab === 'library' ? (
              <div className="pt-7 space-y-4">
                {topic.trim() ? (
                  <div className="flex items-center justify-between rounded-xl border border-lime/30 bg-lime/5 px-4 py-3">
                    <span className="font-mono text-[12px] text-lime">Generate a corpus for &quot;{topic.trim()}&quot; with your formula</span>
                    <button onClick={genTopicCorpus} disabled={corpusLoading} className="font-mono text-[11px] text-ink bg-lime rounded-full px-3 py-1.5 hover:brightness-95 transition disabled:opacity-60">
                      {corpusLoading ? 'generating…' : '+ generate corpus'}
                    </button>
                  </div>
                ) : (
                  <p className="font-mono text-[11px] text-faint">Tip: set a topic on the Next Week tab to generate a tailored corpus into this shared library.</p>
                )}
                <LibraryTab
                  videos={visibleCorpus}
                  loading={corpusLoading && !corpus}
                  niche={libNiche}
                  q={libQ}
                  sort={libSort}
                  niches={[...new Set((corpus ?? []).map((v) => v.niche))].sort()}
                  onNiche={(n) => { setLibNiche(n); }}
                  onQ={(q) => setLibQ(q)}
                  onSort={(s) => setLibSort(s)}
                />
                <div className="flex justify-center">
                  <button onClick={loadCorpus} disabled={corpusLoading} className="font-mono text-[11px] text-muted border border-line rounded-full px-4 py-2 hover:text-lime transition disabled:opacity-60">
                    {corpusLoading ? 'refreshing…' : 'refresh from server'}
                  </button>
                </div>
              </div>
            ) : null}

            {/* tab: evolution — saved formula versions */}
            {tab === 'evolution' ? (
              <EvolutionTab formulas={formulas ?? []} defaultFormula={defaultFormula} loading={formulasLoading && !formulas} />
            ) : null}

            {/* tab: matrix — original + cloned accounts */}
            {tab === 'matrix' ? (
              <MatrixTab accounts={accounts ?? []} loading={accountsLoading && !accounts} onClone={onClone} cloning={cloning} />
            ) : null}
          </>
        ) : null}

        <footer className="pt-20 font-mono text-[11px] text-faint">
          AI·MCN — the AI manager for solo creators · live on InsForge · autopsy by Claude Opus 4.8
        </footer>
      </main>
    </div>
  );
}

function TabButton({ active, onClick, label, hint }: { active: boolean; onClick: () => void; label: string; hint?: string }) {
  return (
    <button
      onClick={onClick}
      className={
        'relative -mb-px px-4 py-2.5 text-[13px] font-medium transition border-b-2 ' +
        (active ? 'text-text border-lime' : 'text-muted border-transparent hover:text-text')
      }
    >
      {label}
      {hint ? <span className="ml-2 font-mono text-[10px] text-faint">{hint}</span> : null}
    </button>
  );
}
