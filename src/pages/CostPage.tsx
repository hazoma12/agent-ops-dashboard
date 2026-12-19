import { spendTotal, type State } from '../data/model';
import { MODELS, MODEL_PRICE, metaFor, type Model } from '../data/details';
import { Kpis, PageHead, usd } from './ui';

export function CostPage({ s }: { s: State }) {
  const total = spendTotal(s);
  const named = ['support', 'billing', 'research', 'lead', 'triage'];
  // Spend by model: named agents by their own model, "Others" split by the
  // other agents' runs, so the model totals add up to the same day total.
  const byModel = Object.fromEntries(MODELS.map((m) => [m, 0])) as Record<Model, number>;
  s.spend.slice(0, 5).forEach((c, i) => (byModel[metaFor(named[i]).model] += c.amount));
  const others = s.agents.filter((a) => !named.includes(a.id));
  const otherRuns = others.reduce((n, a) => n + a.runsToday, 0) || 1;
  for (const a of others) byModel[metaFor(a.id).model] += (s.spend[5].amount * a.runsToday) / otherRuns;
  const maxAgent = Math.max(...s.spend.map((c) => c.amount));
  const maxBar = Math.max(...s.spendBars);
  const perRun = total / s.runs;
  const { used, limit, alertAt } = s.budget;
  return (
    <>
      <PageHead title="Cost" sub="What the agents spent today on models and tools. Updates live." />
      <Kpis
        items={[
          ['Spend today', usd(total), `${s.spend.filter((c) => c.delta > 0).length} of 6 above their 7-day average`],
          ['Per run', usd(perRun, 3), `${s.runs.toLocaleString('en-US')} runs today`],
          ['Month at this pace', usd(total * 30, 0), '30 days like today'],
          ['Billing agent budget', `${Math.round((used / limit) * 100)}%`, `${usd(used, 0)} of ${usd(limit, 0)}, alert at ${Math.round(alertAt * 100)}%`],
        ]}
      />
      <div className="cost-grid">
        <section className="card">
          <h2 className="list-title">By agent</h2>
          <ul className="hbars">
            {s.spend.map((c) => (
              <li key={c.agent}>
                <span className="hb-name">{c.agent}</span>
                <span className="hb-track">
                  <i style={{ width: `${(c.amount / maxAgent) * 100}%` }} className={c.delta > 0 ? 'up' : ''} />
                </span>
                <b>{usd(c.amount)}</b>
                <span className={c.delta > 0 ? 'delta up' : 'delta'}>
                  {c.delta > 0 ? '+' : ''}
                  {c.delta}%
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section className="card">
          <h2 className="list-title">By model</h2>
          <ul className="hbars">
            {MODELS.map((m) => (
              <li key={m}>
                <span className="hb-name">{m}</span>
                <span className="hb-track">
                  <i style={{ width: `${(byModel[m] / total) * 100}%` }} />
                </span>
                <b>{usd(byModel[m])}</b>
                <span className="delta">{usd(MODEL_PRICE[m], 4)}/1k</span>
              </li>
            ))}
          </ul>
          <p className="foot-note">The two lists add up to the same {usd(total)}.</p>
        </section>
      </div>
      <section className="card">
        <h2 className="list-title">Every 10 minutes</h2>
        <div className="vbars" role="img" aria-label="Spend per 10 minutes over the last 10 hours">
          {s.spendBars.map((v, i) => (
            <i key={i} style={{ height: `${(v / maxBar) * 100}%` }} title={usd(v)} />
          ))}
        </div>
        <div className="vbars-axis">
          <span>10 hours ago</span>
          <span>now</span>
        </div>
      </section>
    </>
  );
}
