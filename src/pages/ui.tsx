import { Activity, Check, Shield, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

export function PageHead({ title, sub, children }: { title: string; sub: string; children?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      {children && <div className="page-actions">{children}</div>}
    </header>
  );
}

export function Kpis({ items }: { items: [string, string, string?][] }) {
  return (
    <div className="kpis">
      {items.map(([label, value, note]) => (
        <div className="card kpi" key={label}>
          <span className="kpi-label">{label}</span>
          <b className="kpi-value">{value}</b>
          {note && <span className="kpi-note">{note}</span>}
        </div>
      ))}
    </div>
  );
}

/** A row of filter chips, each with its count. */
export function Chips<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: [T, string, number][]; label: string }) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {items.map(([k, text, n]) => (
        <button key={k} type="button" className={value === k ? 'chip-f on' : 'chip-f'} aria-pressed={value === k} onClick={() => onChange(k)}>
          {text} <em>{n}</em>
        </button>
      ))}
    </div>
  );
}

const STATUS_TEXT: Record<string, string> = {
  running: 'Running',
  idle: 'Idle',
  failed: 'Failed',
  approval: 'Needs approval',
  success: 'Done',
  pending: 'Pending',
  approved: 'Approved',
  declined: 'Declined',
  open: 'Open',
  acknowledged: 'Acknowledged',
  resolved: 'Resolved',
};

export function Status({ s }: { s: string }) {
  return (
    <span className={`st st-${s}`}>
      <i />
      {STATUS_TEXT[s] ?? s}
    </span>
  );
}

export const usd = (n: number, d = 2) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

// ---- the overview's own pieces, for the side panel of every page ----------------

/** Page title at the top of the side panel. */
export function SideHead({ title, sub }: { title: string; sub: string }) {
  return (
    <header className="side-head">
      <h1>{title}</h1>
      <p>{sub}</p>
    </header>
  );
}

/** The overview's segmented strip: a count and a word in each segment. */
export function Strip<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: [T, string, number?][]; label: string }) {
  return (
    <div className="strip strip-n" role="group" aria-label={label} style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map(([k, text, n]) => (
        <button key={k} type="button" className={value === k ? 'on' : ''} aria-pressed={value === k} onClick={() => onChange(k)}>
          {n !== undefined && <b>{n.toLocaleString('en-US')}</b>} {text}
        </button>
      ))}
    </div>
  );
}

export interface TileItem {
  label: string;
  value: string;
  tone: 'ok' | 'bad' | 'warn' | 'info';
  pressed?: boolean;
  onClick?: () => void;
  title?: string;
}

const TILE_ICON = {
  ok: <Check size={12} strokeWidth={3} />,
  bad: <TriangleAlert size={10} strokeWidth={2.6} />,
  warn: <Shield size={10} strokeWidth={2.6} />,
  info: <Activity size={10} strokeWidth={2.6} />,
};

/** The overview's Running / Failed tiles, two to a row. */
export function Tiles({ items }: { items: TileItem[] }) {
  return (
    <div className="tiles" aria-live="polite">
      {items.map((t) => {
        const body = (
          <>
            <span className={`ico ${t.tone}`}>{TILE_ICON[t.tone]}</span>
            <span className="tile-label">{t.label}</span>
            <span className={`tile-num${t.value.length > 4 ? ' sm' : ''}${t.value.length > 7 ? ' xs' : ''}`}>{t.value}</span>
          </>
        );
        return t.onClick ? (
          <button key={t.label} type="button" className={`tile${t.pressed ? ' on' : ''}`} aria-pressed={!!t.pressed} title={t.title} onClick={t.onClick}>
            {body}
          </button>
        ) : (
          <div key={t.label} className="tile">
            {body}
          </div>
        );
      })}
    </div>
  );
}
