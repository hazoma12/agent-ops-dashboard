import { useMemo, useState } from 'react';
import type { ApprovalItem, State } from '../data/model';
import type { Action } from '../data/useLive';
import { ago } from '../data/details';
import { Backdrop, type AxisLabel, type StageLabel } from '../three/Stage3D';
import type { StageData, Tone } from '../three/stage';
import { Status, Strip, Tiles, usd } from './ui';
import { Below, BottomRow, Bars, ChartCard, Frame, ListCard, MiniCard, Ov, PillBtn, PillTag, Side, StatCard } from './kit';

type F = 'all' | ApprovalItem['status'];
const TONE: Record<ApprovalItem['status'], Tone> = { pending: 'lime', approved: 'violet', declined: 'red' };
const GAP = 3.8;

export function ApprovalsPage({ s, dispatch }: { s: State; dispatch: (a: Action) => void }) {
  const [f, setF] = useState<F>('all');
  const pending = s.approvals.filter((a) => a.status === 'pending');
  const name = (id: string) => s.agents.find((a) => a.id === id)?.name ?? id;
  const limit = s.settings.autoApprove;
  const n = (st: ApprovalItem['status']) => s.approvals.filter((a) => a.status === st).length;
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

  const declined = s.approvals.filter((a) => a.status === 'declined');
  const approvedValue = s.approvals.filter((a) => a.status === 'approved').reduce((n, a) => n + a.amount, 0);
  const byAgent = [...new Set(s.approvals.map((a) => a.agent))];
  const setLimit = (v: number) => dispatch({ type: 'settings', patch: { autoApprove: Math.max(0, v) } });
  const rows = (pending.length ? pending : s.approvals.filter((a) => f === 'all' || a.status === f)).slice(0, 3);
  return (
    <>
      <Frame>
        <Backdrop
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
        />
        <Side label="Approvals summary">
          <Ov title="Approvals">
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
                { label: 'Approved today', value: String(n('approved')), tone: 'ok', pressed: f === 'approved', onClick: () => setF(f === 'approved' ? 'all' : 'approved'), title: 'Show approved requests' },
              ]}
            />
          </Ov>
          <ChartCard title="Requests by amount" big={usd(limit, 0)} unit="auto-approve limit">
            <Bars
              height={112}
              limit={limit}
              limitLabel="limit"
              bars={list.map((a) => ({
                v: a.amount || limit * 0.06,
                tone: a.status === 'pending' ? 'lime' : a.status === 'declined' ? 'red' : 'violet',
                on: f === a.status,
                label: a.id,
                title: `${a.id}: ${a.action}`,
              }))}
              axis={list.length > 1 ? [list[0].id, list[list.length - 1].id] : undefined}
            />
          </ChartCard>
          <div className="pair">
            <MiniCard
              title="Declined today"
              value={String(declined.length)}
              tone={declined.length ? 'bad' : undefined}
              sub={declined[0] ? declined[0].action : 'Nothing declined'}
              foot={declined[0] ? <PillTag>{name(declined[0].agent).replace(' Agent', '')} · {ago(declined[0].ago)}</PillTag> : undefined}
            />
            <MiniCard
              title="Auto-approve"
              value={usd(limit, 0)}
              sub="Anything above waits here"
              foot={
                <>
                  <PillBtn label="Lower the limit by $500" onClick={() => setLimit(limit - 500)}>
                    − $500
                  </PillBtn>
                  <PillBtn label="Raise the limit by $500" onClick={() => setLimit(limit + 500)}>
                    + $500
                  </PillBtn>
                </>
              }
            />
          </div>
          <ListCard
            title={pending.length ? 'Waiting on you' : 'Latest requests'}
            empty="No requests yet."
            rows={rows.map((a) => ({
              id: a.id,
              title: a.action,
              time: ago(a.ago),
              state: a.status === 'pending' ? 'approval' : a.status === 'declined' ? 'failed' : 'done',
              pill:
                a.status === 'pending' ? (
                  <span className="task-ask">
                    <PillBtn yes onClick={() => decide(a, true)}>
                      Approve
                    </PillBtn>
                    <PillBtn onClick={() => decide(a, false)}>Decline</PillBtn>
                  </span>
                ) : (
                  <PillTag>{a.status === 'approved' ? 'Approved' : 'Declined'}</PillTag>
                ),
            }))}
          />
        </Side>
        <BottomRow>
          <StatCard
            title="Approved value"
            big={usd(approvedValue, 0)}
            unit="today"
            cells={[
              { label: 'Waiting', value: String(n('pending')), tone: n('pending') ? 'good' : undefined, onClick: () => setF('pending') },
              { label: 'Approved', value: String(n('approved')), onClick: () => setF('approved') },
              { label: 'Declined', value: String(n('declined')), tone: n('declined') ? 'hot' : undefined, onClick: () => setF('declined') },
              { label: 'All', value: String(s.approvals.length), tone: f === 'all' ? 'on' : undefined, onClick: () => setF('all') },
            ]}
            bars={list.map((a) => a.amount || 200)}
          />
          <StatCard
            title="By agent"
            big={String(byAgent.length)}
            unit="agents asked today"
            cells={byAgent.slice(0, 4).map((id) => ({ label: name(id).replace(' Agent', ''), value: String(s.approvals.filter((a) => a.agent === id).length) }))}
          />
        </BottomRow>
      </Frame>
      <Below title="All requests today">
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
      </Below>
    </>
  );
}
