import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { successRate, type State } from '../data/model';
import { ago, recentRuns, type Run, type RunStatus } from '../data/details';
import { Latency } from '../components/Bottom';
import { SuccessRate } from '../components/Panels';
import { StageHero, type AxisLabel } from '../three/Stage3D';
import type { Item, StageData, Tone } from '../three/stage';
import { SideHead, Status, Strip, Tiles, usd } from './ui';

const COLS = 12; // 15-minute buckets over the last 3 hours
const ROWS = 8; // the busiest agents
const PITCH = 1.55;
const RUN_TONE: Record<RunStatus, Tone> = { success: 'violet', running: 'white', failed: 'red', approval: 'lime' };
const bucketOf = (r: Run) => Math.max(0, Math.min(COLS - 1, COLS - 1 - Math.floor(r.ago / 15)));

/** Runs per 15 minutes, split by outcome, as small stacked bars. */
function Buckets({ runs, f }: { runs: Run[]; f: F }) {
  const cols = Array.from({ length: COLS }, () => ({ success: 0, running: 0, failed: 0, approval: 0 }));
  for (const r of runs) cols[bucketOf(r)][r.status]++;
  const max = Math.max(...cols.map((c) => c.success + c.running + c.failed + c.approval), 1);
  const W = 400;
  const H = 120;
  const bw = W / COLS - 8;
  const order: RunStatus[] = ['success', 'running', 'approval', 'failed'];
  return (
    <article className="card side-fill buckets">
      <header className="card-head">
        <h2>Runs every 15 min</h2>
        <span className="muted small">last 3 hours</span>
      </header>
      <svg viewBox={`0 0 ${W} ${H + 18}`} role="img" aria-label="Runs per 15 minutes over the last 3 hours, split by outcome">
        {cols.map((c, i) => {
          let y = H;
          return (
            <g key={i}>
              {order.map((st) => {
                const h = (c[st] / max) * (H - 6);
                y -= h;
                return h > 0 ? <rect key={st} x={i * (W / COLS) + 4} y={y} width={bw} height={Math.max(0, h - 1.5)} rx={3} className={`b-${st}${f !== 'all' && f !== st ? ' dim' : ''}`} /> : null;
              })}
            </g>
          );
        })}
        {['3h ago', '2h', '1h', 'now'].map((t, k) => (
          <text key={t} x={k === 3 ? W - 2 : (k * W) / 3 + 4} y={H + 15} className="xl" textAnchor={k === 3 ? 'end' : 'start'}>
            {t}
          </text>
        ))}
      </svg>
      <p className="legend-row">
        <span className="lg b-success">Done</span>
        <span className="lg b-running">Running</span>
        <span className="lg b-approval">Approval</span>
        <span className="lg b-failed">Failed</span>
      </p>
    </article>
  );
}

type F = 'all' | RunStatus;

