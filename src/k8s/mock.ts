// Sample clusters for the preview. Three clusters, one with a few real
// looking problems (a crash loop, a pod that can't be scheduled, a node
// under memory pressure), stepped every 2 s so the screens move.
import type { ClusterSource } from './source';
import type { ClusterInfo, KConfig, KContainer, KEvent, KIngress, KNode, KPod, KService, KWorkload, LogLine, PodRef, Snapshot, WorkloadKind } from './types';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ALNUM = 'bcdfghjklmnpqrstvwxz2456789';
const suffix = (r: () => number, n: number) => Array.from({ length: n }, () => ALNUM[Math.floor(r() * ALNUM.length)]).join('');

// ---------------------------------------------------------------------------
// Cluster specs

interface NodeSpec {
  name: string;
  cp?: boolean;
  zone: string;
  instance: string;
  cpu: number;
  mem: number;
}

interface WSpec {
  ns: string;
  kind: WorkloadKind;
  name: string;
  replicas: number;
  images: string[];
  /** Typical use per pod: millicores, MiB. */
  use: [number, number];
  req: [number, number];
  lim?: number;
  svc?: { port: string; type?: KService['type']; headless?: boolean; ext?: string };
  config?: string[];
  schedule?: string;
  /** DaemonSet that also runs on control-plane nodes. */
  everywhere?: boolean;
}

interface ClusterSpec {
  info: ClusterInfo;
  ageDays: number;
  nodes: NodeSpec[];
  workloads: WSpec[];
  ingresses: Omit<KIngress, 'created'>[];
  extraConfig: Omit<KConfig, 'created'>[];
  /** Problems to plant. */
  crash?: { workload: string; index: number };
  pending?: { workload: string; index: number; message: string };
  pressure?: string;
  pullError?: { workload: string; index: number; image: string };
}

const SYSTEM: WSpec[] = [
  { ns: 'kube-system', kind: 'Deployment', name: 'coredns', replicas: 2, images: ['registry.k8s.io/coredns/coredns:v1.11.3'], use: [6, 24], req: [100, 70], lim: 170, svc: { port: '53/UDP,53/TCP,9153/TCP' }, config: ['coredns'] },
  { ns: 'kube-system', kind: 'DaemonSet', name: 'kube-proxy', replicas: 0, images: ['registry.k8s.io/kube-proxy:v1.31.4'], use: [3, 22], req: [0, 0], everywhere: true, config: ['kube-proxy'] },
  { ns: 'kube-system', kind: 'DaemonSet', name: 'cilium', replicas: 0, images: ['quay.io/cilium/cilium:v1.16.5'], use: [28, 180], req: [100, 128], everywhere: true, config: ['cilium-config'] },
  { ns: 'kube-system', kind: 'Deployment', name: 'metrics-server', replicas: 1, images: ['registry.k8s.io/metrics-server/metrics-server:v0.7.2'], use: [5, 30], req: [100, 200], svc: { port: '443/TCP' } },
];

const prodWorkloads: WSpec[] = [
  ...SYSTEM,
  { ns: 'ingress-nginx', kind: 'Deployment', name: 'ingress-nginx-controller', replicas: 2, images: ['registry.k8s.io/ingress-nginx/controller:v1.12.0'], use: [140, 260], req: [100, 90], svc: { port: '80/TCP,443/TCP', type: 'LoadBalancer', ext: '10.20.0.50' }, config: ['ingress-nginx-controller'] },
  { ns: 'cert-manager', kind: 'Deployment', name: 'cert-manager', replicas: 1, images: ['quay.io/jetstack/cert-manager-controller:v1.16.2'], use: [4, 48], req: [10, 32], svc: { port: '9402/TCP' } },
  { ns: 'tammena', kind: 'Deployment', name: 'tammena-web', replicas: 3, images: ['ghcr.io/tammena/web:2.14.1'], use: [210, 410], req: [250, 512], lim: 1024, svc: { port: '80/TCP' }, config: ['tammena-env', 'tammena-db', 'regcred'] },
  { ns: 'tammena', kind: 'Deployment', name: 'tammena-queue', replicas: 2, images: ['ghcr.io/tammena/web:2.14.1'], use: [120, 300], req: [200, 384], lim: 768, config: ['tammena-env', 'tammena-db', 'tammena-whatsapp', 'regcred'] },
  { ns: 'tammena', kind: 'Deployment', name: 'tammena-reverb', replicas: 2, images: ['ghcr.io/tammena/web:2.14.1'], use: [60, 160], req: [100, 256], lim: 512, svc: { port: '8080/TCP' }, config: ['tammena-env', 'regcred'] },
  { ns: 'tammena', kind: 'CronJob', name: 'tammena-reminders', replicas: 0, images: ['ghcr.io/tammena/web:2.14.1'], use: [80, 140], req: [100, 256], schedule: '*/2 * * * *', config: ['tammena-env', 'tammena-db', 'tammena-whatsapp'] },
  { ns: 'tammena', kind: 'StatefulSet', name: 'tammena-db', replicas: 3, images: ['ghcr.io/cloudnative-pg/postgresql:17.2'], use: [380, 2600], req: [500, 2048], lim: 4096, svc: { port: '5432/TCP', headless: true }, config: ['tammena-db', 'postgres-conf'] },
  { ns: 'tammena', kind: 'StatefulSet', name: 'tammena-redis', replicas: 1, images: ['docker.io/library/redis:7.4-alpine'], use: [40, 120], req: [100, 256], lim: 512, svc: { port: '6379/TCP' } },
  { ns: 'loqta', kind: 'Deployment', name: 'loqta-api', replicas: 3, images: ['ghcr.io/loqta/api:1.9.0'], use: [180, 380], req: [250, 512], lim: 1024, svc: { port: '80/TCP' }, config: ['loqta-env', 'loqta-db', 'regcred'] },
  { ns: 'loqta', kind: 'Deployment', name: 'loqta-worker', replicas: 2, images: ['ghcr.io/loqta/api:1.9.0'], use: [90, 260], req: [200, 384], lim: 768, config: ['loqta-env', 'loqta-db', 'loqta-whatsapp', 'regcred'] },
  { ns: 'loqta', kind: 'Deployment', name: 'loqta-whatsapp-webhook', replicas: 2, images: ['ghcr.io/loqta/webhook:0.6.3'], use: [30, 90], req: [100, 128], lim: 256, svc: { port: '8080/TCP' }, config: ['loqta-whatsapp', 'regcred'] },
  { ns: 'loqta', kind: 'StatefulSet', name: 'loqta-db', replicas: 2, images: ['ghcr.io/cloudnative-pg/postgresql:17.2'], use: [260, 1900], req: [500, 2048], lim: 4096, svc: { port: '5432/TCP', headless: true }, config: ['loqta-db', 'postgres-conf'] },
  { ns: 'clickhouse', kind: 'StatefulSet', name: 'clickhouse', replicas: 3, images: ['docker.io/clickhouse/clickhouse-server:24.8'], use: [1400, 9800], req: [2000, 8192], lim: 16384, svc: { port: '8123/TCP,9000/TCP', headless: true }, config: ['clickhouse-config', 'clickhouse-users'] },
  { ns: 'clickhouse', kind: 'StatefulSet', name: 'clickhouse-keeper', replicas: 3, images: ['docker.io/clickhouse/clickhouse-keeper:24.8'], use: [40, 300], req: [100, 512], lim: 1024, svc: { port: '9181/TCP', headless: true }, config: ['keeper-config'] },
  { ns: 'monitoring', kind: 'StatefulSet', name: 'prometheus', replicas: 1, images: ['quay.io/prometheus/prometheus:v3.1.0'], use: [620, 5200], req: [500, 4096], lim: 8192, svc: { port: '9090/TCP' }, config: ['prometheus-config', 'prometheus-rules'] },
  { ns: 'monitoring', kind: 'StatefulSet', name: 'alertmanager', replicas: 1, images: ['quay.io/prometheus/alertmanager:v0.28.0'], use: [6, 40], req: [50, 64], svc: { port: '9093/TCP' }, config: ['alertmanager-config'] },
  { ns: 'monitoring', kind: 'Deployment', name: 'grafana', replicas: 1, images: ['docker.io/grafana/grafana:11.4.0'], use: [30, 210], req: [100, 256], lim: 512, svc: { port: '80/TCP' }, config: ['grafana-dashboards', 'grafana-admin'] },
  { ns: 'monitoring', kind: 'StatefulSet', name: 'loki', replicas: 1, images: ['docker.io/grafana/loki:3.3.2'], use: [180, 900], req: [200, 512], lim: 2048, svc: { port: '3100/TCP' }, config: ['loki-config'] },
  { ns: 'monitoring', kind: 'DaemonSet', name: 'node-exporter', replicas: 0, images: ['quay.io/prometheus/node-exporter:v1.8.2'], use: [8, 20], req: [10, 32], everywhere: true },
  { ns: 'monitoring', kind: 'DaemonSet', name: 'promtail', replicas: 0, images: ['docker.io/grafana/promtail:3.3.2'], use: [20, 70], req: [50, 64], config: ['promtail-config'] },
];

