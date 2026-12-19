import { useState } from 'react';
import type { IncidentStatus, State } from '../data/model';
import type { Action } from '../data/useLive';
import { ago } from '../data/details';
import { Chips, Kpis, PageHead, Status } from './ui';

type F = 'active' | IncidentStatus;

export function IncidentsPage({ s, dispatch, onShow }: { s: State; dispatch: (a: Action) => void; onShow: (id: string) => void }) {
  const [f, setF] = useState<F>('active');
  const n = (st: IncidentStatus) => s.incidents.filter((i) => i.status === st).length;
  const list = s.incidents.filter((i) => (f === 'active' ? i.status !== 'resolved' : i.status === f));
  const name = (id: string) => s.agents.find((a) => a.id === id)?.name ?? id;
  const failed = s.agents.filter((a) => a.status === 'failed').length;
  return (
    <>
      <PageHead title="Incidents" sub="Each failed agent has an incident. Retry it here and the Failed count on the overview drops." />
      <Kpis
        items={[
          ['Open', String(n('open'))],
          ['Acknowledged', String(n('acknowledged'))],
          ['Failed agents', String(failed), 'Same as the overview'],
          ['Resolved today', String(n('resolved'))],
        ]}
      />
      <div className="toolbar solo">
        <Chips
          label="Incident status"
          value={f}
          onChange={setF}
          items={[
            ['active', 'Active', n('open') + n('acknowledged')],
            ['open', 'Open', n('open')],
            ['acknowledged', 'Acknowledged', n('acknowledged')],
            ['resolved', 'Resolved', n('resolved')],
          ]}
        />
      </div>
      <div className="incidents">
        {list.length === 0 && <p className="card empty-row">No incidents here.</p>}
        {list.map((i) => (
          <article key={i.id} className={`card inc inc-${i.severity}`}>
            <header>
              <span className={`sev sev-${i.severity}`}>{i.severity}</span>
              <h2>{i.title}</h2>
              <Status s={i.status} />
            </header>
            <p className="muted">
              <span className="mono">{i.id}</span> · {name(i.agent)} · started {ago(i.startedAgo)}
            </p>
            <ol className="timeline">
              {i.events.map((e, k) => (
                <li key={k}>
                  <span className="when">{ago(e.ago)}</span>
                  {e.text}
                </li>
              ))}
            </ol>
            <footer>
              <button type="button" className="btn ghost" onClick={() => onShow(i.agent)}>
                Show in city
              </button>
              {i.status === 'open' && (
                <button type="button" className="btn" onClick={() => dispatch({ type: 'incident', id: i.id, status: 'acknowledged' })}>
                  Acknowledge
                </button>
              )}
              {i.status !== 'resolved' && (
                <button type="button" className="btn primary" onClick={() => dispatch({ type: 'incident', id: i.id, status: 'resolved' })}>
                  Retry and resolve
                </button>
              )}
            </footer>
          </article>
        ))}
      </div>
    </>
  );
}
