import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { spendTotal, type State } from '../data/model';
import { money } from './util';

const COLS = ['Support', 'Billing', 'Research', 'Lead', 'Triage'];

export function Latency({ s }: { s: State }) {
  const [row, setRow] = useState<'p50' | 'p95'>('p50');
  const base = row === 'p50' ? s.latency.base50 : s.latency.base95;
  const fmt = (v: number) => (v > 0 ? '+' : v < 0 ? '-' : '±') + Math.abs(v).toFixed(1) + 's';
  return (
    <article className="card latency">
      <header className="card-head">
        <h2>Run latency</h2>
        <button type="button" className="corner" aria-label="Open latency report">
          <ArrowUpRight size={15} strokeWidth={1.6} />
        </button>
      </header>
      <p className="big">
        {base.toFixed(1)}
        <small>sec</small>
      </p>
      <table className="lat">
        <caption className="sr">
          {row} latency by agent, compared with each agent's average
        </caption>
        <thead>
          <tr>
            <th scope="col">vs. avg</th>
            {COLS.map((c) => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(['p50', 'p95'] as const).map((k) => (
            <tr key={k}>
              <th scope="row">
                <button type="button" className={`cell key${row === k ? ' on' : ''}`} aria-pressed={row === k} onClick={() => setRow(k)}>
                  {k}
                </button>
              </th>
              {s.latency[k].map((v, i) => (
                <td key={i}>
                  <span className={`cell${v >= 1 ? ' hot' : ''}`} title={`${COLS[i]} ${k}: ${fmt(v)} vs. average`}>
                    {fmt(v)}
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

/** Vertical offsets of the per-agent figures, as in the design. */
const STAGGER = [14, 2, 19, 0, 25, 9];

export function Spend({ s }: { s: State }) {
  const total = spendTotal(s);
  const max = Math.max(...s.spendBars);
  return (
    <article className="card spend">
      <header className="card-head">
        <h2>Spend today</h2>
        <button type="button" className="corner" aria-label="Open spend report">
          <ArrowUpRight size={15} strokeWidth={1.6} />
        </button>
      </header>
      <p className="big money" aria-live="off">
        {money(total, 2)}
      </p>
      <ul className="spend-cols">
        {s.spend.map((c, i) => (
          <li key={c.agent} style={{ marginTop: STAGGER[i] }} className={c.delta > 0 ? 'up' : 'down'} title={`${c.agent}: ${money(c.amount, 2)}, ${c.delta > 0 ? '+' : ''}${c.delta}% vs. 7-day average`}>
            <b>{money(c.amount)}</b>
            <span>
              {c.delta > 0 ? '+' : ''}
              {c.delta}%
            </span>
            <span className="sr">{c.agent}</span>
          </li>
        ))}
      </ul>
      <div className="bars" aria-hidden="true">
        {s.spendBars.map((v, i) => (
          <i key={i} style={{ height: `${Math.max(14, (v / max) * 100)}%` }} />
        ))}
      </div>
    </article>
  );
}