const lite = (list: WSpec[], keep: string[]) =>
  list
    .filter((w) => keep.includes(w.ns))
    .filter((w) => !['clickhouse', 'clickhouse-keeper', 'loki', 'alertmanager'].includes(w.name))
    .map((w) => ({ ...w, replicas: w.kind === 'DaemonSet' || w.kind === 'CronJob' ? w.replicas : Math.min(w.replicas, w.name === 'coredns' ? 2 : 1), use: [Math.round(w.use[0] * 0.4), Math.round(w.use[1] * 0.6)] as [number, number], images: w.images.map((i) => (i.includes('tammena/web') ? i.replace('2.14.1', '2.15.0-rc.2') : i.includes('loqta/api') ? i.replace('1.9.0', '1.10.0-rc.1') : i)) }));

const prodIngress: Omit<KIngress, 'created'>[] = [
  { name: 'tammena', namespace: 'tammena', className: 'nginx', tls: true, address: '10.20.0.50', rules: [
    { host: 'app.tammena.example', path: '/', service: 'tammena-web', port: 80 },
    { host: 'app.tammena.example', path: '/app', service: 'tammena-reverb', port: 8080 },
  ] },
  { name: 'loqta', namespace: 'loqta', className: 'nginx', tls: true, address: '10.20.0.50', rules: [
    { host: 'api.loqta.example', path: '/', service: 'loqta-api', port: 80 },
    { host: 'api.loqta.example', path: '/webhooks/whatsapp', service: 'loqta-whatsapp-webhook', port: 8080 },
  ] },
  { name: 'grafana', namespace: 'monitoring', className: 'nginx', tls: true, address: '10.20.0.50', rules: [{ host: 'grafana.ops.example', path: '/', service: 'grafana', port: 80 }] },
];

const CONFIG: Omit<KConfig, 'created' | 'usedBy'>[] = [
  { kind: 'ConfigMap', name: 'coredns', namespace: 'kube-system', keys: ['Corefile'] },
  { kind: 'ConfigMap', name: 'kube-proxy', namespace: 'kube-system', keys: ['config.conf', 'kubeconfig.conf'] },
  { kind: 'ConfigMap', name: 'cilium-config', namespace: 'kube-system', keys: ['cluster-name', 'ipam', 'kube-proxy-replacement', 'tunnel-protocol', 'enable-hubble'] },
  { kind: 'ConfigMap', name: 'ingress-nginx-controller', namespace: 'ingress-nginx', keys: ['allow-snippet-annotations', 'proxy-body-size', 'use-forwarded-headers'] },
  { kind: 'ConfigMap', name: 'tammena-env', namespace: 'tammena', keys: ['APP_ENV', 'APP_URL', 'DB_HOST', 'REDIS_HOST', 'QUEUE_CONNECTION', 'REVERB_HOST', 'AI_ENABLED'] },
  { kind: 'Secret', name: 'tammena-db', namespace: 'tammena', keys: ['username', 'password'], type: 'kubernetes.io/basic-auth' },
  { kind: 'Secret', name: 'tammena-whatsapp', namespace: 'tammena', keys: ['WA_TOKEN', 'WA_PHONE_ID', 'WA_APP_SECRET'], type: 'Opaque' },
  { kind: 'Secret', name: 'tammena-tls', namespace: 'tammena', keys: ['tls.crt', 'tls.key'], type: 'kubernetes.io/tls' },
  { kind: 'ConfigMap', name: 'postgres-conf', namespace: 'tammena', keys: ['postgresql.conf', 'pg_hba.conf'] },
  { kind: 'Secret', name: 'regcred', namespace: 'tammena', keys: ['.dockerconfigjson'], type: 'kubernetes.io/dockerconfigjson' },
  { kind: 'ConfigMap', name: 'loqta-env', namespace: 'loqta', keys: ['APP_ENV', 'APP_URL', 'DB_HOST', 'DB_DATABASE', 'QUEUE_CONNECTION', 'RLS_ENFORCED'] },
  { kind: 'Secret', name: 'loqta-db', namespace: 'loqta', keys: ['username', 'password'], type: 'kubernetes.io/basic-auth' },
  { kind: 'Secret', name: 'loqta-whatsapp', namespace: 'loqta', keys: ['WA_TOKEN', 'WA_VERIFY_TOKEN', 'WA_APP_SECRET'], type: 'Opaque' },
  { kind: 'Secret', name: 'loqta-tls', namespace: 'loqta', keys: ['tls.crt', 'tls.key'], type: 'kubernetes.io/tls' },
  { kind: 'ConfigMap', name: 'postgres-conf', namespace: 'loqta', keys: ['postgresql.conf', 'pg_hba.conf'] },
  { kind: 'Secret', name: 'regcred', namespace: 'loqta', keys: ['.dockerconfigjson'], type: 'kubernetes.io/dockerconfigjson' },
  { kind: 'ConfigMap', name: 'clickhouse-config', namespace: 'clickhouse', keys: ['config.xml', 'remote_servers.xml', 'storage.xml'] },
  { kind: 'Secret', name: 'clickhouse-users', namespace: 'clickhouse', keys: ['users.xml'], type: 'Opaque' },
  { kind: 'ConfigMap', name: 'keeper-config', namespace: 'clickhouse', keys: ['keeper_config.xml'] },
  { kind: 'ConfigMap', name: 'prometheus-config', namespace: 'monitoring', keys: ['prometheus.yml'] },
  { kind: 'ConfigMap', name: 'prometheus-rules', namespace: 'monitoring', keys: ['node.rules.yml', 'kubernetes.rules.yml', 'postgres.rules.yml'] },
  { kind: 'ConfigMap', name: 'alertmanager-config', namespace: 'monitoring', keys: ['alertmanager.yml'] },
  { kind: 'ConfigMap', name: 'grafana-dashboards', namespace: 'monitoring', keys: ['cluster.json', 'postgres.json', 'clickhouse.json', 'ingress.json'] },
  { kind: 'Secret', name: 'grafana-admin', namespace: 'monitoring', keys: ['admin-user', 'admin-password'], type: 'Opaque' },
  { kind: 'ConfigMap', name: 'loki-config', namespace: 'monitoring', keys: ['config.yaml'] },
  { kind: 'ConfigMap', name: 'promtail-config', namespace: 'monitoring', keys: ['promtail.yaml'] },
  { kind: 'Secret', name: 'grafana-tls', namespace: 'monitoring', keys: ['tls.crt', 'tls.key'], type: 'kubernetes.io/tls' },
];

