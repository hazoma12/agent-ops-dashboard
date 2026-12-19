import { Shield } from 'lucide-react';
import type { State } from '../data/model';
import type { Action } from '../data/useLive';
import { ago } from '../data/details';
import { Kpis, PageHead, Status, usd } from './ui';

export function ApprovalsPage({ s, dispatch }: { s: State; dispatch: (a: Action) => void }) {
  const pending = s.approvals.filter((a) => a.status === 'pending');
  const done = s.approvals.filter((a) => a.status !== 'pending');
  const name = (id: string) => s.agents.find((a) => a.id === id)?.name ?? id;
  const limit = s.settings.autoApprove;
  return (
    <>
      <PageHead
        title="Approvals"
        sub={`Actions over the ${usd(limit, 0)} auto-approve limit, or that reach many people, wait here for a person.`}
      />
      <Kpis
        items={[
          ['Waiting on you', String(pending.length), pending.length ? 'Oldest ' + ago(Math.max(...pending.map((p) => p.ago))) : 'Nothing waiting'],
          ['Approved today', String(done.filter((d) => d.status === 'approved').length)],
          ['Declined today', String(done.filter((d) => d.status === 'declined').length)],
          ['Auto-approve limit', usd(limit, 0), 'Change it in Settings'],
        ]}
      />
      <section className="approvals" aria-label="Waiting for approval">
        {pending.length === 0 && <p className="card empty-row">Nothing is waiting for approval.</p>}
        {pending.map((p) => (
          <article key={p.id} className="card appr">
            <div className="appr-ico">
              <Shield size={18} />
            </div>
            <div className="appr-body">
              <h2>{p.action}</h2>
              <p className="muted">
                {name(p.agent)} · {p.reason} · asked {ago(p.ago)}
              </p>
              {p.amount > 0 && <b className="appr-amt">{usd(p.amount, 0)}</b>}
            </div>
            <div className="appr-act">
              <button type="button" className="btn primary" onClick={() => dispatch({ type: 'approval', id: p.agent, approve: true })}>
                Approve
              </button>
              <button type="button" className="btn" onClick={() => dispatch({ type: 'approval', id: p.agent, approve: false })}>
                Decline
              </button>
            </div>
          </article>
        ))}
      </section>
      <section className="card list-card">
        <h2 className="list-title">Decided today</h2>
        <table className="tbl">
          <thead>
            <tr>
              <th>Request</th>
              <th>Agent</th>
              <th className="num">Amount</th>
              <th>Outcome</th>
              <th>When</th>
            </tr>
          </thead>
          <tbody>
            {done.map((d) => (
              <tr key={d.id}>
                <td data-l="Request">
                  <b>{d.action}</b>
                  <span className="sub">{d.reason}</span>
                </td>
                <td data-l="Agent">{name(d.agent)}</td>
                <td data-l="Amount" className="num">
                  {d.amount ? usd(d.amount, 0) : '·'}
                </td>
                <td data-l="Outcome">
                  <Status s={d.status} />
                </td>
                <td data-l="When">{ago(d.ago)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
