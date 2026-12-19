import { useState } from 'react';
import { MapPin } from 'lucide-react';
import type { AgentStatus, State } from '../data/model';
import type { Action } from '../data/useLive';
import { metaFor } from '../data/details';
import { Chips, PageHead, Status } from './ui';

type F = 'all' | AgentStatus;

export function AgentsPage({ s, dispatch, onShow }: { s: State; dispatch: (a: Action) => void; onShow: (id: string) => void }) {
  const [f, setF] = useState<F>('all');
  const n = (st: AgentStatus) => s.agents.filter((a) => a.status === st).length;
  const max = Math.max(...s.agents.map((a) => a.runsToday));
  const list = s.agents.filter((a) => f === 'all' || a.status === f);
  return (
    <>
      <PageHead title="Agents" sub={`${s.agents.length} agents, one tower each in the city. Tower height is runs today.`} />
      <div className="toolbar solo">
        <Chips
          label="Agent status"
          value={f}
          onChange={setF}
          items={[
            ['all', 'All', s.agents.length],
            ['running', 'Running', n('running')],
            ['failed', 'Failed', n('failed')],
            ['approval', 'Needs approval', n('approval')],
            ['idle', 'Idle', n('idle')],
          ]}
        />
      </div>
      <div className="agent-grid">
        {list.map((a) => {
          const m = metaFor(a.id);
          return (
            <article key={a.id} className={`card agent-tile ${a.status}`}>
              <header>
                <h2>{a.name}</h2>
                <Status s={a.status} />
              </header>
              <p className="muted">
                {m.job} · {m.owner}
              </p>
              <div className="runs-bar" title={`${a.runsToday} runs today`}>
                <i style={{ width: `${(a.runsToday / max) * 100}%` }} />
              </div>
              <dl>
                <div>
                  <dt>Runs today</dt>
                  <dd>{a.runsToday}</dd>
                </div>
                <div>
                  <dt>Latency</dt>
                  <dd>{a.latency.toFixed(1)}s</dd>
                </div>
                <div>
                  <dt>Tokens/run</dt>
                  <dd>{a.tokensK}k</dd>
                </div>
                <div>
                  <dt>Model</dt>
                  <dd>{m.model}</dd>
                </div>
              </dl>
              <p className="tools-line" title={m.tools.join(', ')}>
                {m.tools.length} tools · {m.tools.slice(0, 3).join(', ')}
                {m.tools.length > 3 ? '…' : ''}
              </p>
              <footer>
                <button type="button" className="btn ghost" onClick={() => onShow(a.id)}>
                  <MapPin size={13} /> Show in city
                </button>
                {a.status === 'failed' && (
                  <button type="button" className="btn primary" onClick={() => dispatch({ type: 'retry', id: a.id })}>
                    Retry
                  </button>
                )}
                {a.status === 'approval' && (
                  <button type="button" className="btn primary" onClick={() => dispatch({ type: 'approval', id: a.id, approve: true })}>
                    Approve
                  </button>
                )}
                {a.status === 'running' && (
                  <button type="button" className="btn" onClick={() => dispatch({ type: 'agentRun', id: a.id, on: false })}>
                    Pause
                  </button>
                )}
                {a.status === 'idle' && (
                  <button type="button" className="btn" onClick={() => dispatch({ type: 'agentRun', id: a.id, on: true })}>
                    Start
                  </button>
                )}
              </footer>
            </article>
          );
        })}
      </div>
    </>
  );
}
