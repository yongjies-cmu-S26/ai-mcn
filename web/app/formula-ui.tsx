'use client';

/* ------------------------------------------------------------------ */
/* Self-evolving formula UI — radar, factor bars, score gauge, and the */
/* Formula / Library / Evolution / Matrix tab bodies. Presentational:  */
/* all data + handlers live in page.tsx and are passed down as props.  */
/* ------------------------------------------------------------------ */
import { useMemo, useState } from 'react';
import {
  FACTORS,
  FACTOR_LABELS,
  type Factor,
  type FactorWeights,
  type FactorScores,
  type CorpusVideo,
  type Formula,
  type Account,
} from '@/lib/api';

function fmtViews(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 2).replace(/\.?0+$/, '') + 'M';
  if (n >= 1_000) return Math.round(n / 1_000) + 'K';
  return String(n);
}

function fmtDuration(sec?: number): string {
  if (sec == null) return '—';
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

function fmtDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// lime (high) -> amber (mid) -> coral (low), used everywhere a 0..100 score is shown
export function scoreColor(s: number): string {
  if (s >= 75) return '#c8fa4b';
  if (s >= 55) return '#f5c451';
  return '#ff6b4a';
}

/* A compact circular gauge for a predicted/aggregate 0..100 score. */
export function ScoreGauge({ score, size = 44, label }: { score: number; size?: number; label?: string }) {
  const r = (size - 6) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, score)) / 100;
  const col = scoreColor(score);
  return (
    <div className="flex flex-col items-center gap-1">
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={4} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={col}
          strokeWidth={4}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          style={{ transition: 'stroke-dashoffset .8s ease' }}
        />
        <text x="50%" y="50%" dy="0.35em" textAnchor="middle" className="rotate-90" style={{ transformOrigin: 'center' }} fill={col} fontSize={size * 0.3} fontFamily="monospace">
          {Math.round(score)}
        </text>
      </svg>
      {label ? <span className="font-mono text-[9px] tracking-[0.12em] text-faint">{label}</span> : null}
    </div>
  );
}

