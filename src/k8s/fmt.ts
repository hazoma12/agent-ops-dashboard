import type { KNode, KPod, KWorkload, Snapshot } from './types';

export const cpu = (m: number) => (m < 1000 ? `${Math.round(m)}m` : `${(m / 1000).toFixed(m < 10_000 ? 2 : 1)}`);
export const cpuLong = (m: number) => (m < 1000 ? `${Math.round(m)}m` : `${(m / 1000).toFixed(1)} cores`);
export const mem = (mib: number) => (mib < 1024 ? `${Math.round(mib)}Mi` : `${(mib / 1024).toFixed(mib < 10_240 ? 1 : 0)}Gi`);
export const pct = (n: number) => `${Math.round(n)}%`;

/** kubectl style: 45s, 12m, 5h, 3d. */
export function age(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 120) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 120) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

export const ago = (t: number, now: number) => `${age(now - t)} ago`;

export type PodTone = 'ok' | 'pending' | 'bad' | 'done';
export function podTone(p: KPod): PodTone {
  if (p.phase === 'Succeeded') return 'done';
  if (p.phase === 'Failed' || /BackOff|Err|OOM/.test(p.status)) return 'bad';
  if (p.phase === 'Pending' || !p.containers.every((c) => c.ready)) return 'pending';
  return 'ok';
}
export const restarts = (p: KPod) => p.containers.reduce((a, c) => a + c.restarts, 0);
export const readyText = (p: KPod) => `${p.containers.filter((c) => c.ready).length}/${p.containers.length}`;

export type NodeTone = 'ok' | 'warn' | 'bad';
export const nodeTone = (n: KNode): NodeTone => (!n.ready ? 'bad' : n.pressure.length || n.unschedulable ? 'warn' : 'ok');
export const nodeStatus = (n: KNode) => (!n.ready ? 'NotReady' : n.pressure.length ? n.pressure.join(', ') : n.unschedulable ? 'SchedulingDisabled' : 'Ready');

export const wlHealthy = (w: KWorkload) => w.kind === 'CronJob' || w.ready >= w.desired;
export const isSystemNs = (ns: string) => ns.startsWith('kube-');

export function inNs<T extends { namespace: string }>(list: T[], ns: string) {
  return ns === 'all' ? list : list.filter((x) => x.namespace === ns);
}

export function podsOf(s: Snapshot, w: KWorkload) {
  if (w.kind === 'CronJob') return s.pods.filter((p) => p.namespace === w.namespace && p.owner?.kind === 'Job' && p.owner.name.startsWith(w.name + '-'));
  return s.pods.filter((p) => p.namespace === w.namespace && p.owner?.name === w.name);
}

/** What needs a look, worst first. */
export interface Issue {
  id: string;
  tone: 'bad' | 'warn';
  title: string;
  detail: string;
  pod?: string;
  node?: string;
}
export function issues(s: Snapshot, ns = 'all'): Issue[] {
  const out: Issue[] = [];
  for (const p of inNs(s.pods, ns)) {
    const t = podTone(p);
    if (t === 'bad') out.push({ id: p.uid, tone: 'bad', title: p.name, detail: `${p.status} · ${restarts(p)} restarts · ${p.namespace}`, pod: p.uid });
    else if (t === 'pending' && p.phase === 'Pending') out.push({ id: p.uid, tone: 'warn', title: p.name, detail: `Pending ${age(s.at - p.created)} · can't be scheduled`, pod: p.uid });
  }
  if (ns === 'all')
    for (const n of s.nodes) {
      const t = nodeTone(n);
      if (t !== 'ok') out.push({ id: `node:${n.name}`, tone: t === 'bad' ? 'bad' : 'warn', title: n.name, detail: `${nodeStatus(n)} · memory ${pct((n.mem / n.memCap) * 100)}`, node: n.name });
    }
  return out.sort((a, b) => (a.tone === b.tone ? 0 : a.tone === 'bad' ? -1 : 1));
}
