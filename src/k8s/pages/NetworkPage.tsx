import { useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import { StageHero, type AxisLabel, type StageLabel } from '../../three/Stage3D';
import type { Item, Link, StageData } from '../../three/stage';
import { SideHead, Strip, Tiles } from '../../pages/ui';
import { age, inNs } from '../fmt';
import type { KService, Snapshot } from '../types';
import { Facts, Later, Pill } from '../ui';

type V = 'exposed' | 'all';
const sk = (s: KService) => `${s.namespace}/${s.name}`;

export function NetworkPage({ s, ns }: { s: Snapshot; ns: string }) {
  const ings = inNs(s.ingresses, ns);
  const svcs = inNs(s.services, ns);
  const exposed = svcs.filter((v) => v.type === 'LoadBalancer' || ings.some((g) => g.namespace === v.namespace && g.rules.some((r) => r.service === v.name)));
  const [v, setV] = useState<V>(exposed.length ? 'exposed' : 'all');
  const shown = v === 'exposed' ? exposed : svcs;
  const [selKey, setSel] = useState<string | null>(null);
  const sel = svcs.find((x) => sk(x) === selKey) ?? shown.find((x) => x.endpoints === 0 && Object.keys(x.selector).length) ?? shown[0];
  const hosts = [...new Set(ings.flatMap((g) => g.rules.map((r) => r.host)))];

  const { data, axes } = useMemo(() => {
    const items: Item[] = [];
    const links: Link[] = [];
    const axes: AxisLabel[] = [];
    const cols = v === 'exposed' ? Math.max(shown.length, hosts.length, 1) : Math.min(8, Math.max(1, shown.length));
    const svcRows = Math.ceil(shown.length / cols);
    const pitch = v === 'exposed' ? 2.6 : 2.2;
    const xAt = (i: number, n: number) => (i - (n - 1) / 2) * pitch;
    const zHost = -5;
    const zSvc0 = v === 'exposed' ? 0 : -3.2;
    const zPods = (r: number) => zSvc0 + r * 2.4 + (v === 'exposed' ? 4.6 : 0);
    hosts.forEach((h, i) => {
      items.push({ id: `h:${h}`, x: xAt(i, hosts.length), z: zHost, w: 2, d: 1, h: 0.7, tone: 'blue', kind: 'glass' });
    });
    if (v === 'exposed' && hosts.length) axes.push({ id: 'ax-h', text: 'Ingress hosts', align: 'right' });
    shown.forEach((sv, i) => {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const x = xAt(c, Math.min(cols, shown.length - r * cols));
      const z = zSvc0 + r * 2.4;
      const broken = sv.endpoints === 0 && Object.keys(sv.selector).length > 0;
      const dim = !!sel && sk(sv) !== sk(sel);
      items.push({ id: `s:${sk(sv)}`, x, z, w: 1.8, d: 1.1, h: 0.45, tone: broken ? 'red' : sv.type === 'LoadBalancer' ? 'lime' : 'teal', kind: 'glass', dim, beacon: broken });
      if (v === 'exposed') {
        // Endpoints as towers behind the service.
        const n = Math.max(sv.endpoints, 0);
        const want = s.workloads.find((w) => w.namespace === sv.namespace && sv.selector['app.kubernetes.io/name'] === w.name)?.desired ?? n;
        for (let e = 0; e < Math.max(n, want); e++) {
          const ex = x + (e - (Math.max(n, want) - 1) / 2) * 0.62;
          items.push({ id: `e:${sk(sv)}:${e}`, x: ex, z: zPods(0), w: 0.5, d: 0.5, h: 0.6 + (e < n ? 1.6 : 0.5), tone: e < n ? 'violet' : 'red', dim, kind: e < n ? 'tower' : 'glass' });
          links.push({ id: `le:${sk(sv)}:${e}`, a: [x, z + 0.6], b: [ex, zPods(0) - 0.3], tone: e < n ? 'violet' : 'red', pulses: e < n ? 1 : 0, dim: dim || e >= n });
        }
      }
      for (const g of ings)
        for (const rule of g.rules)
          if (g.namespace === sv.namespace && rule.service === sv.name) {
            const hx = xAt(hosts.indexOf(rule.host), hosts.length);
            links.push({ id: `lh:${rule.host}:${sk(sv)}:${rule.path}`, a: [hx, zHost + 0.5], b: [x, z - 0.55], tone: broken ? 'red' : 'blue', pulses: 2, dim });
          }
    });
    if (v === 'exposed' && shown.length) axes.push({ id: 'ax-s', text: 'Services', align: 'right' }, { id: 'ax-e', text: 'Ready endpoints', align: 'right' });
    const width = Math.max(cols, hosts.length) * pitch + 3.2;
    const left = -width / 2 + 0.3;
    const anchors = [
      ...(axes.find((a) => a.id === 'ax-h') ? [{ id: 'ax-h', x: left + 1.2, y: 0.1, z: zHost }] : []),
      ...(axes.find((a) => a.id === 'ax-s') ? [{ id: 'ax-s', x: left + 1.2, y: 0.1, z: zSvc0 }, { id: 'ax-e', x: left + 1.2, y: 0.1, z: zPods(0) }] : []),
    ];
    const depth = v === 'exposed' ? 13 : svcRows * 2.4 + (hosts.length ? 7 : 2);
    return { axes, data: { size: [width, depth], items, links, anchors } as StageData };
  }, [shown, hosts, ings, v, sel, s.workloads]);

  const labels: StageLabel[] = [
    ...(v === 'exposed' ? hosts.map((h, i) => ({ id: `h:${h}`, title: h, tone: 'info' as const, dx: i % 2 ? -150 : 18, dy: -30 })) : []),
    ...shown
      .filter((sv) => (sv.endpoints === 0 && Object.keys(sv.selector).length) || (sel && sk(sv) === sk(sel)))
      .map((sv) => ({ id: `s:${sk(sv)}`, title: sv.name, sub: `${sv.endpoints} endpoint${sv.endpoints === 1 ? '' : 's'}`, tone: (sv.endpoints === 0 ? 'bad' : 'info') as StageLabel['tone'], selected: !!sel && sk(sv) === sk(sel), dx: 22, dy: -34, onClick: () => setSel(sk(sv)) })),
  ];

  return (
    <>
      <StageHero
        label="Network in 3D"
        chip="Network"
        data={data}
        labels={labels}
        axes={axes}
        onSelect={(id) => id.startsWith('s:') && setSel(id.slice(2))}
        tip={(id) => {
          if (id.startsWith('h:')) {
            const h = id.slice(2);
            return { title: h, sub: ings.flatMap((g) => g.rules.filter((r) => r.host === h).map((r) => `${r.path} → ${r.service}`)).join(', '), dot: 'running' };
          }
          const sv = svcs.find((x) => id.startsWith(`s:${sk(x)}`) || id.startsWith(`e:${sk(x)}:`));
          return sv ? { title: sv.name, sub: `${sv.type}${sv.headless ? ' (headless)' : ''} · ${sv.ports.join(', ')} · ${sv.endpoints} endpoints`, dot: sv.endpoints || !Object.keys(sv.selector).length ? 'running' : 'failed' } : null;
        }}
        legend={v === 'exposed' ? ['Back row: ingress hosts, middle: services', 'Front: endpoints, red = not ready', 'Lines follow the traffic route'] : ['One slab per service', 'Lime = LoadBalancer, red = no endpoints']}
      >
        <SideHead title="Network" sub={`${svcs.length} services, ${ings.length} ingresses. ${exposed.length} services reachable from outside.`} />
        <Strip
          label="Services shown"
          value={v}
          onChange={setV}
          items={[
            ['exposed', 'Exposed', exposed.length],
            ['all', 'All services', svcs.length],
          ]}
        />
        <Tiles
          items={[
            { label: 'Ingress hosts', value: String(hosts.length), tone: 'info' },
            { label: 'Load balancers', value: String(svcs.filter((x) => x.type === 'LoadBalancer').length), tone: 'ok' },
            { label: 'No endpoints', value: String(svcs.filter((x) => x.endpoints === 0 && Object.keys(x.selector).length).length), tone: 'bad' },
            { label: 'TLS ingresses', value: `${ings.filter((g) => g.tls).length}/${ings.length}`, tone: 'ok' },
          ]}
        />
        {sel && (
          <div className="side-fill">
            <section className="card node-card">
              <div className="card-head">
                <h2>{sel.name}</h2>
                <Pill tone={sel.endpoints || !Object.keys(sel.selector).length ? 'ok' : 'bad'} text={`${sel.endpoints} endpoints`} />
              </div>
              <Facts
                items={[
                  ['Namespace', sel.namespace],
                  ['Type', sel.type + (sel.headless ? ' (headless)' : '')],
                  ['Cluster IP', sel.clusterIP],
                  ['External IP', sel.externalIP ?? '–'],
                  ['Ports', sel.ports.join(', ')],
                  ['Selector', Object.entries(sel.selector).map(([a, b]) => `${a}=${b}`).join(', ') || 'none'],
                  ['DNS', <span className="mono small">{`${sel.name}.${sel.namespace}.svc.cluster.local`}</span>],
                ]}
              />
              <Later actions={['Port forward', 'Edit']} />
            </section>
          </div>
        )}
      </StageHero>
      <section className="card list-card">
        <h2 className="list-title">
          Ingresses <em className="muted">{ings.length}</em>
        </h2>
        <table className="tbl">
          <thead>
            <tr>
              <th>Name</th>
              <th>Rules</th>
              <th>Class</th>
              <th>Address</th>
              <th className="num">Age</th>
            </tr>
          </thead>
          <tbody>
            {ings.map((g) => (
              <tr key={`${g.namespace}/${g.name}`}>
                <td data-l="Name">
                  <b>{g.name}</b>
                  <span className="sub">{g.namespace}</span>
                </td>
                <td data-l="Rules">
                  {g.rules.map((r) => (
                    <span key={r.host + r.path} className="rule">
                      {g.tls && <Lock size={11} />} {r.host}
                      {r.path} <span className="muted">→ {r.service}:{r.port}</span>
                    </span>
                  ))}
                </td>
                <td data-l="Class">{g.className}</td>
                <td data-l="Address" className="mono">{g.address}</td>
                <td data-l="Age" className="num">{age(s.at - g.created)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!ings.length && <p className="empty-row">No ingresses{ns !== 'all' ? ` in ${ns}` : ''}.</p>}
      </section>
      <section className="card list-card">
        <h2 className="list-title">
          Services <em className="muted">{svcs.length}</em>
        </h2>
        <table className="tbl">
          <thead>
            <tr>
              <th>Name</th>
              <th>Type</th>
              <th>Cluster IP</th>
              <th>Ports</th>
              <th className="num">Endpoints</th>
              <th className="num">Age</th>
            </tr>
          </thead>
          <tbody>
            {svcs.map((sv) => (
              <tr key={sk(sv)} className="clickable" onClick={() => setSel(sk(sv))} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSel(sk(sv))}>
                <td data-l="Name">
                  <b>{sv.name}</b>
                  <span className="sub">{sv.namespace}</span>
                </td>
                <td data-l="Type">
                  {sv.type}
                  {sv.headless ? ' · headless' : ''}
                </td>
                <td data-l="Cluster IP" className="mono">{sv.clusterIP}</td>
                <td data-l="Ports" className="mono">{sv.ports.join(', ')}</td>
                <td data-l="Endpoints" className={`num${sv.endpoints === 0 && Object.keys(sv.selector).length ? ' red-text' : ''}`}>{sv.endpoints}</td>
                <td data-l="Age" className="num">{age(s.at - sv.created)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
