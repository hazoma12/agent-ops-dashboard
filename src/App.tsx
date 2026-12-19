import { useEffect, useState } from 'react';
import { CityView } from './city/CityView';
import { Nav } from './components/Nav';
import { AgentCard, Budget, LiveTasks, Overview, SuccessRate } from './components/Panels';
import { Latency, Spend } from './components/Bottom';
import { useLive } from './data/useLive';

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

export default function App() {
  const [s, dispatch] = useLive();
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<'running' | 'failed' | 'idle' | 'approval' | null>(null);
  const [tab, setTab] = useState('Overview');
  const [toast, setToast] = useState<string | null>(null);
  const wide = useMedia('(min-width: 1200px)');

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const cardAgent = s.agents.find((a) => a.id === (selected ?? 'support'))!;

  return (
    <div className={`app ${wide ? 'wide' : 'narrow'}`}>
      <Nav
        agents={s.agents}
        notices={s.notices}
        tab={tab}
        onTab={(t) => {
          setTab(t);
          if (t !== 'Overview') setToast(`${t} isn't built in this preview yet. Overview is live.`);
        }}
        onPick={(id) => setSelected(id)}
        onDismiss={(id) => dispatch({ type: 'dismiss', id })}
      />
      <CityView agents={s.agents} live={s.live} selected={selected} onSelect={setSelected} dispatch={dispatch} wide={wide} focus={focus} />
      <aside className="side" aria-label="Summary">
        <div className="ov">
          <Overview s={s} focus={focus} onFocus={setFocus} />
        </div>
        <SuccessRate s={s} />
        <div className="pair">
          <AgentCard agent={cardAgent} key={cardAgent.id} />
          <Budget s={s} dispatch={dispatch} />
        </div>
        <LiveTasks s={s} dispatch={dispatch} />
      </aside>
      <div className="bottom">
        <Latency s={s} />
        <Spend s={s} />
      </div>
      <div className="toast" role="status" aria-live="polite">
        {toast && <span>{toast}</span>}
      </div>
    </div>
  );
}
