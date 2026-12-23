import { useEffect, useRef, useState } from 'react';
import { Box, Hand } from 'lucide-react';
import { createStage, type Projected, type StageData, type StageHandle } from './stage';

export interface StageLabel {
  id: string;
  title: string;
  sub?: string;
  tone: 'good' | 'bad' | 'warn' | 'idle' | 'info';
  /** Where the card sits from the pin. */
  dx?: number;
  dy?: number;
  onClick?: () => void;
  selected?: boolean;
  /** Keep on phones, where only a few labels fit. Failed, waiting and selected ones always stay. */
  phone?: boolean;
}

/** Plain text on the podium, like an axis label. */
export interface AxisLabel {
  id: string;
  text: string;
  align?: 'left' | 'right' | 'center';
  tone?: 'lime' | 'red' | 'muted';
  /** Hidden on phones. */
  minor?: boolean;
}

export interface StageTip {
  title: string;
  sub: string;
  dot?: string;
}

interface Props {
  label: string;
  /** Short name on the chip at the top of the view. */
  chip: string;
  data: StageData;
  labels?: StageLabel[];
  axes?: AxisLabel[];
  tip?: (id: string) => StageTip | null;
  onSelect?: (id: string) => void;
  legend: string[];
}

/**
 * Every page's 3D scene, in the overview city's place: full screen behind
 * the side panel and the bottom cards.
 */
export function Backdrop({ label, chip, data, labels = [], axes = [], tip, onSelect, legend }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<StageHandle | null>(null);
  const refs = useRef(new Map<string, HTMLElement>());
  const tipRef = useRef<HTMLDivElement>(null);
  const last = useRef<Record<string, Projected>>({});
  const [hover, setHover] = useState<string | null>(null);
  const hoverRef = useRef<string | null>(null);
  hoverRef.current = hover;
  const [failed, setFailed] = useState(false);
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;

  const place = (p: Record<string, Projected>) => {
    for (const [id, el] of refs.current) {
      const q = p[id];
      if (!q) {
        el.style.visibility = 'hidden';
        continue;
      }
      el.style.transform = `translate3d(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px, 0)`;
      el.style.visibility = q.visible ? 'visible' : 'hidden';
      if (el.classList.contains('anchor')) {
        const room = (el.parentElement?.clientWidth ?? 0) - q.x;
        el.classList.toggle('flip', room < 200);
      }
    }
    const h = hoverRef.current;
    const t = tipRef.current;
    if (t && h && p[h]) t.style.transform = `translate3d(${p[h].x.toFixed(1)}px, ${p[h].y.toFixed(1)}px, 0)`;
  };

  useEffect(() => {
    const canvas = canvasRef.current!;
    let stage: StageHandle;
    try {
      stage = createStage(canvas, {
        inset: () => {
          // Same framing as the overview city: clear of the side panel,
          // the chips at the top and the bottom cards.
          const wide = !!canvas.closest('.wide');
          const w = canvas.parentElement!.clientWidth;
          return wide
            ? { left: 22 + 468 + 34, top: 150, right: 40, bottom: 290 }
            : { left: 14, top: w < 900 ? 196 : 150, right: 14, bottom: 28 };
        },
        onProject: (p) => {
          last.current = p;
          if (location.search.includes('debug')) (window as unknown as { __stage: unknown }).__stage = p;
          place(p);
        },
        onHover: setHover,
        onSelect: (id) => selectRef.current?.(id),
      });
    } catch {
      setFailed(true);
      return;
    }
    stageRef.current = stage;
    return () => {
      stage.dispose();
      stageRef.current = null;
    };
  }, []);

  useEffect(() => {
    stageRef.current?.set(data);
  }, [data]);

  // A new label or tooltip appears before the next frame places it.
  useEffect(() => place(last.current));

  const reg = (id: string) => (el: HTMLElement | null) => {
    if (el) refs.current.set(id, el);
    else refs.current.delete(id);
  };
  const tipData = hover && tip ? tip(hover) : null;

  return (
    <section className="city stage-city" aria-label={label}>
        <canvas ref={canvasRef} className="city-canvas" aria-hidden="true" />
        <div className="city-shade" aria-hidden="true" />
        {failed && <p className="city-fallback">The 3D view needs WebGL, which this browser has turned off.</p>}
        <div className="city-labels">
          {axes.map((a) => (
            <span key={a.id} ref={reg(a.id)} className={`axis-tag ${a.align ?? 'center'} ${a.tone ?? ''}${a.minor ? ' minor' : ''}`}>
              {a.text}
            </span>
          ))}
          {labels.map((l) => {
            const dx = l.dx ?? 30;
            const dy = l.dy ?? -40;
            return (
              <div
                key={l.id}
                ref={reg(l.id)}
                className={`anchor ${l.tone}${l.selected ? ' is-sel' : ''}${l.phone || l.selected || l.tone === 'bad' || l.tone === 'warn' ? ' ph' : ''}`}
                style={{ ['--dx' as string]: `${dx}px`, ['--dy' as string]: `${dy}px` }}
              >
                <span className="pin" />
                <svg className="lead" width="1" height="1" aria-hidden="true">
                  <line x1={0} y1={0} x2={dx} y2={dy + 16} />
                </svg>
                {l.onClick ? (
                  <button type="button" className="tag" onClick={l.onClick}>
                    <span className="tag-title">{l.title}</span>
                    {l.sub && <span className="tag-sub">{l.sub}</span>}
                  </button>
                ) : (
                  <div className="tag static">
                    <span className="tag-title">{l.title}</span>
                    {l.sub && <span className="tag-sub">{l.sub}</span>}
                  </div>
                )}
              </div>
            );
          })}
          {tipData && (
            <div className="hover-tip" ref={tipRef}>
              <div className="tag static">
                <span className="tag-title">
                  {tipData.dot && <span className={`dot ${tipData.dot}`} />} {tipData.title}
                </span>
                <span className="tag-sub">{tipData.sub}</span>
              </div>
            </div>
          )}
        </div>
        <div className="city-chips" aria-hidden="true">
          <span className="chip stage-chip">
            <Box size={15} strokeWidth={1.8} />
            <span>{chip}</span>
            <span className="live-dot">3D</span>
          </span>
        </div>
        <div className="city-legend stage-legend">
          {legend.map((l) => (
            <span key={l}>{l}</span>
          ))}
          <span className="hint">
            <Hand size={11} /> Drag sideways to turn
          </span>
        </div>
    </section>
  );
}