const SPECS: ClusterSpec[] = [
  {
    info: { id: 'prod-eu-1', name: 'prod-eu-1', context: 'admin@prod-eu-1', version: 'v1.31.4', distro: 'kubeadm', region: 'eu-central, 3 zones' },
    ageDays: 212,
    nodes: [
      { name: 'cp-1', cp: true, zone: 'zone-a', instance: '4 vCPU · 16 GiB', cpu: 4000, mem: 15_600 },
      { name: 'cp-2', cp: true, zone: 'zone-b', instance: '4 vCPU · 16 GiB', cpu: 4000, mem: 15_600 },
      { name: 'cp-3', cp: true, zone: 'zone-c', instance: '4 vCPU · 16 GiB', cpu: 4000, mem: 15_600 },
      { name: 'worker-01', zone: 'zone-a', instance: '16 vCPU · 64 GiB', cpu: 15_800, mem: 62_400 },
      { name: 'worker-02', zone: 'zone-b', instance: '16 vCPU · 64 GiB', cpu: 15_800, mem: 62_400 },
      { name: 'worker-03', zone: 'zone-c', instance: '16 vCPU · 64 GiB', cpu: 15_800, mem: 62_400 },
      { name: 'worker-04', zone: 'zone-a', instance: '8 vCPU · 32 GiB', cpu: 7_800, mem: 31_200 },
      { name: 'worker-05', zone: 'zone-b', instance: '8 vCPU · 32 GiB', cpu: 7_800, mem: 31_200 },
    ],
    workloads: prodWorkloads,
    ingresses: prodIngress,
    extraConfig: [],
    crash: { workload: 'loqta-worker', index: 1 },
    pending: {
      workload: 'loqta-whatsapp-webhook',
      index: 1,
      message: "0/8 nodes are available: 3 node(s) had untolerated taint {node-role.kubernetes.io/control-plane: }, 5 node(s) didn't match Pod's node affinity/selector. preemption: 0/8 nodes are available: 8 Preemption is not helpful for scheduling.",
    },
    pressure: 'worker-04',
  },
  {
    info: { id: 'staging', name: 'staging', context: 'admin@staging', version: 'v1.32.1', distro: 'k3s', region: 'eu-central, 1 zone' },
    ageDays: 64,
    nodes: [
      { name: 'stg-cp-1', cp: true, zone: 'zone-a', instance: '4 vCPU · 8 GiB', cpu: 4000, mem: 7_600 },
      { name: 'stg-worker-1', zone: 'zone-a', instance: '8 vCPU · 32 GiB', cpu: 7_800, mem: 31_200 },
      { name: 'stg-worker-2', zone: 'zone-a', instance: '8 vCPU · 32 GiB', cpu: 7_800, mem: 31_200 },
    ],
    workloads: lite(prodWorkloads, ['kube-system', 'ingress-nginx', 'tammena', 'loqta', 'monitoring']),
    ingresses: prodIngress.map((i) => ({ ...i, address: '10.30.0.20', rules: i.rules.map((r) => ({ ...r, host: r.host.replace('.example', '.staging.example') })) })),
    extraConfig: [],
    pullError: { workload: 'loqta-api', index: 0, image: 'ghcr.io/loqta/api:1.10.0-rc.1' },
  },
  {
    info: { id: 'dev-kind', name: 'dev-kind', context: 'kind-dev', version: 'v1.31.4', distro: 'kind', region: 'your laptop' },
    ageDays: 3,
    nodes: [{ name: 'dev-control-plane', cp: true, zone: 'local', instance: 'Docker · 12 vCPU · 16 GiB', cpu: 12_000, mem: 15_600 }],
    workloads: lite(prodWorkloads, ['kube-system', 'tammena']).filter((w) => w.name !== 'tammena-reminders'),
    ingresses: [],
    extraConfig: [],
  },
];

// ---------------------------------------------------------------------------
// Building a snapshot from a spec

interface Live {
  spec: ClusterSpec;
  snap: Snapshot;
  r: () => number;
  /** Per pod: target use, so values wander around a mean. */
  base: Map<string, [number, number]>;
  crashAt: number;
  pendAt: number;
  nextEvent: number;
  lastCron: number;
  memSlot: number;
}

const ip = (r: () => number, a: number) => `10.${a}.${Math.floor(r() * 250) + 2}.${Math.floor(r() * 250) + 2}`;

