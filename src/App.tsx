import { useEffect, useState } from 'react';
import { CityView } from './city/CityView';
import { Nav } from './components/Nav';
import { AgentCard, Budget, LiveTasks, Overview, SuccessRate } from './components/Panels';
import { Latency, Spend } from './components/Bottom';
import { useLive } from './data/useLive';
import { RunsPage } from './pages/RunsPage';
import { TracesPage } from './pages/TracesPage';
import { ApprovalsPage } from './pages/ApprovalsPage';
import { AgentsPage } from './pages/AgentsPage';
import { CostPage } from './pages/CostPage';
import { IncidentsPage } from './pages/IncidentsPage';
import { SettingsPage } from './pages/SettingsPage';

// Each page has its own address, so a link opens the right page.
const HASH: Record<string, string> = {
  Overview: '',
  Runs: 'runs',
  Traces: 'traces',
  Approvals: 'approvals',
  Agents: 'agents',
  Cost: 'cost',
  Incidents: 'incidents',
  Settings: 'workspace-settings',
};
const tabFromHash = () => Object.keys(HASH).find((k) => HASH[k] && HASH[k] === location.hash.slice(1)) ?? 'Overview';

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
  const [tab, setTabState] = useState(tabFromHash);
  const [runId, setRunId] = useState<string | null>(null);
  const setTab = (t: string) => {
    setTabState(t);
    const h = HASH[t];
    if (location.hash.slice(1) !== h) history.replaceState(null, '', h ? `#${h}` : location.pathname + location.search);
    window.scrollTo(0, 0);
  };
  useEffect(() => {
    const on = () => setTabState(tabFromHash());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  const showInCity = (id: string) => {
    setSelected(id);
    setTab('Overview');
  };
  const [toast, setToast] = useState<string | null>(null);
  const wide = useMedia('(min-width: 1200px)');

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const cardAgent = s.agents.find((a) => a.id === (selected ?? 'support'))!;

  const overview = tab === 'Overview';
  const badges = {
    Approvals: s.approvals.filter((a) => a.status === 'pending').length,
    Incidents: s.incidents.filter((i) => i.status !== 'resolved').length,
  };

  return (
    <div className={`app ${wide ? 'wide' : 'narrow'}${overview ? '' : ' paged'}`}>
      <Nav
        agents={s.agents}
        notices={s.notices}
        tab={tab}
        badges={badges}
        onTab={setTab}
        onPick={showInCity}
        onDismiss={(id) => dispatch({ type: 'dismiss', id })}
      />
      <CityView
        agents={s.agents}
        live={s.live}
        selected={selected}
        onSelect={setSelected}
        dispatch={dispatch}
        wide={wide}
        focus={focus}
        hidden={!overview}
      />
      {overview ? (
        <>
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
        </>
      ) : (
        <main className="page" key={tab}>
          {tab === 'Runs' && (
            <RunsPage
              s={s}
              onOpen={(id) => {
                setRunId(id);
                setTab('Traces');
              }}
            />
          )}
          {tab === 'Traces' && <TracesPage s={s} runId={runId} onPick={setRunId} />}
          {tab === 'Approvals' && <ApprovalsPage s={s} dispatch={dispatch} />}
          {tab === 'Agents' && <AgentsPage s={s} dispatch={dispatch} onShow={showInCity} />}
          {tab === 'Cost' && <CostPage s={s} dispatch={dispatch} />}
          {tab === 'Incidents' && <IncidentsPage s={s} dispatch={dispatch} onShow={showInCity} />}
          {tab === 'Settings' && <SettingsPage s={s} dispatch={dispatch} onSaved={() => setToast('Settings saved.')} />}
        </main>
      )}
      <div className="toast" role="status" aria-live="polite">
        {toast && <span>{toast}</span>}
      </div>
    </div>
  );
}
