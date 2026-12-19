// The home screen's cards, in the design's own components and classes, with
// cluster data in place of agent data.
import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ArrowUpRight, Check, LoaderCircle, Minus, Plus, TriangleAlert, X } from 'lucide-react';
import type { AgentStatus } from '../../data/model';
import { useWidth } from '../../components/util';
import { mem, nodeTone, podTone, podsOf, restarts } from '../fmt';
import type { KEvent, Snapshot } from '../types';
import { type Slot } from './slots';

const Corner = ({ label, onClick }: { label: string; onClick?: () => void }) => (
  <button type="button" className="corner" aria-label={label} title={label} onClick={onClick}>
    <ArrowUpRight size={15} strokeWidth={1.6} />
  </button>
);
const nf = new Intl.NumberFormat('en-US');
const clock = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });

// ---- stat strip + two tiles --------------------------------------------------------------

type Seg = 'workloads' | 'pods' | 'nodes' | 'restarts';

export function Overview({ s, slots, focus, onFocus }: { s: Snapshot; slots: Slot[]; focus: AgentStatus | null; onFocus: (f: AgentStatus | null) => void }) {
  const [seg, setSeg] = useState<Seg>('workloads');
  const used = slots.filter((x) => x.w);
  const healthy = used.filter((x) => x.status === 'running' || x.status === 'idle').length;
  const failing = used.filter((x) => x.status === 'failed' || x.status === 'approval').length;
  const pods = s.pods.filter((p) => p.phase !== 'Succeeded');
  const totalRestarts = s.pods.reduce((a, p) => a + restarts(p), 0);
  const tiles: Record<Seg, [string, number, string, number]> = {
    workloads: ['Healthy', healthy, 'With issues', failing],
    pods: ['Running', pods.filter((p) => podTone(p) === 'ok').length, 'Not running', pods.filter((p) => podTone(p) !== 'ok').length],
    nodes: ['Ready', s.nodes.filter((n) => nodeTone(n) === 'ok').length, 'Under pressure', s.nodes.filter((n) => nodeTone(n) !== 'ok').length],
    restarts: ['Stable pods', pods.filter((p) => restarts(p) === 0).length, 'Restarting', pods.filter((p) => restarts(p) > 3).length],
  };
  const items: [Seg, number, string][] = [
    ['workloads', used.length, 'Workloads'],
    ['pods', pods.length, 'Pods'],
    ['nodes', s.nodes.length, 'Nodes'],
    ['restarts', totalRestarts, 'Restarts'],
  ];
  const [okLabel, ok, badLabel, bad] = tiles[seg];
  const pick = (k: Seg) => {
    setSeg(k);
    if (k !== 'workloads') onFocus(null);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = items.findIndex((x) => x[0] === seg);
    const n = items[(i + (e.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length][0];
    pick(n);
    (e.currentTarget.querySelector(`[data-seg="${n}"]`) as HTMLElement | null)?.focus();
  };
  return (
    <>
      <div className="strip" role="tablist" aria-label="Count by" onKeyDown={onKey}>
        {items.map(([k, n, l]) => (
          <button key={k} data-seg={k} type="button" role="tab" aria-selected={seg === k} tabIndex={seg === k ? 0 : -1} className={seg === k ? 'on' : ''} onClick={() => pick(k)}>
            <b>{nf.format(n)}</b> {l}
          </button>
        ))}
      </div>
      <div className="tiles" aria-live="polite">
        {(
          [
            ['running', okLabel, ok, 'ok'],
            ['failed', badLabel, bad, 'bad'],
          ] as const
        ).map(([st, label, n, tone]) => {
          const body = (
            <>
              <span className={`ico ${tone}`}>{tone === 'ok' ? <Check size={12} strokeWidth={3} /> : <TriangleAlert size={10} strokeWidth={2.6} />}</span>
              <span className="tile-label">{label}</span>
              <span className="tile-num">{nf.format(n)}</span>
            </>
          );
          return seg === 'workloads' ? (
            <button key={st} type="button" className={`tile${focus === st ? ' on' : ''}`} aria-pressed={focus === st} title={`Light the ${n} ${label.toLowerCase()} workloads in the city`} onClick={() => onFocus(focus === st ? null : st)}>
              {body}
            </button>
          ) : (
            <div key={st} className="tile">
              {body}
            </div>
          );
        })}
      </div>
    </>
  );
}

// ---- cluster CPU, in the run success card ---------------------------------------------------

export function ClusterCpu({ s }: { s: Snapshot }) {
  const [ref, width] = useWidth<HTMLDivElement>(400);
  const [hover, setHover] = useState<number | null>(null);
  // Half the hour's points, so the steps read like the design's half hours.
  const pts = useMemo(() => s.history.filter((_, i) => (s.history.length - 1 - i) % 2 === 0).map((h) => ({ t: h.t, v: Math.round(h.cpu * 10) / 10 })), [s.history]);
  const vals = pts.map((p) => p.v);
  const lo = Math.max(0, Math.floor(Math.min(...vals) / 5) * 5 - 5);
  const hi = lo + Math.max(15, Math.ceil((Math.max(...vals) + 4 - lo) / 15) * 15);
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  const now = vals[vals.length - 1];
  const H = 128;
  const axisW = 44;
  const plotW = width - axisW;
  const slots = pts.length;
  const x = (i: number) => (i / slots) * plotW;
  const y = (v: number) => 4 + ((hi - v) / (hi - lo)) * (H - 8);
  const { path, bars, maxI } = useMemo(() => {
    let d = '';
    let maxI = 0;
    vals.forEach((v, i) => {
      if (v > vals[maxI]) maxI = i;
      const prev = vals[i - 1];
      if (i === 0) d += `M${x(0)},${y(v)}`;
      else if (prev !== v) d += `V${y(v)}`;
      d += `H${x(i + 1)}`;
    });
    // Busy windows: runs of points above the hour's average by 2 points or more.
    const bars: [number, number, number][] = [];
    let start = -1;
    vals.forEach((v, i) => {
      const busy = v >= avg + 2;
      if (busy && start < 0) start = i;
      if ((!busy || i === vals.length - 1) && start >= 0) {
        const end = busy ? i + 1 : i;
        bars.push([start, end, Math.max(...vals.slice(start, end))]);
        start = -1;
      }
    });
    return { path: d, bars, maxI };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pts, width, lo, hi]);
  const step = (hi - lo) / 3;
  const ticks = [hi, hi - step, hi - 2 * step, lo].map((v) => Math.round(v));
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - r.left) / plotW) * slots);
    setHover(i >= 0 && i < slots ? i : null);
  };
  return (
    <article className="card success">
      <header className="card-head">
        <h2>Cluster CPU</h2>
        <button type="button" className="round sm" aria-label="CPU in use, as a share of allocatable" title="CPU in use, as a share of allocatable">
          <ArrowUpRight size={15} strokeWidth={1.6} />
        </button>
      </header>
      <p className="big">
        {now.toFixed(1)}
        <small>% of allocatable</small>
      </p>
      <div className="chart" ref={ref}>
        <svg width={width} height={H} role="img" aria-label={`Cluster CPU over the last hour, now ${now.toFixed(1)}%, highest ${vals[maxI]}% at ${clock(pts[maxI].t)}.`} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
          <defs>
            <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="5" height="5" fill="#2a2a2d" />
              <line x1="0" y1="0" x2="0" y2="5" stroke="#9a9aa0" strokeWidth="1.1" />
            </pattern>
          </defs>
          <line className="avg" x1={0} x2={plotW} y1={y(avg)} y2={y(avg)} />
          {bars.map(([a, b, v]) => (
            <g key={a} className="peak">
              <rect x={x(a)} y={y(v)} width={x(b) - x(a)} height={y(lo) - y(v)} fill="url(#hatch)" />
              <circle cx={x(a)} cy={y(v)} r={2.6} className="cap" />
              <circle cx={x(b)} cy={y(v)} r={2.6} className="cap" />
            </g>
          ))}
          <path d={path} className="step" />
          <circle cx={x(maxI) + 1} cy={y(vals[maxI])} r={3} className="min" />
          {ticks.map((v) => (
            <text key={v} x={width - 2} y={y(v) + 4} className="ylab" textAnchor="end">
              {v}%
            </text>
          ))}
          {hover !== null && (
            <g className="hover">
              <line x1={x(hover + 0.5)} x2={x(hover + 0.5)} y1={0} y2={H} />
              <circle cx={x(hover + 0.5)} cy={y(vals[hover])} r={3.5} />
            </g>
          )}
        </svg>
        {hover !== null && (
          <div className="tip" style={{ left: Math.min(Math.max(x(hover + 0.5), 50), plotW - 50), top: y(vals[hover]) - 46 }}>
            <b>{vals[hover].toFixed(1)}%</b>
            <span>
              {clock(pts[hover].t)} · memory {Math.round(s.history[s.history.findIndex((h) => h.t === pts[hover].t)]?.mem ?? 0)}%
            </span>
          </div>
        )}
        <div className="xlabels" style={{ width: plotW + 30 }}>
          {[0, 0.2, 0.4, 0.6, 0.8, 1].map((f) => (
            <span key={f}>{clock(pts[Math.min(pts.length - 1, Math.round(f * (pts.length - 1)))].t)}</span>
          ))}
        </div>
      </div>
    </article>
  );
}