function build(spec: ClusterSpec, now: number): Live {
  const r = rng(spec.info.id.length * 7919 + spec.ageDays);
  const created = now - spec.ageDays * DAY;
  const workers = spec.nodes.filter((n) => !n.cp);
  const hosts = workers.length ? workers : spec.nodes;
  const nodes: KNode[] = spec.nodes.map((n, i) => ({
    name: n.name,
    roles: n.cp ? (workers.length ? ['control-plane'] : ['control-plane', 'worker']) : ['worker'],
    ready: true,
    pressure: n.name === spec.pressure ? ['MemoryPressure'] : [],
    unschedulable: false,
    zone: n.zone,
    instance: n.instance,
    kubelet: spec.info.version,
    os: 'Ubuntu 24.04.1 LTS',
    runtime: spec.info.distro === 'k3s' ? 'containerd://1.7.23-k3s2' : 'containerd://1.7.24',
    internalIP: `10.20.1.${11 + i}`,
    cpuCap: n.cpu,
    memCap: n.mem,
    podCap: 110,
    cpu: 0,
    mem: 0,
    taints: n.cp && workers.length ? ['node-role.kubernetes.io/control-plane:NoSchedule'] : n.name === spec.pressure ? ['node.kubernetes.io/memory-pressure:NoSchedule'] : [],
    created: created + i * 9 * MIN,
  }));

  const pods: KPod[] = [];
  const workloads: KWorkload[] = [];
  const base = new Map<string, [number, number]>();
  let rr = 0;
  const addPod = (w: WSpec, name: string, node: string | null, idx: number, age: number) => {
    const containers: KContainer[] = w.images.map((image, k) => ({
      name: k === 0 ? (w.name.startsWith('tammena-') || w.name.startsWith('loqta-') ? w.name.replace(/^(tammena|loqta)-/, '') : w.name.split('-')[0]) : `sidecar-${k}`,
      image,
      ready: true,
      restarts: Math.floor(r() * 1.4),
      state: 'running',
      cpuReq: w.req[0],
      memReq: w.req[1],
      memLim: w.lim,
    }));
    const p: KPod = {
      uid: `${spec.info.id}/${w.ns}/${name}`,
      name,
      namespace: w.ns,
      node,
      phase: 'Running',
      status: 'Running',
      owner: { kind: w.kind, name: w.name },
      containers,
      ip: node ? ip(r, 42) : null,
      qos: w.lim && w.req[1] === w.lim ? 'Guaranteed' : w.req[0] || w.req[1] ? 'Burstable' : 'BestEffort',
      created: now - age,
      cpu: 0,
      mem: 0,
      labels: { 'app.kubernetes.io/name': w.name, ...(w.kind === 'StatefulSet' ? { 'statefulset.kubernetes.io/pod-name': name } : {}) },
    };
    const k = 0.75 + r() * 0.5;
    base.set(p.uid, [w.use[0] * k, w.use[1] * (0.85 + r() * 0.3)]);
    p.cpu = Math.round(w.use[0] * k);
    p.mem = Math.round(w.use[1] * k);
    if (spec.crash && w.name === spec.crash.workload && idx === spec.crash.index) {
      const c = p.containers[0];
      Object.assign(c, { ready: false, restarts: 14, state: 'waiting', reason: 'CrashLoopBackOff' });
      p.status = 'CrashLoopBackOff';
      p.cpu = 0;
      p.mem = 0;
      base.set(p.uid, [0, 0]);
    }
    if (spec.pullError && w.name === spec.pullError.workload && idx === spec.pullError.index) {
      const c = p.containers[0];
      Object.assign(c, { ready: false, restarts: 0, state: 'waiting', reason: 'ImagePullBackOff', image: spec.pullError.image });
      p.status = 'ImagePullBackOff';
      p.created = now - 38 * MIN;
      base.set(p.uid, [0, 0]);
    }
    if (spec.pending && w.name === spec.pending.workload && idx === spec.pending.index) {
      p.node = null;
      p.ip = null;
      p.phase = 'Pending';
      p.status = 'Pending';
      p.created = now - 47 * MIN;
      p.containers.forEach((c) => Object.assign(c, { ready: false, state: 'waiting', reason: 'ContainerCreating', restarts: 0 }));
      base.set(p.uid, [0, 0]);
    }
    pods.push(p);
    return p;
  };

  for (const w of spec.workloads) {
    const wAge = (spec.ageDays - Math.floor(r() * Math.min(spec.ageDays, 40))) * DAY;
    if (w.kind === 'DaemonSet') {
      const on = spec.nodes.filter((n) => w.everywhere || !n.cp || !workers.length);
      on.forEach((n, i) => addPod(w, `${w.name}-${suffix(r, 5)}`, n.name, i, wAge - r() * DAY));
      workloads.push({ kind: w.kind, name: w.name, namespace: w.ns, desired: on.length, ready: on.length, upToDate: on.length, images: w.images, selector: { 'app.kubernetes.io/name': w.name }, created: now - wAge, mem: [] });
      continue;
    }
    if (w.kind === 'CronJob') {
      workloads.push({ kind: w.kind, name: w.name, namespace: w.ns, desired: 0, ready: 0, upToDate: 0, images: w.images, selector: {}, created: now - wAge, schedule: w.schedule, lastRun: 0, mem: [] });
      continue;
    }
    const hash = suffix(r, 9 + Math.floor(r() * 2));
    for (let i = 0; i < w.replicas; i++) {
      const node = hosts[(rr++ + (w.kind === 'StatefulSet' ? i : 0)) % hosts.length].name;
      const name = w.kind === 'StatefulSet' ? `${w.name}-${i}` : `${w.name}-${hash}-${suffix(r, 5)}`;
      addPod(w, name, node, i, Math.min(wAge, (1 + r() * 9) * DAY));
    }
    const mine = pods.filter((p) => p.owner?.name === w.name && p.namespace === w.ns);
    workloads.push({
      kind: w.kind,
      name: w.name,
      namespace: w.ns,
      desired: w.replicas,
      ready: mine.filter((p) => p.containers.every((c) => c.ready)).length,
      upToDate: w.replicas,
      images: w.images,
      selector: { 'app.kubernetes.io/name': w.name },
      created: now - wAge,
      mem: [],
    });
  }

  // Static control-plane pods, kubeadm style.
  if (spec.info.distro !== 'k3s')
    for (const n of spec.nodes.filter((x) => x.cp)) {
      for (const [c, use] of [
        ['etcd', [60, 180]],
        ['kube-apiserver', [180, 640]],
        ['kube-controller-manager', [25, 80]],
        ['kube-scheduler', [6, 30]],
      ] as [string, [number, number]][]) {
        const w: WSpec = { ns: 'kube-system', kind: 'Deployment', name: c, replicas: 1, images: [c === 'etcd' ? 'registry.k8s.io/etcd:3.5.15-0' : `registry.k8s.io/${c}:${spec.info.version}`], use, req: [c === 'kube-apiserver' ? 250 : 100, 100] };
        const p = addPod(w, `${c}-${n.name}`, n.name, 0, spec.ageDays * DAY - 2 * HOUR);
        p.owner = null;
        p.ip = nodes.find((x) => x.name === n.name)!.internalIP;
      }
    }

  const services: KService[] = spec.workloads
    .filter((w) => w.svc)
    .map((w) => ({
      name: w.name === 'coredns' ? 'kube-dns' : w.name,
      namespace: w.ns,
      type: w.svc!.type ?? 'ClusterIP',
      headless: !!w.svc!.headless,
      clusterIP: w.svc!.headless ? 'None' : ip(r, 96),
      externalIP: w.svc!.ext,
      ports: w.svc!.port.split(','),
      selector: { 'app.kubernetes.io/name': w.name },
      endpoints: 0,
      created: now - (spec.ageDays - Math.floor(r() * Math.min(10, spec.ageDays))) * DAY,
    }));
  services.unshift({ name: 'kubernetes', namespace: 'default', type: 'ClusterIP', headless: false, clusterIP: '10.96.0.1', ports: ['443/TCP'], selector: {}, endpoints: spec.nodes.filter((n) => n.cp).length, created });

  const nsNames = [...new Set(['default', 'kube-system', 'kube-public', 'kube-node-lease', ...spec.workloads.map((w) => w.ns)])];
  const namespaces = nsNames.map((name, i) => ({ name, phase: 'Active' as const, created: created + i * 3 * MIN }));

  const ingresses: KIngress[] = spec.ingresses.map((g, i) => ({ ...g, created: now - (spec.ageDays - i * 2) * DAY }));

  // Config: only what this cluster's workloads use, plus a CA bundle per namespace.
  const used = new Map<string, string[]>();
  for (const w of spec.workloads)
    for (const c of w.config ?? []) {
      const k = `${w.ns}/${c}`;
      used.set(k, [...(used.get(k) ?? []), w.name]);
    }
  const config: KConfig[] = [];
  for (const c of [...CONFIG, ...spec.extraConfig]) {
    const k = `${c.namespace}/${c.name}`;
    const tls = c.name.endsWith('-tls');
    if (!used.has(k) && !(tls && nsNames.includes(c.namespace) && spec.ingresses.length)) continue;
    config.push({ ...c, usedBy: used.get(k) ?? (tls ? [`ingress/${c.namespace === 'monitoring' ? 'grafana' : c.namespace}`] : []), created: now - Math.floor(r() * spec.ageDays) * DAY - r() * DAY });
  }
  for (const ns of nsNames) config.push({ kind: 'ConfigMap', name: 'kube-root-ca.crt', namespace: ns, keys: ['ca.crt'], usedBy: [], created: created + 5 * MIN });

  const snap: Snapshot = {
    cluster: spec.info,
    at: now,
    namespaces,
    nodes,
    pods,
    workloads,
    services,
    ingresses,
    config,
    events: [],
    history: [],
  };
  const live: Live = { spec, snap, r, base, crashAt: now, pendAt: now, nextEvent: now + 4000, lastCron: Math.floor(now / (2 * MIN)), memSlot: 0 };
  seedEvents(live, now);
  derive(live);
  // The last hour of memory per workload, wandering towards today's value.
  for (const w of workloads) {
    const cur = wlMem(snap, w);
    const drift = (r() - 0.5) * 0.18;
    w.mem = Array.from({ length: 12 }, (_, i) => {
      const k = (11 - i) / 11;
      return Math.max(0, Math.round(cur * (1 - drift * k + (r() - 0.5) * 0.06 * (i < 11 ? 1 : 0))));
    });
    w.mem[11] = cur;
  }
  live.memSlot = Math.floor(now / (5 * MIN));
  // An hour of history, ending at the current values.
  const cpu0 = clusterUse(snap).cpu;
  const mem0 = clusterUse(snap).mem;
  for (let i = 59; i >= 0; i--) {
    const t = Math.floor(now / MIN) * MIN - i * MIN;
    const wave = Math.sin(i / 7) * 3 + Math.sin(i / 2.3) * 1.2;
    snap.history.push({ t, cpu: Math.max(1, cpu0 + wave + (r() - 0.5) * 2.5 + (i > 40 && i < 46 ? 9 : 0)), mem: Math.max(1, mem0 - i * 0.04 + (r() - 0.5) * 0.8) });
  }
  snap.history[snap.history.length - 1] = { t: snap.history[snap.history.length - 1].t, ...clusterUse(snap) };
  return live;
}

