import { useEffect, useMemo, useRef, useState } from 'react';
import { Boxes, Check, ChevronDown, Clock3, LocateFixed, Minus, Plus, ScrollText, TriangleAlert } from 'lucide-react';
import { createCity, type CityHandle, type Projected } from '../../city/scene';
import type { AgentStatus } from '../../data/model';
import { age, mem, podTone, podsOf, restarts } from '../fmt';
import type { KPod, Snapshot } from '../types';
import type { Slot } from './slots';

interface Props {
  snap: Snapshot;
  slots: Slot[];
  live: boolean;
  onLive: () => void;
  selected: string | null;
  onSelect: (slot: string | null) => void;
  onPod: (uid: string) => void;
  wide: boolean;
  focus: AgentStatus | null;
}

/** Towers that carry a card in the design, with where the card sits from the dot. */
const FEATURED: Record<string, [number, number]> = {
  support: [50, -10],
  research: [52, 14],
  billing: [40, 27],
};

/** The pod that best explains a workload's state. */
function keyPod(s: Snapshot, slot: Slot): KPod | undefined {
  if (!slot.w) return undefined;
  const pods = podsOf(s, slot.w);
  return pods.find((p) => podTone(p) === 'bad') ?? pods.find((p) => p.phase === 'Pending') ?? pods.find((p) => podTone(p) === 'pending') ?? pods[0];
}

function labelFor(s: Snapshot, slot: Slot) {
  const w = slot.w!;
  const p = keyPod(s, slot);
  switch (slot.status) {
    case 'failed':
      return { tone: 'bad', sub: `${p?.status ?? 'Failing'} · ${p ? restarts(p) : 0} restarts`, Icon: TriangleAlert };
    case 'approval':
      return { tone: 'warn', sub: p?.phase === 'Pending' ? `Pending ${age(s.at - p.created)} · ${w.ready}/${w.desired} ready` : `${w.ready}/${w.desired} ready`, Icon: Clock3 };
    case 'running':
      return { tone: 'good', sub: `${w.ready}/${w.desired} ready · ${mem(slot.mem)}`, Icon: Check };
    default:
      return { tone: 'idle', sub: w.kind === 'CronJob' ? `CronJob · ${w.schedule}` : `${w.kind} · ${mem(slot.mem)}`, Icon: Boxes };
  }
}

