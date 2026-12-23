// The overview's layout, as parts every page fills with its own data:
// a frame the height of the screen with the 3D scene behind it, the side
// panel (strip and tiles, a chart card, a pair of small cards, a list card)
// and two cards along the bottom. Anything longer goes below the fold.
import type { ReactNode } from 'react';
import { ArrowUpRight, Check, Clock, Pause, TriangleAlert } from 'lucide-react';
import { useWidth } from '../components/util';

export const Corner = ({ label, onClick }: { label: string; onClick?: () => void }) => (
  <button type="button" className="corner" aria-label={label} title={label} onClick={onClick}>
    <ArrowUpRight size={15} strokeWidth={1.6} />
  </button>
);

/** Screen-high frame: the 3D scene, side panel and bottom cards sit in it. */
export const Frame = ({ children }: { children: ReactNode }) => <div className="frame">{children}</div>;

export const Side = ({ label, children }: { label: string; children: ReactNode }) => (
  <aside className="side" aria-label={label}>
    {children}
  </aside>
);

/** The strip and the two tiles, with the page title above them. */
export const Ov = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="ov">
    <h1 className="sr">{title}</h1>
    {children}
  </div>
);

export const BottomRow = ({ children }: { children: ReactNode }) => <div className="bottom">{children}</div>;

/** Longer content: tables, the trace, the settings form. */
export const Below = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="below" aria-label={title}>
    {children}
  </section>
);

// ---- charts --------------------------------------------------------------------

export interface Bar {
  v: number;
  /** Stacked on top of v, in red. */
  bad?: number;
  tone?: 'violet' | 'lime' | 'red' | 'white' | 'blue' | 'amber' | 'teal' | 'dim';
  label?: string;
  title?: string;
  on?: boolean;
}

/** Bars in the style of the success chart: thin, rounded, grid lines behind. */
export function Bars({ bars, height = 118, limit, limitLabel, axis, onPick }: { bars: Bar[]; height?: number; limit?: number; limitLabel?: string; axis?: string[]; onPick?: (i: number) => void }) {
  const [ref, width] = useWidth<HTMLDivElement>(380);
  const max = Math.max(1, limit ?? 0, ...bars.map((b) => b.v + (b.bad ?? 0))) * 1.08;
  const W = width;
  const n = bars.length;
  const step = W / n;
  const bw = Math.max(3, Math.min(22, step * 0.58));
  const y = (v: number) => height - (v / max) * (height - 4);
  return (
    <div className="kbars" ref={ref}>
      <svg width={W} height={height + (axis ? 18 : 0)} role="img" aria-label={bars.map((b) => `${b.label ?? ''} ${b.v}`).join(', ')}>
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} className="grid" x1={0} x2={W} y1={height * f} y2={height * f} />
        ))}
        {bars.map((b, i) => {
          const x = i * step + (step - bw) / 2;
          const h = height - y(b.v);
          const hb = b.bad ? height - y(b.bad) : 0;
          return (
            <g key={i} className={`kb ${b.tone ?? 'violet'}${b.on ? ' on' : ''}${onPick ? ' pick' : ''}`} onClick={onPick ? () => onPick(i) : undefined}>
              <title>{b.title ?? `${b.label ?? ''} ${b.v}`}</title>
              <rect x={x - 2} y={0} width={bw + 4} height={height} className="hit" />
              {h > 0 && <rect x={x} y={y(b.v)} width={bw} height={Math.max(1.5, h - 1)} rx={Math.min(3, bw / 2)} />}
              {hb > 0 && <rect x={x} y={y(b.v) - hb} width={bw} height={Math.max(1.5, hb - 1.5)} rx={Math.min(3, bw / 2)} className="bad" />}
            </g>
          );
        })}
        {limit !== undefined && (
          <g className="limit">
            <line x1={0} x2={W} y1={y(limit)} y2={y(limit)} />
            {limitLabel && (
              <text x={W - 2} y={y(limit) - 5} textAnchor="end">
                {limitLabel}
              </text>
            )}
          </g>
        )}
        {axis?.map((t, i) => (
          <text key={t + i} className="xl" x={i === axis.length - 1 ? W - 1 : (i * W) / (axis.length - 1) + 1} y={height + 14} textAnchor={i === axis.length - 1 ? 'end' : 'start'}>
            {t}
          </text>
        ))}
      </svg>
    </div>
  );
}

