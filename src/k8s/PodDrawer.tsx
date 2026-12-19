import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, Search, WrapText, X } from 'lucide-react';
import { age, cpu, mem, podTone, readyText, restarts } from './fmt';
import { useLogs } from './useCluster';
import type { KPod, Snapshot } from './types';
import { Facts, Later, Pill } from './ui';

type View = 'logs' | 'containers' | 'events' | 'yaml';

export function PodDrawer({ snap, uid, onClose, onNode }: { snap: Snapshot; uid: string; onClose: () => void; onNode: (n: string) => void }) {
  const pod = snap.pods.find((p) => p.uid === uid);
  const [view, setView] = useState<View>('logs');
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);
  if (!pod)
    return (
      <Shell onClose={onClose} title="Pod is gone">
        <p className="muted drawer-pad">This pod no longer exists. A finished job or a replaced pod drops out of the list.</p>
      </Shell>
    );
  const events = snap.events.filter((e) => e.namespace === pod.namespace && e.object === pod.name).sort((a, b) => b.last - a.last);
  const t = podTone(pod);
  return (
    <Shell onClose={onClose} title={pod.name} pill={<Pill tone={t} text={pod.status} />}>
      <div className="drawer-pad">
        <Facts
          items={[
            ['Namespace', pod.namespace],
            ['Node', pod.node ? <button type="button" className="link" onClick={() => onNode(pod.node!)}>{pod.node}</button> : <span className="warn-text">Not scheduled</span>],
            ['Owner', pod.owner ? `${pod.owner.kind}/${pod.owner.name}` : 'Static pod'],
            ['Ready', readyText(pod)],
            ['Restarts', String(restarts(pod))],
            ['Age', age(snap.at - pod.created)],
            ['Pod IP', pod.ip ?? '–'],
            ['QoS', pod.qos],
            ['CPU', pod.phase === 'Running' ? cpu(pod.cpu) : '–'],
            ['Memory', pod.phase === 'Running' ? mem(pod.mem) : '–'],
          ]}
        />
        <Later actions={['Shell', 'Port forward', 'Restart', 'Delete']} />
      </div>
      <div className="seg" role="tablist" aria-label="Pod details">
        {(['logs', 'containers', 'events', 'yaml'] as View[]).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
            {v === 'yaml' ? 'YAML' : v[0].toUpperCase() + v.slice(1)}
            {v === 'events' && events.length > 0 && <em>{events.length}</em>}
          </button>
        ))}
      </div>
      {view === 'logs' && <Logs snap={snap} pod={pod} key={pod.uid} />}
      {view === 'containers' && (
        <ul className="ctr-list drawer-pad">
          {pod.containers.map((c) => (
            <li key={c.name} className="card">
              <header>
                <b>{c.name}</b>
                <Pill tone={c.ready ? 'ok' : c.state === 'terminated' ? 'done' : c.reason?.includes('BackOff') ? 'bad' : 'pending'} text={c.reason ?? (c.state === 'running' ? 'Running' : c.state)} />
              </header>
              <p className="mono img">{c.image}</p>
              <Facts
                items={[
                  ['Restarts', String(c.restarts)],
                  ['CPU request', c.cpuReq ? cpu(c.cpuReq) : 'none'],
                  ['Memory request', c.memReq ? mem(c.memReq) : 'none'],
                  ['Memory limit', c.memLim ? mem(c.memLim) : 'none'],
                ]}
              />
            </li>
          ))}
        </ul>
      )}
      {view === 'events' && (
        <ul className="ev-list drawer-pad">
          {events.map((e) => (
            <li key={e.id} className={e.type === 'Warning' ? 'warn' : ''}>
              <header>
                <b>{e.reason}</b>
                <span className="muted">
                  {e.count > 1 ? `${e.count}× · ` : ''}
                  {age(snap.at - e.last)} ago
                </span>
              </header>
              <p>{e.message}</p>
            </li>
          ))}
          {!events.length && <li className="muted">No events for this pod in the last hour.</li>}
        </ul>
      )}
      {view === 'yaml' && <pre className="yaml drawer-pad">{toYaml(pod)}</pre>}
    </Shell>
  );
}

export function Shell({ kind = 'Pod', title, pill, onClose, children }: { kind?: string; title: string; pill?: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), [title]);
  return (
    <>
      <div className="drawer-scrim" onClick={onClose} />
      <div className="drawer" role="dialog" aria-label={title} tabIndex={-1} ref={ref}>
        <header className="drawer-head">
          <div>
            <p className="drawer-kind">{kind}</p>
            <h2>{title}</h2>
          </div>
          {pill}
          <button type="button" className="round" aria-label="Close" onClick={onClose}>
            <X size={16} />
          </button>
        </header>
        <div className="drawer-body">{children}</div>
      </div>
    </>
  );
}

