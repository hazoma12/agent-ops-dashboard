import { useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import type { AgentStatus, State } from '../data/model';
import type { Action } from '../data/useLive';
import { metaFor } from '../data/details';
import { AgentCard } from '../components/Panels';
import { Backdrop, type StageLabel } from '../three/Stage3D';
import type { StageData } from '../three/stage';
import { FLEET_SIZE, FLEET_W, STATUS_LABEL, STATUS_TEXT, STATUS_TONE, fleetXZ } from './scenes';
import { Status, Strip, Tiles } from './ui';
import { Below, BottomRow, Bars, ChartCard, Frame, ListCard, Ov, PillBtn, Side, StatCard } from './kit';
import { MODELS } from '../data/details';

type F = 'all' | AgentStatus;

export function AgentsPage({ s, dispatch, onShow }: { s: State; dispatch: (a: Action) => void; onShow: (id: string) => void }) {
  const [f, setF] = useState<F>('all');
  const n = (st: AgentStatus) => s.agents.filter((a) => a.status === st).length;
  const max = Math.max(...s.agents.map((a) => a.runsToday));
  const list = s.agents.filter((a) => f === 'all' || a.status === f);
  const [sel, setSel] = useState('support');
  const agent = s.agents.find((a) => a.id === sel) ?? s.agents[0];
  const toggle = (st: AgentStatus) => setF(f === st ? 'all' : st);
  const data = useMemo<StageData>(
    () => ({
      size: FLEET_SIZE,
      items: s.agents.map((a, i) => {
        const [x, z] = fleetXZ(i);
        return {
          id: a.id,
          x,
          z,
          w: FLEET_W,
          d: FLEET_W,
          h: 0.8 + (a.runsToday / max) * 7.6,
          tone: STATUS_TONE[a.status],
          dim: f !== 'all' && a.status !== f,
          beacon: a.status === 'failed' || a.status === 'approval',
        };
      }),
    }),
    [s.agents, f, max],
  );
  const labels: StageLabel[] = s.agents
    .filter((a) => a.status === 'failed' || a.status === 'approval' || a.id === agent.id)
    .filter((a) => f === 'all' || a.status === f || a.id === agent.id)
    .map((a, k) => ({
      id: a.id,
      dx: k % 2 ? -168 : 30,
      dy: -34 - (k % 3) * 22,
      title: a.name,
      sub: a.id === agent.id && a.status !== 'failed' && a.status !== 'approval' ? `${a.runsToday} runs today` : STATUS_TEXT[a.status],
      tone: STATUS_LABEL[a.status],
      selected: a.id === agent.id,
      onClick: () => setSel(a.id),
    }));
  const ranked = [...s.agents].sort((x, y) => y.runsToday - x.runsToday);
  const owners = [...new Set(s.agents.map((a) => metaFor(a.id).owner))]
    .map((o) => [o, s.agents.filter((a) => metaFor(a.id).owner === o)] as const)
    .sort((x, y) => y[1].length - x[1].length);
  const attention = s.agents.filter((a) => a.status === 'failed' || a.status === 'approval');
  const act = (id: string, st: AgentStatus) =>
    st === 'failed' ? dispatch({ type: 'retry', id }) : st === 'approval' ? dispatch({ type: 'approval', id, approve: true }) : dispatch({ type: 'agentRun', id, on: st === 'idle' });
  const ACT = { failed: 'Retry', approval: 'Approve', running: 'Pause', idle: 'Start' } as const;
  const TONE = { running: 'violet', failed: 'red', approval: 'lime', idle: 'dim' } as const;
  return (
    <>
      <Frame>
        <Backdrop
          label="Agent fleet in 3D"
          chip="Agent fleet"
          data={data}
          labels={labels}
          onSelect={setSel}
          tip={(id) => {
            const a = s.agents.find((x) => x.id === id);
            return a ? { title: a.name, sub: `${a.runsToday} runs today · ${STATUS_TEXT[a.status].toLowerCase()}`, dot: a.status } : null;
          }}
          legend={['One tower per agent', 'Height = runs today', 'Lit roof = status, rings = needs you']}
        />
        <Side label="Agents summary">
          <Ov title="Agents">
            <Strip
              label="Agent status"
              value={f}
              onChange={setF}
              items={[
                ['all', 'All', s.agents.length],
                ['running', 'Running', n('running')],
                ['failed', 'Failed', n('failed')],
                ['idle', 'Idle', n('idle')],
              ]}
            />
            <Tiles
              items={[
                { label: 'Running', value: String(n('running')), tone: 'ok', pressed: f === 'running', onClick: () => toggle('running'), title: 'Light only the running agents' },
                { label: 'Failed', value: String(n('failed')), tone: 'bad', pressed: f === 'failed', onClick: () => toggle('failed'), title: 'Light only the failed agents' },
              ]}
            />
          </Ov>
          <ChartCard title="Runs today by agent" big={s.runs.toLocaleString('en-US')} unit="runs">
            <Bars
              height={112}
              onPick={(i) => setSel(ranked[i].id)}
              bars={ranked.map((a) => ({
                v: a.runsToday,
                tone: f !== 'all' && a.status !== f ? 'dim' : TONE[a.status],
                on: a.id === agent.id,
                label: a.name,
                title: `${a.name}: ${a.runsToday} runs, ${a.status === 'approval' ? 'needs approval' : a.status}`,
              }))}
              axis={['most runs', 'fewest']}
            />
          </ChartCard>
          <div className="pair">
            <AgentCard agent={agent} key={agent.id} />
            <article className="card agent mini-agent">
              <header className="card-head">
                <h2>{STATUS_TEXT[agent.status]}</h2>
              </header>
              <p className="mini-num">
                {agent.runsToday}
                <small>runs today</small>
              </p>
              <dl className="mini-dl">
                <div>
                  <dt>Model</dt>
                  <dd>{metaFor(agent.id).model}</dd>
                </div>
                <div>
                  <dt>Latency</dt>
                  <dd>{agent.latency.toFixed(1)}s</dd>
                </div>
              </dl>
              <div className="mini-foot">
                <PillBtn yes={agent.status === 'failed' || agent.status === 'approval'} onClick={() => act(agent.id, agent.status)}>
                  {ACT[agent.status]}
                </PillBtn>
                <PillBtn onClick={() => onShow(agent.id)}>In city</PillBtn>
              </div>
            </article>
          </div>
          <ListCard
            title="Needs attention"
            empty="Every agent is healthy."
            rows={attention.slice(0, 3).map((a) => ({
              id: a.id,
              title: a.name,
              time: a.status === 'approval' ? 'paused' : 'failed',
              state: a.status === 'approval' ? 'approval' : 'failed',
              on: a.id === agent.id,
              onClick: () => setSel(a.id),
              pill: (
                <PillBtn yes onClick={() => act(a.id, a.status)}>
                  {ACT[a.status]}
                </PillBtn>
              ),
            }))}
          />
        </Side>
        <BottomRow>
          <StatCard
            title="Agents by team"
            big={String(owners.length)}
            unit="teams"
            cells={owners.slice(0, 5).map(([o, xs]) => ({ label: o, value: String(xs.length), tone: xs.some((x) => x.status === 'failed') ? 'hot' : undefined, title: xs.map((x) => x.name).join(', ') }))}
            bars={ranked.map((a) => a.runsToday)}
          />
          <StatCard
            title="Models in use"
            big={String(MODELS.length)}
            unit="models"
            cells={MODELS.map((m) => ({ label: m, value: String(s.agents.filter((a) => metaFor(a.id).model === m).length), tone: metaFor(agent.id).model === m ? 'on' : undefined }))}
          />
        </BottomRow>
      </Frame>
      <Below title="All agents">
      <h2 className="section-title">
        {f === 'all' ? 'All agents' : STATUS_TEXT[f]} <em>{list.length}</em>
      </h2>
      <div className="agent-grid">
        {list.map((a) => {
          const m = metaFor(a.id);
          return (
            <article key={a.id} className={`card agent-tile ${a.status}${a.id === agent.id ? ' is-sel' : ''}`} onClick={() => setSel(a.id)}>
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
      </Below>
    </>
  );
}
