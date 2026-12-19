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