export function clusterUse(s: Snapshot) {
  const cap = s.nodes.reduce((a, n) => [a[0] + n.cpuCap, a[1] + n.memCap], [0, 0]);
  const use = s.nodes.reduce((a, n) => [a[0] + n.cpu, a[1] + n.mem], [0, 0]);
  return { cpu: (use[0] / cap[0]) * 100, mem: (use[1] / cap[1]) * 100 };
}

let evSeq = 0;
function event(live: Live, e: Omit<KEvent, 'id' | 'count' | 'first' | 'last'> & { count?: number; first?: number; last?: number }, now: number) {
  const list = live.snap.events;
  const same = list.find((x) => x.reason === e.reason && x.object === e.object && x.namespace === e.namespace && x.message === e.message);
  if (same) {
    same.count += e.count ?? 1;
    same.last = e.last ?? now;
    return;
  }
  list.push({ id: `ev-${++evSeq}`, count: e.count ?? 1, first: e.first ?? now, last: e.last ?? now, ...e });
}

function seedEvents(live: Live, now: number) {
  const { spec, snap } = live;
  if (spec.crash) {
    const p = snap.pods.find((x) => x.status === 'CrashLoopBackOff')!;
    event(live, { type: 'Warning', reason: 'BackOff', kind: 'Pod', object: p.name, namespace: p.namespace, message: `Back-off restarting failed container ${p.containers[0].name} in pod ${p.name}_${p.namespace}`, count: 61, first: now - 52 * MIN, last: now - 40_000 }, now);
    event(live, { type: 'Normal', reason: 'Pulled', kind: 'Pod', object: p.name, namespace: p.namespace, message: `Container image "${p.containers[0].image}" already present on machine`, count: 14, first: now - 53 * MIN, last: now - 70_000 }, now);
    event(live, { type: 'Normal', reason: 'Created', kind: 'Secret', object: 'loqta-db', namespace: p.namespace, message: 'Secret loqta-db updated by vault-secrets-operator (password rotated)', count: 1, first: now - 54 * MIN, last: now - 54 * MIN }, now);
  }
  if (spec.pending) {
    const p = snap.pods.find((x) => x.phase === 'Pending')!;
    event(live, { type: 'Warning', reason: 'FailedScheduling', kind: 'Pod', object: p.name, namespace: p.namespace, message: spec.pending.message, count: 23, first: now - 47 * MIN, last: now - 65_000 }, now);
    event(live, { type: 'Normal', reason: 'ScalingReplicaSet', kind: 'Deployment', object: spec.pending.workload, namespace: p.namespace, message: `Scaled up replica set ${p.name.split('-').slice(0, -1).join('-')} to 2 from 1`, first: now - 47 * MIN, last: now - 47 * MIN }, now);
  }
  if (spec.pressure) {
    event(live, { type: 'Warning', reason: 'EvictionThresholdMet', kind: 'Node', object: spec.pressure, namespace: 'default', message: 'Attempting to reclaim memory', count: 6, first: now - 31 * MIN, last: now - 4 * MIN }, now);
    event(live, { type: 'Normal', reason: 'NodeHasInsufficientMemory', kind: 'Node', object: spec.pressure, namespace: 'default', message: `Node ${spec.pressure} status is now: NodeHasInsufficientMemory`, first: now - 31 * MIN, last: now - 31 * MIN }, now);
    const victim = snap.pods.find((p) => p.node === spec.pressure && p.namespace === 'monitoring' && p.owner?.name === 'promtail');
    if (victim) event(live, { type: 'Warning', reason: 'Evicted', kind: 'Pod', object: victim.name.replace(/-\w+$/, '-q8r2m'), namespace: 'monitoring', message: 'The node was low on resource: memory. Threshold quantity: 500Mi, available: 412Mi.', first: now - 29 * MIN, last: now - 29 * MIN }, now);
  }
  if (spec.pullError) {
    const p = snap.pods.find((x) => x.status === 'ImagePullBackOff')!;
    event(live, { type: 'Warning', reason: 'Failed', kind: 'Pod', object: p.name, namespace: p.namespace, message: `Failed to pull image "${spec.pullError.image}": rpc error: code = NotFound desc = failed to pull and unpack image "${spec.pullError.image}": not found`, count: 9, first: now - 38 * MIN, last: now - 3 * MIN }, now);
    event(live, { type: 'Normal', reason: 'BackOff', kind: 'Pod', object: p.name, namespace: p.namespace, message: `Back-off pulling image "${spec.pullError.image}"`, count: 151, first: now - 37 * MIN, last: now - 20_000 }, now);
  }
  // Ordinary background noise.
  const some = snap.pods.filter((p) => p.owner && p.status === 'Running');
  for (let i = 0; i < 6 && some.length; i++) {
    const p = some[Math.floor(live.r() * some.length)];
    const t = now - (5 + i * 9) * MIN;
    event(live, { type: 'Normal', reason: 'Pulled', kind: 'Pod', object: p.name, namespace: p.namespace, message: `Successfully pulled image "${p.containers[0].image}" in 2.1s (2.1s including waiting). Image size: 187440213 bytes.`, first: t, last: t }, now);
    event(live, { type: 'Normal', reason: 'Started', kind: 'Pod', object: p.name, namespace: p.namespace, message: `Started container ${p.containers[0].name}`, first: t + 900, last: t + 900 }, now);
  }
  const certT = now - 3 * HOUR;
  if (spec.ingresses.length) event(live, { type: 'Normal', reason: 'Issuing', kind: 'Certificate', object: `${spec.ingresses[0].namespace}-tls`, namespace: spec.ingresses[0].namespace, message: 'The certificate has been successfully issued', first: certT, last: certT }, now);
}

