import { useMemo, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import type { State } from '../data/model';
import { ago, metaFor, recentRuns, traceFor, type RunStatus, type Span } from '../data/details';
import { Backdrop, type AxisLabel, type StageLabel } from '../three/Stage3D';
import type { StageData, Tone } from '../three/stage';
import { Status, Strip, Tiles, usd } from './ui';
import { Below, BottomRow, Bars, ChartCard, Frame, ListCard, MiniCard, Ov, PillTag, Side, StatCard } from './kit';

const KIND_TEXT = { llm: 'Model', tool: 'Tool', retrieval: 'Search', guard: 'Guard' } as const;
const KIND_TONE: Record<Span['kind'], Tone> = { llm: 'violet', tool: 'blue', retrieval: 'teal', guard: 'gray' };
const LEN = 22; // world units for the whole run
const LANE = 2.1;

export function TracesPage({ s, runId, onPick }: { s: State; runId: string | null; onPick: (id: string) => void }) {
  const runs = useMemo(() => recentRuns(s), [s]);
  const run = runs.find((r) => r.id === runId) ?? runs.find((r) => r.id === 'R-48127') ?? runs.find((r) => r.status === 'failed') ?? runs[0];
  const spans = useMemo(() => traceFor(run, s.settings.autoApprove), [run, s.settings.autoApprove]);
  const end = Math.max(...spans.map((x) => x.start + x.dur), 0.1);
  const agent = s.agents.find((a) => a.id === run.agent);
  const name = (id: string) => s.agents.find((a) => a.id === id)?.name ?? id;
  const failed = spans.find((x) => x.error);
  const [f, setF] = useState<'all' | RunStatus>('all');
  const n = (st: RunStatus) => runs.filter((r) => r.status === st).length;
  const shown = runs.filter((r) => f === 'all' || r.status === f);

  // 3D: one glass bar per step, laid along time; model steps are as tall as
  // their tokens, a failed step is red and a step waiting on a person is lime.
  const lanes = Math.max(4, spans.length);
  const maxTok = Math.max(1, ...spans.map((x) => x.tokens ?? 0));
  const data = useMemo<StageData>(() => {
    const x0 = -LEN / 2;
    return {
      size: [LEN, lanes * LANE],
      items: spans.map((x, i) => {
        const waiting = x.dur === 0;
        const w = waiting ? 1.1 : Math.max(0.45, (x.dur / end) * LEN);
        const start = waiting ? x0 + (x.start / end) * LEN - w / 2 : x0 + (x.start / end) * LEN;
        return {
          id: `${run.id}|${i}`,
          x: Math.min(start + w / 2, LEN / 2 - w / 2),
          z: (i - (lanes - 1) / 2) * LANE,
          w,
          d: 1.3,
          h: x.tokens ? 0.7 + (x.tokens / maxTok) * 2.6 : waiting ? 1.6 : 0.45,
          tone: x.error ? 'red' : waiting ? 'lime' : KIND_TONE[x.kind],
          kind: waiting ? 'tower' : 'glass',
          beacon: !!x.error || waiting,
        };
      }),
      anchors: [
        // Each step's name sits on the floor just in front of its bar.
        ...spans.map((x, i) => ({ id: `lane-${i}`, x: -LEN / 2 + (x.start / end) * LEN + 0.2, y: 0, z: (i - (lanes - 1) / 2) * LANE + 0.95 })),
        { id: 't0', x: -LEN / 2, y: 0, z: (lanes / 2 + 0.6) * LANE },
        { id: 't1', x: LEN / 2, y: 0, z: (lanes / 2 + 0.6) * LANE },
      ],
    };
  }, [spans, run.id, end, lanes, maxTok]);
  const axes: AxisLabel[] = [
    ...spans.map((x, i) => ({ id: `lane-${i}`, text: x.name, align: 'left' as const, tone: x.error ? ('red' as const) : undefined })),
    { id: 't0', text: '0s' },
    { id: 't1', text: `${end.toFixed(1)}s` },
  ];
  const labels: StageLabel[] = spans
    .map((x, i) => ({ x, i }))
    .filter(({ x }) => x.error || x.dur === 0)
    .map(({ x, i }) => ({
      id: `${run.id}|${i}`,
      title: x.name,
      sub: x.error ?? 'Waiting on a person',
      tone: x.error ? 'bad' : 'warn',
      dx: -60,
      dy: -62,
    }));
  const STATE = { success: 'done', running: 'running', failed: 'failed', approval: 'approval' } as const;
  const PILL = { success: 'Done', running: 'Running', failed: 'Failed', approval: 'Waiting' } as const;
  const kinds = (['llm', 'tool', 'retrieval', 'guard'] as const).map((k) => [k, spans.filter((x) => x.kind === k)] as const);
  const plan = spans[1]?.tokens ?? 0;
  const answer = spans[4]?.tokens ?? 0;
  return (
    <>
      <Frame>
        <Backdrop
          label={`Trace for ${run.id} in 3D`}
          chip={`Trace ${run.id}`}
          data={data}
          axes={axes}
          labels={labels}
          tip={(id) => {
            const x = spans[+id.split('|')[1]];
            if (!x) return null;
            return {
              title: x.name,
              sub: `${KIND_TEXT[x.kind]} · ${x.dur ? x.dur.toFixed(2) + 's' : 'waiting'}${x.tokens ? ` · ${x.tokens.toLocaleString('en-US')} tokens` : ''}`,
              dot: x.error ? 'failed' : x.dur === 0 ? 'approval' : 'running',
            };
          }}
          legend={['One bar per step, along time', 'Height = tokens the step used', 'Violet model, blue tool, teal search']}
        />
        <Side label="Trace summary">
          <Ov title="Traces">
            <Strip
              label="Run status"
              value={f}
              onChange={setF}
              items={[
                ['all', 'All', runs.length],
                ['failed', 'Failed', n('failed')],
                ['approval', 'Waiting', n('approval')],
                ['success', 'Done', n('success')],
              ]}
            />
            <Tiles
              items={[
                { label: failed ? 'Failed at step' : 'Steps', value: failed ? String(spans.indexOf(failed) + 1) : String(spans.length), tone: failed ? 'bad' : 'ok' },
                { label: 'Duration', value: `${run.seconds.toFixed(1)}s`, tone: 'info' },
              ]}
            />
          </Ov>
          <ChartCard title="Where the time went" big={run.seconds.toFixed(1)} unit="sec" note={run.id}>
            <Bars
              height={110}
              bars={spans.map((x) => ({
                v: x.dur || end * 0.04,
                tone: x.error ? 'red' : x.dur === 0 ? 'lime' : x.kind === 'llm' ? 'violet' : x.kind === 'tool' ? 'blue' : x.kind === 'retrieval' ? 'teal' : 'white',
                label: x.name,
                title: `${x.name}: ${x.dur ? x.dur.toFixed(2) + 's' : 'waiting'}`,
              }))}
              axis={['start', `${end.toFixed(1)}s`]}
            />
          </ChartCard>
          <div className="pair">
            <MiniCard
              title="Tokens"
              value={run.tokens.toLocaleString('en-US')}
              sub={plan || answer ? `${plan.toLocaleString('en-US')} plan · ${answer.toLocaleString('en-US')} answer` : 'stopped before the answer'}
              spark={spans.map((x) => x.tokens ?? 0)}
              foot={<PillTag>{metaFor(run.agent).model}</PillTag>}
            />
            <MiniCard
              title="Cost"
              value={usd(run.cost, 3)}
              sub={`${run.trigger} · started ${ago(run.ago)}`}
              tone={failed ? 'bad' : undefined}
              foot={<PillTag>{failed ? 'Failed' : run.status === 'approval' ? 'Waiting' : run.status === 'running' ? 'Running' : 'Done'}</PillTag>}
            />
          </div>
          <ListCard
            title="Recent runs"
            grow
            rows={shown.slice(0, 30).map((r) => ({
              id: r.id,
              title: `${r.id} · ${name(r.agent)}`,
              time: ago(r.ago),
              state: STATE[r.status],
              on: r.id === run.id,
              onClick: () => onPick(r.id),
              pill: <PillTag>{PILL[r.status]}</PillTag>,
            }))}
          />
        </Side>
        <BottomRow>
          <StatCard
            title="This run"
            big={run.id}
            cells={[
              { label: 'Agent', value: (agent?.name ?? run.agent).replace(' Agent', '') },
              { label: 'Model', value: metaFor(run.agent).model },
              { label: 'Trigger', value: run.trigger },
              { label: 'Status', value: PILL[run.status], tone: failed ? 'hot' : run.status === 'approval' ? 'good' : undefined },
            ]}
            bars={spans.map((x) => x.tokens ?? 1)}
          />
          <StatCard
            title="Time by kind"
            big={String(spans.length)}
            unit="steps"
            cells={kinds.map(([k, xs]) => ({
              label: KIND_TEXT[k],
              value: xs.length ? `${xs.reduce((t, x) => t + x.dur, 0).toFixed(2)}s` : '·',
              tone: xs.some((x) => x.error) ? 'hot' : undefined,
            }))}
            bars={spans.map((x) => x.dur || 0.05)}
          />
        </BottomRow>
      </Frame>
      <Below title={`Trace for ${run.id}`}>
      <div className="traces one">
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
      </Below>
    </>
  );
}