// ---- selected workload, in the agent card ---------------------------------------------------

export function WorkloadCard({ s, slot, onPod }: { s: Snapshot; slot: Slot; onPod: (uid: string) => void }) {
  const w = slot.w!;
  const hist = w.mem;
  const max = hist.length - 1;
  const [end, setEnd] = useState(max);
  const [ref, width] = useWidth<HTMLDivElement>(230);
  const track = useRef<HTMLDivElement>(null);
  const e = Math.min(end, max);
  const pts = hist.slice(Math.max(0, e - 5), e + 1);
  const H = 84;
  const pad = 6;
  const top = Math.max(...hist) * 1.08 || 1;
  const bottom = Math.min(...hist) * 0.92;
  const px = (i: number) => pad + (i / Math.max(1, pts.length - 1)) * (width - pad * 2);
  const py = (v: number) => pad + ((top - v) / Math.max(1, top - bottom)) * (H - pad * 2);
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${px(i)},${py(v)}`).join('');
  const minsAgo = (i: number) => (max - i) * 5;
  const fromPointer = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    const t = (clientX - r.left) / r.width;
    setEnd(Math.round(5 + Math.min(1, Math.max(0, t)) * (max - 5)));
  };
  const pods = podsOf(s, w);
  const bad = pods.find((p) => podTone(p) === 'bad' || p.phase === 'Pending');
  const status = slot.status === 'failed' ? 'Failing' : slot.status === 'approval' ? 'Not ready' : slot.status === 'idle' ? (w.kind === 'CronJob' ? 'Scheduled' : 'Idle') : 'Healthy';
  return (
    <article className="card agent">
      <header className="card-head">
        <h2 title={`${w.namespace}/${w.name}`}>{w.name}</h2>
        <Corner label={bad ? `Open ${bad.name}` : `Open a pod of ${w.name}`} onClick={() => (bad ?? pods[0]) && onPod((bad ?? pods[0]).uid)} />
      </header>
      <div className="spark" ref={ref}>
        <svg width={width} height={H} role="img" aria-label={`${w.name} memory, ${minsAgo(e - pts.length + 1)} to ${minsAgo(e)} minutes ago`}>
          {[0, 1, 2, 3].map((r) => (
            <line key={'r' + r} className="grid" x1={pad} x2={width - pad} y1={pad + (r * (H - pad * 2)) / 3} y2={pad + (r * (H - pad * 2)) / 3} />
          ))}
          {[0, 1, 2, 3, 4, 5].map((c) => (
            <line key={'c' + c} className="grid" y1={pad} y2={H - pad} x1={px(c)} x2={px(c)} />
          ))}
          <path d={d} className="line" />
          {pts.map((v, i) => (
            <circle key={i} cx={px(i)} cy={py(v)} r={i === pts.length - 1 ? 4 : 2.8} className={i === pts.length - 1 ? 'now' : 'pt'}>
              <title>
                {minsAgo(e - pts.length + 1 + i) ? `${minsAgo(e - pts.length + 1 + i)} min ago` : 'now'}: {mem(v)}
              </title>
            </circle>
          ))}
        </svg>
      </div>
      <div className="agent-meta">
        <span className={`pill ${slot.status}`}>
          <i /> {status}
        </span>
        <span className="muted">
          {w.kind === 'CronJob' ? w.schedule : `${w.ready}/${w.desired} ready`} · {mem(hist[e])}
        </span>
      </div>
      <div
        className="scrub"
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label="Time shown"
        aria-valuemin={5}
        aria-valuemax={max}
        aria-valuenow={e}
        aria-valuetext={e === max ? 'Up to now' : `Up to ${minsAgo(e)} minutes ago`}
        onPointerDown={(ev) => {
          ev.currentTarget.setPointerCapture(ev.pointerId);
          fromPointer(ev.clientX);
        }}
        onPointerMove={(ev) => {
          if (ev.currentTarget.hasPointerCapture(ev.pointerId)) fromPointer(ev.clientX);
        }}
        onKeyDown={(ev) => {
          if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') setEnd((v) => Math.min(max, v + 1));
          if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') setEnd((v) => Math.max(5, v - 1));
          if (ev.key === 'Home') setEnd(5);
          if (ev.key === 'End') setEnd(max);
        }}
      >
        <div className="ticks" />
        <span className="thumb" style={{ left: `${((e - 5) / Math.max(1, max - 5)) * 100}%` }} />
      </div>
      <div className="scrub-labels">
        <span>-60 MIN</span>
        <span>NOW</span>
      </div>
    </article>
  );
}

// ---- memory, in the budget gauge -----------------------------------------------------------

export function MemoryGauge({ s, alertAt, onAlert }: { s: Snapshot; alertAt: number; onAlert: (by: number) => void }) {
  const cap = s.nodes.reduce((a, n) => a + n.memCap, 0);
  const used = s.nodes.reduce((a, n) => a + n.mem, 0);
  const pct = Math.min(1, used / cap);
  const past = s.history[Math.max(0, s.history.length - 31)]?.mem ?? pct * 100;
  const from = Math.min(pct, past / 100);
  const W = 188;
  const cx = W / 2;
  const cy = 91;
  const R = 67;
  const a0 = 183;
  const a1 = -3;
  const ang = (t: number) => ((a0 + (a1 - a0) * t) * Math.PI) / 180;
  const pt = (t: number, r: number) => [cx + r * Math.cos(ang(t)), cy - r * Math.sin(ang(t))] as const;
  const dots = [];
  for (let t = 0; t <= 1.0001; t += 1 / 60) {
    if (t >= from - 0.004 && t <= pct + 0.004) continue;
    const [x, y] = pt(t, R);
    dots.push(<circle key={t.toFixed(3)} cx={x} cy={y} r={0.95} className={t <= pct ? 'used' : 'left'} />);
  }
  const ticks = [];
  for (let t = from; t <= pct; t += 0.0085) {
    const [x1, y1] = pt(t, R - 8);
    const [x2, y2] = pt(t, R + 4);
    ticks.push(<line key={t.toFixed(4)} x1={x1} y1={y1} x2={x2} y2={y2} />);
  }
  const [ax, ay] = pt(alertAt, R + 9);
  const [lx, ly] = pt(0, R);
  const [rx, ry] = pt(1, R);
  const hot = [...s.nodes].sort((a, b) => b.mem / b.memCap - a.mem / a.memCap)[0];
  const over = s.nodes.filter((n) => n.mem / n.memCap >= alertAt).length;
  return (
    <article className="card budget">
      <header className="card-head">
        <h2>Memory used</h2>
        <Corner label="Memory in use, as a share of allocatable" />
      </header>
      <div className="gauge">
        <svg width={W} height={112} viewBox={`0 0 ${W} 112`} role="img" aria-label={`${Math.round(pct * 100)} percent of the cluster's memory in use`}>
          {dots}
          <g className="recent">{ticks}</g>
          <circle cx={ax} cy={ay} r={1.6} className="alert-mark">
            <title>Node alert at {Math.round(alertAt * 100)}%</title>
          </circle>
        </svg>
        <button type="button" className="gauge-btn" style={{ left: lx - 11, top: ly - 11 }} aria-label="Lower the node alert by 5 points" onClick={() => onAlert(-0.05)}>
          <Minus size={11} strokeWidth={2.2} />
        </button>
        <button type="button" className="gauge-btn" style={{ left: rx - 11, top: ry - 11 }} aria-label="Raise the node alert by 5 points" onClick={() => onAlert(0.05)}>
          <Plus size={11} strokeWidth={2.2} />
        </button>
        <p className="gauge-num">
          {Math.round(pct * 100)}
          <small>%</small>
        </p>
      </div>
      <p className="gauge-sub">
        {mem(used)} of {mem(cap)}
      </p>
      <p className="gauge-note">
        {hot.name} at {Math.round((hot.mem / hot.memCap) * 100)}% · alert at {Math.round(alertAt * 100)}%
      </p>
      <span className={`pill center${over ? ' over' : ''}`}>
        <i /> {over ? `${over} node${over > 1 ? 's' : ''} over the alert` : `${mem(cap - used)} free`}
      </span>
    </article>
  );
}