function wlMem(s: Snapshot, w: KWorkload) {
  return s.pods.filter((p) => p.namespace === w.namespace && (p.owner?.name === w.name || (w.kind === 'CronJob' && p.owner?.kind === 'Job' && p.owner.name.startsWith(w.name + '-')))).reduce((a, p) => a + p.mem, 0);
}

/** Totals that follow from the pods: node use, workload ready counts, endpoints. */
function derive(live: Live) {
  const s = live.snap;
  for (const n of s.nodes) {
    const mine = s.pods.filter((p) => p.node === n.name);
    const sysCpu = n.cpuCap * 0.03;
    const sysMem = n.memCap * 0.08;
    n.cpu = Math.round(sysCpu + mine.reduce((a, p) => a + p.cpu, 0));
    n.mem = Math.round(sysMem + mine.reduce((a, p) => a + p.mem, 0));
    if (n.pressure.includes('MemoryPressure')) n.mem = Math.round(n.memCap * (0.9 + live.r() * 0.025));
  }
  for (const w of s.workloads) {
    if (w.kind === 'CronJob') continue;
    const mine = s.pods.filter((p) => p.owner?.name === w.name && p.namespace === w.namespace);
    w.ready = mine.filter((p) => p.phase === 'Running' && p.containers.every((c) => c.ready)).length;
  }
  for (const sv of s.services) {
    const name = sv.selector['app.kubernetes.io/name'];
    if (!name) continue;
    sv.endpoints = s.pods.filter((p) => p.namespace === sv.namespace && p.labels['app.kubernetes.io/name'] === name && p.phase === 'Running' && p.containers.every((c) => c.ready)).length;
  }
}

