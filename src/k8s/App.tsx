import { useCallback, useEffect, useState } from 'react';
import { Nav, TABS, type Tab } from './Nav';
import { PodDrawer } from './PodDrawer';
import { useClusters, useSnapshot } from './useCluster';
import { OverviewPage } from './pages/OverviewPage';
import { NodesPage } from './pages/NodesPage';
import { WorkloadsPage } from './pages/WorkloadsPage';
import { NetworkPage } from './pages/NetworkPage';
import { ConfigPage } from './pages/ConfigPage';
import { EventsPage } from './pages/EventsPage';
import { inNs } from './fmt';

const tabFromHash = (): Tab => TABS.find((t) => t.toLowerCase() === location.hash.slice(1)) ?? 'Overview';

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
  const snap = useSnapshot(cluster);
  const [ns, setNs] = useState('all');
  const [tab, setTabState] = useState<Tab>(tabFromHash);
  const [pod, setPod] = useState<string | null>(null);
  const [node, setNode] = useState<string | null>(null);
  const wide = useMedia('(min-width: 1200px)');

  const setTab = useCallback((t: Tab) => {
    setTabState(t);
    const h = t === 'Overview' ? '' : t.toLowerCase();
    if (location.hash.slice(1) !== h) history.replaceState(null, '', h ? `#${h}` : location.pathname + location.search);
    window.scrollTo(0, 0);
  }, []);
  useEffect(() => {
    const on = () => setTabState(tabFromHash());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  const openNode = (n: string) => {
    setPod(null);
    setNode(n);
    setTab('Nodes');
  };
  const pickCluster = (id: string) => {
    setCluster(id);
    setNs('all');
    setPod(null);
    setNode(null);
  };

  const warnings = snap ? inNs(snap.events, ns).filter((e) => e.type === 'Warning').length : 0;

  return (
    <div className={`app k8s ${wide ? 'wide' : 'narrow'} paged`}>
      <Nav tab={tab} onTab={setTab} clusters={clusters} cluster={cluster} onCluster={pickCluster} ns={ns} onNs={setNs} snap={snap} onPod={setPod} badges={{ Events: warnings }} />
      {!snap ? (
        <main className="page">
          <p className="muted loading">Connecting to {cluster}…</p>
        </main>
      ) : (
        <main className="page" key={`${tab}-${cluster}`}>
          {tab === 'Overview' && <OverviewPage s={snap} ns={ns} onPod={setPod} onNode={openNode} onTab={setTab} />}
          {tab === 'Nodes' && <NodesPage s={snap} sel={node} onSel={setNode} onPod={setPod} />}
          {tab === 'Workloads' && <WorkloadsPage s={snap} ns={ns} onPod={setPod} />}
          {tab === 'Network' && <NetworkPage s={snap} ns={ns} />}
          {tab === 'Config' && <ConfigPage s={snap} ns={ns} />}
          {tab === 'Events' && <EventsPage s={snap} ns={ns} onPod={setPod} onNode={openNode} />}
        </main>
      )}
      {snap && pod && <PodDrawer snap={snap} uid={pod} onClose={() => setPod(null)} onNode={openNode} />}
    </div>
  );
}
