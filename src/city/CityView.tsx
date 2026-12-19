import { useEffect, useMemo, useRef, useState } from 'react';
import { Bot, Check, ChevronDown, LocateFixed, Minus, Plus, Shield, TriangleAlert } from 'lucide-react';
import { createCity, type CityHandle, type Projected } from './scene';
import type { Agent } from '../data/model';
import type { Action } from '../data/useLive';

interface Props {
  agents: Agent[];
  live: boolean;
  selected: string | null;
  onSelect: (id: string | null) => void;
  dispatch: (a: Action) => void;
  /** Desktop layout: the city sits behind the side panel. */
  wide: boolean;
  /** Status the side panel asked to highlight. */
  focus: Agent['status'] | null;
  /** Another page is open: keep the scene, stop drawing it. */
  hidden?: boolean;
}

/** Agents that always carry a label, with where the card sits from the dot. */
const FEATURED: Record<string, [number, number]> = {
  support: [50, -10],
  research: [52, 14],
  billing: [40, 27],
};

function labelFor(a: Agent) {
  switch (a.status) {
    case 'failed':
      return { tone: 'bad', sub: 'Failed · retry ready', Icon: TriangleAlert };
    case 'approval':
      return { tone: 'warn', sub: 'Needs approval · $10,000', Icon: Shield };
    case 'running':
      return { tone: 'good', sub: `${a.runsLastHour} runs · healthy`, Icon: Check };
    default:
      return { tone: 'idle', sub: `Idle · ${a.runsToday} runs today`, Icon: Bot };
  }
}

