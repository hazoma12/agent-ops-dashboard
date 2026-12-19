import { useEffect, useState, type FormEvent } from 'react';
import type { State } from '../data/model';
import type { Action } from '../data/useLive';
import { MODELS } from '../data/details';
import { PageHead } from './ui';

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
  return (
    <>
      <PageHead title="Settings" sub="Limits, models and alerts for this workspace. Changes apply to the whole console." />
      <form className="settings" onSubmit={save}>
        <section className="card">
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
        <section className="card">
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
        <section className="card">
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
        <section className="card">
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
    </>
  );
}
