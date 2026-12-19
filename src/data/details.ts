// Detail data for the inner pages: what each agent runs on, the tools, the
// recent runs and their traces. Generated from fixed seeds, and tied to the
// live state, so counts on every page agree with the overview.
import { rng, spendTotal, type State, type Task } from './model';

export const MODELS = ['Atlas L', 'Atlas S', 'Nova M', 'Local 70B'] as const;
export type Model = (typeof MODELS)[number];

/** Price per 1k tokens, used for run costs and the Cost page. */
export const MODEL_PRICE: Record<Model, number> = { 'Atlas L': 0.012, 'Atlas S': 0.002, 'Nova M': 0.006, 'Local 70B': 0.0008 };

export interface AgentMeta {
  model: Model;
  tools: string[];
  owner: string;
  job: string;
}

// 38 tools, the number on the overview strip.
export const TOOLS: { name: string; calls: number; errors: number }[] = [
  ['crm.lookup', 1820, 4], ['crm.update', 610, 2], ['tickets.read', 2140, 3], ['tickets.reply', 940, 6], ['tickets.route', 512, 1],
  ['email.send', 388, 2], ['email.read', 1204, 0], ['chat.reply', 1690, 5], ['kb.search', 2410, 2], ['kb.write', 64, 0],
  ['stripe.refund', 41, 0], ['stripe.charge.read', 312, 1], ['stripe.credit', 18, 0], ['invoice.read', 455, 0], ['invoice.match', 220, 3],
  ['web.fetch', 980, 31], ['web.search', 760, 6], ['pdf.extract', 410, 4], ['sheets.read', 290, 0], ['sheets.write', 96, 1],
  ['warehouse.query', 340, 12], ['metrics.read', 610, 0], ['calendar.book', 120, 1], ['calendar.read', 380, 0], ['slack.post', 270, 0],
  ['slack.read', 820, 1], ['translate.text', 530, 0], ['summarize.doc', 488, 2], ['leads.score', 702, 3], ['leads.enrich', 455, 9],
  ['pricing.feed', 96, 14], ['pricing.write', 22, 0], ['policy.check', 1310, 0], ['pii.redact', 1540, 0], ['moderation.scan', 640, 1],
  ['jira.create', 74, 0], ['github.read', 150, 2], ['scheduler.enqueue', 260, 0],
].map(([name, calls, errors]) => ({ name: name as string, calls: calls as number, errors: errors as number }));

const META: Record<string, Omit<AgentMeta, 'tools'> & { tools: number[] }> = {
  support: { model: 'Atlas L', owner: 'Customer care', job: 'Answers tickets and chats', tools: [0, 2, 3, 7, 8, 33, 32] },
  research: { model: 'Atlas L', owner: 'Strategy', job: 'Collects and checks sources', tools: [15, 16, 17, 27] },
  billing: { model: 'Atlas L', owner: 'Finance', job: 'Refunds, credits and invoices', tools: [10, 11, 12, 13, 14, 32] },
  lead: { model: 'Nova M', owner: 'Sales', job: 'Scores and follows up leads', tools: [28, 29, 0, 5] },
  triage: { model: 'Atlas S', owner: 'Customer care', job: 'Sorts and routes new tickets', tools: [2, 4, 6, 33] },
  onboarding: { model: 'Nova M', owner: 'Customer care', job: 'Guides new customers', tools: [5, 8, 22] },
  sales: { model: 'Nova M', owner: 'Sales', job: 'Drafts quotes and replies', tools: [0, 5, 18] },
  docs: { model: 'Atlas S', owner: 'Product', job: 'Keeps help docs current', tools: [8, 9, 36] },
  qa: { model: 'Atlas S', owner: 'Customer care', job: 'Reviews agent replies', tools: [2, 32, 34] },
  security: { model: 'Local 70B', owner: 'Security', job: 'Watches access and PII', tools: [33, 32, 24] },
  ops: { model: 'Atlas S', owner: 'Operations', job: 'Runs scheduled jobs', tools: [37, 21, 24] },
  scheduler: { model: 'Atlas S', owner: 'Operations', job: 'Books meetings', tools: [22, 23] },
  translate: { model: 'Nova M', owner: 'Customer care', job: 'Translates replies and docs', tools: [26] },
  summarize: { model: 'Atlas S', owner: 'Operations', job: 'Summarizes calls and threads', tools: [27, 25] },
  retention: { model: 'Nova M', owner: 'Sales', job: 'Flags accounts at risk', tools: [0, 21] },
  pricing: { model: 'Atlas L', owner: 'Finance', job: 'Updates prices from the feed', tools: [30, 31, 18] },
  compliance: { model: 'Local 70B', owner: 'Legal', job: 'Checks replies against policy', tools: [32, 33] },
  refunds: { model: 'Atlas S', owner: 'Finance', job: 'Small refunds under the limit', tools: [10, 13] },
  search: { model: 'Atlas S', owner: 'Product', job: 'Answers questions from the docs', tools: [8, 16] },
  data: { model: 'Nova M', owner: 'Analytics', job: 'Builds daily reports', tools: [20, 18, 19] },
  routing: { model: 'Atlas S', owner: 'Customer care', job: 'Balances queues', tools: [4, 25] },
  insights: { model: 'Nova M', owner: 'Analytics', job: 'Finds trends in usage', tools: [20, 21] },
  outreach: { model: 'Nova M', owner: 'Sales', job: 'Sends campaigns', tools: [5, 29] },
  moderation: { model: 'Local 70B', owner: 'Trust and safety', job: 'Screens user content', tools: [34, 33] },
};

