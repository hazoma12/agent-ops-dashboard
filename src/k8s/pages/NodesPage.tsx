import { useMemo } from 'react';
import { StageHero, type StageLabel } from '../../three/Stage3D';
import type { Item, StageData, Tone } from '../../three/stage';
import { SideHead, Tiles } from '../../pages/ui';
import { age, cpu, cpuLong, mem, nodeStatus, nodeTone, pct, podTone } from '../fmt';
import type { KNode, Snapshot } from '../types';
import { Facts, Later, Meter, Pill } from '../ui';

const H = 6.4;

export function NodesPage({ s, sel, onSel, onPod }: { s: Snapshot; sel: string | null; onSel: (n: string) => void; onPod: (uid: string) => void }) {
  const node = s.nodes.find((n) => n.name === sel) ?? s.nodes.find((n) => nodeTone(n) !== 'ok') ?? s.nodes[0];
  const data = useMemo<StageData>(() => {
    const cols = Math.min(4, s.nodes.length);
    const rows = Math.ceil(s.nodes.length / cols);
    const pitch = 4.2;
    const items: Item[] = [];
    s.nodes.forEach((n, i) => {
      const x = ((i % cols) - (cols - 1) / 2) * pitch;
      const z = (Math.floor(i / cols) - (rows - 1) / 2) * pitch;
      const t = nodeTone(n);
      const memF = n.mem / n.memCap;
      const cpuF = n.cpu / n.cpuCap;
      const memTone: Tone = t === 'bad' ? 'red' : memF > 0.85 ? 'amber' : 'violet';
      const dim = n.name !== node.name;
      // A glass shell for the node's capacity, a tower for memory and one for CPU in use.
      items.push({ id: `cap:${n.name}`, x, z, w: 3, d: 3, h: H, tone: n.roles.includes('control-plane') ? 'blue' : 'gray', kind: 'glass', dim });
      items.push({ id: `mem:${n.name}`, x: x - 0.62, z, w: 1.05, d: 2.1, h: Math.max(0.15, memF * H), tone: memTone, dim, beacon: t !== 'ok' });
      items.push({ id: `cpu:${n.name}`, x: x + 0.62, z, w: 1.05, d: 2.1, h: Math.max(0.15, cpuF * H), tone: 'teal', dim });
    });
    const anchors = s.nodes.map((n, i) => ({ id: `name:${n.name}`, x: ((i % cols) - (cols - 1) / 2) * pitch - 1.45, y: 0.05, z: (Math.floor(i / cols) - (rows - 1) / 2) * pitch + 1.9 }));
    return { size: [cols * pitch + 0.4, rows * pitch + 0.4], items, anchors, planes: [{ id: 'p90', y: H * 0.9, tone: 'red' }] };
  }, [s.nodes, node.name]);
  const labels: StageLabel[] = s.nodes.filter((n) => n.name === node.name || nodeTone(n) !== 'ok').map((n, i) => ({
    id: `cap:${n.name}`,
    title: n.name,
    sub: nodeTone(n) === 'ok' ? `mem ${pct((n.mem / n.memCap) * 100)} · CPU ${pct((n.cpu / n.cpuCap) * 100)}` : nodeStatus(n),
    tone: nodeTone(n) === 'ok' ? (n.name === node.name ? 'info' : 'idle') : 'warn',
    selected: n.name === node.name,
    dx: i % 2 ? -170 : 24,
    dy: -30 - i * 26,
    onClick: () => onSel(n.name),
  }));
  const pick = (id: string) => onSel(id.split(':')[1]);
  const cp = s.nodes.filter((n) => n.roles.includes('control-plane')).length;
  return (
    <>
      <StageHero
        label="Nodes in 3D"
        chip="Nodes"
        data={data}
        labels={labels}
        axes={s.nodes.map((n) => ({ id: `name:${n.name}`, text: n.name, align: 'left' as const, minor: true, tone: nodeTone(n) === 'ok' ? ('muted' as const) : ('lime' as const) }))}
        onSelect={pick}
        tip={(id) => {
          const n = s.nodes.find((x) => x.name === id.split(':')[1]);
          if (!n) return null;
          const k = id.split(':')[0];
          return { title: n.name, sub: k === 'cpu' ? `CPU ${cpu(n.cpu)} of ${cpu(n.cpuCap)}` : k === 'mem' ? `Memory ${mem(n.mem)} of ${mem(n.memCap)}` : `${n.instance} · ${nodeStatus(n)}`, dot: nodeTone(n) === 'ok' ? 'running' : 'approval' };
        }}
        legend={['Glass = node capacity, red sheet = 90%', 'Violet = memory in use, teal = CPU', 'Tap a node for its card']}
      >
        <SideHead title="Nodes" sub={`${s.nodes.length} nodes, ${cp} control plane. ${s.nodes.filter((n) => nodeTone(n) !== 'ok').length ? 'One needs a look.' : 'All healthy.'}`} />
        <Tiles
          items={[
            { label: 'Ready', value: `${s.nodes.filter((n) => n.ready).length}/${s.nodes.length}`, tone: 'ok' },
            { label: 'Under pressure', value: String(s.nodes.filter((n) => n.pressure.length).length), tone: 'warn' },
            { label: 'CPU, cores', value: `${(s.nodes.reduce((a, n) => a + n.cpuCap, 0) / 1000).toFixed(0)}`, tone: 'info' },
            { label: 'Memory', value: mem(s.nodes.reduce((a, n) => a + n.memCap, 0)), tone: 'info' },
          ]}
        />
        <NodeCard s={s} n={node} onPod={onPod} />
      </StageHero>
      <h2 className="section-title">
        All nodes <em>{s.nodes.length}</em>
      </h2>
      <div className="agent-grid">
        {s.nodes.map((n) => {
          const pods = s.pods.filter((p) => p.node === n.name);
          const t = nodeTone(n);
          return (
            <article key={n.name} className={`card agent-tile node-tile ${t === 'ok' ? '' : t === 'bad' ? 'failed' : 'approval'}${n.name === node.name ? ' is-sel' : ''}`} onClick={() => onSel(n.name)}>
              <header>
                <h2>{n.name}</h2>
                <Pill tone={t === 'ok' ? 'ok' : t === 'bad' ? 'bad' : 'warn'} text={nodeStatus(n)} />
              </header>
              <p className="muted">
                {n.roles.join(', ')} · {n.zone} · {n.instance}
              </p>
              <Meter label="CPU" value={n.cpu} max={n.cpuCap} text={`${cpu(n.cpu)} / ${cpu(n.cpuCap)}`} />
              <Meter label="Memory" value={n.mem} max={n.memCap} text={`${mem(n.mem)} / ${mem(n.memCap)}`} />
              <dl>
                <div>
                  <dt>Pods</dt>
                  <dd>
                    {pods.length}/{n.podCap}
                  </dd>
                </div>
                <div>
                  <dt>Kubelet</dt>
                  <dd>{n.kubelet}</dd>
                </div>
                <div>
                  <dt>Age</dt>
                  <dd>{age(s.at - n.created)}</dd>
                </div>
                <div>
                  <dt>Failing</dt>
                  <dd>{pods.filter((p) => podTone(p) === 'bad').length}</dd>
                </div>
              </dl>
            </article>
          );
        })}
      </div>
    </>
  );
}

