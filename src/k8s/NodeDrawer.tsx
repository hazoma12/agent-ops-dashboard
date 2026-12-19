import { useEffect } from 'react';
import { cpuLong, mem, nodeStatus, nodeTone, pct, podTone } from './fmt';
import type { Snapshot } from './types';
import { Shell } from './PodDrawer';
import { Facts, Later, Meter, Pill } from './ui';

export function NodeDrawer({ snap, name, onClose, onPod }: { snap: Snapshot; name: string; onClose: () => void; onPod: (uid: string) => void }) {
  const n = snap.nodes.find((x) => x.name === name);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);
  if (!n) return null;
  const pods = snap.pods.filter((p) => p.node === n.name).sort((a, b) => b.mem - a.mem);
  const req = pods.reduce((a, p) => [a[0] + p.containers.reduce((t, c) => t + c.cpuReq, 0), a[1] + p.containers.reduce((t, c) => t + c.memReq, 0)], [0, 0]);
  const events = snap.events.filter((e) => e.kind === 'Node' && e.object === n.name).sort((a, b) => b.last - a.last);
  return (
    <Shell kind="Node" title={n.name} onClose={onClose} pill={<Pill tone={nodeTone(n) === 'ok' ? 'ok' : 'warn'} text={nodeStatus(n)} />}>
      <div className="drawer-pad">
        <Meter label="CPU used" value={n.cpu} max={n.cpuCap} text={`${cpuLong(n.cpu)} of ${cpuLong(n.cpuCap)}`} />
        <Meter label="CPU requested" value={req[0]} max={n.cpuCap} text={pct((req[0] / n.cpuCap) * 100)} />
        <Meter label="Memory used" value={n.mem} max={n.memCap} text={`${mem(n.mem)} of ${mem(n.memCap)}`} />
        <Meter label="Memory requested" value={req[1]} max={n.memCap} text={pct((req[1] / n.memCap) * 100)} />
        <Facts
          items={[
            ['Roles', n.roles.join(', ')],
            ['Zone', n.zone],
            ['Size', n.instance],
            ['Internal IP', n.internalIP],
            ['Kubelet', n.kubelet],
            ['Runtime', n.runtime],
            ['Pods', `${pods.length} of ${n.podCap}`],
            ['Taints', n.taints.join(', ') || 'none'],
          ]}
        />
        {events.length > 0 && (
          <ul className="ev-list">
            {events.map((e) => (
              <li key={e.id} className={e.type === 'Warning' ? 'warn' : ''}>
                <header>
                  <b>{e.reason}</b>
                  <span className="muted">{e.count > 1 ? `${e.count}×` : ''}</span>
                </header>
                <p>{e.message}</p>
              </li>
            ))}
          </ul>
        )}
        <h3 className="mini-h">Pods on this node, biggest first</h3>
        <ul className="mini-pods">
          {pods.map((p) => (
            <li key={p.uid}>
              <button type="button" onClick={() => onPod(p.uid)}>
                <span className={`dot ${podTone(p) === 'ok' ? 'running' : podTone(p) === 'bad' ? 'failed' : 'idle'}`} />
                <span className="hit-name">{p.name}</span>
                <em>{p.phase === 'Running' ? mem(p.mem) : p.status}</em>
              </button>
            </li>
          ))}
        </ul>
        <Later actions={['Cordon', 'Drain', 'Shell']} />
      </div>
    </Shell>
  );
}
