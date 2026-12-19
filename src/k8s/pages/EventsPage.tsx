import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { StageHero, type AxisLabel, type StageLabel } from '../../three/Stage3D';
import type { Item, StageData } from '../../three/stage';
import { SideHead, Strip, Tiles } from '../../pages/ui';
import { age, inNs } from '../fmt';
import type { Snapshot } from '../types';
import { Pill } from '../ui';

type F = 'all' | 'Warning' | 'Normal';
const SLOTS = 12;
const SLOT = 5 * 60_000;

export function EventsPage({ s, ns, onPod, onNode }: { s: Snapshot; ns: string; onPod: (uid: string) => void; onNode: (n: string) => void }) {
  const [f, setF] = useState<F>('all');
  const [q, setQ] = useState('');
  const all = inNs(s.events, ns).sort((a, b) => b.last - a.last);
  const list = all.filter((e) => f === 'all' || e.type === f);
  const warn = all.filter((e) => e.type === 'Warning');

  const { data, axes, cells } = useMemo(() => {
    const nsList = [...new Set(list.map((e) => e.namespace))].sort();
    const pitch = 1.35;
    const rp = 1.9;
    const items: Item[] = [];
    const axes: AxisLabel[] = [];
    const cells: Record<string, { n: number; warn: number; reasons: Set<string> }> = {};
    // An event that repeated is one object with a count, first and last seen; spread its count over that span.
    for (const e of list) {
      const a = Math.floor((s.at - e.last) / SLOT);
      const b = Math.min(SLOTS - 1, Math.floor((s.at - e.first) / SLOT));
      if (a >= SLOTS) continue;
      const span = b - a + 1;
      for (let slot = a; slot <= b; slot++) {
        const id = `c:${e.namespace}:${slot}`;
        const c = (cells[id] ??= { n: 0, warn: 0, reasons: new Set() });
        const share = e.count / span;
        c.n += share;
        if (e.type === 'Warning') c.warn += share;
        c.reasons.add(e.reason);
      }
    }
    const max = Math.max(1, ...Object.values(cells).map((c) => c.n));
    const x = (slot: number) => ((SLOTS - 1) / 2 - slot) * pitch;
    nsList.forEach((n, r) => {
      const z = (r - (nsList.length - 1) / 2) * rp;
      axes.push({ id: `ax:${n}`, text: n, align: 'right', minor: true });
      for (let slot = 0; slot < SLOTS; slot++) {
        const c = cells[`c:${n}:${slot}`];
        items.push({ id: `c:${n}:${slot}`, x: x(slot), z, w: 0.95, d: 1.2, h: c ? 0.35 + Math.sqrt(c.n / max) * 5 : 0.08, tone: !c ? 'gray' : c.warn ? 'red' : 'violet', dim: !c, beacon: !!c && c.warn > 0 && slot === 0 });
      }
    });
    const left = x(SLOTS - 1) - 0.9;
    const front = ((nsList.length - 1) / 2) * rp + 1.2;
    axes.push({ id: 'ax-now', text: 'now', tone: 'lime' }, { id: 'ax-60', text: '60 min ago', minor: true });
    return {
      axes,
      cells,
      data: {
        size: [SLOTS * pitch + 2.4, nsList.length * rp + 1.6],
        items,
        anchors: [...nsList.map((n, r) => ({ id: `ax:${n}`, x: left, y: 0.1, z: (r - (nsList.length - 1) / 2) * rp })), { id: 'ax-now', x: x(0), y: 0.1, z: front }, { id: 'ax-60', x: x(SLOTS - 1), y: 0.1, z: front }],
      } as StageData,
    };
  }, [list, s.at]);

  const top = Object.entries(
    warn.reduce<Record<string, number>>((a, e) => {
      a[e.reason] = (a[e.reason] ?? 0) + e.count;
      return a;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);
  const labels: StageLabel[] = Object.entries(cells)
    .filter(([id, c]) => c.warn > 0 && id.endsWith(':0'))
    .map(([id, c], i) => ({ id, title: id.split(':')[1], sub: [...c.reasons].slice(0, 2).join(', '), tone: 'bad', dx: i % 2 ? -168 : 24, dy: -36 - i * 12 }));

  const rows = list.filter((e) => !q || `${e.reason} ${e.object} ${e.message}`.toLowerCase().includes(q.toLowerCase()));
  const openObj = (kind: string, name: string, n: string) => {
    if (kind === 'Node') return onNode(name);
    const p = s.pods.find((x) => x.name === name && x.namespace === n);
    if (p) onPod(p.uid);
  };

  return (
    <>
      <StageHero
        label="Events in 3D"
        chip="Events, last hour"
        data={data}
        labels={labels}
        axes={axes}
        tip={(id) => {
          const c = cells[id];
          if (!c) return null;
          const [, n, slot] = id.split(':');
          return { title: n, sub: `about ${Math.max(1, Math.round(c.n))} events${c.warn ? `, ${Math.max(1, Math.round(c.warn))} warnings` : ''} · ${+slot === 0 ? 'last 5 min' : `${+slot * 5}–${+slot * 5 + 5} min ago`}`, dot: c.warn ? 'failed' : 'running' };
        }}
        legend={['Rows = namespaces, columns = 5 min', 'Height = events, by count', 'Red = at least one warning']}
      >
        <SideHead title="Events" sub={`${all.length} events in the last hour${ns !== 'all' ? ` in ${ns}` : ''}. The API server keeps one hour by default.`} />
        <Strip
          label="Event type"
          value={f}
          onChange={setF}
          items={[
            ['all', 'All', all.length],
            ['Warning', 'Warnings', warn.length],
            ['Normal', 'Normal', all.length - warn.length],
          ]}
        />
        <Tiles
          items={[
            { label: 'Warnings', value: String(warn.reduce((a, e) => a + e.count, 0)), tone: 'bad', pressed: f === 'Warning', onClick: () => setF(f === 'Warning' ? 'all' : 'Warning') },
            { label: 'Objects', value: String(new Set(warn.map((e) => e.object)).size), tone: 'warn', title: 'Objects with warnings' },
          ]}
        />
        <div className="side-fill">
          <section className="card node-card">
            <div className="card-head">
              <h2>Warnings by reason</h2>
            </div>
            <ul className="reasons">
              {top.map(([r, n]) => (
                <li key={r}>
                  <span>{r}</span>
                  <span className="r-bar">
                    <i style={{ width: `${(n / top[0][1]) * 100}%` }} />
                  </span>
                  <b>{n}</b>
                </li>
              ))}
              {!top.length && <li className="muted">No warnings.</li>}
            </ul>
          </section>
        </div>
      </StageHero>
      <section className="card list-card">
        <div className="toolbar">
          <h2 className="list-title">
            {f === 'all' ? 'All events' : f === 'Warning' ? 'Warnings' : 'Normal events'} <em className="muted">{rows.length}</em>
          </h2>
          <label className="find">
            <Search size={14} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Reason, object or message" aria-label="Filter events" />
          </label>
        </div>
        <table className="tbl ev-tbl">
          <thead>
            <tr>
              <th>Type</th>
              <th>Reason</th>
              <th>Object</th>
              <th>Message</th>
              <th className="num">Count</th>
              <th className="num">Last seen</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => {
              const can = e.kind === 'Node' || (e.kind === 'Pod' && s.pods.some((p) => p.name === e.object && p.namespace === e.namespace));
              return (
                <tr key={e.id} className={can ? 'clickable' : ''} onClick={() => can && openObj(e.kind, e.object, e.namespace)}>
                  <td data-l="Type">
                    <Pill tone={e.type === 'Warning' ? 'warning' : 'normal'} text={e.type} />
                  </td>
                  <td data-l="Reason">
                    <b>{e.reason}</b>
                  </td>
                  <td data-l="Object">
                    <span className="mono obj">
                      {e.kind.toLowerCase()}/{e.object}
                    </span>
                    <span className="sub">{e.namespace}</span>
                  </td>
                  <td data-l="Message" className="msg">{e.message}</td>
                  <td data-l="Count" className="num">{e.count}</td>
                  <td data-l="Last seen" className="num">{age(s.at - e.last)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <p className="empty-row">No events match.</p>}
      </section>
    </>
  );
}