/** A thin line like the agent card's sparkline. */
export function Spark({ values, height = 58 }: { values: number[]; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>(180);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = 5;
  const px = (i: number) => pad + (i / Math.max(1, values.length - 1)) * (width - pad * 2);
  const py = (v: number) => pad + (1 - (v - lo) / (hi - lo || 1)) * (height - pad * 2);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)},${py(v).toFixed(1)}`).join('');
  return (
    <div className="spark kspark" ref={ref}>
      <svg width={width} height={height} aria-hidden="true">
        {[1, 2].map((r) => (
          <line key={r} className="grid" x1={pad} x2={width - pad} y1={(r * height) / 3} y2={(r * height) / 3} />
        ))}
        <path d={d} className="line" />
        {values.length > 0 && <circle cx={px(values.length - 1)} cy={py(values[values.length - 1])} r={3} className="now" />}
      </svg>
    </div>
  );
}

// ---- cards ---------------------------------------------------------------------

/** The success-rate slot: a title, one big figure and a chart. */
export function ChartCard({ title, big, unit, note, corner, children }: { title: string; big: string; unit?: string; note?: ReactNode; corner?: string; children: ReactNode }) {
  return (
    <article className="card chartc">
      <header className="card-head">
        <h2>{title}</h2>
        <Corner label={corner ?? `Open ${title.toLowerCase()}`} />
      </header>
      <p className="big">
        {big}
        {unit && <small>{unit}</small>}
        {note && <span className="big-note">{note}</span>}
      </p>
      {children}
    </article>
  );
}

/** One of the pair under the chart: a figure, a line under it and a footer. */
export function MiniCard({ title, value, unit, sub, spark, foot, tone }: { title: string; value: string; unit?: string; sub?: ReactNode; spark?: number[]; foot?: ReactNode; tone?: 'bad' | 'warn' | 'ok' }) {
  return (
    <article className={`card agent mini${tone ? ' ' + tone : ''}`}>
      <header className="card-head">
        <h2>{title}</h2>
      </header>
      <p className="mini-num">
        {value}
        {unit && <small>{unit}</small>}
      </p>
      {sub && <p className="mini-sub">{sub}</p>}
      {spark && <Spark values={spark} />}
      {foot && <div className="mini-foot">{foot}</div>}
    </article>
  );
}

export interface Row {
  id: string;
  title: string;
  time?: string;
  state: 'running' | 'done' | 'failed' | 'approval' | 'idle';
  /** Right-hand pill: a button or a label. */
  pill?: ReactNode;
  onClick?: () => void;
  on?: boolean;
}

const ROW_ICON = {
  running: <Clock size={9} strokeWidth={2.6} />,
  done: <Check size={9} strokeWidth={3} />,
  failed: <TriangleAlert size={8} strokeWidth={2.8} />,
  approval: <Pause size={8} strokeWidth={3} />,
  idle: <Pause size={8} strokeWidth={3} />,
};

/** The live-tasks slot: short rows with an icon, a time and a pill. */
export function ListCard({ title, rows, empty, grow, corner }: { title: string; rows: Row[]; empty?: string; grow?: boolean; corner?: string }) {
  return (
    <article className={`card tasks${grow ? ' grow' : ''}`}>
      <header className="card-head">
        <h2>{title}</h2>
        <Corner label={corner ?? `Open ${title.toLowerCase()}`} />
      </header>
      {rows.length === 0 && <p className="muted list-empty">{empty ?? 'Nothing here.'}</p>}
      <ul>
        {rows.map((r) => (
          <li key={r.id} className={`task ${r.state}${r.on ? ' on' : ''}${r.onClick ? ' clickable' : ''}`}>
            <span className="task-ico">{ROW_ICON[r.state]}</span>
            {r.onClick ? (
              <button type="button" className="task-title" onClick={r.onClick}>
                {r.title}
              </button>
            ) : (
              <span className="task-title">{r.title}</span>
            )}
            {r.time && <span className="task-time">{r.time}</span>}
            {r.pill}
          </li>
        ))}
      </ul>
    </article>
  );
}

export interface Cell {
  label: string;
  value: string;
  tone?: 'hot' | 'good' | 'on';
  onClick?: () => void;
  title?: string;
}

/** A bottom card: a big figure, a row of labelled cells and optional bars. */
export function StatCard({ title, big, unit, cells, bars, corner }: { title: string; big: string; unit?: string; cells: Cell[]; bars?: number[]; corner?: string }) {
  const max = Math.max(1, ...(bars ?? [0]));
  return (
    <article className="card statc">
      <header className="card-head">
        <h2>{title}</h2>
        <Corner label={corner ?? `Open ${title.toLowerCase()}`} />
      </header>
      <p className="big">
        {big}
        {unit && <small>{unit}</small>}
      </p>
      <ul className="cells" style={{ gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))` }}>
        {cells.map((c) => (
          <li key={c.label}>
            <span className="cell-l">{c.label}</span>
            {c.onClick ? (
              <button type="button" className={`cell${c.tone ? ' ' + c.tone : ''}`} title={c.title} aria-pressed={c.tone === 'on'} onClick={c.onClick}>
                {c.value}
              </button>
            ) : (
              <span className={`cell${c.tone ? ' ' + c.tone : ''}`} title={c.title}>
                {c.value}
              </span>
            )}
          </li>
        ))}
      </ul>
      {bars && (
        <div className="bars" aria-hidden="true">
          {bars.map((v, i) => (
            <i key={i} style={{ height: `${Math.max(14, (v / max) * 100)}%` }} />
          ))}
        </div>
      )}
    </article>
  );
}

/** A pill that does something, in the live-tasks style. */
export const PillBtn = ({ children, yes, onClick, label }: { children: ReactNode; yes?: boolean; onClick: () => void; label?: string }) => (
  <button
    type="button"
    className={`pill${yes ? ' btn-yes' : ' state'}`}
    aria-label={label}
    onClick={(e) => {
      e.stopPropagation();
      onClick();
    }}
  >
    {children}
  </button>
);

export const PillTag = ({ children }: { children: ReactNode }) => <span className="pill state">{children}</span>;
