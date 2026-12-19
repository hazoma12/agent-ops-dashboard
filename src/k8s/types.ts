// The shape of a cluster as the console sees it. These are trimmed views
// of the Kubernetes objects (v1 Node, Pod, apps/v1 workloads, Service,
// networking.k8s.io/v1 Ingress, ConfigMap, Secret, events.k8s.io/v1 Event),
// so a backend can fill them straight from the API.

export interface ClusterInfo {
  id: string;
  name: string;
  /** kubeconfig context or in-cluster name. */
  context: string;
  version: string;
  distro: string;
  region: string;
}

export interface Condition {
  type: string;
  ok: boolean;
}

export interface KNode {
  name: string;
  roles: ('control-plane' | 'worker')[];
  ready: boolean;
  /** Condition types that are set but shouldn't be (MemoryPressure, DiskPressure, PIDPressure). */
  pressure: string[];
  unschedulable: boolean;
  zone: string;
  instance: string;
  kubelet: string;
  os: string;
  runtime: string;
  internalIP: string;
  /** Allocatable CPU in millicores and memory in MiB. */
  cpuCap: number;
  memCap: number;
  podCap: number;
  /** Usage from metrics-server. */
  cpu: number;
  mem: number;
  taints: string[];
  created: number;
}

export type PodPhase = 'Running' | 'Pending' | 'Succeeded' | 'Failed';

export interface KContainer {
  name: string;
  image: string;
  ready: boolean;
  restarts: number;
  state: 'running' | 'waiting' | 'terminated';
  /** Waiting or terminated reason, like CrashLoopBackOff or Completed. */
  reason?: string;
  cpuReq: number;
  memReq: number;
  memLim?: number;
}

export interface Owner {
  kind: WorkloadKind;
  name: string;
}

export interface KPod {
  uid: string;
  name: string;
  namespace: string;
  node: string | null;
  phase: PodPhase;
  /** What kubectl shows in STATUS: Running, Pending, CrashLoopBackOff, Completed... */
  status: string;
  owner: Owner | null;
  containers: KContainer[];
  ip: string | null;
  qos: 'Guaranteed' | 'Burstable' | 'BestEffort';
  created: number;
  cpu: number;
  mem: number;
  labels: Record<string, string>;
}

export type WorkloadKind = 'Deployment' | 'StatefulSet' | 'DaemonSet' | 'CronJob' | 'Job';

export interface KWorkload {
  kind: WorkloadKind;
  name: string;
  namespace: string;
  desired: number;
  ready: number;
  upToDate: number;
  images: string[];
  selector: Record<string, string>;
  created: number;
  /** Memory of all its pods in MiB, oldest first, one point every 5 minutes for the last hour. */
  mem: number[];
  /** CronJob only. */
  schedule?: string;
  lastRun?: number;
}

export interface KService {
  name: string;
  namespace: string;
  type: 'ClusterIP' | 'NodePort' | 'LoadBalancer';
  headless: boolean;
  clusterIP: string;
  externalIP?: string;
  ports: string[];
  selector: Record<string, string>;
  /** Ready endpoints right now. */
  endpoints: number;
  created: number;
}

export interface IngressRule {
  host: string;
  path: string;
  service: string;
  port: number;
}

export interface KIngress {
  name: string;
  namespace: string;
  className: string;
  rules: IngressRule[];
  tls: boolean;
  address: string;
  created: number;
}

export interface KConfig {
  kind: 'ConfigMap' | 'Secret';
  name: string;
  namespace: string;
  /** Key names only. Values never leave the backend in read-only mode. */
  keys: string[];
  type?: string;
  /** Workloads that mount or reference it. */
  usedBy: string[];
  created: number;
}

export interface KEvent {
  id: string;
  type: 'Normal' | 'Warning';
  reason: string;
  kind: string;
  object: string;
  namespace: string;
  message: string;
  count: number;
  first: number;
  last: number;
}

export interface KNamespace {
  name: string;
  phase: 'Active' | 'Terminating';
  created: number;
}

export interface Snapshot {
  cluster: ClusterInfo;
  at: number;
  namespaces: KNamespace[];
  nodes: KNode[];
  pods: KPod[];
  workloads: KWorkload[];
  services: KService[];
  ingresses: KIngress[];
  config: KConfig[];
  events: KEvent[];
  /** Cluster CPU and memory use as % of allocatable, oldest first, one point a minute. */
  history: { t: number; cpu: number; mem: number }[];
}

export interface LogLine {
  t: number;
  text: string;
  level: 'info' | 'warn' | 'error';
}

export interface PodRef {
  namespace: string;
  pod: string;
  container: string;
}