function step(live: Live, now: number) {
  const s = live.snap;
  const r = live.r;
  for (const p of s.pods) {
    const b = live.base.get(p.uid);
    if (!b || p.phase !== 'Running' || p.status !== 'Running') continue;
    p.cpu = Math.max(1, Math.round(p.cpu + (b[0] - p.cpu) * 0.25 + (r() - 0.5) * b[0] * 0.35));
    p.mem = Math.max(4, Math.round(p.mem + (b[1] - p.mem) * 0.2 + (r() - 0.5) * b[1] * 0.04));
  }
  // The crash loop: a restart about every 20 s (the real back-off grows to 5 min).
  const crash = s.pods.find((p) => p.status === 'CrashLoopBackOff');
  if (crash && now - live.crashAt > 20_000) {
    live.crashAt = now;
    crash.containers[0].restarts++;
    event(live, { type: 'Normal', reason: 'Pulled', kind: 'Pod', object: crash.name, namespace: crash.namespace, message: `Container image "${crash.containers[0].image}" already present on machine` }, now);
    event(live, { type: 'Warning', reason: 'BackOff', kind: 'Pod', object: crash.name, namespace: crash.namespace, message: s.events.find((e) => e.reason === 'BackOff' && e.object === crash.name)!.message, count: 3 }, now);
  }
  const pend = s.pods.find((p) => p.phase === 'Pending' && !p.owner?.name.includes('reminders'));
  if (pend && live.spec.pending && now - live.pendAt > 30_000) {
    live.pendAt = now;
    event(live, { type: 'Warning', reason: 'FailedScheduling', kind: 'Pod', object: pend.name, namespace: pend.namespace, message: live.spec.pending.message }, now);
  }
  const pull = s.pods.find((p) => p.status === 'ImagePullBackOff');
  if (pull && live.spec.pullError && now - live.crashAt > 15_000) {
    live.crashAt = now;
    event(live, { type: 'Normal', reason: 'BackOff', kind: 'Pod', object: pull.name, namespace: pull.namespace, message: `Back-off pulling image "${live.spec.pullError.image}"`, count: 2 }, now);
  }

  // CronJob runs on its real schedule: every 2 minutes.
  const cron = s.workloads.find((w) => w.kind === 'CronJob');
  const slot = Math.floor(now / (2 * MIN));
  if (cron && slot !== live.lastCron) {
    live.lastCron = slot;
    const spec = live.spec.workloads.find((w) => w.name === cron.name)!;
    const job = `${cron.name}-${Math.floor((slot * 2 * MIN) / MIN)}`;
    const workers = s.nodes.filter((n) => !n.roles.includes('control-plane') || n.roles.includes('worker'));
    const node = workers[slot % workers.length].name;
    const p: KPod = {
      uid: `${s.cluster.id}/${cron.namespace}/${job}`,
      name: `${job}-${suffix(r, 5)}`,
      namespace: cron.namespace,
      node,
      phase: 'Running',
      status: 'Running',
      owner: { kind: 'Job', name: job },
      containers: [{ name: 'reminders', image: spec.images[0], ready: true, restarts: 0, state: 'running', cpuReq: spec.req[0], memReq: spec.req[1] }],
      ip: ip(r, 42),
      qos: 'Burstable',
      created: now,
      cpu: spec.use[0],
      mem: spec.use[1],
      labels: { 'job-name': job },
    };
    live.base.set(p.uid, spec.use);
    s.pods.push(p);
    cron.lastRun = now;
    cron.ready = 1;
    event(live, { type: 'Normal', reason: 'SuccessfulCreate', kind: 'CronJob', object: cron.name, namespace: cron.namespace, message: `Created job ${job}` }, now);
    event(live, { type: 'Normal', reason: 'Started', kind: 'Pod', object: p.name, namespace: p.namespace, message: 'Started container reminders' }, now);
  }
  for (const p of s.pods)
    if (p.owner?.kind === 'Job' && p.phase === 'Running' && now - p.created > 9_000) {
      p.phase = 'Succeeded';
      p.status = 'Completed';
      p.cpu = 0;
      p.mem = 0;
      p.containers[0] = { ...p.containers[0], ready: false, state: 'terminated', reason: 'Completed' };
      live.base.delete(p.uid);
      if (cron) cron.ready = 0;
      event(live, { type: 'Normal', reason: 'Completed', kind: 'Job', object: p.owner.name, namespace: p.namespace, message: 'Job completed' }, now);
    }
  // Keep the last three finished jobs, like successfulJobsHistoryLimit.
  const done = s.pods.filter((p) => p.owner?.kind === 'Job' && p.phase === 'Succeeded').sort((a, b) => b.created - a.created);
  for (const p of done.slice(3)) s.pods.splice(s.pods.indexOf(p), 1);

  derive(live);
  const slot5 = Math.floor(now / (5 * MIN));
  for (const w of s.workloads) {
    if (slot5 !== live.memSlot) {
      w.mem.push(0);
      if (w.mem.length > 12) w.mem.shift();
    }
    w.mem[w.mem.length - 1] = wlMem(s, w);
  }
  live.memSlot = slot5;
  const u = clusterUse(s);
  const m = Math.floor(now / MIN) * MIN;
  const last = s.history[s.history.length - 1];
  if (last.t === m) Object.assign(last, u);
  else {
    s.history.push({ t: m, ...u });
    if (s.history.length > 60) s.history.shift();
  }
  // Drop events older than an hour, as the API server does by default.
  s.events = s.events.filter((e) => now - e.last < HOUR);
  s.at = now;
}

const clone = (s: Snapshot): Snapshot => structuredClone(s);

// ---------------------------------------------------------------------------
// Logs

const LOG_GEN: [RegExp, (r: () => number, t: number, p: KPod) => LogLine][] = [
  [/^(tammena-web|loqta-api)/, (r, t, p) => {
    const paths = p.name.startsWith('tammena') ? ['/api/v1/appointments?clinic=4', '/api/v1/patients/8812', '/api/v1/schedule/today', '/livewire/update', '/api/v1/invoices?status=open', '/healthz'] : ['/api/v1/listings?city=cairo', '/api/v1/listings/3391', '/api/v1/leads', '/api/v1/agents/me', '/healthz'];
    const path = paths[Math.floor(r() * paths.length)];
    const code = path === '/healthz' ? 200 : r() < 0.04 ? 422 : r() < 0.015 ? 500 : 200;
    return { t, level: code >= 500 ? 'error' : code >= 400 ? 'warn' : 'info', text: `10.42.${1 + Math.floor(r() * 5)}.${10 + Math.floor(r() * 200)} - - "${path === '/healthz' ? 'GET' : r() < 0.7 ? 'GET' : 'POST'} ${path} HTTP/1.1" ${code} ${200 + Math.floor(r() * 4000)} ${(0.01 + r() * 0.2).toFixed(3)}s` };
  }],
  [/^(tammena-queue|loqta-worker)/, (r, t, p) => {
    const jobs = p.name.startsWith('tammena') ? ['App\\Jobs\\SendWhatsAppReminder', 'App\\Jobs\\SyncClinicCalendar', 'App\\Jobs\\GenerateInvoicePdf'] : ['App\\Jobs\\MatchLeadToListings', 'App\\Jobs\\SendWhatsAppTemplate', 'App\\Jobs\\RefreshListingIndex'];
    const j = jobs[Math.floor(r() * jobs.length)];
    const done = r() < 0.5;
    return { t, level: 'info', text: `[${new Date(t).toISOString().slice(0, 19).replace('T', ' ')}] production.INFO: ${done ? 'Processed' : 'Processing'}: ${j} ${done ? `(${Math.floor(20 + r() * 900)}ms)` : ''}` };
  }],
  [/^tammena-reverb/, (r, t) => ({ t, level: 'info', text: `  Connection Established ............. ${Math.floor(1e8 + r() * 9e8)}.${Math.floor(1e8 + r() * 9e8)}  private-clinic.${1 + Math.floor(r() * 10)}` })],
  [/-db-\d/, (r, t) => {
    const l = [`checkpoint complete: wrote ${Math.floor(80 + r() * 900)} buffers (${(r() * 3).toFixed(1)}%); write=${(r() * 30).toFixed(3)} s`, `automatic vacuum of table "app.public.sessions": index scans: 1`, 'checkpoint starting: time', `duration: ${(200 + r() * 900).toFixed(3)} ms  statement: SELECT … FROM appointments WHERE clinic_id = $1`];
    return { t, level: 'info', text: `${new Date(t).toISOString().replace('T', ' ').slice(0, 23)} UTC [${Math.floor(100 + r() * 900)}] LOG:  ${l[Math.floor(r() * l.length)]}` };
  }],
  [/^ingress-nginx/, (r, t) => {
    const host = ['app.tammena.example', 'api.loqta.example', 'grafana.ops.example'][Math.floor(r() * 3)];
    return { t, level: 'info', text: `10.20.0.${2 + Math.floor(r() * 200)} - - "GET / HTTP/2.0" 200 ${300 + Math.floor(r() * 9000)} "-" "Mozilla/5.0" 38 0.0${Math.floor(r() * 90)} [${host.split('.')[1]}-${host.split('.')[0] === 'app' ? 'tammena-web' : host.split('.')[0] === 'api' ? 'loqta-api' : 'grafana'}-80] ${host}` };
  }],
  [/^clickhouse/, (r, t) => ({ t, level: 'info', text: `${new Date(t).toISOString().slice(0, 23)} [ ${Math.floor(100 + r() * 900)} ] {} <Information> executeQuery: Read ${Math.floor(r() * 9e6)} rows, ${(r() * 900).toFixed(2)} MiB in ${(r() * 2).toFixed(3)} sec.` })],
  [/^coredns/, (r, t) => ({ t, level: 'info', text: `[INFO] 10.42.${Math.floor(r() * 5)}.${Math.floor(r() * 200)}:${40000 + Math.floor(r() * 20000)} - ${Math.floor(r() * 65535)} "A IN ${['tammena-db-rw', 'loqta-db-rw', 'tammena-redis', 'kubernetes.default'][Math.floor(r() * 4)]}.svc.cluster.local. udp 64 false 1232" NOERROR qr,aa,rd 106 0.000${Math.floor(100 + r() * 800)}s` })],
];

