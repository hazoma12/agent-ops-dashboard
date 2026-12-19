// Everything the console reads goes through this interface, so the sample
// data can be swapped for a real backend without touching the screens.
import type { ClusterInfo, LogLine, PodRef, Snapshot } from './types';

export interface ClusterSource {
  /** Clusters this user may open. */
  clusters(): Promise<ClusterInfo[]>;
  /**
   * Follow one cluster. Calls back with a full snapshot first, then again
   * each time something changes. Returns a function that stops it.
   */
  watch(cluster: string, onSnapshot: (s: Snapshot) => void, onError?: (e: Error) => void): () => void;
  /** Follow a container's log: some recent lines, then new ones as they come. */
  logs(cluster: string, ref: PodRef, onLine: (l: LogLine) => void, opts?: { tail?: number; previous?: boolean }): () => void;
  /** Read-only preview: actions report false, and the UI keeps them disabled. */
  readonly canWrite: boolean;
}

/**
 * Sketch of the client for the real backend (see README, "Real cluster").
 * The backend keeps informers on the Kubernetes API and pushes snapshots
 * and log lines over server-sent events. Not wired up in this preview.
 */
export class ApiSource implements ClusterSource {
  readonly canWrite = false;
  constructor(private base = '/api') {}

  async clusters() {
    const r = await fetch(`${this.base}/clusters`, { credentials: 'same-origin' });
    if (!r.ok) throw new Error(`clusters: ${r.status}`);
    return (await r.json()) as ClusterInfo[];
  }

  watch(cluster: string, onSnapshot: (s: Snapshot) => void, onError?: (e: Error) => void) {
    const es = new EventSource(`${this.base}/clusters/${encodeURIComponent(cluster)}/watch`);
    es.addEventListener('snapshot', (e) => onSnapshot(JSON.parse((e as MessageEvent).data)));
    es.onerror = () => onError?.(new Error('watch stream interrupted, retrying'));
    return () => es.close();
  }

  logs(cluster: string, ref: PodRef, onLine: (l: LogLine) => void, opts: { tail?: number; previous?: boolean } = {}) {
    const q = new URLSearchParams({ container: ref.container, tail: String(opts.tail ?? 200), previous: String(!!opts.previous) });
    const es = new EventSource(`${this.base}/clusters/${encodeURIComponent(cluster)}/namespaces/${ref.namespace}/pods/${ref.pod}/logs?${q}`);
    es.onmessage = (e) => onLine(JSON.parse(e.data));
    return () => es.close();
  }
}
