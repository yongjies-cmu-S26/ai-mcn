'use client';

import { useMemo, useState } from 'react';
import {
  analyze,
  generate,
  visualize,
  ApiError,
  type AnalyzeResult,
  type Pattern,
  type PlanRow,
  type Video,
  type ExampleChannel,
} from '@/lib/api';

const EXAMPLE_FALLBACK: ExampleChannel[] = [
  { handle: '@PeakPerformer', url: 'https://youtube.com/@PeakPerformer', title: 'Peak Performer', subscriberCount: '1.21M' },
  { handle: '@BuildWithCode', url: 'https://youtube.com/@BuildWithCode', title: 'Build With Code', subscriberCount: '542K' },
];

function fmtViews(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 2).replace(/\.?0+$/, '') + 'M';
  if (n >= 1_000) return Math.round(n / 1_000) + 'K';
  return String(n);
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
/* Performance ladder — the real view data, winners vs flops          */
/* ------------------------------------------------------------------ */
function PerformanceLadder({ videos, isWin }: { videos: Video[]; isWin: (id: string) => boolean }) {
  const ranked = [...videos].sort((a, b) => b.views - a.views);
  const max = Math.max(1, ...ranked.map((v) => v.views));
  return (
    <div className="rounded-2xl border border-line bg-panel/60 backdrop-blur-sm overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
        <span className="font-mono text-[11px] tracking-[0.2em] text-faint">Views · last {videos.length} videos</span>
        <div className="flex items-center gap-4 font-mono text-[10px] tracking-[0.12em]">
          <span className="flex items-center gap-1.5 text-lime"><i className="w-2.5 h-2.5 rounded-full bg-lime" /> winners</span>
          <span className="flex items-center gap-1.5 text-coral"><i className="w-2.5 h-2.5 rounded-full bg-coral" /> flops</span>
        </div>
      </div>
      <div className="p-5 space-y-2.5">
        {ranked.map((v, i) => {
          const win = isWin(v.id);
          const pct = Math.max(2, (v.views / max) * 100);
          return (
            <div key={v.id} className="group grid grid-cols-[1fr] sm:grid-cols-[minmax(0,260px)_1fr_auto] items-center gap-x-4 gap-y-1">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="font-mono text-[11px] text-faint w-5 shrink-0">{String(i + 1).padStart(2, '0')}</span>
                <Thumb video={v} win={win} className="w-12 h-7 rounded-md shrink-0 hidden sm:block" />
                <span className="truncate text-[13px] text-muted group-hover:text-text transition" title={v.title}>
                  {v.title}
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
              <span className={'font-mono text-[12px] tabular-nums text-right ' + (win ? 'text-lime' : 'text-coral')}>
                {fmtViews(v.views)}
              </span>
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
  videoById: Map<string, Video>;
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
        <span className="font-mono text-[10px] text-muted border border-line rounded-full px-2 py-0.5">{r.postTime}</span>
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
            from P{r.basedOnPattern}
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

type Tab = 'autopsy' | 'plan';

export default function Page() {
  const [url, setUrl] = useState('youtube.com/@PeakPerformer');
  const [phase, setPhase] = useState<'idle' | 'analyzing' | 'done'>('idle');
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [plan, setPlan] = useState<PlanRow[] | null>(null);
  const [genLoading, setGenLoading] = useState(false);
  const [error, setError] = useState<{ message: string; examples?: ExampleChannel[] } | null>(null);
  const [tab, setTab] = useState<Tab>('autopsy');

  async function runAnalyze(target?: string) {
    const channelUrl = (target ?? url).trim();
    if (!channelUrl) return;
    setUrl(channelUrl);
    setError(null);
    setPlan(null);
    setResult(null);
    setTab('autopsy');
    setPhase('analyzing');
    try {
      const r = await analyze(channelUrl);
      setResult(r);
      setPhase('done');
    } catch (e) {
      const err = e as ApiError;
      setError({ message: err.message, examples: err.examples ?? EXAMPLE_FALLBACK });
      setPhase('idle');
    }
  }

  async function runGenerate() {
    if (!result) return;
    setGenLoading(true);
    try {
      const rows = await generate(result.autopsy);
      setPlan(rows);
      setTab('plan');
    } catch (e) {
      setError({ message: (e as Error).message });
    } finally {
      setGenLoading(false);
    }
  }

  const patterns = result?.autopsy.patterns ?? [];
  const videos = result?.videos ?? [];

  // Shared winner/flop split: a video "wins" if its views are at/above the channel median.
  const { videoById, isWin, channelMax } = useMemo(() => {
    const map = new Map<string, Video>();
    videos.forEach((v) => map.set(v.id, v));
    const sorted = videos.map((v) => v.views).sort((a, b) => a - b);
    const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
    const max = Math.max(1, ...videos.map((v) => v.views));
    return {
      videoById: map,
      channelMax: max,
      isWin: (id: string) => {
        const v = map.get(id);
        return !!v && v.views >= median;
      },
    };
  }, [videos]);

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
            <nav className="mt-5 flex items-center gap-1 border-b border-line">
              <TabButton active={tab === 'autopsy'} onClick={() => setTab('autopsy')} label="Autopsy" hint={`${patterns.length} patterns`} />
              <TabButton active={tab === 'plan'} onClick={() => setTab('plan')} label="Next Week" hint={plan ? '7 days' : 'generate'} />
            </nav>

            {/* tab: autopsy */}
            {tab === 'autopsy' ? (
              <div className="pt-7 space-y-7">
                {videos.length ? (
                  <div className="reveal">
                    <PerformanceLadder videos={videos} isWin={isWin} />
                  </div>
                ) : null}

                <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
                  {patterns.map((p, i) => (
                    <PatternCard key={p.id} p={p} idx={i} videoById={videoById} isWin={isWin} channelMax={channelMax} />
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

            {/* tab: next week */}
            {tab === 'plan' ? (
              <div className="pt-7">
                {plan ? (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {plan.map((r, i) => (
                      <DayCard key={r.day + i} r={r} idx={i} />
                    ))}
                  </div>
                ) : (
                  /* empty state — like the reference's "appears here" panel */
                  <div className="rounded-2xl border border-line bg-panel/40 py-20 px-6 text-center">
                    <p className="font-display text-2xl text-text">Your next week, engineered</p>
                    <p className="mt-2 text-[14px] text-muted max-w-md mx-auto">
                      Generate a 7-day plan where every day is a hook, thumbnail, and outline built from the patterns above.
                    </p>
                    <button
                      onClick={runGenerate}
                      disabled={genLoading}
                      className="glow rounded-xl bg-lime text-ink font-semibold text-sm px-8 py-3.5 mt-6 hover:brightness-95 transition disabled:opacity-60"
                    >
                      {genLoading ? 'Engineering next week…' : 'Generate next week →'}
                    </button>
                  </div>
                )}
              </div>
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
