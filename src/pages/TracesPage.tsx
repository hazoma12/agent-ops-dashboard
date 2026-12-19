import { useMemo } from 'react';
import { TriangleAlert } from 'lucide-react';
import type { State } from '../data/model';
import { ago, metaFor, recentRuns, traceFor } from '../data/details';
import { PageHead, Status, usd } from './ui';

const KIND_TEXT = { llm: 'Model', tool: 'Tool', retrieval: 'Search', guard: 'Guard' } as const;

export function TracesPage({ s, runId, onPick }: { s: State; runId: string | null; onPick: (id: string) => void }) {
  const runs = useMemo(() => recentRuns(s), [s]);
  const run = runs.find((r) => r.id === runId) ?? runs.find((r) => r.id === 'R-48127') ?? runs.find((r) => r.status === 'failed') ?? runs[0];
  const spans = traceFor(run, s.settings.autoApprove);
  const end = Math.max(...spans.map((x) => x.start + x.dur), 0.1);
  const agent = s.agents.find((a) => a.id === run.agent);
  const name = (id: string) => s.agents.find((a) => a.id === id)?.name ?? id;
  const failed = spans.find((x) => x.error);
  return (
    <>
      <PageHead title="Traces" sub="Step by step: what each run asked the model, which tools it called and how long each step took." />
      <div className="traces">
        <section className="card trace-list" aria-label="Recent runs">
          <h2>Recent runs</h2>
          <ul>
            {runs.slice(0, 40).map((r) => (
              <li key={r.id}>
                <button type="button" className={r.id === run.id ? 'on' : ''} aria-current={r.id === run.id} onClick={() => onPick(r.id)}>
                  <span className="mono">{r.id}</span>
                  <span className="t">{name(r.agent)}</span>
                  <Status s={r.status} />
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section className="card trace-view" aria-label={`Trace for ${run.id}`}>
          <header className="trace-head">
            <div>
              <h2>
                <span className="mono">{run.id}</span> · {run.title}
              </h2>
              <p className="muted">
                {agent?.name} · {metaFor(run.agent).model} · started {ago(run.ago)} · {run.trigger}
              </p>
            </div>
            <Status s={run.status} />
          </header>
          <div className="trace-facts">
            <span>
              <b>{run.seconds.toFixed(1)}s</b> total
            </span>
            <span>
              <b>{run.tokens.toLocaleString('en-US')}</b> tokens
            </span>
            <span>
              <b>{usd(run.cost, 3)}</b> cost
            </span>
            <span>
              <b>{spans.length}</b> steps
            </span>
          </div>
          {failed && (
            <p className="trace-error">
              <TriangleAlert size={14} /> {failed.name}: {failed.error}
            </p>
          )}
          <ol className="wf">
            {spans.map((x, i) => (
              <li key={i} className={`wf-row ${x.kind}${x.error ? ' err' : ''}`}>
                <div className="wf-name">
                  <span className="wf-kind">{KIND_TEXT[x.kind]}</span>
                  <b className="mono">{x.name}</b>
                  <span className="sub">
                    {x.detail}
                    {x.tokens ? ` · ${x.tokens.toLocaleString('en-US')} tokens` : ''}
                  </span>
                </div>
                <div className="wf-track" aria-hidden="true">
                  <i style={{ left: `${(x.start / end) * 100}%`, width: `${Math.max(1.2, (x.dur / end) * 100)}%` }} />
                </div>
                <span className="wf-dur mono">{x.dur ? `${x.dur.toFixed(2)}s` : 'waiting'}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