// ---- live events, in the live tasks card ---------------------------------------------------

type Row = { e: KEvent; state: 'done' | 'running' | 'failed' | 'approval' };
const rowState = (e: KEvent): Row['state'] => (e.type === 'Warning' ? (/Scheduling|Eviction|Pressure/.test(e.reason) ? 'approval' : 'failed') : /Started|Pulling|Scheduled|SuccessfulCreate/.test(e.reason) ? 'running' : 'done');
const RowIcon = ({ st }: { st: Row['state'] }) =>
  st === 'done' ? <Check size={10} strokeWidth={2.4} /> : st === 'running' ? <LoaderCircle size={10} strokeWidth={2.4} className="spin" /> : st === 'failed' ? <X size={10} strokeWidth={2.4} /> : <TriangleAlert size={9} strokeWidth={2.6} />;

export function LiveEvents({ s, onPod, onNode }: { s: Snapshot; onPod: (uid: string) => void; onNode: (n: string) => void }) {
  const rows: Row[] = [...s.events]
    .sort((a, b) => b.last - a.last)
    .slice(0, 3)
    .map((e) => ({ e, state: rowState(e) }));
  const open = (e: KEvent) => {
    if (e.kind === 'Node') return onNode(e.object);
    const p = s.pods.find((x) => x.name === e.object && x.namespace === e.namespace);
    if (p) onPod(p.uid);
  };
  const ago = (t: number) => {
    const sec = Math.max(0, Math.round((s.at - t) / 1000));
    return sec < 90 ? `${sec}s` : `${Math.round(sec / 60)}m`;
  };
  return (
    <article className="card tasks">
      <header className="card-head">
        <h2>Live events</h2>
        <Corner label="Newest cluster events" />
      </header>
      <ul>
        {rows.map(({ e, state }) => (
          <li key={e.id} className={`task ${state}`}>
            <span className="task-ico">
              <RowIcon st={state} />
            </span>
            <span className="task-title" title={e.message}>
              {e.reason} · {e.object.replace(/-[a-z0-9]{8,10}-[a-z0-9]{5}$/, '')}
            </span>
            <span className="task-time">{ago(e.last)}</span>
            <button type="button" className="pill state" onClick={() => open(e)}>
              {e.kind === 'Node' ? 'Node' : e.kind === 'Pod' ? (state === 'failed' ? 'Logs' : 'Pod') : e.type}
            </button>
          </li>
        ))}
      </ul>
    </article>
  );
}

