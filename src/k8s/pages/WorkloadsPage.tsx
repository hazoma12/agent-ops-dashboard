import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { StageHero, type AxisLabel, type StageLabel } from '../../three/Stage3D';
import type { Item, StageData } from '../../three/stage';
import { SideHead, Strip, Tiles } from '../../pages/ui';
import { age, cpu, inNs, mem, podTone, podsOf, readyText, restarts, wlHealthy } from '../fmt';
import { POD_TONE } from '../scenes';
import type { KWorkload, Snapshot, WorkloadKind } from '../types';
import { Facts, Later, Pill } from '../ui';

type K = 'all' | WorkloadKind;
const KIND_SHORT: Record<WorkloadKind, string> = { Deployment: 'deploy', StatefulSet: 'sts', DaemonSet: 'ds', CronJob: 'cronjob', Job: 'job' };
const key = (w: KWorkload) => `${w.namespace}/${w.name}`;

export function WorkloadsPage({ s, ns, onPod }: { s: Snapshot; ns: string; onPod: (uid: string) => void }) {
  const [k, setK] = useState<K>('all');
  const all = inNs(s.workloads, ns);
  const list = all.filter((w) => k === 'all' || w.kind === k);
  const degraded = all.filter((w) => !wlHealthy(w));
  const [selKey, setSel] = useState<string | null>(null);
  const sel = all.find((w) => key(w) === selKey) ?? degraded[0] ?? all[0];
  const n = (kind: WorkloadKind) => all.filter((w) => w.kind === kind).length;

  const { data, axes } = useMemo(() => {
    const nsList = [...new Set(list.map((w) => w.namespace))];
    const per = Math.max(...nsList.map((x) => list.filter((w) => w.namespace === x).length));
    const pitch = 1.9;
    const rowPitch = 2.6;
    const unit = Math.min(1.25, 7 / Math.max(3, ...list.map((w) => w.desired)));
    const items: Item[] = [];
    const axes: AxisLabel[] = [];
    nsList.forEach((name, r) => {
      const row = list.filter((w) => w.namespace === name);
      const z = (r - (nsList.length - 1) / 2) * rowPitch;
      axes.push({ id: `ax:${name}`, text: name, align: 'right', minor: true });
      row.forEach((w, c) => {
        const x = (c - (per - 1) / 2) * pitch;
        const pods = podsOf(s, w);
        const bad = pods.some((p) => podTone(p) === 'bad');
        const dim = !!sel && key(w) !== key(sel);
        const desired = w.kind === 'CronJob' ? 1 : Math.max(1, w.desired);
        const ready = w.kind === 'CronJob' ? 1 : w.ready;
        const readyH = ready * unit;
        if (ready > 0) items.push({ id: `w:${key(w)}`, x, z, w: 1.2, d: 1.2, h: readyH, tone: w.kind === 'CronJob' ? 'gray' : w.kind === 'DaemonSet' ? 'blue' : w.kind === 'StatefulSet' ? 'teal' : 'violet', dim });
        if (desired > ready) items.push({ id: `m:${key(w)}`, x, z, y: readyH, w: 1.2, d: 1.2, h: (desired - ready) * unit, tone: bad ? 'red' : 'lime', kind: 'glass', dim, beacon: true });
      });
    });
    return {
      axes,
      data: { size: [per * pitch + 2.4, nsList.length * rowPitch + 0.6] as [number, number], items, anchors: nsList.map((name, r) => ({ id: `ax:${name}`, x: -((per - 1) / 2) * pitch - 1.3, y: 0.1, z: (r - (nsList.length - 1) / 2) * rowPitch })) } as StageData,
    };
  }, [list, s, sel]);

  const labels: StageLabel[] = list
    .filter((w) => !wlHealthy(w) || (sel && key(w) === key(sel)))
    .map((w, i) => ({
      id: (w.ready > 0 || w.kind === 'CronJob') && wlHealthy(w) ? `w:${key(w)}` : `m:${key(w)}`,
      title: w.name,
      sub: w.kind === 'CronJob' ? `${w.schedule}` : `${w.ready}/${w.desired} ready`,
      tone: wlHealthy(w) ? 'info' : podsOf(s, w).some((p) => podTone(p) === 'bad') ? 'bad' : 'warn',
      selected: !!sel && key(w) === key(sel),
      dx: i % 2 ? -190 : 26,
      dy: -34 - i * 30,
      onClick: () => setSel(key(w)),
    }));

  const [q, setQ] = useState('');
  const [shown, setShown] = useState(40);
  const pods = inNs(s.pods, ns)
    .filter((p) => !q || p.name.includes(q.toLowerCase()))
    .filter((p) => k === 'all' || (k === 'CronJob' ? p.owner?.kind === 'Job' : p.owner?.kind === k))
    .sort((a, b) => ({ bad: 0, pending: 1, ok: 2, done: 3 })[podTone(a)] - ({ bad: 0, pending: 1, ok: 2, done: 3 })[podTone(b)] || a.namespace.localeCompare(b.namespace) || a.name.localeCompare(b.name));

  return (
    <>
      <StageHero
        label="Workloads in 3D"
        chip="Workloads"
        data={data}
        labels={labels}
        axes={axes}
        onSelect={(id) => setSel(id.slice(2))}
        tip={(id) => {
          const w = all.find((x) => key(x) === id.slice(2));
          return w ? { title: w.name, sub: `${w.kind} · ${w.kind === 'CronJob' ? w.schedule : `${w.ready}/${w.desired} ready`}`, dot: wlHealthy(w) ? 'running' : 'failed' } : null;
        }}
        legend={['Rows = namespaces, one tower per workload', 'Height = replicas, solid = ready', 'Glass on top = replicas not ready']}
      >
        <SideHead title="Workloads" sub={`${all.length} workloads${ns === 'all' ? ` in ${new Set(all.map((w) => w.namespace)).size} namespaces` : ` in ${ns}`}. ${degraded.length ? `${degraded.length} not fully ready.` : 'All ready.'}`} />
        <Strip
          label="Kind"
          value={k}
          onChange={setK}
          items={[
            ['all', 'All', all.length],
            ['Deployment', 'Deploy', n('Deployment')],
            ['StatefulSet', 'Stateful', n('StatefulSet')],
            ['DaemonSet', 'Daemon', n('DaemonSet')],
            ['CronJob', 'Cron', n('CronJob')],
          ]}
        />
        <Tiles
          items={[
            { label: 'Ready', value: String(all.length - degraded.length), tone: 'ok' },
            { label: 'Not ready', value: String(degraded.length), tone: 'bad' },
            { label: 'Pods', value: String(inNs(s.pods, ns).length), tone: 'info' },
            { label: 'Images', value: String(new Set(all.flatMap((w) => w.images)).size), tone: 'info' },
          ]}
        />
        {sel && <WorkloadCard s={s} w={sel} onPod={onPod} />}
      </StageHero>
      <section className="card list-card">
        <h2 className="list-title">
          {k === 'all' ? 'Workloads' : `${k}s`} <em className="muted">{list.length}</em>
        </h2>
        <table className="tbl">
          <thead>
            <tr>
              <th>Name</th>
              <th>Namespace</th>
              <th>Kind</th>
              <th>Ready</th>
              <th>Image</th>
              <th className="num">Age</th>
            </tr>
          </thead>
          <tbody>
            {list.map((w) => (
              <tr key={key(w)} className={`clickable${sel && key(w) === key(sel) ? ' sel' : ''}`} onClick={() => setSel(key(w))} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSel(key(w))}>
                <td data-l="Name">
                  <b>{w.name}</b>
                </td>
                <td data-l="Namespace" className="muted">{w.namespace}</td>
                <td data-l="Kind">{w.kind}</td>
                <td data-l="Ready">{w.kind === 'CronJob' ? <span className="muted">{w.schedule}</span> : <Pill tone={wlHealthy(w) ? 'ok' : podsOf(s, w).some((p) => podTone(p) === 'bad') ? 'bad' : 'warn'} text={`${w.ready}/${w.desired}`} />}</td>
                <td data-l="Image" className="mono img-cell" title={w.images.join(', ')}>
                  {w.images[0].split('/').pop()}
                </td>
                <td data-l="Age" className="num">{age(s.at - w.created)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="card list-card">
        <div className="toolbar">
          <h2 className="list-title">
            Pods <em className="muted">{pods.length}</em>
          </h2>
          <label className="find">
            <Search size={14} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter pods" aria-label="Filter pods" />
          </label>
        </div>
        <table className="tbl">
          <thead>
            <tr>
              <th>Pod</th>
              <th>Status</th>
              <th>Ready</th>
              <th className="num">Restarts</th>
              <th>Node</th>
              <th className="num">CPU</th>
              <th className="num">Memory</th>
              <th className="num">Age</th>
            </tr>
          </thead>
          <tbody>
            {pods.slice(0, shown).map((p) => (
              <tr key={p.uid} className="clickable" onClick={() => onPod(p.uid)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onPod(p.uid)}>
                <td data-l="Pod">
                  <b className="mono pod-name">{p.name}</b>
                  <span className="sub">{p.namespace}</span>
                </td>
                <td data-l="Status">
                  <Pill tone={podTone(p)} text={p.status} />
                </td>
                <td data-l="Ready">{readyText(p)}</td>
                <td data-l="Restarts" className={`num${restarts(p) > 3 ? ' red-text' : ''}`}>{restarts(p)}</td>
                <td data-l="Node" className="muted">{p.node ?? '–'}</td>
                <td data-l="CPU" className="num">{p.phase === 'Running' ? cpu(p.cpu) : '–'}</td>
                <td data-l="Memory" className="num">{p.phase === 'Running' ? mem(p.mem) : '–'}</td>
                <td data-l="Age" className="num">{age(s.at - p.created)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {pods.length > shown && (
          <button type="button" className="btn more" onClick={() => setShown((x) => x + 40)}>
            Show more ({pods.length - shown} left)
          </button>
        )}
      </section>
    </>
  );
}

function WorkloadCard({ s, w, onPod }: { s: Snapshot; w: KWorkload; onPod: (uid: string) => void }) {
  const pods = podsOf(s, w);
  return (
    <div className="side-fill">
      <section className="card node-card">
        <div className="card-head">
          <h2>{w.name}</h2>
          <span className="muted small">
            {KIND_SHORT[w.kind]} · {w.namespace}
          </span>
        </div>
        <Facts
          items={[
            ['Ready', w.kind === 'CronJob' ? (w.lastRun ? `last run ${age(s.at - w.lastRun)} ago` : 'no run yet') : `${w.ready} of ${w.desired}`],
            [w.kind === 'CronJob' ? 'Schedule' : 'Up to date', w.kind === 'CronJob' ? w.schedule! : String(w.upToDate)],
            ['Image', <span className="mono small">{w.images[0]}</span>],
            ['Age', age(s.at - w.created)],
          ]}
        />
        <ul className="mini-pods">
          {pods.map((p) => (
            <li key={p.uid}>
              <button type="button" onClick={() => onPod(p.uid)}>
                <span className={`dot ${POD_TONE[podTone(p)] === 'violet' ? 'running' : POD_TONE[podTone(p)] === 'red' ? 'failed' : POD_TONE[podTone(p)] === 'lime' ? 'approval' : 'idle'}`} />
                <span className="hit-name">{p.name}</span>
                <em>
                  {p.status}
                  {restarts(p) ? ` · ${restarts(p)}↻` : ''}
                </em>
              </button>
            </li>
          ))}
          {!pods.length && <li className="muted small">No pods right now.</li>}
        </ul>
        <Later actions={w.kind === 'CronJob' ? ['Run now', 'Suspend'] : ['Scale', 'Restart', 'Edit']} />
      </section>
    </div>
  );
}
