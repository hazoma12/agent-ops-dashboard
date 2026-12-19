import { useMemo, useState } from 'react';
import { ScrollText } from 'lucide-react';
import { StageHero, type AxisLabel, type StageLabel } from '../../three/Stage3D';
import { SideHead, Strip, Tiles } from '../../pages/ui';
import { age, cpu, inNs, issues, mem, nodeStatus, nodeTone, pct, podTone, restarts } from '../fmt';
import { clusterCity } from '../scenes';
import type { Snapshot } from '../types';
import { Meter, UseChart } from '../ui';

type F = 'all' | 'ok' | 'pending' | 'bad';

export function OverviewPage({ s, ns, onPod, onNode, onTab }: { s: Snapshot; ns: string; onPod: (uid: string) => void; onNode: (n: string) => void; onTab: (t: 'Events' | 'Nodes') => void }) {
  const [f, setF] = useState<F>('all');
  const pods = inNs(s.pods, ns);
  const count = (t: F) => pods.filter((p) => podTone(p) === t).length;
  const { data, nameAnchors } = useMemo(() => clusterCity(s, { ns, status: f, selectedNode: null }), [s, ns, f]);
  const list = issues(s, ns);
  const warnings = inNs(s.events, ns).filter((e) => e.type === 'Warning');
  const readyNodes = s.nodes.filter((n) => n.ready).length;
  const totalRestarts = pods.reduce((a, p) => a + restarts(p), 0);

  const phone = window.innerWidth < 600;
  const labels: StageLabel[] = [
    ...s.nodes
      .filter((n) => nodeTone(n) !== 'ok' && !phone)
      .map((n) => ({
        id: `node:${n.name}`,
        title: n.name,
        sub: `${nodeStatus(n)} · mem ${pct((n.mem / n.memCap) * 100)}`,
        tone: 'warn' as StageLabel['tone'],
        dx: phone ? -120 : -190,
        dy: phone ? 24 : 6,
        onClick: () => onNode(n.name),
      })),
    ...pods
      .filter((p) => podTone(p) === 'bad' || p.phase === 'Pending')
      .map((p, i) => ({
        id: `pod:${p.uid}`,
        title: p.owner?.name ?? p.name,
        sub: p.status,
        tone: (podTone(p) === 'bad' ? 'bad' : 'warn') as StageLabel['tone'],
        dx: phone ? 14 : i % 2 ? 26 : -176,
        dy: phone ? -40 - i * 46 : -52 - i * 14,
        onClick: () => onPod(p.uid),
      })),
  ];
  const axes: AxisLabel[] = nameAnchors.map((id) => ({ id, text: id === 'name:__unscheduled' ? 'unscheduled' : id.slice(5), align: 'left', tone: id === 'name:__unscheduled' ? 'lime' : 'muted', minor: true }));

  return (
    <>
      <StageHero
        label="Cluster in 3D"
        chip={`${s.cluster.name} · ${s.nodes.length} nodes`}
        data={data}
        labels={labels}
        axes={axes}
        onSelect={(id) => {
          if (id.startsWith('pod:')) onPod(id.slice(4));
          else if (id.startsWith('node:') && id !== 'node:__unscheduled') onNode(id.slice(5));
        }}
        tip={(id) => {
          if (id.startsWith('pod:')) {
            const p = s.pods.find((x) => x.uid === id.slice(4));
            if (!p) return null;
            const t = podTone(p);
            return { title: p.name, sub: `${p.namespace} · ${p.status}${p.phase === 'Running' ? ` · ${cpu(p.cpu)} CPU · ${mem(p.mem)}` : ''}`, dot: t === 'ok' ? 'running' : t === 'bad' ? 'failed' : t === 'pending' ? 'approval' : 'idle' };
          }
          const n = s.nodes.find((x) => `node:${x.name}` === id);
          return n ? { title: n.name, sub: `${s.pods.filter((p) => p.node === n.name).length} pods · ${nodeStatus(n)}`, dot: nodeTone(n) === 'ok' ? 'running' : 'approval' } : null;
        }}
        legend={['One block per node, one tower per pod', 'Height = memory in use', 'Roof = pod status, rings = needs a look']}
      >
        <SideHead title={s.cluster.name} sub={`${s.cluster.distro} ${s.cluster.version} · ${s.cluster.region}${ns !== 'all' ? ` · namespace ${ns}` : ''}`} />
        <Strip
          label="Pod status"
          value={f}
          onChange={setF}
          items={[
            ['all', 'Pods', pods.length],
            ['ok', 'Running', count('ok')],
            ['pending', 'Waiting', count('pending')],
            ['bad', 'Failing', count('bad')],
          ]}
        />
        <Tiles
          items={[
            { label: 'Nodes ready', value: `${readyNodes}/${s.nodes.length}`, tone: s.nodes.some((n) => nodeTone(n) !== 'ok') ? 'warn' : 'ok', onClick: () => onTab('Nodes'), title: 'Open nodes' },
            { label: 'Failing pods', value: String(count('bad')), tone: 'bad', pressed: f === 'bad', onClick: () => setF(f === 'bad' ? 'all' : 'bad'), title: 'Light only failing pods' },
            { label: 'Warnings, 1h', value: String(warnings.length), tone: 'warn', onClick: () => onTab('Events'), title: 'Open events' },
            { label: 'Restarts', value: String(totalRestarts), tone: 'info' },
          ]}
        />
        <div className="side-fill">
          <section className="card attn">
            <div className="card-head">
              <h2>Needs a look</h2>
              <span className="muted small">{list.length}</span>
            </div>
            <ul>
              {list.map((i) => (
                <li key={i.id} className={i.tone}>
                  <span className="attn-dot" />
                  <div>
                    <b>{i.title}</b>
                    <span>{i.detail}</span>
                  </div>
                  {i.pod ? (
                    <button type="button" className="btn" onClick={() => onPod(i.pod!)}>
                      <ScrollText size={13} /> Logs
                    </button>
                  ) : (
                    <button type="button" className="btn" onClick={() => onNode(i.node!)}>
                      Node
                    </button>
                  )}
                </li>
              ))}
              {!list.length && <li className="muted">Nothing needs a look right now.</li>}
            </ul>
          </section>
        </div>
      </StageHero>
      <div className="page-pair">
        <section className="card use-card big-use">
          <div className="card-head">
            <h2>Cluster use</h2>
            <span className="muted small">of allocatable, last hour</span>
          </div>
          <UseChart points={s.history} />
        </section>
        <section className="card list-card">
          <div className="toolbar">
            <h2 className="list-title">Latest events</h2>
            <button type="button" className="btn" onClick={() => onTab('Events')}>
              All events
            </button>
          </div>
          <ul className="ev-list">
            {inNs(s.events, ns)
              .sort((a, b) => b.last - a.last)
              .slice(0, 7)
              .map((e) => {
                const pod = e.kind === 'Pod' ? s.pods.find((p) => p.name === e.object && p.namespace === e.namespace) : undefined;
                return (
                  <li key={e.id} className={e.type === 'Warning' ? 'warn' : ''}>
                    <header>
                      <b>{e.reason}</b>
                      <span className="muted">{age(s.at - e.last)} ago</span>
                    </header>
                    <p>
                      {pod ? (
                        <button type="button" className="link" onClick={() => onPod(pod.uid)}>
                          {e.kind}/{e.object}
                        </button>
                      ) : (
                        <span className="mono-ish">
                          {e.kind}/{e.object}
                        </span>
                      )}{' '}
                      {e.message}
                    </p>
                  </li>
                );
              })}
          </ul>
        </section>
      </div>
        <section className="card list-card">
          <h2 className="list-title">Namespaces</h2>
          <table className="tbl">
            <thead>
              <tr>
                <th>Namespace</th>
                <th className="num">Pods</th>
                <th>CPU</th>
                <th>Memory</th>
                <th className="num">Restarts</th>
              </tr>
            </thead>
            <tbody>
              {s.namespaces
                .map((n) => ({ n, list: s.pods.filter((p) => p.namespace === n.name) }))
                .filter((x) => x.list.length && (ns === 'all' || ns === x.n.name))
                .sort((a, b) => b.list.reduce((t, p) => t + p.mem, 0) - a.list.reduce((t, p) => t + p.mem, 0))
                .map(({ n, list }) => {
                  const c = list.reduce((t, p) => t + p.cpu, 0);
                  const m = list.reduce((t, p) => t + p.mem, 0);
                  const bad = list.filter((p) => podTone(p) === 'bad' || p.phase === 'Pending').length;
                  return (
                    <tr key={n.name}>
                      <td data-l="Namespace">
                        <b>{n.name}</b>
                        {bad > 0 && <span className="sub red-text">{bad} need a look</span>}
                      </td>
                      <td data-l="Pods" className="num">{list.length}</td>
                      <td data-l="CPU" className="bar-cell">
                        <Meter value={c} max={s.nodes.reduce((t, x) => t + x.cpuCap, 0) * 0.15} label="" text={cpu(c)} />
                      </td>
                      <td data-l="Memory" className="bar-cell">
                        <Meter value={m} max={s.nodes.reduce((t, x) => t + x.memCap, 0) * 0.15} label="" text={mem(m)} />
                      </td>
                      <td data-l="Restarts" className="num">{list.reduce((t, p) => t + restarts(p), 0)}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </section>
    </>
  );
}
