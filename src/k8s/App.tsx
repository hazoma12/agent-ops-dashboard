import { useEffect, useMemo, useRef, useState } from 'react';
import type { AgentStatus } from '../data/model';
import { Nav } from './Nav';
import { PodDrawer } from './PodDrawer';
import { NodeDrawer } from './NodeDrawer';
import { useClusters, useSnapshot } from './useCluster';
import { ClusterCity } from './home/ClusterCity';
import { ClusterCpu, LiveEvents, MemoryGauge, NamespaceMemory, NodeLoad, Overview, WorkloadCard } from './home/Panels';
import { slotsFor } from './home/slots';
import type { Snapshot } from './types';

function useMedia(q: string) {
  const [on, setOn] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const f = () => setOn(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [q]);
  return on;
}

export default function K8sApp() {
  const clusters = useClusters();
  const [cluster, setCluster] = useState(() => new URLSearchParams(location.search).get('cluster') ?? 'prod-eu-1');
  const latest = useSnapshot(cluster);
  const [live, setLive] = useState(true);
  const frozen = useRef<Snapshot | null>(null);
  if (live || !frozen.current || frozen.current.cluster.id !== cluster) frozen.current = latest;
  const snap = frozen.current;
  const [pod, setPod] = useState<string | null>(null);
  const [node, setNode] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<AgentStatus | null>(null);
  const [alertAt, setAlertAt] = useState(0.85);
  const wide = useMedia('(min-width: 1200px)');

  // Keep each workload on its tower between updates.
  const placed = useRef(new Map<string, string>());
  const slots = useMemo(() => {
    if (!snap) return [];
    const r = slotsFor(snap, placed.current);
    placed.current = r.byWorkload;
    return r.slots;
  }, [snap]);

  const pickCluster = (id: string) => {
    placed.current = new Map();
    setCluster(id);
    setPod(null);
    setNode(null);
    setSelected(null);
    setFocus(null);
  };
  const openPod = (uid: string) => {
    setNode(null);
    setPod(uid);
  };
  const openNode = (n: string) => {
    setPod(null);
    setNode(n);
  };

  const card = slots.find((x) => x.id === selected && x.w) ?? slots.find((x) => x.id === 'support' && x.w) ?? slots.find((x) => x.w);

  return (
    <div className={`app k8s ${wide ? 'wide' : 'narrow'}`}>
      <Nav clusters={clusters} cluster={cluster} onCluster={pickCluster} snap={snap} onPod={openPod} />
      {!snap ? (
        <p className="muted loading">Connecting to {cluster}…</p>
      ) : (
        <>
          <ClusterCity key={cluster} snap={snap} slots={slots} live={live} onLive={() => setLive((v) => !v)} selected={selected} onSelect={setSelected} onPod={openPod} wide={wide} focus={focus} />
          <aside className="side" aria-label="Summary">
            <div className="ov">
              <Overview s={snap} slots={slots} focus={focus} onFocus={setFocus} />
            </div>
            <ClusterCpu s={snap} />
            <div className="pair">
              {card && <WorkloadCard s={snap} slot={card} onPod={openPod} key={card.w!.namespace + card.w!.name} />}
              <MemoryGauge s={snap} alertAt={alertAt} onAlert={(by) => setAlertAt((v) => Math.min(0.95, Math.max(0.5, Math.round((v + by) * 100) / 100)))} />
            </div>
            <LiveEvents s={snap} onPod={openPod} onNode={openNode} />
          </aside>
          <div className="bottom">
            <NodeLoad s={snap} onNode={openNode} />
            <NamespaceMemory s={snap} />
          </div>
        </>
      )}
      {snap && pod && <PodDrawer snap={snap} uid={pod} onClose={() => setPod(null)} onNode={openNode} />}
      {snap && node && <NodeDrawer snap={snap} name={node} onClose={() => setNode(null)} onPod={openPod} />}
    </div>
  );
}
