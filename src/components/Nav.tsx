import { useEffect, useRef, useState } from 'react';
import { Bell, Search, X } from 'lucide-react';
import type { Agent, Notice } from '../data/model';

const TABS = ['Overview', 'Runs', 'Traces', 'Approvals', 'Agents', 'Cost', 'Incidents', 'Settings'];

export const Logo = () => (
  <svg width="40" height="34" viewBox="0 0 40 34" aria-hidden="true">
    <g stroke="#fff" strokeWidth="7.2" strokeLinecap="round" fill="none">
      <path d="M5 24 L15 9" />
      <path d="M15 29 L29 8" />
      <path d="M27 29 L35 17" />
    </g>
  </svg>
);

interface Props {
  agents: Agent[];
  notices: Notice[];
  onPick: (id: string) => void;
  onDismiss: (id: number) => void;
  onTab: (t: string) => void;
  tab: string;
  badges: Record<string, number>;
}

export function Nav({ agents, notices, onPick, onDismiss, onTab, tab, badges }: Props) {
  const [pop, setPop] = useState<'search' | 'bell' | null>(null);
  const [q, setQ] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (pop === 'search') inputRef.current?.focus();
    if (!pop) return;
    const close = (e: Event) => {
      if (!(e.target as HTMLElement).closest('.nav-pop, .nav-right .round')) setPop(null);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setPop(null);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [pop]);
  const hits = agents.filter((a) => a.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 7);
  return (
    <header className="nav">
      <a className="logo" href="#" aria-label="Agent ops home" onClick={(e) => (e.preventDefault(), onTab('Overview'))}>
        <Logo />
      </a>
      <nav className="tabs" aria-label="Sections">
        {TABS.map((t) => (
          <button key={t} type="button" className={t === tab ? 'tab on' : 'tab'} aria-current={t === tab ? 'page' : undefined} onClick={() => onTab(t)}>
            {t}
            {badges[t] > 0 && (
              <span className="tab-badge" aria-label={`${badges[t]} waiting`}>
                {badges[t]}
              </span>
            )}
          </button>
        ))}
      </nav>
      <div className="nav-right">
        <button type="button" className="round" aria-label="Search agents" aria-expanded={pop === 'search'} onClick={() => setPop(pop === 'search' ? null : 'search')}>
          <Search size={17} strokeWidth={1.7} />
        </button>
        <button type="button" className="round" aria-label={`Notifications, ${notices.length} new`} aria-expanded={pop === 'bell'} onClick={() => setPop(pop === 'bell' ? null : 'bell')}>
          <Bell size={16} strokeWidth={1.7} />
          {notices.length > 0 && <i className="badge" />}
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
                placeholder="Find an agent"
                aria-label="Find an agent"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && hits[0]) {
                    onPick(hits[0].id);
                    setPop(null);
                  }
                }}
              />
            </label>
            <ul>
              {hits.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onPick(a.id);
                      setPop(null);
                    }}
                  >
                    <span className={`dot ${a.status}`} />
                    {a.name}
                    <em>{a.runsToday} runs</em>
                  </button>
                </li>
              ))}
              {!hits.length && <li className="empty">No agent matches “{q}”.</li>}
            </ul>
          </div>
        )}
        {pop === 'bell' && (
          <div className="nav-pop bell-pop" role="dialog" aria-label="Notifications">
            {notices.length ? (
              <ul>
                {notices.map((n) => (
                  <li key={n.id} className={n.tone}>
                    <button
                      type="button"
                      className="notice"
                      onClick={() => {
                        onPick(n.agent);
                        setPop(null);
                      }}
                    >
                      <b>{n.title}</b>
                      <span>{n.body}</span>
                    </button>
                    <button type="button" className="x" aria-label={`Dismiss: ${n.title}`} onClick={() => onDismiss(n.id)}>
                      <X size={13} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty">You're all caught up.</p>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
