import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Search, Server } from 'lucide-react';
import { Logo } from '../components/Nav';
import { podTone } from './fmt';
import type { ClusterInfo, Snapshot } from './types';

interface Props {
  clusters: ClusterInfo[];
  cluster: string;
  onCluster: (id: string) => void;
  snap: Snapshot | null;
  onPod: (uid: string) => void;
}

export function Nav({ clusters, cluster, onCluster, snap, onPod }: Props) {
  const [pop, setPop] = useState<'cluster' | 'search' | null>(null);
  const [q, setQ] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (pop === 'search') inputRef.current?.focus();
    if (!pop) return;
    const close = (e: Event) => {
      if (!(e.target as HTMLElement).closest('.nav-pop, .nav-right .round, .ctx')) setPop(null);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setPop(null);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [pop]);
  const term = q.trim().toLowerCase();
  const hits = snap && term ? snap.pods.filter((p) => p.name.includes(term) || p.namespace.includes(term)).slice(0, 8) : [];
  const cur = clusters.find((c) => c.id === cluster);
  return (
    <header className="nav k-nav">
      <a className="logo" href="#" aria-label="Cluster console home" onClick={(e) => e.preventDefault()}>
        <Logo />
      </a>
      <button type="button" className="ctx" aria-expanded={pop === 'cluster'} aria-label={`Cluster ${cur?.name ?? cluster}. Change cluster`} onClick={() => setPop(pop === 'cluster' ? null : 'cluster')}>
        <Server size={15} strokeWidth={1.8} />
        <span className="ctx-name">{cur?.name ?? cluster}</span>
        <span className="ctx-ver">{cur?.version}</span>
        <ChevronDown size={14} />
      </button>
      {snap && (
        <p className="k-sum" aria-live="polite">
          <span>{snap.nodes.length} nodes</span>
          <span>{snap.namespaces.length} namespaces</span>
          <span>{snap.cluster.distro} {snap.cluster.version}</span>
        </p>
      )}
      <div className="nav-right">
        <span className="ro-pill" title="This preview only reads from the cluster">
          Read-only
        </span>
        <button type="button" className="round" aria-label="Find a pod" aria-expanded={pop === 'search'} onClick={() => setPop(pop === 'search' ? null : 'search')}>
          <Search size={17} strokeWidth={1.7} />
        </button>
        <span className="avatar" role="img" aria-label="Your account">
          H
        </span>
        {pop === 'search' && (
          <div className="nav-pop search-pop">
            <label className="search-field">
              <Search size={15} strokeWidth={1.7} />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Find a pod or namespace"
                aria-label="Find a pod"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && hits[0]) {
                    onPod(hits[0].uid);
                    setPop(null);
                  }
                }}
              />
            </label>
            <ul>
              {hits.map((p) => (
                <li key={p.uid}>
                  <button
                    type="button"
                    onClick={() => {
                      onPod(p.uid);
                      setPop(null);
                    }}
                  >
                    <span className={`dot ${podTone(p) === 'ok' ? 'running' : podTone(p) === 'bad' ? 'failed' : podTone(p) === 'pending' ? 'approval' : 'idle'}`} />
                    <span className="hit-name">{p.name}</span>
                    <em>{p.namespace}</em>
                  </button>
                </li>
              ))}
              {term && !hits.length && <li className="empty">No pod matches “{q}”.</li>}
              {!term && <li className="empty">Type part of a pod name.</li>}
            </ul>
          </div>
        )}
      </div>
      {pop === 'cluster' && (
        <div className="nav-pop ctx-pop" role="dialog" aria-label="Clusters">
          <p className="pop-title">Clusters</p>
          <ul>
            {clusters.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className={c.id === cluster ? 'on' : ''}
                  onClick={() => {
                    onCluster(c.id);
                    setPop(null);
                  }}
                >
                  <span className="ctx-row">
                    <b>{c.name}</b>
                    <em>
                      {c.distro} · {c.version} · {c.region}
                    </em>
                  </span>
                  {c.id === cluster && <Check size={15} />}
                </button>
              </li>
            ))}
          </ul>
          <p className="pop-foot">Clusters come from the backend's kubeconfig or in-cluster ServiceAccount.</p>
        </div>
      )}
    </header>
  );
}