// ---- node load, in the latency table ------------------------------------------------------

export function NodeLoad({ s, onNode }: { s: Snapshot; onNode: (n: string) => void }) {
  const [row, setRow] = useState<'cpu' | 'mem'>('mem');
  const cols = [...s.nodes].sort((a, b) => Number(a.roles.includes('control-plane')) - Number(b.roles.includes('control-plane')) || a.name.localeCompare(b.name)).slice(0, 5);
  const val = (n: (typeof cols)[number], k: 'cpu' | 'mem') => (k === 'cpu' ? (n.cpu / n.cpuCap) * 100 : (n.mem / n.memCap) * 100);
  const avg = cols.reduce((a, n) => a + val(n, row), 0) / Math.max(1, cols.length);
  return (
    <article className="card latency">
      <header className="card-head">
        <h2>Node load</h2>
        <button type="button" className="corner" aria-label="Use by node, as a share of allocatable" title="Use by node, as a share of allocatable">
          <ArrowUpRight size={15} strokeWidth={1.6} />
        </button>
      </header>
      <p className="big">
        {avg.toFixed(1)}
        <small>% {row === 'cpu' ? 'CPU' : 'memory'}, average</small>
      </p>
      <table className="lat">
        <caption className="sr">{row === 'cpu' ? 'CPU' : 'Memory'} use by node</caption>
        <thead>
          <tr>
            <th scope="col">of alloc.</th>
            {cols.map((n) => (
              <th key={n.name} scope="col">
                {n.name.replace('worker-', 'w-')}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(['mem', 'cpu'] as const).map((k) => (
            <tr key={k}>
              <th scope="row">
                <button type="button" className={`cell key${row === k ? ' on' : ''}`} aria-pressed={row === k} onClick={() => setRow(k)}>
                  {k}
                </button>
              </th>
              {cols.map((n) => {
                const v = val(n, k);
                return (
                  <td key={n.name}>
                    <button type="button" className={`cell${v >= 80 ? ' hot' : ''}`} title={`${n.name} ${k === 'cpu' ? 'CPU' : 'memory'}: ${v.toFixed(0)}%`} onClick={() => onNode(n.name)}>
                      {v.toFixed(0)}%
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

// ---- memory by namespace, in the spend card ---------------------------------------------------

const STAGGER = [6, 0, 9, 0, 11, 3];

export function NamespaceMemory({ s }: { s: Snapshot }) {
  const by = new Map<string, [number, number]>();
  for (const w of s.workloads) {
    const now = w.mem[w.mem.length - 1] ?? 0;
    const then = w.mem[Math.max(0, w.mem.length - 7)] ?? now;
    const v = by.get(w.namespace) ?? [0, 0];
    by.set(w.namespace, [v[0] + now, v[1] + then]);
  }
  const cols = [...by.entries()].sort((a, b) => b[1][0] - a[1][0]).slice(0, 6);
  const total = s.pods.reduce((a, p) => a + p.mem, 0);
  const bars = s.history.slice(-24).map((h) => h.mem);
  const max = Math.max(...bars);
  const min = Math.min(...bars);
  return (
    <article className="card spend">
      <header className="card-head">
        <h2>Memory by namespace</h2>
        <button type="button" className="corner" aria-label="Pod memory by namespace, change over 30 minutes" title="Pod memory by namespace, change over 30 minutes">
          <ArrowUpRight size={15} strokeWidth={1.6} />
        </button>
      </header>
      <p className="big money" aria-live="off">
        {mem(total)}
      </p>
      <ul className="spend-cols">
        {cols.map(([ns, [now, then]], i) => {
          const delta = then ? Math.round(((now - then) / then) * 1000) / 10 : 0;
          return (
            <li key={ns} style={{ marginTop: STAGGER[i] }} className={delta > 0 ? 'up' : 'down'} title={`${ns}: ${mem(now)}, ${delta > 0 ? '+' : ''}${delta}% in 30 min`}>
              <span className="ns-name">{ns}</span>
              <b>{mem(now)}</b>
              <span>
                {delta > 0 ? '+' : ''}
                {delta}%
              </span>
            </li>
          );
        })}
      </ul>
      <div className="bars" aria-hidden="true">
        {bars.map((v, i) => (
          <i key={i} style={{ height: `${Math.max(14, 14 + ((v - min) / Math.max(0.01, max - min)) * 86)}%` }} />
        ))}
      </div>
    </article>
  );
}