function NodeCard({ s, n, onPod }: { s: Snapshot; n: KNode; onPod: (uid: string) => void }) {
  const pods = s.pods.filter((p) => p.node === n.name).sort((a, b) => b.mem - a.mem);
  const req = pods.reduce((a, p) => [a[0] + p.containers.reduce((t, c) => t + c.cpuReq, 0), a[1] + p.containers.reduce((t, c) => t + c.memReq, 0)], [0, 0]);
  return (
    <div className="side-fill">
      <section className="card node-card">
        <div className="card-head">
          <h2>{n.name}</h2>
          <Pill tone={nodeTone(n) === 'ok' ? 'ok' : 'warn'} text={nodeStatus(n)} />
        </div>
        <Meter label="CPU used" value={n.cpu} max={n.cpuCap} text={`${cpuLong(n.cpu)} of ${cpuLong(n.cpuCap)}`} />
        <Meter label="CPU requested" value={req[0]} max={n.cpuCap} text={`${pct((req[0] / n.cpuCap) * 100)}`} />
        <Meter label="Memory used" value={n.mem} max={n.memCap} text={`${mem(n.mem)} of ${mem(n.memCap)}`} />
        <Meter label="Memory requested" value={req[1]} max={n.memCap} text={`${pct((req[1] / n.memCap) * 100)}`} />
        <Facts
          items={[
            ['Internal IP', n.internalIP],
            ['Zone', n.zone],
            ['OS', n.os],
            ['Runtime', n.runtime],
            ['Taints', n.taints.length ? n.taints.join(', ') : 'none'],
            ['Conditions', ['Ready', ...n.pressure].join(', ')],
          ]}
        />
        <h3 className="mini-h">Pods on this node, biggest first</h3>
        <ul className="mini-pods">
          {pods.slice(0, 8).map((p) => (
            <li key={p.uid}>
              <button type="button" onClick={() => onPod(p.uid)}>
                <span className={`dot ${podTone(p) === 'ok' ? 'running' : podTone(p) === 'bad' ? 'failed' : 'idle'}`} />
                <span className="hit-name">{p.name}</span>
                <em>{p.phase === 'Running' ? mem(p.mem) : p.status}</em>
              </button>
            </li>
          ))}
          {pods.length > 8 && <li className="muted small">and {pods.length - 8} more</li>}
        </ul>
        <Later actions={['Cordon', 'Drain', 'Shell']} />
      </section>
    </div>
  );
}
