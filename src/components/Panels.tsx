import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ArrowUpRight, Check, LoaderCircle, Minus, Pause, Plus, TriangleAlert, X } from 'lucide-react';
import { NOW_HOUR, successRate, type Agent, type State, type Task } from '../data/model';
import type { Action } from '../data/useLive';
import { fmt, hourLabel, money, useWidth } from './util';

type Dispatch = (a: Action) => void;

const Corner = ({ label }: { label: string }) => (
  <button type="button" className="corner" aria-label={label} title={label}>
    <ArrowUpRight size={15} strokeWidth={1.6} />
  </button>
);

// ---- stat strip + running / failed --------------------------------------------

type Seg = 'agents' | 'runs' | 'tools' | 'models';

export function Overview({
  s,
  focus,
  onFocus,
}: {
  s: State;
  focus: Agent['status'] | null;
  onFocus: (f: Agent['status'] | null) => void;
}) {
  const [seg, setSeg] = useState<Seg>('agents');
  const running = s.agents.filter((a) => a.status === 'running').length;
  const failed = s.agents.filter((a) => a.status === 'failed').length;
  const rate = successRate(s);
  const tiles: Record<Seg, [string, number, string, number]> = {
    agents: ['Running', running, 'Failed', failed],
    runs: ['In flight', running + s.tasks.filter((t) => t.state === 'running').length + 4, 'Failed', Math.round((s.runs * (100 - rate)) / 100)],
    tools: ['Healthy', s.tools - 2, 'Failing', 2],
    models: ['Online', s.models, 'Degraded', 0],
  };
  const items: [Seg, number, string][] = [
    ['agents', s.agents.length, 'Agents'],
    ['runs', s.runs, 'Runs'],
    ['tools', s.tools, 'Tools'],
    ['models', s.models, 'Models'],
  ];
  const [okLabel, ok, badLabel, bad] = tiles[seg];
  const pick = (k: Seg) => {
    setSeg(k);
    if (k !== 'agents') onFocus(null);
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
          <button
            key={k}
            data-seg={k}
            type="button"
            role="tab"
            aria-selected={seg === k}
            tabIndex={seg === k ? 0 : -1}
            className={seg === k ? 'on' : ''}
            onClick={() => pick(k)}
          >
            <b>{fmt.format(n)}</b> {l}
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
              <span className={`ico ${tone}`}>
                {tone === 'ok' ? <Check size={12} strokeWidth={3} /> : <TriangleAlert size={10} strokeWidth={2.6} />}
              </span>
              <span className="tile-label">{label}</span>
              <span className="tile-num">{fmt.format(n)}</span>
            </>
          );
          // In the Agents view each tile lights up its towers in the city.
          return seg === 'agents' ? (
            <button
              key={st}
              type="button"
              className={`tile${focus === st ? ' on' : ''}`}
              aria-pressed={focus === st}
              title={`Show the ${n} ${label.toLowerCase()} agents in the city`}
              onClick={() => onFocus(focus === st ? null : st)}
            >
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

// ---- run success rate -------------------------------------------------------------

const Y_MIN = 85;
const Y_MAX = 100;

export function SuccessRate({ s }: { s: State }) {
  const [ref, width] = useWidth<HTMLDivElement>(400);
  const [hover, setHover] = useState<number | null>(null);
  const rate = successRate(s);
  const H = 128;
  const axisW = 44;
  const plotW = width - axisW;
  const slots = s.success.length; // 30 half hours, 06:00 to 21:00
  const x = (i: number) => (i / slots) * plotW;
  const y = (v: number) => 4 + ((Y_MAX - v) / (Y_MAX - Y_MIN)) * (H - 8);

  const { path, bars, minI } = useMemo(() => {
    let d = '';
    let minI = 0;
    s.success.forEach((v, i) => {
      if (v < s.success[minI]) minI = i;
      const prev = s.success[i - 1];
      if (i === 0) d += `M${x(0)},${y(v)}`;
      else if (prev !== v) d += `V${y(v)}`;
      d += `H${x(i + 1)}`;
    });
    // Peak windows: runs of slots at 99% or better.
    const bars: [number, number, number][] = [];
    let start = -1;
    s.success.forEach((v, i) => {
      const peak = v >= 99;
      if (peak && start < 0) start = i;
      if ((!peak || i === s.success.length - 1) && start >= 0) {
        const end = peak ? i + 1 : i;
        bars.push([start, end, Math.max(...s.success.slice(start, end))]);
        start = -1;
      }
    });
    return { path: d, bars, minI };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.success, width]);

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - r.left) / plotW) * slots);
    setHover(i >= 0 && i < slots ? i : null);
  };

  return (
    <article className="card success">
      <header className="card-head">
        <h2>Run success rate</h2>
        <button type="button" className="round sm" aria-label="Open run success report" title="Open report">
          <ArrowUpRight size={15} strokeWidth={1.6} />
        </button>
      </header>
      <p className="big">
        {rate.toFixed(1)}
        <small>%</small>
      </p>
      <div className="chart" ref={ref}>
        <svg
          width={width}
          height={H}
          role="img"
          aria-label={`Success rate by half hour, 06:00 to 21:00. Lowest ${s.success[minI]}% at ${hourLabel(6 + minI / 2)}.`}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          <defs>
            <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="5" height="5" fill="#2a2a2d" />
              <line x1="0" y1="0" x2="0" y2="5" stroke="#9a9aa0" strokeWidth="1.1" />
            </pattern>
          </defs>
          <line className="avg" x1={0} x2={plotW} y1={y(rate)} y2={y(rate)} />
          {bars.map(([a, b, v]) => (
            <g key={a} className="peak">
              <rect x={x(a)} y={y(v)} width={x(b) - x(a)} height={y(Y_MIN) - y(v)} fill="url(#hatch)" />
              <circle cx={x(a)} cy={y(v)} r={2.6} className="cap" />
              <circle cx={x(b)} cy={y(v)} r={2.6} className="cap" />
            </g>
          ))}
          <path d={path} className="step" />
          <circle cx={x(minI) + 1} cy={y(s.success[minI])} r={3} className="min" />
          {[100, 95, 90, 85].map((v) => (
            <text key={v} x={width - 2} y={y(v) + 4} className="ylab" textAnchor="end">
              {v}%
            </text>
          ))}
          {hover !== null && (
            <g className="hover">
              <line x1={x(hover + 0.5)} x2={x(hover + 0.5)} y1={0} y2={H} />
              <circle cx={x(hover + 0.5)} cy={y(s.success[hover])} r={3.5} />
            </g>
          )}
        </svg>
        {hover !== null && (
          <div className="tip" style={{ left: Math.min(Math.max(x(hover + 0.5), 50), plotW - 50), top: y(s.success[hover]) - 46 }}>
            <b>{s.success[hover].toFixed(1)}%</b>
            <span>
              {hourLabel(6 + hover / 2)} · {s.volume[hover]} runs
            </span>
          </div>
        )}
        <div className="xlabels" style={{ width: plotW + 30 }}>
          {[6, 9, 12, 15, 18, 21].map((h) => (
            <span key={h}>{hourLabel(h)}</span>
          ))}
        </div>
      </div>
    </article>
  );
}

