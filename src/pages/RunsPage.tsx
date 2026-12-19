import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { successRate, type State } from '../data/model';
import { ago, recentRuns, type RunStatus } from '../data/details';
import { Chips, Kpis, PageHead, Status, usd } from './ui';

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
  return (
    <>
      <PageHead title="Runs" sub="Every agent run in the last 3 hours. Open one to see its trace." />
      <Kpis
        items={[
          ['Runs today', s.runs.toLocaleString('en-US'), `${s.agents.filter((a) => a.status === 'running').length} agents running now`],
          ['Success rate', `${successRate(s).toFixed(1)}%`, 'Weighted by runs'],
          ['Avg duration', `${avg.toFixed(1)}s`, 'Last 3 hours'],
          ['Failed', String(count('failed')), 'Last 3 hours'],
        ]}
      />
      <section className="card list-card">
        <div className="toolbar">
          <Chips
            label="Run status"
            value={f}
            onChange={(v) => {
              setF(v);
              setShown(30);
            }}
            items={[
              ['all', 'All', runs.length],
              ['running', 'Running', count('running')],
              ['approval', 'Needs approval', count('approval')],
              ['failed', 'Failed', count('failed')],
              ['success', 'Done', count('success')],
            ]}
          />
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
