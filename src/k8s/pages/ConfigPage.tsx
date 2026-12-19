import { useMemo, useState } from 'react';
import { EyeOff, Search } from 'lucide-react';
import { StageHero, type AxisLabel, type StageLabel } from '../../three/Stage3D';
import type { Item, StageData } from '../../three/stage';
import { SideHead, Strip, Tiles } from '../../pages/ui';
import { age, inNs } from '../fmt';
import type { KConfig, Snapshot } from '../types';
import { Facts, Later } from '../ui';

type K = 'all' | 'ConfigMap' | 'Secret';
const ck = (c: KConfig) => `${c.kind}/${c.namespace}/${c.name}`;

export function ConfigPage({ s, ns }: { s: Snapshot; ns: string }) {
  const [k, setK] = useState<K>('all');
  const [hideCa, setHideCa] = useState(true);
  const all = inNs(s.config, ns).filter((c) => !hideCa || c.name !== 'kube-root-ca.crt');
  const list = all.filter((c) => k === 'all' || c.kind === k);
  const [selKey, setSel] = useState<string | null>(null);
  const sel = list.find((c) => ck(c) === selKey) ?? list.find((c) => c.kind === 'Secret' && c.name === 'loqta-db') ?? list[0];
  const [q, setQ] = useState('');

  const { data, axes } = useMemo(() => {
    const nsList = [...new Set(list.map((c) => c.namespace))];
    const per = Math.max(1, ...nsList.map((n) => list.filter((c) => c.namespace === n).length));
    const pitch = 1.7;
    const rp = 2.3;
    const items: Item[] = [];
    const axes: AxisLabel[] = [];
    nsList.forEach((n, r) => {
      axes.push({ id: `ax:${n}`, text: n, align: 'right', minor: true });
      list
        .filter((c) => c.namespace === n)
        .forEach((c, i) => {
          const x = (i - (per - 1) / 2) * pitch;
          const z = (r - (nsList.length - 1) / 2) * rp;
          const h = 0.4 + c.keys.length * 0.42;
          const dim = !!sel && ck(c) !== ck(sel);
          items.push(c.kind === 'Secret' ? { id: ck(c), x, z, w: 1.05, d: 1.05, h, tone: 'amber', dim } : { id: ck(c), x, z, w: 1.25, d: 1.25, h, tone: 'blue', kind: 'glass', dim });
        });
    });
    const left = -((per - 1) / 2) * pitch - 1.1;
    return {
      axes,
      data: { size: [per * pitch + 2.6, nsList.length * rp + 0.4], items, anchors: nsList.map((n, r) => ({ id: `ax:${n}`, x: left, y: 0.1, z: (r - (nsList.length - 1) / 2) * rp })) } as StageData,
    };
  }, [list, sel]);

  const labels: StageLabel[] = sel ? [{ id: ck(sel), title: sel.name, sub: `${sel.kind} · ${sel.keys.length} keys`, tone: 'info', selected: true, dx: 24, dy: -36 }] : [];
  const rows = list.filter((c) => !q || c.name.includes(q.toLowerCase()) || c.keys.some((x) => x.toLowerCase().includes(q.toLowerCase())));

  return (
    <>
      <StageHero
        label="Config in 3D"
        chip="Config"
        data={data}
        labels={labels}
        axes={axes}
        onSelect={setSel}
        tip={(id) => {
          const c = list.find((x) => ck(x) === id);
          return c ? { title: c.name, sub: `${c.kind} · ${c.keys.length} keys · used by ${c.usedBy.length}`, dot: c.kind === 'Secret' ? 'approval' : 'running' } : null;
        }}
        legend={['Rows = namespaces', 'Blue glass = ConfigMap, amber = Secret', 'Height = number of keys']}
      >
        <SideHead title="Config" sub={`${all.filter((c) => c.kind === 'ConfigMap').length} ConfigMaps and ${all.filter((c) => c.kind === 'Secret').length} Secrets. Values stay on the server.`} />
        <Strip
          label="Kind"
          value={k}
          onChange={setK}
          items={[
            ['all', 'All', all.length],
            ['ConfigMap', 'ConfigMaps', all.filter((c) => c.kind === 'ConfigMap').length],
            ['Secret', 'Secrets', all.filter((c) => c.kind === 'Secret').length],
          ]}
        />
        <Tiles
          items={[
            { label: 'TLS secrets', value: String(all.filter((c) => c.type === 'kubernetes.io/tls').length), tone: 'ok' },
            { label: 'Not used', value: String(all.filter((c) => !c.usedBy.length).length), tone: 'warn', title: 'Not referenced by any workload or ingress' },
          ]}
        />
        {sel && (
          <div className="side-fill">
            <section className="card node-card">
              <div className="card-head">
                <h2>{sel.name}</h2>
                <span className="muted small">
                  {sel.kind} · {sel.namespace}
                </span>
              </div>
              <Facts items={[['Type', sel.type ?? 'ConfigMap'], ['Used by', sel.usedBy.join(', ') || 'nothing'], ['Age', age(s.at - sel.created)]]} />
              <h3 className="mini-h">Keys</h3>
              <ul className="keys">
                {sel.keys.map((x) => (
                  <li key={x}>
                    <span className="mono">{x}</span>
                    <span className="hidden-val">
                      <EyeOff size={12} /> hidden
                    </span>
                  </li>
                ))}
              </ul>
              <p className="muted small">The preview lists key names only. Showing values will need its own RBAC rule and an audit log entry.</p>
              <Later actions={['Reveal', 'Edit']} />
            </section>
          </div>
        )}
      </StageHero>
      <section className="card list-card">
        <div className="toolbar">
          <h2 className="list-title">
            {k === 'all' ? 'ConfigMaps and Secrets' : `${k}s`} <em className="muted">{rows.length}</em>
          </h2>
          <div className="tools">
            <button type="button" className={`chip-f${hideCa ? '' : ' on'}`} aria-pressed={!hideCa} onClick={() => setHideCa(!hideCa)}>
              Show kube-root-ca.crt
            </button>
            <label className="find">
              <Search size={14} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or key" aria-label="Filter by name or key" />
            </label>
          </div>
        </div>
        <table className="tbl">
          <thead>
            <tr>
              <th>Name</th>
              <th>Kind</th>
              <th>Keys</th>
              <th>Used by</th>
              <th className="num">Age</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={ck(c)} className="clickable" onClick={() => setSel(ck(c))} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSel(ck(c))}>
                <td data-l="Name">
                  <b>{c.name}</b>
                  <span className="sub">{c.namespace}</span>
                </td>
                <td data-l="Kind">
                  {c.kind}
                  {c.type && c.type !== 'Opaque' ? <span className="sub">{c.type}</span> : null}
                </td>
                <td data-l="Keys" className="mono keys-cell">{c.keys.join(', ')}</td>
                <td data-l="Used by" className="muted">{c.usedBy.join(', ') || '–'}</td>
                <td data-l="Age" className="num">{age(s.at - c.created)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