export function CityView({ agents, live, selected, onSelect, dispatch, wide, focus, hidden }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cityRef = useRef<CityHandle | null>(null);
  const labelRefs = useRef(new Map<string, HTMLDivElement>());
  const tipRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [menu, setMenu] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const wideRef = useRef(wide);
  wideRef.current = wide;
  const hoverRef = useRef<string | null>(null);
  hoverRef.current = hover;

  const byId = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents]);
  const labelled = useMemo(() => {
    const ids = Object.keys(FEATURED);
    if (selected && !ids.includes(selected)) ids.push(selected);
    return ids;
  }, [selected]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    let city: CityHandle;
    try {
      city = createCity(canvas, {
        offsetX: () => (wideRef.current ? 245 : 0),
        offsetY: () => (wideRef.current ? -6 : window.innerWidth < 700 ? 150 : 215),
        onProject: (p: Record<string, Projected>) => {
          if (import.meta.env.DEV || location.search.includes('debug')) (window as unknown as { __proj: unknown }).__proj = p;
          for (const [id, el] of labelRefs.current) {
            const q = p[id];
            if (!q) continue;
            el.style.transform = `translate3d(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px, 0)`;
            // On smaller screens the nav and chips cover the top of the map.
            const top = wideRef.current ? 0 : canvasRef.current!.parentElement!.clientWidth < 900 ? 165 : 150;
            el.style.visibility = q.visible && q.y > top ? 'visible' : 'hidden';
            // Put the card on the left of the dot when it would run off the right edge.
            const room = (el.parentElement?.clientWidth ?? 0) - q.x;
            el.classList.toggle('flip', room < 230);
          }
          const h = hoverRef.current;
          if (tipRef.current && h && p[h]) {
            tipRef.current.style.transform = `translate3d(${p[h].x.toFixed(1)}px, ${p[h].topY.toFixed(1)}px, 0)`;
          }
        },
        onHover: (id) => setHover(id),
        onSelect: (id) => onSelect(id),
      });
    } catch {
      setFailed(true);
      return;
    }
    cityRef.current = city;
    const ro = new ResizeObserver(() => city.resize());
    ro.observe(canvas.parentElement!);
    return () => {
      ro.disconnect();
      city.dispose();
      cityRef.current = null;
    };
    // The scene is built once; later changes go through the handle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    cityRef.current?.setAgents(agents.map((a) => ({ id: a.id, status: a.status, runsToday: a.runsToday })));
  }, [agents]);
  useEffect(() => cityRef.current?.setLive(live), [live]);
  useEffect(() => cityRef.current?.setFocus(focus), [focus]);
  useEffect(() => {
    cityRef.current?.setSelected(selected);
    if (selected) cityRef.current?.focus(selected);
  }, [selected]);
  useEffect(() => cityRef.current?.resize(), [wide, hidden]);

  useEffect(() => {
    if (!menu && !open) return;
    const close = (e: Event) => {
      const t = e.target as HTMLElement;
      if (!t.closest('.agent-menu, .chip-agents, .tag-pop, .tag')) {
        setMenu(false);
        setOpen(null);
      }
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(false);
        setOpen(null);
      }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [menu, open]);

  const sel = selected ? byId.get(selected) : null;
  const hov = hover && !labelled.includes(hover) ? byId.get(hover) : null;
  const counts = {
    running: agents.filter((a) => a.status === 'running').length,
  };

  return (
    <section className="city" aria-label="Agent city" hidden={hidden}>
      <canvas ref={canvasRef} className="city-canvas" aria-hidden="true" />
      <div className="city-shade" aria-hidden="true" />
      {failed && <p className="city-fallback">The 3D city needs WebGL, which this browser has turned off.</p>}

      <div className="city-chips">
        <button
          type="button"
          className={`chip chip-live${live ? '' : ' paused'}`}
          onClick={() => dispatch({ type: 'live' })}
          aria-pressed={live}
          title={live ? 'Pause live updates' : 'Resume live updates'}
        >
          <Bot size={15} strokeWidth={1.8} />
          <span>Agent city</span>
          <span className="live-dot">{live ? 'Live' : 'Paused'}</span>
        </button>
        <div className="chip-wrap">
          <button
            type="button"
            className="chip chip-agents"
            aria-haspopup="listbox"
            aria-expanded={menu}
            onClick={() => setMenu((m) => !m)}
          >
            <Bot size={15} strokeWidth={1.8} />
            <span>{sel ? sel.name : 'All agents'}</span>
            <ChevronDown size={14} className="chev" />
          </button>
          {menu && (
            <div className="agent-menu" role="listbox" aria-label="Agents">
              <button
                type="button"
                role="option"
                aria-selected={!selected}
                onClick={() => {
                  onSelect(null);
                  cityRef.current?.reset();
                  setMenu(false);
                }}
              >
                <span className="dot all" />
                All agents <em>{counts.running} running</em>
              </button>
              {agents.map((a) => (
                <button
                  type="button"
                  role="option"
                  aria-selected={selected === a.id}
                  key={a.id}
                  onClick={() => {
                    onSelect(a.id);
                    setMenu(false);
                  }}
                >
                  <span className={`dot ${a.status}`} />
                  {a.name}
                  <em>{a.runsToday} runs</em>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="city-labels">
        {labelled.map((id) => {
          const a = byId.get(id);
          if (!a) return null;
          const [dx, dy] = FEATURED[id] ?? [44, -14];
          const { tone, sub, Icon } = labelFor(a);
          const actionable = a.status === 'failed' || a.status === 'approval';
          return (
            <div
              key={id}
              style={{ ['--dx' as string]: `${dx}px`, ['--dy' as string]: `${dy}px` }}
              className={`anchor ${tone}${selected === id ? ' is-sel' : ''}`}
              ref={(el) => {
                if (el) labelRefs.current.set(id, el);
                else labelRefs.current.delete(id);
              }}
            >
              <span className="pin" />
              <svg className="lead" width="1" height="1" aria-hidden="true">
                <line x1={0} y1={0} x2={dx} y2={dy + 16} />
              </svg>
              <button
                type="button"
                className="tag"
                onClick={() => (actionable ? setOpen(open === id ? null : id) : onSelect(selected === id ? null : id))}
                aria-expanded={actionable ? open === id : undefined}
              >
                <span className="tag-title">
                  <Icon size={13} strokeWidth={2} /> {a.name}
                </span>
                <span className="tag-sub">{sub}</span>
              </button>
              {open === id && (
                <div className="tag-pop" role="dialog" aria-label={`${a.name} actions`}>
                  {a.status === 'failed' ? (
                    <>
                      <p>Source fetch timed out after 30s. The run can start again from the last step.</p>
                      <div className="pop-actions">
                        <button
                          type="button"
                          className="btn primary"
                          onClick={() => {
                            dispatch({ type: 'retry', id });
                            setOpen(null);
                          }}
                        >
                          Retry now
                        </button>
                        <button type="button" className="btn" onClick={() => setOpen(null)}>
                          Later
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p>Refund $10,000 on order #48213. It's over the $2,500 auto-approve limit.</p>
                      <div className="pop-actions">
                        <button
                          type="button"
                          className="btn primary"
                          onClick={() => {
                            dispatch({ type: 'approval', id, approve: true });
                            setOpen(null);
                          }}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          className="btn"
                          onClick={() => {
                            dispatch({ type: 'approval', id, approve: false });
                            setOpen(null);
                          }}
                        >
                          Decline
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {hov && (
          <div className="hover-tip" ref={tipRef}>
            <div className="tag static">
              <span className="tag-title">
                <span className={`dot ${hov.status}`} /> {hov.name}
              </span>
              <span className="tag-sub">
                {hov.runsToday} runs today · {hov.status === 'approval' ? 'needs approval' : hov.status}
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="city-zoom" role="group" aria-label="Map zoom">
        <button type="button" className="round" aria-label="Zoom in" onClick={() => cityRef.current?.zoomBy(1.25)}>
          <Plus size={17} strokeWidth={1.6} />
        </button>
        <button
          type="button"
          className="round"
          aria-label="Reset view"
          onClick={() => {
            onSelect(null);
            cityRef.current?.reset();
          }}
        >
          <LocateFixed size={17} strokeWidth={1.6} />
        </button>
        <button type="button" className="round" aria-label="Zoom out" onClick={() => cityRef.current?.zoomBy(0.8)}>
          <Minus size={17} strokeWidth={1.6} />
        </button>
      </div>

      <div className="city-legend">
        <span>Tower height = runs today</span>
        <span>Light lines = live data flow</span>
        <span>Lit roof = running, red = failed</span>
      </div>
    </section>
  );
}
