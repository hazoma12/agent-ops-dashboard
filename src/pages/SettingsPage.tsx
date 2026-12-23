import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { State } from '../data/model';
import type { Action } from '../data/useLive';
import { MODELS, metaFor } from '../data/details';
import { Budget } from '../components/Panels';
import { Backdrop, type StageLabel } from '../three/Stage3D';
import type { Item, Link, StageData } from '../three/stage';
import { MODEL_CSS, MODEL_TONE } from './scenes';
import { Strip, Tiles, usd } from './ui';
import { Below, BottomRow, Bars, ChartCard, Frame, ListCard, Ov, PillBtn, Side, StatCard } from './kit';

type Sec = 'workspace' | 'limits' | 'models' | 'alerts';
const MX = 5.4; // gap between model towers

const NOTIFY: [keyof State['settings']['notify'], string, string][] = [
  ['failures', 'Agent failures', 'A message when an agent fails or an incident opens'],
  ['approvals', 'Approvals', 'A message when something waits for a person'],
  ['budget', 'Budget alerts', 'A message when a budget passes its alert level'],
  ['digest', 'Daily digest', 'One summary at 18:00'],
];

export function SettingsPage({ s, dispatch, onSaved }: { s: State; dispatch: (a: Action) => void; onSaved: () => void }) {
  const init = () => ({
    ...s.settings,
    models: { ...s.settings.models },
    notify: { ...s.settings.notify },
    limit: s.budget.limit,
    alertPct: Math.round(s.budget.alertAt * 100),
  });
  const [form, setForm] = useState(init);
  const [dirty, setDirty] = useState(false);
  // Outside changes (like the + and - on the budget gauge) show up here
  // until you start editing.
  useEffect(() => {
    if (!dirty) setForm(init());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.settings, s.budget.limit, s.budget.alertAt]);
  const set = (patch: Partial<ReturnType<typeof init>>) => {
    setForm((f) => ({ ...f, ...patch }));
    setDirty(true);
  };
  const enabled = MODELS.filter((m) => form.models[m]).length;
  const valid = form.workspace.trim() && form.limit >= 100 && form.alertPct >= 50 && form.alertPct <= 100 && form.autoApprove >= 0 && enabled > 0;
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    const { limit, alertPct, ...settings } = form;
    dispatch({ type: 'settings', patch: { ...settings, workspace: settings.workspace.trim() }, limit, alertAt: alertPct / 100 });
    setDirty(false);
    onSaved();
  };
  const [sec, setSec] = useState<Sec>('workspace');
  const go = (k: Sec) => {
    setSec(k);
    document.getElementById(`sec-${k}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const alertsOn = Object.values(form.notify).filter(Boolean).length;

  // 3D: requests come in at the router in front and flow to each model;
  // each model's agents stand behind it. Turning a model off in the form
  // dims it here before you save.
  const maxRuns = Math.max(...s.agents.map((a) => a.runsToday));
  const data = useMemo<StageData>(() => {
    const items: Item[] = [{ id: 'router', x: 0, z: 4.9, w: 2.4, d: 2.4, h: 2.4, tone: 'white', beacon: true }];
    const links: Link[] = [];
    MODELS.forEach((m, i) => {
      const x = (i - (MODELS.length - 1) / 2) * MX;
      const on = form.models[m];
      const mine = s.agents.filter((a) => metaFor(a.id).model === m);
      items.push({ id: m, x, z: -0.4, w: 2.5, d: 2.5, h: 1.6 + mine.length * 0.62, tone: MODEL_TONE[m], dim: !on });
      links.push({ id: `l-${m}`, a: [0, 3.6], b: [x, 0.95], tone: MODEL_TONE[m], pulses: Math.max(1, Math.round(mine.length / 2)), dim: !on });
      mine.forEach((a, k) => {
        items.push({
          id: `a-${a.id}`,
          x: x + ((k % 3) - 1) * 1.3,
          z: -2.9 - Math.floor(k / 3) * 1.3,
          w: 0.9,
          d: 0.9,
          h: 0.3 + (a.runsToday / maxRuns) * 2.4,
          tone: MODEL_TONE[m],
          kind: 'glass',
          dim: !on,
        });
      });
    });
    return { size: [MODELS.length * MX, 12.4], items, links };
  }, [form.models, s.agents, maxRuns]);
  const labels: StageLabel[] = [
    ...MODELS.map((m, i) => ({
      id: m,
      title: m,
      sub: form.models[m] ? `${s.agents.filter((a) => metaFor(a.id).model === m).length} agents` : 'Off',
      tone: (form.models[m] ? 'good' : 'idle') as StageLabel['tone'],
      phone: true,
      dx: [-130, -60, 30, 34][i],
      dy: [-40, -112, -100, -36][i],
    })),
    { id: 'router', title: 'Router', sub: `Auto-approve up to ${usd(form.autoApprove, 0)}`, tone: 'info', dx: 30, dy: -20 },
  ];

  const perModel = MODELS.map((m) => s.agents.filter((a) => metaFor(a.id).model === m));
  const MT = ['violet', 'blue', 'amber', 'teal'] as const;
  const pending = s.approvals.filter((a) => a.status === 'pending').length;
  return (
    <>
      <Frame>
        <Backdrop
          label="Model routing in 3D"
          chip="Model routing"
          data={data}
          labels={labels}
          onSelect={(id) => {
            if ((MODELS as readonly string[]).includes(id)) go('models');
          }}
          tip={(id) => {
            if (id === 'router') return { title: 'Router', sub: 'Sends each run to its agent\'s model' };
            if (id.startsWith('a-')) {
              const a = s.agents.find((x) => x.id === id.slice(2));
              return a ? { title: a.name, sub: `${metaFor(a.id).model} · ${a.runsToday} runs today` } : null;
            }
            return { title: id, sub: form.models[id] ? 'On. Tap to change it below' : 'Off in this form' };
          }}
          legend={['Router in front, models behind it', 'Small blocks = each model\'s agents', 'Dim = model turned off']}
        />
        <Side label="Settings summary">
          <Ov title="Settings">
            <Strip
              label="Jump to"
              value={sec}
              onChange={go}
              items={[
                ['workspace', 'Workspace'],
                ['limits', 'Limits'],
                ['models', 'Models'],
                ['alerts', 'Alerts'],
              ]}
            />
            <Tiles
              items={[
                { label: 'Models on', value: `${enabled}/${MODELS.length}`, tone: enabled === MODELS.length ? 'ok' : 'warn', onClick: () => go('models'), title: 'Go to models' },
                { label: 'Alerts on', value: `${alertsOn}/4`, tone: alertsOn ? 'ok' : 'bad', onClick: () => go('alerts'), title: 'Go to notifications' },
              ]}
            />
          </Ov>
          <ChartCard title="Model traffic" big={`${s.agents.filter((a) => form.models[metaFor(a.id).model]).length}`} unit={`of ${s.agents.length} agents routed`}>
            <Bars
              height={112}
              onPick={() => go('models')}
              bars={MODELS.map((m, i) => ({
                v: perModel[i].reduce((n, a) => n + a.runsToday, 0),
                tone: form.models[m] ? MT[i] : 'dim',
                label: m,
                title: `${m}: ${perModel[i].length} agents${form.models[m] ? '' : ', off in this form'}`,
              }))}
              axis={[...MODELS]}
            />
          </ChartCard>
          <div className="pair">
            <Budget s={s} dispatch={dispatch} />
            <article className="card models-card">
              <header className="card-head">
                <h2>Routing</h2>
              </header>
              <ul>
                {MODELS.map((m, i) => (
                  <li key={m}>
                    <button
                      type="button"
                      className={form.models[m] ? '' : 'off'}
                      aria-pressed={form.models[m]}
                      title={form.models[m] ? `Turn ${m} off` : `Turn ${m} on`}
                      onClick={() => set({ models: { ...form.models, [m]: !form.models[m] } })}
                    >
                      <i className={MODEL_CSS[m]} />
                      <span>{m}</span>
                      <b>{form.models[m] ? perModel[i].length : 'off'}</b>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="muted small">{dirty ? 'Unsaved changes below' : 'Saved'}</p>
            </article>
          </div>
          <ListCard
            title="Notifications"
            corner="Go to notifications"
            rows={NOTIFY.slice(0, 3).map(([k, label]) => ({
              id: k,
              title: label,
              state: form.notify[k] ? 'done' : 'idle',
              pill: (
                <PillBtn yes={form.notify[k]} label={`${label}: ${form.notify[k] ? 'on' : 'off'}`} onClick={() => set({ notify: { ...form.notify, [k]: !form.notify[k] } })}>
                  {form.notify[k] ? 'On' : 'Off'}
                </PillBtn>
              ),
            }))}
          />
        </Side>
        <BottomRow>
          <StatCard
            title="Approvals"
            big={usd(form.autoApprove, 0)}
            unit="auto-approve limit"
            cells={([[1000, 'Strict'], [2500, 'Default'], [5000, 'Relaxed'], [10000, 'Open']] as const).map(([v, l]) => ({ label: l, value: usd(v, 0), tone: form.autoApprove === v ? 'on' : undefined, onClick: () => set({ autoApprove: v }) }))}
            bars={s.approvals.map((a) => a.amount || 200)}
          />
          <StatCard
            title="Live refresh"
            big={`${form.refreshSec}`}
            unit={`sec · ${pending} waiting on approval`}
            cells={[1, 2, 5].map((v) => ({ label: v === 1 ? 'every second' : `every ${v} seconds`, value: `${v}s`, tone: form.refreshSec === v ? 'on' : undefined, onClick: () => set({ refreshSec: v }) }))}
          />
        </BottomRow>
      </Frame>
      <Below title="Settings form">
      <form className="settings" onSubmit={save}>
        <section className="card" id="sec-workspace">
          <h2 className="list-title">Workspace</h2>
          <label className="field">
            <span>Name</span>
            <input id="ws-name" value={form.workspace} onChange={(e) => set({ workspace: e.target.value })} />
          </label>
          <label className="field">
            <span>Live refresh</span>
            <select id="ws-refresh" value={form.refreshSec} onChange={(e) => set({ refreshSec: +e.target.value })}>
              <option value={1}>Every second</option>
              <option value={2}>Every 2 seconds</option>
              <option value={5}>Every 5 seconds</option>
            </select>
          </label>
        </section>
        <section className="card" id="sec-limits">
          <h2 className="list-title">Budgets and approvals</h2>
          <label className="field">
            <span>Billing agent daily budget ($)</span>
            <input id="ws-budget" type="number" min={100} step={50} value={form.limit} onChange={(e) => set({ limit: +e.target.value })} />
          </label>
          <label className="field">
            <span>Alert at (% of budget)</span>
            <input id="ws-alert" type="number" min={50} max={100} value={form.alertPct} onChange={(e) => set({ alertPct: +e.target.value })} />
          </label>
          <label className="field">
            <span>Auto-approve actions up to ($)</span>
            <input id="ws-auto" type="number" min={0} step={100} value={form.autoApprove} onChange={(e) => set({ autoApprove: +e.target.value })} />
            <small>Anything above this waits on the Approvals page.</small>
          </label>
        </section>
        <section className="card" id="sec-models">
          <h2 className="list-title">Models</h2>
          {MODELS.map((m) => (
            <label className="toggle" key={m}>
              <input type="checkbox" id={`model-${m.replace(/\s/g, '-')}`} checked={form.models[m]} onChange={(e) => set({ models: { ...form.models, [m]: e.target.checked } })} />
              <span className="sw" aria-hidden="true" />
              <span>{m}</span>
            </label>
          ))}
          {enabled === 0 && <small className="err">Keep at least one model on.</small>}
        </section>
        <section className="card" id="sec-alerts">
          <h2 className="list-title">Notifications</h2>
          {NOTIFY.map(([k, label, hint]) => (
            <label className="toggle" key={k}>
              <input type="checkbox" id={`notify-${k}`} checked={form.notify[k]} onChange={(e) => set({ notify: { ...form.notify, [k]: e.target.checked } })} />
              <span className="sw" aria-hidden="true" />
              <span>
                {label}
                <small>{hint}</small>
              </span>
            </label>
          ))}
        </section>
        <div className="save-bar">
          <button
            type="button"
            className="btn"
            disabled={!dirty}
            onClick={() => {
              setForm(init());
              setDirty(false);
            }}
          >
            Discard
          </button>
          <button type="submit" className="btn primary" disabled={!dirty || !valid}>
            Save changes
          </button>
        </div>
      </form>
      </Below>
    </>
  );
}