export function metaFor(id: string): AgentMeta {
  const m = META[id];
  return { ...m, tools: m.tools.map((i) => TOOLS[i].name) };
}

// ---- runs ---------------------------------------------------------------------

export type RunStatus = 'success' | 'failed' | 'running' | 'approval';
export interface Run {
  id: string;
  agent: string;
  title: string;
  status: RunStatus;
  /** Minutes before now. */
  ago: number;
  seconds: number;
  tokens: number;
  cost: number;
  trigger: 'chat' | 'email' | 'webhook' | 'schedule';
}

const TITLES: Record<string, string[]> = {
  support: ['Answer chat about delivery date', 'Resolve ticket · password reset', 'Reply to review on order', 'Explain invoice to customer'],
  research: ['Collect sources on EU AI rules', 'Check claims in market brief', 'Summarize competitor launch'],
  billing: ['Match invoice to payment', 'Refund request review', 'Credit note for Acme Corp'],
  lead: ['Score webinar leads', 'Draft follow-up to Initech', 'Enrich lead from form'],
  triage: ['Classify inbound email', 'Route ticket to tier 2', 'Tag urgent ticket'],
};
const GENERIC = ['Scheduled job', 'Handle request', 'Process queue item', 'Update record'];
const TRIGGERS: Run['trigger'][] = ['chat', 'email', 'webhook', 'schedule'];

let history: Run[] | null = null;

/** History is generated once, so the list doesn't reshuffle on every tick. */
function baseRuns(s: State): Run[] {
  if (history) return history;
  const r = rng(2026);
  const weights = s.agents.map((a) => Math.max(1, a.runsToday));
  const total = weights.reduce((n, w) => n + w, 0);
  const pick = () => {
    let x = r() * total;
    for (let i = 0; i < weights.length; i++) if ((x -= weights[i]) <= 0) return s.agents[i];
    return s.agents[0];
  };
  const runs: Run[] = [];
  let ago = 0.4;
  for (let i = 0; i < 140; i++) {
    const a = pick();
    const titles = TITLES[a.id] ?? GENERIC;
    const seconds = +(0.6 + r() * a.latency * 2.4).toFixed(1);
    const tokens = Math.round(800 + r() * 5200);
    const price = MODEL_PRICE[META[a.id].model];
    runs.push({
      id: `R-${48200 - i * 3 - Math.floor(r() * 3)}`,
      agent: a.id,
      title: titles[Math.floor(r() * titles.length)],
      status: r() < 0.03 ? 'failed' : 'success',
      ago: Math.round(ago * 10) / 10,
      seconds,
      tokens,
      cost: +((tokens / 1000) * price).toFixed(4),
      trigger: TRIGGERS[Math.floor(r() * 4)],
    });
    ago += 0.4 + r() * 1.6;
  }
  history = runs;
  return runs;
}

