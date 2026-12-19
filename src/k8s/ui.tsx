import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import type { PodTone } from './fmt';

const POD_CLASS: Record<PodTone, string> = { ok: 'running', pending: 'pending', bad: 'failed', done: 'done' };

/** A status pill in the overview's style, with the text kubectl would show. */
export function Pill({ tone, text }: { tone: PodTone | 'warn' | 'normal' | 'warning'; text: string }) {
  const cls = tone === 'warn' ? 'pending' : tone === 'warning' ? 'failed' : tone === 'normal' ? 'idle' : POD_CLASS[tone as PodTone];
  return (
    <span className={`st st-${cls}`}>
      <i />
      {text}
    </span>
  );
}

/** A thin used-of-capacity meter. Turns amber past 80% and red past 90%. */
export function Meter({ value, max, label, text }: { value: number; max: number; label: string; text?: string }) {
  const f = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div className="meter" title={`${label}: ${text ?? Math.round(f * 100) + '%'}`}>
      <span className="meter-l">{label}</span>
      <span className="meter-v">{text ?? `${Math.round(f * 100)}%`}</span>
      <span className={`meter-t${f > 0.9 ? ' hot' : f > 0.8 ? ' warm' : ''}`}>
        <i style={{ width: `${f * 100}%` }} />
      </span>
    </div>
  );
}

/** Buttons for actions that the read-only preview doesn't do yet. */
export function Later({ actions }: { actions: string[] }) {
  return (
    <div className="later">
      {actions.map((a) => (
        <button key={a} type="button" className="btn" disabled title="Read-only preview. This comes with the write version.">
          {a}
        </button>
      ))}
      <span className="later-note">
        <Lock size={11} /> Read-only. These come later.
      </span>
    </div>
  );
}

export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="facts">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Two lines over the last hour, CPU and memory, as % of allocatable. */
export function UseChart({ points }: { points: { t: number; cpu: number; mem: number }[] }) {
  const W = 400;
  const H = 120;
  const max = Math.max(50, ...points.map((p) => Math.max(p.cpu, p.mem))) * 1.1;
  const x = (i: number) => (i / Math.max(1, points.length - 1)) * W;
  const y = (v: number) => H - (v / max) * H;
  const path = (k: 'cpu' | 'mem') => points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join('');
  const last = points[points.length - 1];
  const grid = [25, 50, 75].filter((g) => g < max);
  return (
    <div className="use-chart">
      <div className="use-legend">
        <span className="c-cpu">
          <i /> CPU <b>{last ? Math.round(last.cpu) : 0}%</b>
        </span>
        <span className="c-mem">
          <i /> Memory <b>{last ? Math.round(last.mem) : 0}%</b>
        </span>
      </div>
      <div className="use-plot">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Cluster CPU and memory over the last hour">
        {grid.map((g) => (
          <line key={g} x1={0} x2={W} y1={y(g)} y2={y(g)} className="grid" />
        ))}
        <path d={`${path('mem')}L${W},${H}L0,${H}Z`} className="area-mem" />
        <path d={path('mem')} className="ln-mem" />
        <path d={path('cpu')} className="ln-cpu" />
      </svg>
      <div className="use-axis" aria-hidden="true">
        {grid.map((g) => (
          <span key={g} style={{ top: `${(y(g) / H) * 100}%` }}>
            {g}%
          </span>
        ))}
      </div>
      </div>
      <div className="use-x" aria-hidden="true">
        <span>60 min ago</span>
        <span>now</span>
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty-row">{children}</p>;
}
