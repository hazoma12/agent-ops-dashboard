import { useEffect, useState } from 'react';
import type { ClusterSource } from './source';
import { MockSource } from './mock';
import type { ClusterInfo, LogLine, PodRef, Snapshot } from './types';

/** The one place that picks the data source. Swap in ApiSource for a real backend. */
export const source: ClusterSource = new MockSource();

export function useClusters() {
  const [list, setList] = useState<ClusterInfo[]>([]);
  useEffect(() => {
    source.clusters().then(setList);
  }, []);
  return list;
}

export function useSnapshot(cluster: string) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  useEffect(() => {
    setSnap(null);
    return source.watch(cluster, setSnap);
  }, [cluster]);
  return snap?.cluster.id === cluster ? snap : null;
}

/** Follows a container's log, keeping the last 500 lines. */
export function useLogs(cluster: string, ref: PodRef | null, previous: boolean) {
  const [lines, setLines] = useState<LogLine[]>([]);
  const key = ref ? `${ref.namespace}/${ref.pod}/${ref.container}/${previous}` : '';
  useEffect(() => {
    setLines([]);
    if (!ref) return;
    let buf: LogLine[] = [];
    let raf = 0;
    const flush = () => {
      raf = 0;
      const chunk = buf;
      buf = [];
      setLines((l) => [...l, ...chunk].slice(-500));
    };
    const stop = source.logs(cluster, ref, (l) => {
      buf.push(l);
      if (!raf) raf = requestAnimationFrame(flush);
    }, { previous });
    return () => {
      stop();
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cluster, key]);
  return lines;
}
