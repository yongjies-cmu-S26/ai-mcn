'use client';

import { useState } from 'react';
import {
  analyze,
  generate,
  ApiError,
  type AnalyzeResult,
  type Pattern,
  type PlanRow,
  type ExampleChannel,
} from '@/lib/api';

const EXAMPLE_FALLBACK: ExampleChannel[] = [
  { handle: '@PeakPerformer', url: 'https://youtube.com/@PeakPerformer', title: 'Peak Performer', subscriberCount: '1.21M' },
  { handle: '@BuildWithCode', url: 'https://youtube.com/@BuildWithCode', title: 'Build With Code', subscriberCount: '542K' },
];

function Chip({ children, accent }: { children: React.ReactNode; accent?: boolean }) {
  return (
    <span
      className={
        'inline-flex items-center gap-1.5 font-mono text-[11px] tracking-wide px-2 py-1 border ' +
        (accent ? 'border-lime/30 text-lime bg-lime/5' : 'border-line text-muted')
      }
    >
      {children}
    </span>
  );
}

function PatternCard({ p }: { p: Pattern }) {
  return (
    <div className="card-hover border border-line bg-panel p-5 flex flex-col h-full">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] tracking-[0.2em] text-faint">PATTERN {p.id}</span>
        <span className="font-mono text-[11px] tracking-[0.2em] text-muted border border-line px-2 py-0.5">{p.tag}</span>
      </div>
      <p className="mt-4 text-[17px] leading-snug font-medium text-text">{p.claim}</p>
      <div className="mt-5 flex items-baseline gap-2">
        <span className="font-mono text-3xl font-semibold text-lime">
          {p.dir === 'up' ? '▲' : '▼'} {p.metric}
        </span>
        <span className="font-mono text-[11px] tracking-wide text-muted">{p.unit}</span>
      </div>
      {p.detail ? <p className="mt-4 text-[13px] leading-relaxed text-muted border-l border-line pl-3">{p.detail}</p> : null}
      <div className="mt-auto pt-5">
        <div className="font-mono text-[10px] tracking-[0.2em] text-faint mb-2">EVIDENCE</div>
        <div className="flex flex-wrap gap-1.5">
          {p.evidenceVideoIds.map((e) => (
            <span key={e} className="font-mono text-[11px] text-text border border-line px-2 py-0.5">
              {e}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Page() {
  const [url, setUrl] = useState('youtube.com/@PeakPerformer');
  const [phase, setPhase] = useState<'idle' | 'analyzing' | 'done'>('idle');
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [plan, setPlan] = useState<PlanRow[] | null>(null);
  const [genLoading, setGenLoading] = useState(false);
  const [error, setError] = useState<{ message: string; examples?: ExampleChannel[] } | null>(null);

  async function runAnalyze(target?: string) {
    const channelUrl = (target ?? url).trim();
    if (!channelUrl) return;
    setUrl(channelUrl);
    setError(null);
    setPlan(null);
    setResult(null);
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
    } catch (e) {
      setError({ message: (e as Error).message });
    } finally {
      setGenLoading(false);
    }
  }

  const patterns = result?.autopsy.patterns ?? [];

  return (
    <div className="min-h-screen">
      {/* top bar */}
      <header className="sticky top-0 z-10 border-b border-line bg-ink/85 backdrop-blur">
        <div className="max-w-[1140px] mx-auto px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="inline-block w-3.5 h-3.5 bg-lime" />
            <span className="font-mono text-sm tracking-[0.25em] text-text">AI·MCN</span>
            <span className="hidden sm:inline font-mono text-[11px] tracking-[0.2em] text-faint">creators / intel</span>
          </div>
          <div className="flex items-center gap-3">
            {result ? <Chip accent={result.source === 'live'}>{result.source === 'live' ? 'LIVE' : 'CACHED'}</Chip> : <Chip>READY</Chip>}
            <span className="font-mono text-[11px] tracking-wide text-muted flex items-center gap-1.5">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-lime pulse-dot" /> ONLINE
            </span>
          </div>
        </div>
      </header>

      <main className="max-w-[1140px] mx-auto px-6 pb-24">
        {/* hero / command line */}
        <section className="pt-14 pb-10">
          <p className="font-mono text-[11px] tracking-[0.25em] text-lime">COMPARATIVE CHANNEL AUTOPSY</p>
          <h1 className="mt-4 text-4xl sm:text-5xl font-semibold leading-[1.05] tracking-tight max-w-3xl">
            Paste a channel. See <span className="text-lime">why the wins won</span>—then ship next week.
          </h1>
          <p className="mt-4 text-muted max-w-xl text-[15px] leading-relaxed">
            We read the last videos, compare winners against flops, and surface patterns that are quantified,
            comparative, and cited to the exact videos that prove them.
          </p>

          <form
            className="mt-8 flex flex-col sm:flex-row gap-3 max-w-2xl"
            onSubmit={(e) => {
              e.preventDefault();
              runAnalyze();
            }}
          >
            <div className="flex-1 flex items-center gap-3 border border-line bg-panel px-4 py-3">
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
              className="glow bg-lime text-ink font-semibold text-sm px-7 py-3 hover:brightness-95 transition disabled:opacity-60"
            >
              {phase === 'analyzing' ? 'Analyzing…' : 'Analyze'}
            </button>
          </form>

          {/* error / A2 example buttons */}
          {error ? (
            <div className="mt-6 border border-line bg-panel p-4 max-w-2xl">
              <p className="text-[14px] text-text">{error.message}</p>
              {error.examples?.length ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {error.examples.map((ex) => (
                    <button
                      key={ex.url}
                      onClick={() => runAnalyze(ex.url)}
                      className="font-mono text-[12px] text-lime border border-lime/30 bg-lime/5 px-3 py-1.5 hover:bg-lime/10 transition"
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
          <div className="border-y border-line py-16 text-center">
            <div className="relative mx-auto w-64 h-px bg-line overflow-hidden scanbar" />
            <p className="mt-5 font-mono text-[12px] tracking-[0.2em] text-muted">
              RUNNING COMPARATIVE AUTOPSY · WINNERS vs FLOPS
            </p>
          </div>
        ) : null}

        {/* results */}
        {result && phase === 'done' ? (
          <>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-y border-line py-3 font-mono text-[12px] text-muted">
              <span className="text-text">{result.channel.handle}</span>
              {result.channel.subscriberCount ? (
                <span>
                  subs <span className="text-text">{result.channel.subscriberCount}</span>
                </span>
              ) : null}
              <span>
                analyzed <span className="text-text">{result.channel.analyzed}</span> videos
              </span>
              <span className="ml-auto text-faint">{result.source === 'cached' ? 'safety-net data' : 'live analysis'}</span>
            </div>

            <section className="pt-10">
              <div className="flex items-baseline justify-between mb-5">
                <h2 className="font-mono text-[12px] tracking-[0.25em] text-faint">AUTOPSY · {patterns.length} PATTERNS</h2>
                <span className="font-mono text-[11px] text-faint">winners vs flops</span>
              </div>
              <div className="grid md:grid-cols-3 gap-4">
                {patterns.map((p) => (
                  <PatternCard key={p.id} p={p} />
                ))}
              </div>

              <div className="mt-8 flex items-center gap-4">
                <button
                  onClick={runGenerate}
                  disabled={genLoading}
                  className="glow bg-lime text-ink font-semibold text-sm px-7 py-3 hover:brightness-95 transition disabled:opacity-60"
                >
                  {genLoading ? 'Engineering next week…' : 'Generate next week →'}
                </button>
                <span className="font-mono text-[11px] text-faint">flows the patterns above into a 7-day plan</span>
              </div>
            </section>

            {plan ? (
              <section className="pt-14">
                <div className="flex items-baseline justify-between mb-5">
                  <h2 className="font-mono text-[12px] tracking-[0.25em] text-faint">NEXT WEEK · ENGINEERED</h2>
                  <span className="font-mono text-[11px] text-faint">each row cites its source pattern</span>
                </div>
                <div className="border border-line overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[820px]">
                    <thead>
                      <tr className="font-mono text-[10px] tracking-[0.2em] text-faint">
                        <th className="px-4 py-3 font-normal border-b border-line">DAY</th>
                        <th className="px-4 py-3 font-normal border-b border-line">HOOK</th>
                        <th className="px-4 py-3 font-normal border-b border-line">SCRIPT OUTLINE</th>
                        <th className="px-4 py-3 font-normal border-b border-line">THUMBNAIL</th>
                        <th className="px-4 py-3 font-normal border-b border-line">POST</th>
                        <th className="px-4 py-3 font-normal border-b border-line">FROM</th>
                      </tr>
                    </thead>
                    <tbody>
                      {plan.map((r, i) => (
                        <tr key={r.day + i} className={'align-top ' + (i % 2 ? 'bg-panel/40' : '')}>
                          <td className="px-4 py-4 font-mono text-[12px] text-lime border-b border-line whitespace-nowrap">{r.day}</td>
                          <td className="px-4 py-4 text-[14px] font-medium text-text border-b border-line max-w-[220px]">{r.hook}</td>
                          <td className="px-4 py-4 text-[13px] text-muted border-b border-line max-w-[300px] leading-relaxed">{r.scriptOutline}</td>
                          <td className="px-4 py-4 text-[13px] text-muted border-b border-line max-w-[200px]">{r.thumbnailConcept}</td>
                          <td className="px-4 py-4 font-mono text-[12px] text-text border-b border-line whitespace-nowrap">{r.postTime}</td>
                          <td className="px-4 py-4 border-b border-line whitespace-nowrap">
                            <span className="font-mono text-[11px] text-lime border border-lime/30 bg-lime/5 px-2 py-0.5">P{r.basedOnPattern}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null}
          </>
        ) : null}

        <footer className="pt-16 font-mono text-[11px] text-faint">
          AI·MCN — the AI manager for solo creators · live on InsForge · autopsy by Claude Opus 4.8
        </footer>
      </main>
    </div>
  );
}