// ---- agent sparkline with time scrubber ------------------------------------------------

const hourShort = (i: number) => {
  const h = 6 + i;
  return `${String(h % 12 === 0 ? 12 : h % 12).padStart(2, '0')}${h < 12 || h === 24 ? 'AM' : 'PM'}`;
};

export function AgentCard({ agent }: { agent: Agent }) {
  const [end, setEnd] = useState(NOW_HOUR);
  const [ref, width] = useWidth<HTMLDivElement>(230);
  const track = useRef<HTMLDivElement>(null);
  const pts = agent.hourly.slice(end - 5, end + 1);
  const H = 84;
  const pad = 6;
  const px = (i: number) => pad + (i / 5) * (width - pad * 2);
  const py = (v: number) => pad + ((100 - v) / 50) * (H - pad * 2);
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${px(i)},${py(Math.max(50, v))}`).join('');
  const max = agent.hourly.length - 1;
  const fromPointer = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    const t = (clientX - r.left) / r.width;
    setEnd(Math.round(5 + Math.min(1, Math.max(0, t)) * (max - 5)));
  };
  const status = agent.status === 'approval' ? 'Needs approval' : agent.status[0].toUpperCase() + agent.status.slice(1);
  return (
    <article className="card agent">
      <header className="card-head">
        <h2>{agent.name}</h2>
        <Corner label={`Open ${agent.name}`} />
      </header>
      <div className="spark" ref={ref}>
        <svg width={width} height={H} role="img" aria-label={`${agent.name} success by hour, ${hourShort(end - 5)} to ${hourShort(end)}`}>
          {[0, 1, 2, 3].map((r) => (
            <line key={'r' + r} className="grid" x1={pad} x2={width - pad} y1={pad + (r * (H - pad * 2)) / 3} y2={pad + (r * (H - pad * 2)) / 3} />
          ))}
          {[0, 1, 2, 3, 4, 5].map((c) => (
            <line key={'c' + c} className="grid" y1={pad} y2={H - pad} x1={px(c)} x2={px(c)} />
          ))}
          <path d={d} className="line" />
          {pts.map((v, i) => (
            <circle key={i} cx={px(i)} cy={py(Math.max(50, v))} r={i === 5 ? 4 : 2.8} className={i === 5 ? 'now' : 'pt'}>
              <title>
                {hourShort(end - 5 + i)}: {Math.round(v)}%
              </title>
            </circle>
          ))}
        </svg>
      </div>
      <div className="agent-meta">
        <span className={`pill ${agent.status}`}>
          <i /> {status}
        </span>
        <span className="muted">
          {agent.tokensK}k tok · {agent.latency.toFixed(1)}s
        </span>
      </div>
      <div
        className="scrub"
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label="Hour shown"
        aria-valuemin={5}
        aria-valuemax={max}
        aria-valuenow={end}
        aria-valuetext={`Up to ${hourShort(end)}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          fromPointer(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) fromPointer(e.clientX);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') setEnd((v) => Math.min(max, v + 1));
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') setEnd((v) => Math.max(5, v - 1));
          if (e.key === 'Home') setEnd(5);
          if (e.key === 'End') setEnd(max);
        }}
      >
        <div className="ticks" />
        <span className="thumb" style={{ left: `${((end - 5) / (max - 5)) * 100}%` }} />
      </div>
      <div className="scrub-labels">
        <span>06AM</span>
        <span>11PM</span>
      </div>
    </article>
  );
}

