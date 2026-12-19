import { useMemo, useState } from 'react';
import type { Incident, IncidentStatus, State } from '../data/model';
import type { Action } from '../data/useLive';
import { ago } from '../data/details';
import { StageHero, type StageLabel } from '../three/Stage3D';
import type { StageData, Tone } from '../three/stage';
import { FLEET_SIZE, FLEET_W, fleetXZ } from './scenes';
import { SideHead, Status, Strip, Tiles } from './ui';

const INC_TONE: Record<IncidentStatus, Tone> = { open: 'red', acknowledged: 'amber', resolved: 'green' };
const INC_LABEL: Record<IncidentStatus, StageLabel['tone']> = { open: 'bad', acknowledged: 'warn', resolved: 'good' };
const SEV = { high: 0, medium: 1, low: 2 };

type F = 'active' | IncidentStatus;

export function IncidentsPage({ s, dispatch, onShow }: { s: State; dispatch: (a: Action) => void; onShow: (id: string) => void }) {
  const [f, setF] = useState<F>('active');
  const n = (st: IncidentStatus) => s.incidents.filter((i) => i.status === st).length;
  const list = s.incidents.filter((i) => (f === 'active' ? i.status !== 'resolved' : i.status === f));
  const name = (id: string) => s.agents.find((a) => a.id === id)?.name ?? id;
  const failed = s.agents.filter((a) => a.status === 'failed').length;
  const matches = (i: Incident) => (f === 'active' ? i.status !== 'resolved' : i.status === f);
  const byAgent = useMemo(() => new Map(s.incidents.map((i) => [i.agent, i])), [s.incidents]);
  const active = s.incidents.filter((i) => i.status !== 'resolved').sort((a, b) => SEV[a.severity] - SEV[b.severity] || a.startedAgo - b.startedAgo);
  const [pickId, setPickId] = useState<string | null>(null);
  const focus = s.incidents.find((i) => i.id === pickId) ?? active[0] ?? null;

  // 3D: the whole fleet, dark, with each agent that has an incident lit in
  // the incident's colour; open ones send out rings.
  const max = Math.max(...s.agents.map((a) => a.runsToday));
  const data = useMemo<StageData>(
    () => ({
      size: FLEET_SIZE,
      items: s.agents.map((a, i) => {
        const [x, z] = fleetXZ(i);
        const inc = byAgent.get(a.id);
        return {
          id: a.id,
          x,
          z,
          w: FLEET_W,
          d: FLEET_W,
          h: 0.8 + (a.runsToday / max) * 7.6,
          tone: inc ? INC_TONE[inc.status] : 'gray',
          dim: !inc || !matches(inc),
          beacon: inc?.status === 'open',
        };
      }),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.agents, byAgent, f, max],
  );
  const labels: StageLabel[] = s.incidents.filter(matches).map((i, k) => ({
    id: i.agent,
    title: `${i.id} · ${name(i.agent)}`,
    sub: `${i.severity} · ${i.status}`,
    tone: INC_LABEL[i.status],
    selected: focus?.id === i.id,
    onClick: () => setPickId(i.id),
    dx: k % 2 ? -170 : 28,
    dy: k % 2 ? -36 : -56,
  }));

  return (
    <>
      <StageHero
        label="Incidents in 3D"
        chip="Incident map"
        data={data}
        labels={labels}
        onSelect={(id) => {
          const inc = byAgent.get(id);
          if (inc) setPickId(inc.id);
        }}
        tip={(id) => {
          const a = s.agents.find((x) => x.id === id);
          const inc = byAgent.get(id);
          if (!a) return null;
          return inc
            ? { title: `${inc.id} · ${a.name}`, sub: inc.title, dot: inc.status === 'resolved' ? 'running' : inc.status === 'open' ? 'failed' : 'approval' }
            : { title: a.name, sub: 'No incident today' };
        }}
        legend={['One tower per agent', 'Red = open, amber = acknowledged', 'Green = resolved, rings = open now']}
      >
        <SideHead title="Incidents" sub="Each failed agent has an incident. Retry it here and the Failed count on the overview drops." />
        <Strip
          label="Incident status"
          value={f}
          onChange={setF}
          items={[
            ['active', 'Active', n('open') + n('acknowledged')],
            ['open', 'Open', n('open')],
            ['acknowledged', 'Acked', n('acknowledged')],
            ['resolved', 'Resolved', n('resolved')],
          ]}
        />
        <Tiles
          items={[
            { label: 'Open', value: String(n('open')), tone: 'bad', pressed: f === 'open', onClick: () => setF(f === 'open' ? 'active' : 'open'), title: 'Show only open incidents' },
            { label: 'Acknowledged', value: String(n('acknowledged')), tone: 'warn', pressed: f === 'acknowledged', onClick: () => setF(f === 'acknowledged' ? 'active' : 'acknowledged'), title: 'Show acknowledged incidents' },
            { label: 'Failed agents', value: String(failed), tone: 'bad' },
            { label: 'Resolved today', value: String(n('resolved')), tone: 'ok', pressed: f === 'resolved', onClick: () => setF(f === 'resolved' ? 'active' : 'resolved'), title: 'Show resolved incidents' },
          ]}
        />
        <article className="card side-fill focus-inc">
          <header className="card-head">
            <h2>{focus ? (focus.status === 'resolved' ? 'Resolved' : 'Needs attention') : 'All clear'}</h2>
            {focus && <Status s={focus.status} />}
          </header>
          {focus ? (
            <>
              <b className="ask-title">{focus.title}</b>
              <p className="muted">
                <span className="mono">{focus.id}</span> · {name(focus.agent)} · {focus.severity} · started {ago(focus.startedAgo)}
              </p>
              <p className="last-event">{focus.events[focus.events.length - 1]?.text}</p>
              <div className="pop-actions">
                {focus.status === 'open' && (
                  <button type="button" className="btn" onClick={() => dispatch({ type: 'incident', id: focus.id, status: 'acknowledged' })}>
                    Acknowledge
                  </button>
                )}
                {focus.status !== 'resolved' && (
                  <button type="button" className="btn primary" onClick={() => dispatch({ type: 'incident', id: focus.id, status: 'resolved' })}>
                    Retry and resolve
                  </button>
                )}
                <button type="button" className="btn ghost" onClick={() => onShow(focus.agent)}>
                  Show in city
                </button>
              </div>
            </>
          ) : (
            <p className="muted empty-ask">No open incidents. Every agent is healthy.</p>
          )}
        </article>
      </StageHero>
      <h2 className="section-title">
        {f === 'active' ? 'Active incidents' : f === 'open' ? 'Open' : f === 'acknowledged' ? 'Acknowledged' : 'Resolved'} <em>{list.length}</em>
      </h2>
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