/* Horizontal factor weight bars (used in the Formula tab + saved versions). */
export function FactorBars({ weights, compare }: { weights: FactorWeights; compare?: FactorWeights }) {
  const max = Math.max(40, ...FACTORS.map((f) => weights[f] ?? 0));
  return (
    <div className="space-y-2">
      {[...FACTORS].sort((a, b) => (weights[b] ?? 0) - (weights[a] ?? 0)).map((f) => {
        const v = weights[f] ?? 0;
        const prev = compare?.[f];
        const delta = prev != null ? Math.round(v) - Math.round(prev) : null;
        return (
          <div key={f} className="grid grid-cols-[110px_1fr_auto] items-center gap-3">
            <span className="font-mono text-[11px] text-muted truncate">{FACTOR_LABELS[f]}</span>
            <div className="h-2.5 rounded-full bg-line/30 overflow-hidden">
              <div className="h-full rounded-full bar-grow" style={{ width: `${(v / max) * 100}%`, background: 'linear-gradient(90deg, rgba(200,250,75,0.5), #c8fa4b)' }} />
            </div>
            <span className="font-mono text-[11px] tabular-nums text-text w-16 text-right">
              {Math.round(v)}%
              {delta != null && delta !== 0 ? (
                <span className={'ml-1 ' + (delta > 0 ? 'text-lime' : 'text-coral')}>{delta > 0 ? '▲' : '▼'}{Math.abs(delta)}</span>
              ) : null}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/* SVG radar chart. Renders one weights polygon, optionally overlaying a faint `compare`
   polygon (e.g. the default formula) so the diff is visible at a glance. */
export function Radar({ weights, compare, size = 230 }: { weights: FactorWeights; compare?: FactorWeights; size?: number }) {
  const cx = size / 2;
  const cy = size / 2;
  const R = size / 2 - 30;
  const max = Math.max(40, ...FACTORS.map((f) => Math.max(weights[f] ?? 0, compare?.[f] ?? 0)));
  const pt = (i: number, val: number) => {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / FACTORS.length;
    const rr = (Math.max(0, val) / max) * R;
    return [cx + rr * Math.cos(ang), cy + rr * Math.sin(ang)];
  };
  const poly = (w: FactorWeights) => FACTORS.map((f, i) => pt(i, w[f] ?? 0).join(',')).join(' ');
  const rings = [0.25, 0.5, 0.75, 1];
  return (
    <svg width={size} height={size} className="mx-auto">
      {rings.map((g) => (
        <polygon
          key={g}
          points={FACTORS.map((_, i) => {
            const ang = -Math.PI / 2 + (i * 2 * Math.PI) / FACTORS.length;
            return [cx + g * R * Math.cos(ang), cy + g * R * Math.sin(ang)].join(',');
          }).join(' ')}
          fill="none"
          stroke="rgba(255,255,255,0.06)"
        />
      ))}
      {FACTORS.map((f, i) => {
        const [x, y] = pt(i, max);
        const [lx, ly] = [cx + (x - cx) * 1.16, cy + (y - cy) * 1.16];
        return (
          <g key={f}>
            <line x1={cx} y1={cy} x2={x} y2={y} stroke="rgba(255,255,255,0.06)" />
            <text x={lx} y={ly} dy="0.35em" textAnchor="middle" fill="#8a93a3" fontSize={8.5} fontFamily="monospace">
              {f}
            </text>
          </g>
        );
      })}
      {compare ? <polygon points={poly(compare)} fill="rgba(138,147,163,0.10)" stroke="rgba(138,147,163,0.5)" strokeDasharray="3 3" /> : null}
      <polygon points={poly(weights)} fill="rgba(200,250,75,0.16)" stroke="#c8fa4b" strokeWidth={1.5} />
    </svg>
  );
}

/* The mini factor profile shown inline on a video / corpus row (7 tiny bars). */
export function MiniProfile({ scores }: { scores?: FactorScores }) {
  if (!scores) return null;
  return (
    <div className="flex items-end gap-[3px] h-7" title="factor profile">
      {FACTORS.map((f) => (
        <div key={f} className="w-[5px] rounded-sm" title={`${FACTOR_LABELS[f]}: ${Math.round(scores[f])}`} style={{ height: `${Math.max(8, scores[f])}%`, background: scoreColor(scores[f]) }} />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Formula tab                                                         */
/* ------------------------------------------------------------------ */
export function FormulaTab({
  formula,
  defaultFormula,
  pickedCount,
  onReset,
  onSave,
  saving,
  savedNote,
  saved = [],
  savedLoading = false,
  activeFormulaId = null,
  onApplySaved,
}: {
  formula: FactorWeights;
  defaultFormula: FactorWeights;
  pickedCount: number;
  onReset: () => void;
  onSave: (label: string, note: string) => void;
  saving: boolean;
  savedNote?: string | null;
  saved?: Formula[];
  savedLoading?: boolean;
  activeFormulaId?: string | null;
  onApplySaved?: (f: Formula) => void;
}) {
  const [label, setLabel] = useState('');
  const isDefault = FACTORS.every((f) => Math.round(formula[f]) === Math.round(defaultFormula[f]));
  const diffNote = useMemo(() => {
    const ups = [...FACTORS].filter((f) => Math.round(formula[f]) > Math.round(defaultFormula[f]));
    const downs = [...FACTORS].filter((f) => Math.round(formula[f]) < Math.round(defaultFormula[f]));
    const topUp = ups.sort((a, b) => (formula[b] - defaultFormula[b]) - (formula[a] - defaultFormula[a]))[0];
    const topDown = downs.sort((a, b) => (defaultFormula[a] - formula[a]) - (defaultFormula[b] - formula[b]))[0];
    if (!topUp && !topDown) return 'Matches the default.';
    return [topUp ? `${FACTOR_LABELS[topUp]} ↑` : '', topDown ? `${FACTOR_LABELS[topDown]} ↓` : ''].filter(Boolean).join(', ');
  }, [formula, defaultFormula]);

  return (
    <div className="pt-7 space-y-7">
    <div className="grid lg:grid-cols-[1fr_360px] gap-7">
      <div className="rounded-2xl border border-line bg-panel/60 p-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <p className="font-mono text-[11px] tracking-[0.2em] text-faint">CURRENT FORMULA</p>
            <p className="mt-1 text-[13px] text-muted">
              {isDefault
                ? 'The default we recommend.'
                : activeFormulaId
                ? `Active saved version · ${diffNote}`
                : `Re-derived from ${pickedCount} cloned video${pickedCount === 1 ? '' : 's'} · ${diffNote}`}
            </p>
          </div>
          {!isDefault ? (
            <button onClick={onReset} className="font-mono text-[11px] text-muted hover:text-lime transition border border-line rounded-full px-3 py-1.5">
              reset to default
            </button>
          ) : null}
        </div>
        <FactorBars weights={formula} compare={isDefault ? undefined : defaultFormula} />
      </div>

      <div className="rounded-2xl border border-line bg-panel/60 p-6 flex flex-col">
        <p className="font-mono text-[11px] tracking-[0.2em] text-faint mb-2">FORMULA vs DEFAULT</p>
        <Radar weights={formula} compare={isDefault ? undefined : defaultFormula} />
        <div className="mt-4 flex items-center gap-4 font-mono text-[10px]">
          <span className="flex items-center gap-1.5 text-lime"><i className="w-3 h-0.5 bg-lime inline-block" /> current</span>
          {!isDefault ? <span className="flex items-center gap-1.5 text-muted"><i className="w-3 h-0.5 inline-block" style={{ borderTop: '1px dashed #8a93a3' }} /> default</span> : null}
        </div>

        <div className="mt-5 pt-5 border-t border-line space-y-2.5">
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="name this version (e.g. v3 · hook-heavy)"
            className="w-full bg-transparent border border-line rounded-lg px-3 py-2 font-mono text-[12px] text-text placeholder:text-faint outline-none focus:border-lime/50"
          />
          <button
            onClick={() => onSave(label || `formula ${new Date().toISOString().slice(0, 10)}`, diffNote)}
            disabled={saving}
            className="w-full glow rounded-lg bg-lime text-ink font-semibold text-[13px] py-2.5 hover:brightness-95 transition disabled:opacity-60"
          >
            {saving ? 'saving…' : 'Save formula version →'}
          </button>
          {savedNote ? <p className="font-mono text-[11px] text-lime text-center">{savedNote}</p> : null}
        </div>
      </div>
    </div>

      {/* Saved formula versions — pick one to make it the active formula (used by Next Week). */}
      <div className="rounded-2xl border border-line bg-panel/60 p-6">
        <p className="font-mono text-[11px] tracking-[0.2em] text-faint mb-1">SAVED FORMULAS</p>
        <p className="text-[12px] text-muted mb-4">Apply one to make it your active formula — Next Week generates against it.</p>
        {savedLoading ? (
          <p className="font-mono text-[12px] text-muted">loading saved formulas…</p>
        ) : !saved.length ? (
          <p className="font-mono text-[12px] text-muted">No saved versions yet. Clone winners on Autopsy, then save the re-derived formula above.</p>
        ) : (
          <div className="space-y-2">
            {saved.map((f) => {
              const active = activeFormulaId === f.id;
              const top = [...FACTORS].sort((a, b) => (f.weights[b] ?? 0) - (f.weights[a] ?? 0)).slice(0, 3);
              return (
                <div key={f.id} className={'flex items-center gap-3 rounded-xl border px-4 py-3 transition ' + (active ? 'border-lime/60 bg-lime/5' : 'border-line bg-panel/40')}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[14px] text-text truncate">{f.label}</span>
                      {active ? <span className="font-mono text-[9px] text-ink bg-lime rounded-full px-2 py-0.5">active</span> : null}
                      <span className="font-mono text-[10px] text-faint ml-auto whitespace-nowrap">{String(f.createdAt).slice(0, 10)}</span>
                    </div>
                    <span className="font-mono text-[10px] text-muted truncate block">
                      {top.map((t) => `${FACTOR_LABELS[t]} ${Math.round(f.weights[t] ?? 0)}%`).join(' · ')}
                    </span>
                  </div>
                  <button
                    onClick={() => onApplySaved?.(f)}
                    disabled={active}
                    className={'font-mono text-[11px] rounded-full px-3 py-1.5 border transition whitespace-nowrap ' + (active ? 'border-line text-faint' : 'border-lime/30 text-lime bg-lime/5 hover:bg-lime/10')}
                  >
                    {active ? 'in use' : 'use this →'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Library tab — shared viral-video corpus                             */
/* ------------------------------------------------------------------ */
/* One performance stat (big value + small label), OPC-style. */
function CorpusStat({ value, label, hi }: { value: string; label: string; hi?: boolean }) {
  return (
    <div className="leading-tight">
      <div className={'font-mono text-[15px] tabular-nums ' + (hi ? 'text-lime' : 'text-text')}>{value}</div>
      <div className="font-mono text-[9px] tracking-[0.1em] text-faint">{label}</div>
    </div>
  );
}

export function LibraryTab({
  videos,
  loading,
  niche,
  q,
  sort,
  niches,
  onNiche,
  onQ,
  onSort,
}: {
  videos: CorpusVideo[];
  loading: boolean;
  niche: string;
  q: string;
  sort: 'views' | 'completion' | 'likeRate' | 'shares';
  niches: string[];
  onNiche: (n: string) => void;
  onQ: (q: string) => void;
  onSort: (s: 'views' | 'completion' | 'likeRate' | 'shares') => void;
}) {
  return (
    <div className="pt-7 space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <input
          value={q}
          onChange={(e) => onQ(e.target.value)}
          placeholder="search titles, formats…"
          className="flex-1 min-w-[200px] bg-panel border border-line rounded-lg px-3 py-2 font-mono text-[12px] text-text placeholder:text-faint outline-none focus:border-lime/50"
        />
        <div className="flex items-center rounded-full border border-line overflow-hidden font-mono text-[10px]">
          {(['views', 'completion', 'likeRate', 'shares'] as const).map((s) => (
            <button key={s} onClick={() => onSort(s)} className={'px-2.5 py-1.5 transition ' + (sort === s ? 'bg-lime text-ink' : 'text-muted hover:text-text')}>
              {s}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {['all', ...niches].map((n) => (
          <button
            key={n}
            onClick={() => onNiche(n)}
            className={'font-mono text-[11px] rounded-full px-3 py-1.5 border transition ' + (niche === n ? 'border-lime/50 text-lime bg-lime/5' : 'border-line text-muted hover:text-text')}
          >
            {n}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-line py-16 text-center font-mono text-[12px] text-muted">loading the shared corpus…</div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {videos.map((v) => (
            <div key={v.id} className="card-hover rounded-2xl border border-line bg-panel p-4 flex flex-col">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] tracking-[0.12em] text-ink bg-lime rounded-full px-2 py-0.5">{v.formatTag}</span>
                <div className="flex items-center gap-2">
                  {v.source === 'generated' ? <span className="font-mono text-[9px] text-amber border border-amber/30 rounded-full px-2 py-0.5">generated</span> : null}
                  <span className="font-mono text-[9px] text-faint">{v.niche}</span>
                </div>
              </div>
              <p className="mt-3 font-display text-[16px] leading-tight text-text clamp-2 flex-1">{v.title}</p>
              {/* OPC-style performance stat row */}
              <div className="mt-4 grid grid-cols-3 gap-y-3 gap-x-2">
                <CorpusStat value={v.views != null ? fmtViews(v.views) : '—'} label="views" hi />
                <CorpusStat value={v.completion != null ? Math.round(v.completion * 100) + '%' : '—'} label="completion" />
                <CorpusStat value={v.likeRate != null ? (v.likeRate * 100).toFixed(1) + '%' : '—'} label="like/view" />
                <CorpusStat value={v.shares != null ? fmtViews(v.shares) : '—'} label="shares" />
                <CorpusStat value={v.comments != null ? fmtViews(v.comments) : '—'} label="comments" />
                <CorpusStat value={fmtDuration(v.durationSec)} label={fmtDate(v.publishedAt) || 'length'} />
              </div>
              {v.scores ? (
                <div className="mt-3 pt-3 border-t border-line/60 flex items-center justify-between">
                  <MiniProfile scores={v.scores} />
                  <span className="font-mono text-[9px] tracking-[0.12em] text-faint">factor profile</span>
                </div>
              ) : null}
            </div>
          ))}
          {!videos.length ? (
            <div className="col-span-full rounded-2xl border border-line py-16 text-center font-mono text-[12px] text-muted">no videos match those filters.</div>
          ) : null}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Evolution tab — saved formula versions over time                   */
/* ------------------------------------------------------------------ */
export function EvolutionTab({ formulas, defaultFormula, loading }: { formulas: Formula[]; defaultFormula: FactorWeights; loading: boolean }) {
  if (loading) return <div className="pt-7"><div className="rounded-2xl border border-line py-16 text-center font-mono text-[12px] text-muted">loading saved formulas…</div></div>;
  if (!formulas.length)
    return (
      <div className="pt-7">
        <div className="rounded-2xl border border-line bg-panel/40 py-16 px-6 text-center">
          <p className="font-display text-2xl text-text">No saved versions yet</p>
          <p className="mt-2 text-[14px] text-muted max-w-md mx-auto">Pick videos to clone on the Autopsy tab, then save the re-derived formula on the Formula tab. Versions show up here to compare.</p>
        </div>
      </div>
    );
  // oldest -> newest so the timeline reads left to right; each diffs against the previous version
  const ordered = [...formulas].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  return (
    <div className="pt-7 space-y-4">
      {ordered.map((f, i) => {
        const prev = i > 0 ? ordered[i - 1].weights : defaultFormula;
        return (
          <div key={f.id} className="rounded-2xl border border-line bg-panel/60 p-5 grid lg:grid-cols-[1fr_240px] gap-5">
            <div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-[10px] tracking-[0.12em] text-ink bg-lime rounded-full px-2 py-0.5">v{i + 1}</span>
                <span className="text-[15px] text-text">{f.label}</span>
                <span className="font-mono text-[10px] text-faint ml-auto">{String(f.createdAt).slice(0, 10)}</span>
              </div>
              {f.note ? <p className="mt-1 font-mono text-[11px] text-muted">{f.note}</p> : null}
              <div className="mt-4"><FactorBars weights={f.weights} compare={i > 0 ? prev : undefined} /></div>
            </div>
            <div className="flex items-center justify-center">
              <Radar weights={f.weights} compare={prev} size={200} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Matrix tab — original channel + cloned accounts                     */
/* ------------------------------------------------------------------ */
function pct(n?: number): string {
  return n == null ? '—' : Math.round(n * 100) + '%';
}

export function MatrixTab({
  accounts,
  loading,
  onClone,
  cloning,
}: {
  accounts: Account[];
  loading: boolean;
  onClone: (parentId: string) => void;
  cloning: boolean;
}) {
  if (loading) return <div className="pt-7"><div className="rounded-2xl border border-line py-16 text-center font-mono text-[12px] text-muted">loading the matrix…</div></div>;
  const originals = accounts.filter((a) => a.status === 'original');
  const clonesOf = (id: string) => accounts.filter((a) => a.parentId === id);

  const Row = ({ a, child }: { a: Account; child?: boolean }) => (
    <div className={'grid grid-cols-[1fr_repeat(4,minmax(0,70px))_auto] items-center gap-3 px-4 py-3 rounded-xl border border-line ' + (child ? 'bg-panel/40 ml-6' : 'bg-panel/70')}>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          {child ? <span className="text-faint font-mono text-[12px]">↳</span> : null}
          <span className="text-[14px] text-text truncate">{a.handle}</span>
          <span className={'font-mono text-[9px] rounded-full px-2 py-0.5 ' + (a.status === 'original' ? 'text-ink bg-lime' : 'text-amber border border-amber/30')}>{a.status}</span>
        </div>
        <span className="font-mono text-[10px] text-faint truncate">{a.angle}</span>
      </div>
      <Stat label="followers" value={a.followers != null ? fmtViews(a.followers) : '—'} />
      <Stat label="14d views" value={a.views14d != null ? fmtViews(a.views14d) : '—'} />
      <Stat label="accuracy" value={pct(a.accuracy)} good />
      <Stat label="hit rate" value={pct(a.hitRate)} good />
      {!child ? (
        <button
          onClick={() => onClone(a.id)}
          disabled={cloning}
          className="font-mono text-[11px] text-lime border border-lime/30 bg-lime/5 rounded-full px-3 py-1.5 hover:bg-lime/10 transition disabled:opacity-60"
        >
          {cloning ? 'cloning…' : '+ clone'}
        </button>
      ) : (
        <span className="font-mono text-[10px] text-faint text-right">{a.avgViralProbability != null ? `${a.avgViralProbability} avg prob` : ''}</span>
      )}
    </div>
  );

  return (
    <div className="pt-7 space-y-3">
      <p className="font-mono text-[11px] text-faint">Each clone launches inheriting the original&apos;s accuracy — the compounding portfolio.</p>
      {originals.map((o) => (
        <div key={o.id} className="space-y-2">
          <Row a={o} />
          {clonesOf(o.id).map((c) => (
            <Row key={c.id} a={c} child />
          ))}
        </div>
      ))}
      {!originals.length ? (
        <div className="rounded-2xl border border-line py-16 text-center font-mono text-[12px] text-muted">no accounts tracked yet.</div>
      ) : null}
    </div>
  );
}

function Stat({ label, value, good }: { label: string; value: string; good?: boolean }) {
  return (
    <div className="text-right leading-tight">
      <div className={'font-mono text-[13px] tabular-nums ' + (good ? 'text-lime' : 'text-text')}>{value}</div>
      <div className="font-mono text-[8px] tracking-[0.1em] text-faint">{label}</div>
    </div>
  );
}