function Logs({ snap, pod }: { snap: Snapshot; pod: KPod }) {
  const [container, setContainer] = useState(pod.containers[0].name);
  const [previous, setPrevious] = useState(false);
  const [follow, setFollow] = useState(true);
  const [wrap, setWrap] = useState(() => window.innerWidth < 600);
  const [q, setQ] = useState('');
  const lines = useLogs(snap.cluster.id, { namespace: pod.namespace, pod: pod.name, container }, previous);
  const box = useRef<HTMLDivElement>(null);
  const shown = useMemo(() => (q ? lines.filter((l) => l.text.toLowerCase().includes(q.toLowerCase())) : lines), [lines, q]);
  useEffect(() => {
    if (follow && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [shown, follow]);
  const canPrev = pod.containers.find((c) => c.name === container)!.restarts > 0;
  return (
    <div className="logs">
      <div className="logs-bar">
        {pod.containers.length > 1 && (
          <select value={container} onChange={(e) => setContainer(e.target.value)} aria-label="Container">
            {pod.containers.map((c) => (
              <option key={c.name}>{c.name}</option>
            ))}
          </select>
        )}
        <label className="find">
          <Search size={13} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter lines" aria-label="Filter log lines" />
        </label>
        <button type="button" className={`chip-f${previous ? ' on' : ''}`} aria-pressed={previous} disabled={!canPrev} title={canPrev ? 'Logs of the container before its last restart' : 'No earlier container to read'} onClick={() => setPrevious(!previous)}>
          Previous
        </button>
        <button type="button" className={`chip-f icon${wrap ? ' on' : ''}`} aria-pressed={wrap} aria-label="Wrap lines" onClick={() => setWrap(!wrap)}>
          <WrapText size={14} />
        </button>
        <button type="button" className={`chip-f icon${follow ? ' on' : ''}`} aria-pressed={follow} aria-label="Follow new lines" onClick={() => setFollow(!follow)}>
          <ArrowDownToLine size={14} />
        </button>
      </div>
      <div
        className={`log-box${wrap ? ' wrap' : ''}`}
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
          if (!atEnd && follow) setFollow(false);
        }}
        aria-live="off"
      >
        {shown.map((l, i) => (
          <div key={i} className={`ll ${l.level}`}>
            <span className="lt">{new Date(l.t).toLocaleTimeString('en-GB', { hour12: false })}</span>
            <span className="lx">{l.text}</span>
          </div>
        ))}
        {!shown.length && <p className="muted">{q ? 'No lines match.' : 'Waiting for log lines…'}</p>}
      </div>
      <p className="logs-foot">
        {shown.length} lines{previous ? ' from the previous container' : ', following'} · {pod.containers.find((c) => c.name === container)?.image}
      </p>
    </div>
  );
}

function toYaml(p: KPod) {
  const ind = (n: number) => '  '.repeat(n);
  const out = [
    'apiVersion: v1',
    'kind: Pod',
    'metadata:',
    `${ind(1)}name: ${p.name}`,
    `${ind(1)}namespace: ${p.namespace}`,
    `${ind(1)}creationTimestamp: "${new Date(p.created).toISOString().slice(0, 19)}Z"`,
    `${ind(1)}labels:`,
    ...Object.entries(p.labels).map(([k, v]) => `${ind(2)}${k}: ${v}`),
    ...(p.owner ? [`${ind(1)}ownerReferences:`, `${ind(1)}- kind: ${p.owner.kind === 'Deployment' ? 'ReplicaSet' : p.owner.kind}`, `${ind(2)}name: ${p.owner.kind === 'Deployment' ? p.name.split('-').slice(0, -1).join('-') : p.owner.name}`, `${ind(2)}controller: true`] : []),
    'spec:',
    `${ind(1)}nodeName: ${p.node ?? '""'}`,
    `${ind(1)}containers:`,
    ...p.containers.flatMap((c) => [
      `${ind(1)}- name: ${c.name}`,
      `${ind(2)}image: ${c.image}`,
      `${ind(2)}resources:`,
      `${ind(3)}requests: { cpu: ${c.cpuReq}m, memory: ${c.memReq}Mi }`,
      ...(c.memLim ? [`${ind(3)}limits: { memory: ${c.memLim}Mi }`] : []),
    ]),
    'status:',
    `${ind(1)}phase: ${p.phase}`,
    `${ind(1)}podIP: ${p.ip ?? '""'}`,
    `${ind(1)}qosClass: ${p.qos}`,
    `${ind(1)}containerStatuses:`,
    ...p.containers.flatMap((c) => [`${ind(1)}- name: ${c.name}`, `${ind(2)}ready: ${c.ready}`, `${ind(2)}restartCount: ${c.restarts}`, `${ind(2)}state: { ${c.state}: ${c.reason ? `{ reason: ${c.reason} }` : '{}'} }`]),
  ];
  return out.join('\n');
}
