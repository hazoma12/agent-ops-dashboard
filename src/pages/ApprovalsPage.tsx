import { useMemo, useState } from 'react';
import { Shield } from 'lucide-react';
import type { ApprovalItem, State } from '../data/model';
import type { Action } from '../data/useLive';
import { ago } from '../data/details';
import { StageHero, type AxisLabel, type StageLabel } from '../three/Stage3D';
import type { StageData, Tone } from '../three/stage';
import { SideHead, Status, Strip, Tiles, usd } from './ui';

type F = 'all' | ApprovalItem['status'];
const TONE: Record<ApprovalItem['status'], Tone> = { pending: 'lime', approved: 'violet', declined: 'red' };
const GAP = 3.8;

export function ApprovalsPage({ s, dispatch }: { s: State; dispatch: (a: Action) => void }) {
  const [f, setF] = useState<F>('all');
  const pending = s.approvals.filter((a) => a.status === 'pending');
  const name = (id: string) => s.agents.find((a) => a.id === id)?.name ?? id;
  const limit = s.settings.autoApprove;
  const n = (st: ApprovalItem['status']) => s.approvals.filter((a) => a.status === st).length;
  const first = pending[0];
  const decide = (p: ApprovalItem, approve: boolean) => dispatch({ type: 'approval', id: p.agent, approve });

  // 3D: one tower per request, as tall as its amount, under a glass sheet
  // at the auto-approve limit. Anything poking through it waits for a person.
  const list = [...s.approvals].reverse();
  const top = Math.max(limit, ...s.approvals.map((a) => a.amount)) * 1.12;
  const hOf = (amt: number) => 0.6 + (amt / top) * 8.2;
  const data = useMemo<StageData>(
    () => ({
      size: [Math.max(4, list.length) * GAP, 6.4],
      items: list.map((a, i) => ({
        id: a.id,
        x: (i - (list.length - 1) / 2) * GAP,
        z: 0,
        w: 2.3,
        d: 2.3,
        h: hOf(a.amount),
        tone: TONE[a.status],
        dim: f !== 'all' && a.status !== f,
        beacon: a.status === 'pending',
      })),
      planes: [{ id: 'limit', y: hOf(limit), tone: 'lime' }],
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.approvals, limit, f],
  );
  const labels: StageLabel[] = list
    .filter((a) => f === 'all' || a.status === f)
    .map((a, i) => ({
      id: a.id,
      title: a.amount ? usd(a.amount, 0) : 'Bulk email',
      sub: `${a.id} · ${a.status === 'pending' ? 'waiting on you' : a.status}`,
      tone: a.status === 'pending' ? 'warn' : a.status === 'declined' ? 'bad' : 'good',
      dx: [-176, -150, 34, 40][i % 4],
      dy: [-24, -84, -84, -26][i % 4],
    }));
  const axes: AxisLabel[] = [{ id: 'limit', text: `Auto-approve limit ${usd(limit, 0)}`, align: 'right', tone: 'lime' }];
  const shown = s.approvals.filter((a) => f === 'all' || a.status === f);

  return (
    <>
      <StageHero
        label="Approval requests in 3D"
        chip="Approval gate"
        data={data}
        labels={labels}
        axes={axes}
        tip={(id) => {
          const a = s.approvals.find((x) => x.id === id);
          return a ? { title: a.action, sub: `${name(a.agent)} · ${ago(a.ago)}`, dot: a.status === 'pending' ? 'approval' : a.status === 'declined' ? 'failed' : 'running' } : null;
        }}
        legend={['One tower per request', 'Height = amount', 'Glass sheet = auto-approve limit']}
      >
        <SideHead title="Approvals" sub={`Actions over the ${usd(limit, 0)} auto-approve limit, or that reach many people, wait here for a person.`} />
        <Strip
          label="Request status"
          value={f}
          onChange={setF}
          items={[
            ['all', 'All', s.approvals.length],
            ['pending', 'Waiting', n('pending')],
            ['approved', 'Approved', n('approved')],
            ['declined', 'Declined', n('declined')],
          ]}
        />
        <Tiles
          items={[
            { label: 'Waiting on you', value: String(n('pending')), tone: 'warn', pressed: f === 'pending', onClick: () => setF(f === 'pending' ? 'all' : 'pending'), title: 'Show only waiting requests' },
            { label: 'Approved today', value: String(n('approved')), tone: 'ok' },
            { label: 'Declined today', value: String(n('declined')), tone: 'bad' },
            { label: 'Auto-approve limit', value: usd(limit, 0), tone: 'info' },
          ]}
        />
        <article className="card side-fill ask-card">
          <header className="card-head">
            <h2>Waiting on you</h2>
            <span className="muted small">{pending.length ? `oldest ${ago(Math.max(...pending.map((p) => p.ago)))}` : 'all clear'}</span>
          </header>
          {first ? (
            <div className="ask">
              <div className="appr-ico">
                <Shield size={18} />
              </div>
              <div>
                <b className="ask-title">{first.action}</b>
                <p className="muted">
                  {name(first.agent)} · {first.reason} · asked {ago(first.ago)}
                </p>
              </div>
              {first.amount > 0 && <b className="ask-amt">{usd(first.amount, 0)}</b>}
              <div className="pop-actions">
                <button type="button" className="btn primary" onClick={() => decide(first, true)}>
                  Approve
                </button>
                <button type="button" className="btn" onClick={() => decide(first, false)}>
                  Decline
                </button>
              </div>
              {pending.length > 1 && <p className="muted small">{pending.length - 1} more below.</p>}
            </div>
          ) : (
            <p className="muted empty-ask">Nothing is waiting for approval.</p>
          )}
        </article>
      </StageHero>
      <section className="card list-card">
        <h2 className="list-title">
          {f === 'all' ? 'All requests today' : f === 'pending' ? 'Waiting on you' : f === 'approved' ? 'Approved' : 'Declined'} <em>{shown.length}</em>
        </h2>
        <table className="tbl">
          <thead>
            <tr>
              <th>Request</th>
              <th>Agent</th>
              <th className="num">Amount</th>
              <th>Status</th>
              <th>When</th>
              <th className="num">
                <span className="sr">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((d) => (
              <tr key={d.id}>
                <td data-l="Request">
                  <b>{d.action}</b>
                  <span className="sub">{d.reason}</span>
                </td>
                <td data-l="Agent">{name(d.agent)}</td>
                <td data-l="Amount" className="num">
                  {d.amount ? usd(d.amount, 0) : '·'}
                </td>
                <td data-l="Status">
                  <Status s={d.status} />
                </td>
                <td data-l="When">{ago(d.ago)}</td>
                <td className="num row-act">
                  {d.status === 'pending' && (
                    <>
                      <button type="button" className="btn primary sm" onClick={() => decide(d, true)}>
                        Approve
                      </button>
                      <button type="button" className="btn sm" onClick={() => decide(d, false)}>
                        Decline
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="empty-row">No requests here.</p>}
      </section>
    </>
  );
}