// ---- budget gauge ----------------------------------------------------------------------

export function Budget({ s, dispatch }: { s: State; dispatch: Dispatch }) {
  const { used, limit, alertAt, recentFrom } = s.budget;
  const pct = Math.min(1, used / limit);
  const from = Math.min(pct, recentFrom / limit);
  const W = 188;
  const cx = W / 2;
  const cy = 91;
  const R = 67;
  const a0 = 183; // degrees, left end
  const a1 = -3; // right end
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
  const left = limit - used;
  return (
    <article className="card budget">
      <header className="card-head">
        <h2>Budget used</h2>
        <Corner label="Open budget settings" />
      </header>
      <div className="gauge">
        <svg width={W} height={112} viewBox={`0 0 ${W} 112`} role="img" aria-label={`${Math.round(pct * 100)} percent of today's budget used`}>
          {dots}
          <g className="recent">{ticks}</g>
          <circle cx={ax} cy={ay} r={1.6} className="alert-mark">
            <title>Alert at {Math.round(alertAt * 100)}%</title>
          </circle>
        </svg>
        <button type="button" className="gauge-btn" style={{ left: lx - 11, top: ly - 11 }} aria-label="Raise daily budget by $50" onClick={() => dispatch({ type: 'budget', by: 50 })}>
          <Plus size={11} strokeWidth={2.2} />
        </button>
        <button type="button" className="gauge-btn" style={{ left: rx - 11, top: ry - 11 }} aria-label="Lower daily budget by $50" onClick={() => dispatch({ type: 'budget', by: -50 })}>
          <Minus size={11} strokeWidth={2.2} />
        </button>
        <p className="gauge-num">
          {Math.round((used / limit) * 100)}
          <small>%</small>
        </p>
      </div>
      <p className="gauge-sub">
        {money(used)} of {money(limit)} today
      </p>
      <p className="gauge-note">billing-agent · alert at {Math.round(alertAt * 100)}%</p>
      <span className={`pill center${left < 0 ? ' over' : ''}`}>
        <i /> {left >= 0 ? `${money(left)} left` : `${money(-left)} over`}
      </span>
    </article>
  );
}

// ---- live tasks -----------------------------------------------------------------------

const TaskIcon = ({ t }: { t: Task }) =>
  t.state === 'done' ? (
    <Check size={10} strokeWidth={2.4} />
  ) : t.state === 'running' ? (
    <LoaderCircle size={10} strokeWidth={2.4} className="spin" />
  ) : t.state === 'failed' ? (
    <X size={10} strokeWidth={2.4} />
  ) : (
    <Pause size={9} strokeWidth={2.6} />
  );

export function LiveTasks({ s, dispatch }: { s: State; dispatch: Dispatch }) {
  const [ask, setAsk] = useState<number | null>(null);
  return (
    <article className="card tasks">
      <header className="card-head">
        <h2>Live tasks</h2>
        <Corner label="Open all tasks" />
      </header>
      <ul>
        {s.tasks.slice(0, 3).map((t) => (
          <li key={t.id} className={`task ${t.state}`}>
            <span className="task-ico">
              <TaskIcon t={t} />
            </span>
            <span className="task-title">{t.title}</span>
            <span className="task-time">{t.state === 'approval' ? 'paused' : `${t.seconds.toFixed(1)}s`}</span>
            {t.state === 'approval' ? (
              ask === t.id ? (
                <span className="task-ask">
                  <button
                    type="button"
                    className="pill btn-yes"
                    onClick={() => {
                      dispatch({ type: 'approval', id: t.agent, approve: true });
                      setAsk(null);
                    }}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className="pill"
                    onClick={() => {
                      dispatch({ type: 'approval', id: t.agent, approve: false });
                      setAsk(null);
                    }}
                  >
                    Decline
                  </button>
                </span>
              ) : (
                <button type="button" className="pill state" onClick={() => setAsk(t.id)}>
                  Needs approval
                </button>
              )
            ) : (
              <span className="pill state">{t.state === 'done' ? 'Done' : t.state === 'failed' ? 'Failed' : 'Running'}</span>
            )}
          </li>
        ))}
      </ul>
    </article>
  );
}