export function RunsPage({ s, onOpen }: { s: State; onOpen: (runId: string) => void }) {
  const runs = useMemo(() => recentRuns(s), [s]);
  const [f, setF] = useState<F>('all');
  const [agent, setAgent] = useState('all');
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(30);
  const name = (id: string) => s.agents.find((a) => a.id === id)?.name ?? id;
  const count = (st: RunStatus) => runs.filter((r) => r.status === st).length;
  const list = runs.filter(
    (r) =>
      (f === 'all' || r.status === f) &&
      (agent === 'all' || r.agent === agent) &&
      (!q || `${r.id} ${r.title} ${name(r.agent)}`.toLowerCase().includes(q.toLowerCase())),
  );
  const avg = runs.reduce((n, r) => n + r.seconds, 0) / runs.length;
  const pick = (v: F) => {
    setF(v);
    setShown(30);
  };

  // 3D: the busiest agents in rows, 15-minute buckets in columns; each
  // column's height is how many runs started then, its roof the worst outcome.
  const rows = useMemo(() => {
    const n = new Map<string, number>();
    for (const r of runs) n.set(r.agent, (n.get(r.agent) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, ROWS).map(([id]) => id);
  }, [runs]);
  const data = useMemo<StageData>(() => {
    const items: Item[] = [];
    rows.forEach((id, ri) => {
      for (let c = 0; c < COLS; c++) {
        const cell = runs.filter((r) => r.agent === id && bucketOf(r) === c && (agent === 'all' || r.agent === agent));
        const worst: RunStatus | null = cell.some((r) => r.status === 'failed')
          ? 'failed'
          : cell.some((r) => r.status === 'approval')
            ? 'approval'
            : cell.some((r) => r.status === 'running')
              ? 'running'
              : cell.length
                ? 'success'
                : null;
        const match = f === 'all' ? cell.length > 0 : cell.some((r) => r.status === f);
        items.push({
          id: `${id}|${c}`,
          x: (c - (COLS - 1) / 2) * PITCH,
          z: (ri - (ROWS - 1) / 2) * PITCH,
          w: 1.06,
          d: 1.06,
          h: cell.length ? 0.32 + cell.length * 0.85 : 0.12,
          tone: worst ? RUN_TONE[worst] : 'gray',
          kind: 'glass',
          dim: !match,
        });
      }
    });
    return {
      size: [COLS * PITCH, ROWS * PITCH],
      items,
      anchors: [
        ...rows.map((id, ri) => ({ id: `row-${id}`, x: (-(COLS - 1) / 2 - 0.8) * PITCH, y: 0, z: (ri - (ROWS - 1) / 2) * PITCH })),
        ...[0, 4, 8, 11].map((c) => ({ id: `col-${c}`, x: (c - (COLS - 1) / 2) * PITCH, y: 0, z: ((ROWS - 1) / 2 + 0.95) * PITCH })),
      ],
    };
  }, [runs, rows, f, agent]);
  const axes: AxisLabel[] = [
    ...rows.map((id) => ({ id: `row-${id}`, text: name(id), align: 'right' as const, minor: true })),
    { id: 'col-0', text: '3h ago' },
    { id: 'col-4', text: '2h ago' },
    { id: 'col-8', text: '1h ago' },
    { id: 'col-11', text: 'now', tone: 'lime' as const },
  ];
  return (
    <>
      <StageHero
        label="Runs in 3D"
        chip="Run skyline"
        data={data}
        axes={axes}
        onSelect={(id) => {
          const [a, c] = id.split('|');
          const r = runs.find((x) => x.agent === a && bucketOf(x) === +c);
          if (r) onOpen(r.id);
        }}
        tip={(id) => {
          const [a, c] = id.split('|');
          const cell = runs.filter((r) => r.agent === a && bucketOf(r) === +c);
          const from = (COLS - 1 - +c) * 15;
          const when = from === 0 ? 'last 15 min' : `${from + 15} to ${from} min ago`;
          if (!cell.length) return { title: name(a), sub: `No runs · ${when}` };
          const bad = cell.filter((r) => r.status === 'failed').length;
          return { title: name(a), sub: `${cell.length} run${cell.length > 1 ? 's' : ''}${bad ? `, ${bad} failed` : ''} · ${when}`, dot: bad ? 'failed' : 'running' };
        }}
        legend={['Rows = busiest agents, columns = 15 min', 'Height = runs started', 'Roof = worst outcome. Tap to open']}
      >
        <SideHead title="Runs" sub="Every agent run in the last 3 hours. Open one to see its trace." />
        <Strip
          label="Run status"
          value={f}
          onChange={pick}
          items={[
            ['all', 'All', runs.length],
            ['running', 'Live', count('running')],
            ['failed', 'Failed', count('failed')],
            ['success', 'Done', count('success')],
          ]}
        />
        <Tiles
          items={[
            { label: 'Success rate', value: `${successRate(s).toFixed(1)}%`, tone: 'ok' },
            { label: 'Failed, 3h', value: String(count('failed')), tone: 'bad', pressed: f === 'failed', onClick: () => pick(f === 'failed' ? 'all' : 'failed'), title: 'Show only failed runs' },
            { label: 'Needs approval', value: String(count('approval')), tone: 'warn', pressed: f === 'approval', onClick: () => pick(f === 'approval' ? 'all' : 'approval'), title: 'Show runs waiting on approval' },
            { label: 'Avg duration', value: `${avg.toFixed(1)}s`, tone: 'info' },
          ]}
        />
        <Buckets runs={runs} f={f} />
      </StageHero>
      <div className="page-pair">
        <SuccessRate s={s} />
        <Latency s={s} />
      </div>
      <section className="card list-card">
        <div className="toolbar">
          <h2 className="list-title">
            {f === 'all' ? 'All runs' : f === 'success' ? 'Done' : f === 'approval' ? 'Needs approval' : f === 'running' ? 'Running' : 'Failed'} <em>{list.length}</em>
          </h2>
          <div className="tools">
            <select value={agent} onChange={(e) => setAgent(e.target.value)} aria-label="Agent">
              <option value="all">All agents</option>
              {s.agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <label className="find">
              <Search size={14} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search runs" aria-label="Search runs" />
            </label>
          </div>
        </div>
        <table className="tbl">
          <thead>
            <tr>
              <th>Run</th>
              <th>Agent</th>
              <th>Status</th>
              <th>Started</th>
              <th className="num">Duration</th>
              <th className="num">Tokens</th>
              <th className="num">Cost</th>
              <th>Trigger</th>
            </tr>
          </thead>
          <tbody>
            {list.slice(0, shown).map((r) => (
              <tr key={r.id} className="clickable" onClick={() => onOpen(r.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen(r.id)}>
                <td data-l="Run">
                  <b className="mono">{r.id}</b>
                  <span className="sub">{r.title}</span>
                </td>
                <td data-l="Agent">{name(r.agent)}</td>
                <td data-l="Status">
                  <Status s={r.status} />
                </td>
                <td data-l="Started">{ago(r.ago)}</td>
                <td data-l="Duration" className="num">
                  {r.seconds.toFixed(1)}s
                </td>
                <td data-l="Tokens" className="num">
                  {r.tokens.toLocaleString('en-US')}
                </td>
                <td data-l="Cost" className="num">
                  {usd(r.cost, 3)}
                </td>
                <td data-l="Trigger" className="muted">
                  {r.trigger}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length === 0 && <p className="empty-row">No runs match these filters.</p>}
        {list.length > shown && (
          <button type="button" className="btn more" onClick={() => setShown((n) => n + 30)}>
            Show more ({list.length - shown} left)
          </button>
        )}
      </section>
    </>
  );
}