const genericLog = (r: () => number, t: number, p: KPod): LogLine => {
  const msgs = ['reconcile complete', 'sync loop finished', 'scrape ok', 'heartbeat', 'watch event received', 'lease renewed'];
  return { t, level: 'info', text: `ts=${new Date(t).toISOString()} level=info component=${p.owner?.name ?? p.name.split('-')[0]} msg="${msgs[Math.floor(r() * msgs.length)]}" duration=${(r() * 40).toFixed(1)}ms` };
};

function crashRun(t: number): LogLine[] {
  const ts = (k: number) => `[${new Date(t + k).toISOString().slice(0, 19).replace('T', ' ')}]`;
  return [
    { t: t, level: 'info', text: `${ts(0)} production.INFO: Worker starting, queue=default,whatsapp tries=3` },
    { t: t + 300, level: 'info', text: `${ts(300)} production.INFO: Connecting to database loqta-db-rw:5432` },
    { t: t + 1400, level: 'error', text: `${ts(1400)} production.ERROR: SQLSTATE[08006] [7] connection to server at "loqta-db-rw" (10.96.44.12), port 5432 failed: FATAL:  password authentication failed for user "loqta"` },
    { t: t + 1410, level: 'error', text: '#0 /app/vendor/laravel/framework/src/Illuminate/Database/Connectors/Connector.php(65): PDO->__construct()' },
    { t: t + 1420, level: 'error', text: '#1 /app/vendor/laravel/framework/src/Illuminate/Database/Connectors/PostgresConnector.php(37): Connector->createConnection()' },
    { t: t + 1430, level: 'error', text: '#2 /app/vendor/laravel/framework/src/Illuminate/Queue/Worker.php(171): ...' },
    { t: t + 1500, level: 'warn', text: `${ts(1500)} production.WARNING: Worker exiting with code 1` },
  ];
}

// ---------------------------------------------------------------------------

export class MockSource implements ClusterSource {
  readonly canWrite = false;
  private live = new Map<string, Live>();

  private get(id: string) {
    let l = this.live.get(id);
    if (!l) {
      const spec = SPECS.find((s) => s.info.id === id);
      if (!spec) throw new Error(`no cluster ${id}`);
      l = build(spec, Date.now());
      this.live.set(id, l);
    }
    return l;
  }

  async clusters() {
    return SPECS.map((s) => s.info);
  }

  watch(cluster: string, onSnapshot: (s: Snapshot) => void) {
    const live = this.get(cluster);
    onSnapshot(clone(live.snap));
    let paused = false;
    const t = window.setInterval(() => {
      if (paused) return;
      step(live, Date.now());
      onSnapshot(clone(live.snap));
    }, 2000);
    const vis = () => (paused = document.hidden);
    document.addEventListener('visibilitychange', vis);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', vis);
    };
  }

  logs(cluster: string, ref: PodRef, onLine: (l: LogLine) => void, opts: { tail?: number; previous?: boolean } = {}) {
    const live = this.get(cluster);
    const pod = live.snap.pods.find((p) => p.namespace === ref.namespace && p.name === ref.pod);
    const r = rng(ref.pod.length * 131 + ref.container.length);
    const now = Date.now();
    if (!pod) {
      onLine({ t: now, level: 'error', text: `pods "${ref.pod}" not found` });
      return () => {};
    }
    const c = pod.containers.find((x) => x.name === ref.container) ?? pod.containers[0];
    if (pod.phase === 'Pending') {
      onLine({ t: now, level: 'warn', text: `container "${c.name}" in pod "${pod.name}" is waiting to start: ContainerCreating` });
      return () => {};
    }
    if (c.reason === 'ImagePullBackOff') {
      onLine({ t: now, level: 'warn', text: `container "${c.name}" in pod "${pod.name}" is waiting to start: trying and failing to pull image` });
      return () => {};
    }
    if (c.reason === 'CrashLoopBackOff') {
      // Current instance has already exited; previous shows the same failure.
      // The last two runs of the container, each ending in the same failure.
      [...crashRun(now - (opts.previous ? 46_000 : 26_000)), ...crashRun(now - (opts.previous ? 26_000 : 6_000))].forEach(onLine);
      let k = 0;
      const t = window.setInterval(() => {
        k++;
        if (k % 5 === 0) crashRun(Date.now()).forEach(onLine);
      }, 4000);
      return () => window.clearInterval(t);
    }
    if (pod.phase === 'Succeeded')
      [
        'Sending reminders for appointments starting in the next 24h',
        `Found ${12 + Math.floor(r() * 30)} appointments across ${4 + Math.floor(r() * 6)} clinics`,
        `Queued ${12 + Math.floor(r() * 30)} WhatsApp template messages`,
        'Done in 2.4s',
      ].forEach((text, i) => onLine({ t: pod.created + i * 600, level: 'info', text }));
    if (pod.phase === 'Succeeded') return () => {};
    const gen = LOG_GEN.find(([re]) => re.test(pod.name))?.[1] ?? genericLog;
    const tail = opts.tail ?? 60;
    for (let i = tail; i > 0; i--) onLine(gen(r, now - i * (900 + r() * 1800), pod));
    let alive = true;
    const tick = () => {
      if (!alive) return;
      onLine(gen(r, Date.now(), pod));
      timer = window.setTimeout(tick, 500 + r() * 1700);
    };
    let timer = window.setTimeout(tick, 800);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }
}
