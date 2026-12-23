import { useMemo, useState } from 'react';
import { spendTotal, type State } from '../data/model';
import type { Action } from '../data/useLive';
import { MODELS, MODEL_PRICE, metaFor, type Model } from '../data/details';
import { Budget } from '../components/Panels';
import { Spend } from '../components/Bottom';
import { Backdrop, type StageLabel } from '../three/Stage3D';
import type { StageData } from '../three/stage';
import { FLEET_SIZE, FLEET_W, MODEL_CSS, MODEL_TONE, agentSpend, fleetXZ, modelSpend } from './scenes';
import { Strip, Tiles, usd } from './ui';
import { Below, BottomRow, Bars, ChartCard, Frame, ListCard, Ov, PillTag, Side, StatCard } from './kit';

type View = 'agent' | 'model';
const MODEL_GAP = 4.6;

export function CostPage({ s, dispatch }: { s: State; dispatch: (a: Action) => void }) {
  const total = spendTotal(s);
  const [view, setView] = useState<View>('agent');
  const [model, setModel] = useState<Model | null>(null);
  const perAgent = useMemo(() => agentSpend(s), [s]);
  const byModel = useMemo(() => modelSpend(s), [s]);
  const maxBar = Math.max(...s.spendBars);
  const maxAgent = Math.max(...s.spend.map((c) => c.amount));
  const perRun = total / s.runs;
  const name = (id: string) => s.agents.find((a) => a.id === id)?.name ?? id;
  const ranked = useMemo(() => [...s.agents].sort((a, b) => perAgent[b.id] - perAgent[a.id]), [s.agents, perAgent]);
  const maxSpend = Math.max(...Object.values(perAgent));
  const maxModel = Math.max(...Object.values(byModel));

  // 3D: by agent, one tower each in spend order (biggest at the back left),
  // tinted by its model; by model, four towers.
  const data = useMemo<StageData>(() => {
    if (view === 'model')
      return {
        size: [MODELS.length * MODEL_GAP, 6.4],
        items: MODELS.map((m, i) => ({
          id: m,
          x: (i - (MODELS.length - 1) / 2) * MODEL_GAP,
          z: 0,
          w: 3,
          d: 3,
          h: 0.6 + (byModel[m] / maxModel) * 8.5,
          tone: MODEL_TONE[m],
          dim: !!model && model !== m,
        })),
      };
    return {
      size: FLEET_SIZE,
      items: ranked.map((a, i) => {
        const [x, z] = fleetXZ(i);
        const m = metaFor(a.id).model;
        return { id: a.id, x, z, w: FLEET_W, d: FLEET_W, h: 0.5 + (perAgent[a.id] / maxSpend) * 8.4, tone: MODEL_TONE[m], dim: !!model && model !== m };
      }),
    };
  }, [view, ranked, perAgent, maxSpend, byModel, maxModel, model]);
  const labels: StageLabel[] =
    view === 'model'
      ? MODELS.filter((m) => !model || m === model).map((m) => ({ id: m, title: m, sub: `${usd(byModel[m])} · ${Math.round((byModel[m] / total) * 100)}%`, tone: 'info', dx: -50, dy: -66, phone: true }))
      : ranked
          .filter((a) => !model || metaFor(a.id).model === model)
          .slice(0, 3)
          .map((a, i) => ({ id: a.id, title: a.name, sub: `${usd(perAgent[a.id])} · ${metaFor(a.id).model}`, tone: 'info', dx: [26, -150, 26][i], dy: [-58, -40, -30][i], phone: i === 0 }));

  const top = ranked.slice(0, 3);
  return (
    <>
      <Frame>
        <Backdrop
          label="Spend in 3D"
          chip={view === 'agent' ? 'Spend by agent' : 'Spend by model'}
          data={data}
          labels={labels}
          onSelect={(id) => {
            const m = view === 'model' ? (id as Model) : metaFor(id).model;
            setModel(model === m ? null : m);
          }}
          tip={(id) => {
            if (view === 'model') return { title: id, sub: `${usd(byModel[id as Model])} today · ${usd(MODEL_PRICE[id as Model], 4)}/1k tokens` };
            return { title: name(id), sub: `${usd(perAgent[id])} today · ${metaFor(id).model}` };
          }}
          legend={[view === 'agent' ? 'One tower per agent, biggest at the back' : 'One tower per model', 'Height = spend today', 'Roof colour = model. Tap to pick one']}
        />
        <Side label="Cost summary">
          <Ov title="Cost">
            <Strip
              label="Group spend by"
              value={view}
              onChange={(v) => setView(v)}
              items={[
                ['agent', 'By agent'],
                ['model', 'By model'],
              ]}
            />
            <Tiles
              items={[
                { label: 'Per run', value: usd(perRun, 2), tone: 'ok' },
                { label: 'Above 7-day avg', value: `${s.spend.filter((c) => c.delta > 0).length}`, tone: 'bad' },
              ]}
            />
          </Ov>
          <ChartCard title="Spend every 10 min" big={usd(total, 2)} unit="today">
            <Bars height={112} bars={s.spendBars.slice(-40).map((v, i, xs) => ({ v, tone: i === xs.length - 1 ? 'lime' : 'violet', title: usd(v) }))} axis={['6h 40m ago', 'now']} />
          </ChartCard>
          <div className="pair">
            <Budget s={s} dispatch={dispatch} />
            <article className="card models-card">
              <header className="card-head">
                <h2>Models</h2>
              </header>
              <ul>
                {MODELS.map((m) => (
                  <li key={m}>
                    <button type="button" className={model === m ? 'on' : ''} aria-pressed={model === m} onClick={() => setModel(model === m ? null : m)}>
                      <i className={MODEL_CSS[m]} />
                      <span>{m}</span>
                      <b>{Math.round((byModel[m] / total) * 100)}%</b>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="muted small">Tap one to light its towers</p>
            </article>
          </div>
          <ListCard
            title="Top spenders"
            rows={top.map((a) => ({
              id: a.id,
              title: a.name,
              time: usd(perAgent[a.id], 0),
              state: a.status === 'failed' ? 'failed' : a.status === 'approval' ? 'approval' : a.status === 'idle' ? 'idle' : 'running',
              onClick: () => setModel(model === metaFor(a.id).model ? null : metaFor(a.id).model),
              pill: <PillTag>{metaFor(a.id).model}</PillTag>,
            }))}
          />
        </Side>
        <BottomRow>
          <Spend s={s} />
          <StatCard
            title="By model"
            big={usd(perRun, 3)}
            unit="per run"
            cells={MODELS.map((m) => ({ label: m, value: usd(byModel[m], 0), tone: model === m ? 'on' : undefined, onClick: () => setModel(model === m ? null : m), title: `${usd(MODEL_PRICE[m], 4)} per 1k tokens` }))}
            bars={MODELS.map((m) => byModel[m])}
          />
        </BottomRow>
      </Frame>
      <Below title="Spend details">
      <div className="cost-grid">
        <section className="card">
          <h2 className="list-title">By model</h2>
          <ul className="hbars">
            {MODELS.map((m) => (
              <li key={m}>
                <span className="hb-name">{m}</span>
                <span className="hb-track">
                  <i style={{ width: `${(byModel[m] / total) * 100}%` }} className={MODEL_CSS[m]} />
                </span>
                <b>{usd(byModel[m])}</b>
                <span className="delta">{usd(MODEL_PRICE[m], 4)}/1k</span>
              </li>
            ))}
          </ul>
          <p className="foot-note">By model and by agent add up to the same {usd(total)}.</p>
        </section>
        <section className="card">
          <h2 className="list-title">By agent</h2>
          <ul className="hbars">
            {s.spend.map((c) => (
              <li key={c.agent}>
                <span className="hb-name">{c.agent}</span>
                <span className="hb-track">
                  <i style={{ width: `${(c.amount / maxAgent) * 100}%` }} className={c.delta > 0 ? 'up' : ''} />
                </span>
                <b>{usd(c.amount)}</b>
                <span className={c.delta > 0 ? 'delta up' : 'delta'}>
                  {c.delta > 0 ? '+' : ''}
                  {c.delta}%
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section className="card">
          <h2 className="list-title">Every 10 minutes</h2>
          <div className="vbars" role="img" aria-label="Spend per 10 minutes over the last 10 hours">
            {s.spendBars.map((v, i) => (
              <i key={i} style={{ height: `${(v / maxBar) * 100}%` }} title={usd(v)} />
            ))}
          </div>
          <div className="vbars-axis">
            <span>10 hours ago</span>
            <span>now</span>
          </div>
        </section>
      </div>
      </Below>
    </>
  );
}