export function ClusterCity({ snap, slots, live, onLive, selected, onSelect, onPod, wide, focus }: Props) {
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
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;

  const byId = useMemo(() => new Map(slots.map((x) => [x.id, x])), [slots]);
  // Cards: the design's three, any other tower that needs a look, and the selected one.
  const labelled = useMemo(() => {
    const ids = Object.keys(FEATURED).filter((id) => byId.get(id)?.w);
    for (const x of slots) if (x.w && (x.status === 'failed' || x.status === 'approval') && !ids.includes(x.id)) ids.push(x.id);
    if (selected && !ids.includes(selected)) ids.push(selected);
    return ids;
  }, [slots, byId, selected]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    let city: CityHandle;
    try {
      city = createCity(canvas, {
        offsetX: () => (wideRef.current ? 245 : 0),
        offsetY: () => (wideRef.current ? -6 : window.innerWidth < 700 ? 150 : 215),
        onProject: (p: Record<string, Projected>) => {
          for (const [id, el] of labelRefs.current) {
            const q = p[id];
            if (!q) continue;
            el.style.transform = `translate3d(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px, 0)`;
            const top = wideRef.current ? 0 : canvasRef.current!.parentElement!.clientWidth < 900 ? 165 : 150;
            el.style.visibility = q.visible && q.y > top ? 'visible' : 'hidden';
            const room = (el.parentElement?.clientWidth ?? 0) - q.x;
            el.classList.toggle('flip', room < 230);
          }
          const h = hoverRef.current;
          if (tipRef.current && h && p[h]) tipRef.current.style.transform = `translate3d(${p[h].x.toFixed(1)}px, ${p[h].topY.toFixed(1)}px, 0)`;
        },
        onHover: (id) => setHover(id),
        onSelect: (id) => selectRef.current(id),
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
  }, []);

  useEffect(() => {
    cityRef.current?.setAgents(slots.map((x) => ({ id: x.id, status: x.status, runsToday: x.runsToday })));
  }, [slots]);
  useEffect(() => cityRef.current?.setLive(live), [live]);
  useEffect(() => cityRef.current?.setFocus(focus), [focus]);
  useEffect(() => {
    cityRef.current?.setSelected(selected);
    if (selected) cityRef.current?.focus(selected);
  }, [selected]);
  useEffect(() => cityRef.current?.resize(), [wide]);

  useEffect(() => {
    if (!menu && !open) return;
    const close = (e: Event) => {
      if (!(e.target as HTMLElement).closest('.agent-menu, .chip-agents, .tag-pop, .tag')) {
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
  const used = slots.filter((x) => x.w);

  return (
    <section className="city" aria-label="Cluster city">
      <canvas ref={canvasRef} className="city-canvas" aria-hidden="true" />
      <div className="city-shade" aria-hidden="true" />
      {failed && <p className="city-fallback">The 3D city needs WebGL, which this browser has turned off.</p>}

      <div className="city-chips">
        <button type="button" className={`chip chip-live${live ? '' : ' paused'}`} onClick={onLive} aria-pressed={live} title={live ? 'Pause live updates' : 'Resume live updates'}>
          <Boxes size={15} strokeWidth={1.8} />
          <span>{snap.cluster.name}</span>
          <span className="live-dot">{live ? 'Live' : 'Paused'}</span>
        </button>
        <div className="chip-wrap">
          <button type="button" className="chip chip-agents" aria-haspopup="listbox" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
            <Boxes size={15} strokeWidth={1.8} />
            <span>{sel?.w ? sel.name : 'All workloads'}</span>
            <ChevronDown size={14} className="chev" />
          </button>
          {menu && (
            <div className="agent-menu" role="listbox" aria-label="Workloads">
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
                All workloads <em>{used.filter((x) => x.status === 'running').length} healthy</em>
              </button>
              {used.map((x) => (
                <button
                  type="button"
                  role="option"
                  aria-selected={selected === x.id}
                  key={x.id}
                  onClick={() => {
                    onSelect(x.id);
                    setMenu(false);
                  }}
                >
                  <span className={`dot ${x.status}`} />
                  {x.name}
                  <em>{x.w!.namespace}</em>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="city-labels">
        {labelled.map((id) => {
          const x = byId.get(id);
          if (!x?.w) return null;
          const [dx, dy] = FEATURED[id] ?? [44, -14];
          const { tone, sub, Icon } = labelFor(snap, x);
          const actionable = x.status === 'failed' || x.status === 'approval';
          const pod = keyPod(snap, x);
          const why = pod && snap.events.filter((e) => e.object === pod.name && e.namespace === pod.namespace && e.type === 'Warning').sort((a, b) => b.last - a.last)[0];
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
              <button type="button" className="tag" onClick={() => (actionable ? setOpen(open === id ? null : id) : onSelect(selected === id ? null : id))} aria-expanded={actionable ? open === id : undefined}>
                <span className="tag-title">
                  <Icon size={13} strokeWidth={2} /> {x.name}
                </span>
                <span className="tag-sub">{sub}</span>
              </button>
              {open === id && pod && (
                <div className="tag-pop" role="dialog" aria-label={`${x.name} details`}>
                  <p className="pop-pod">{pod.name}</p>
                  <p>{why ? `${why.reason}: ${why.message.length > 150 ? why.message.slice(0, 150) + '…' : why.message}` : pod.status}</p>
                  <div className="pop-actions">
                    <button
                      type="button"
                      className="btn primary"
                      onClick={() => {
                        onPod(pod.uid);
                        setOpen(null);
                      }}
                    >
                      <ScrollText size={13} /> {pod.phase === 'Pending' ? 'Open pod' : 'Open logs'}
                    </button>
                    <button type="button" className="btn" disabled title="Read-only preview. This comes with the write version.">
                      {x.status === 'failed' ? 'Restart' : 'Scale'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {hov?.w && (
          <div className="hover-tip" ref={tipRef}>
            <div className="tag static">
              <span className="tag-title">
                <span className={`dot ${hov.status}`} /> {hov.name}
              </span>
              <span className="tag-sub">
                {hov.w.namespace} · {hov.w.kind === 'CronJob' ? hov.w.schedule : `${hov.w.ready}/${hov.w.desired} ready · ${mem(hov.mem)}`}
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
        <span>One tower per workload</span>
        <span>Tallest tower = most memory</span>
        <span>Roof: lit healthy, red failing, lime not ready</span>
      </div>
    </section>
  );
}