/** The last 3 hours of runs, newest first. Failed agents' last run failed. */
export function recentRuns(s: State): Run[] {
  const runs = baseRuns(s).map((x) => ({ ...x }));
  // Scale run costs so the average run costs what the Cost page says
  // (today's spend over today's runs): tool fees and retries are in there too.
  const raw = runs.reduce((n, x) => n + x.cost, 0) / runs.length;
  const k = spendTotal(s) / s.runs / raw;
  for (const x of runs) x.cost = +(x.cost * k).toFixed(3);
  // The latest run of every failed agent is a failure, and the billing
  // refund is waiting on approval: the same facts the overview shows.
  for (const a of s.agents) {
    const last = runs.find((x) => x.agent === a.id);
    if (!last) continue;
    if (a.status === 'failed') {
      last.status = 'failed';
      if (a.id === 'research') {
        last.id = 'R-48127';
        last.title = 'Collect sources on EU AI rules';
        last.ago = 18; // when INC-214 opened
      }
    } else if (last.status === 'failed' && a.status !== 'idle') last.status = 'success';
  }
  const live: Run[] = s.tasks
    .filter((t) => t.state === 'running' || t.state === 'approval')
    .map((t: Task) => ({
      id: `R-${48210 + t.id}`,
      agent: t.agent,
      title: t.title,
      status: t.state === 'running' ? 'running' : 'approval',
      ago: 0,
      seconds: t.seconds,
      tokens: Math.round(400 + t.seconds * 900),
      cost: +((spendTotal(s) / s.runs) * Math.min(1, t.seconds / 4)).toFixed(3),
      trigger: 'chat',
    }));
  runs.sort((x, y) => x.ago - y.ago);
  return [...live, ...runs];
}

// ---- traces ---------------------------------------------------------------------

export interface Span {
  name: string;
  kind: 'llm' | 'tool' | 'retrieval' | 'guard';
  start: number;
  dur: number;
  tokens?: number;
  detail: string;
  error?: string;
}

/** A believable span tree for a run, stable for the same run id. */
export function traceFor(run: Run, autoApprove: number): Span[] {
  const seed = [...run.id].reduce((n, c) => n * 31 + c.charCodeAt(0), 7);
  const r = rng(seed);
  const meta = metaFor(run.agent);
  const total = Math.max(run.seconds, 0.8);
  const spans: Span[] = [];
  let t = 0;
  const add = (name: string, kind: Span['kind'], frac: number, detail: string, tokens?: number) => {
    const dur = +(total * frac).toFixed(2);
    spans.push({ name, kind, start: +t.toFixed(2), dur, detail, tokens });
    t += dur;
  };
  add('policy.check', 'guard', 0.05, 'Input passed policy and PII checks');
  add(`${meta.model} · plan`, 'llm', 0.22 + r() * 0.08, 'Planned 2 tool calls', Math.round(run.tokens * 0.35));
  const tools = meta.tools.filter((x) => x !== 'policy.check');
  const t1 = tools[Math.floor(r() * tools.length)] ?? 'kb.search';
  const t2 = tools[Math.floor(r() * tools.length)] ?? 'crm.lookup';
  add(t1, t1.includes('search') ? 'retrieval' : 'tool', 0.18 + r() * 0.1, `Returned ${2 + Math.floor(r() * 9)} results`);
  add(t2, 'tool', 0.12 + r() * 0.08, 'OK');
  const rest = Math.max(0.05, 1 - t / total - 0.04);
  add(`${meta.model} · answer`, 'llm', rest, 'Wrote the final reply', Math.round(run.tokens * 0.65));
  add('pii.redact', 'guard', 0.04, 'Output checked, nothing to redact');
  if (run.status === 'failed') {
    const bad = spans[2];
    bad.error = run.agent === 'research' ? 'Timed out after 30s fetching the source' : run.agent === 'pricing' ? 'Feed data older than 2 hours' : 'Tool returned an error';
    bad.detail = 'Failed';
    spans.length = 3;
  }
  if (run.status === 'approval') {
    spans.length = 3;
    spans.push({ name: 'approval.wait', kind: 'guard', start: t, dur: 0, detail: `Waiting on a person: over the $${autoApprove.toLocaleString()} auto-approve limit` });
  }
  return spans;
}

export const ago = (m: number) => (m < 1 ? 'now' : m < 60 ? `${Math.round(m)}m ago` : `${Math.floor(m / 60)}h ${Math.round(m % 60)}m ago`);
