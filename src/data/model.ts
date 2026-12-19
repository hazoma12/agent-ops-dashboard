// Mock data for the agent ops console. Everything the UI shows is derived
// from this one state object, so the city, the cards and the task list can
// never disagree with each other.

export type AgentStatus = 'running' | 'idle' | 'failed' | 'approval';

export interface Agent {
  id: string;
  name: string;
  status: AgentStatus;
  runsToday: number;
  runsLastHour: number;
  /** Tokens used today, in thousands. */
  tokensK: number;
  latency: number;
  /** Hourly success samples for the agent card, 06:00 to 23:00. */
  hourly: number[];
}

export type TaskState = 'done' | 'running' | 'approval' | 'failed';
export interface Task {
  id: number;
  title: string;
  agent: string;
  state: TaskState;
  seconds: number;
}

export interface SpendCol {
  agent: string;
  amount: number;
  /** Change against the 7-day average, in percent. */
  delta: number;
}

export interface Notice {
  id: number;
  tone: 'bad' | 'warn' | 'good';
  title: string;
  body: string;
  agent: string;
}

export type IncidentStatus = 'open' | 'acknowledged' | 'resolved';
export interface IncidentEvent {
  /** Minutes before the demo's "now". */
  ago: number;
  text: string;
}
export interface Incident {
  id: string;
  agent: string;
  title: string;
  severity: 'high' | 'medium' | 'low';
  status: IncidentStatus;
  /** Minutes before the demo's "now". */
  startedAgo: number;
  events: IncidentEvent[];
}

export interface ApprovalItem {
  id: string;
  agent: string;
  action: string;
  amount: number;
  reason: string;
  /** Minutes before the demo's "now". */
  ago: number;
  status: 'pending' | 'approved' | 'declined';
}

export interface Settings {
  workspace: string;
  autoApprove: number;
  refreshSec: number;
  models: Record<string, boolean>;
  notify: { failures: boolean; approvals: boolean; budget: boolean; digest: boolean };
}

export interface State {
  live: boolean;
  tick: number;
  agents: Agent[];
  runs: number;
  tools: number;
  models: number;
  /** Success rate in percent, every 30 min from 06:00. */
  success: number[];
  /** Runs per half hour, same slots as success. */
  volume: number[];
  tasks: Task[];
  spend: SpendCol[];
  /** Spend per 10 minutes, oldest first, for the bar strip. */
  spendBars: number[];
  budget: { used: number; limit: number; alertAt: number; recentFrom: number };
  latency: { p50: number[]; p95: number[]; base50: number; base95: number };
  notices: Notice[];
  nextTaskId: number;
  incidents: Incident[];
  approvals: ApprovalItem[];
  settings: Settings;
}

/** Index of the current hour in Agent.hourly (06:00 + 8h = 14:00). */
export const NOW_HOUR = 8;

export const LATENCY_AGENTS = ['support', 'billing', 'research', 'lead', 'triage'] as const;

// Seeded random, so the first paint is the same on every load.
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const R = rng(42);

const AGENT_DEFS: [string, string, AgentStatus, number][] = [
  ['support', 'Support Agent', 'running', 185],
  ['research', 'Research Agent', 'failed', 89],
  ['billing', 'Billing Agent', 'approval', 72],
  ['lead', 'Lead Agent', 'running', 51],
  ['triage', 'Triage Agent', 'running', 91],
  ['onboarding', 'Onboarding Agent', 'running', 47],
  ['sales', 'Sales Agent', 'running', 44],
  ['docs', 'Docs Agent', 'running', 13],
  ['qa', 'QA Agent', 'running', 108],
  ['security', 'Security Agent', 'idle', 57],
  ['ops', 'Ops Agent', 'running', 33],
  ['scheduler', 'Scheduler Agent', 'idle', 27],
  ['translate', 'Translate Agent', 'running', 27],
  ['summarize', 'Summary Agent', 'running', 33],
  ['retention', 'Retention Agent', 'idle', 27],
  ['pricing', 'Pricing Agent', 'failed', 45],
  ['compliance', 'Compliance Agent', 'idle', 64],
  ['refunds', 'Refunds Agent', 'running', 27],
  ['search', 'Search Agent', 'running', 27],
  ['data', 'Data Agent', 'idle', 50],
  ['routing', 'Routing Agent', 'idle', 75],
  ['insights', 'Insights Agent', 'failed', 37],
  ['outreach', 'Outreach Agent', 'idle', 33],
  ['moderation', 'Moderation Agent', 'idle', 22],
];

function hourlyFor(id: string): number[] {
  if (id === 'support') {
    // The shape from the design, then a few later hours.
    // 06:00 to 23:00; 14:00 (index 8) is the current hour.
    return [70, 74, 68, 55, 78, 66, 92, 74, 85, 80, 88, 76, 83, 90, 79, 86, 82, 88];
  }
  return Array.from({ length: 18 }, () => 55 + R() * 40);
}

/** Success rate per half hour, 06:00 to 20:30; the last one is the live slot. */
function successSeries(): number[] {
  return [
    92.2, 91.3, 92.4, 89.1, 90.4, 91.6, 92.6, 93.1, 94.2, 95.0, 95.6, 96.0, 96.2, 99.2, 99.2, 96.1, 96.4, 95.6, 96.1,
    96.8, 97.4, 96.9, 99.2, 99.2, 96.1, 96.3, 97.0, 97.6, 98.0, 97.2,
  ];
}

/** Runs per half hour; they add up to the day's 1,284. */
const VOLUME = [6, 8, 11, 14, 18, 22, 26, 31, 35, 40, 44, 49, 54, 54, 54, 54, 54, 54, 54, 54, 54, 54, 54, 54, 54, 54, 54, 54, 54, 62];

/** The headline rate is weighted by how many runs each half hour had. */
export const successRate = (s: State) => {
  let n = 0;
  let w = 0;
  s.success.forEach((v, i) => {
    n += v * s.volume[i];
    w += s.volume[i];
  });
  return n / w;
};

/** Every agent id, in display order. */
export const AGENT_IDS = AGENT_DEFS.map((d) => d[0]);

export function initialState(): State {
  const agents: Agent[] = AGENT_DEFS.map(([id, name, status, runsToday]) => ({
    id,
    name,
    status,
    runsToday,
    runsLastHour: id === 'support' ? 18 : Math.round(runsToday / 11),
    tokensK: id === 'support' ? 48 : Math.round(runsToday * (0.18 + R() * 0.2)),
    latency: id === 'support' ? 1.2 : +(0.8 + R() * 2.4).toFixed(1),
    hourly: hourlyFor(id),
  }));
  const spendBars = Array.from({ length: 64 }, (_, i) => 8 + Math.abs(Math.sin(i * 1.7)) * 10 + R() * 12);
  return {
    live: true,
    tick: 0,
    agents,
    // The day's runs are the sum of every agent's runs, so the strip and the towers agree.
    runs: agents.reduce((n, a) => n + a.runsToday, 0),
    tools: 38,
    models: 4,
    success: successSeries(),
    volume: VOLUME.slice(),
    tasks: [
      { id: 3, title: 'Resolve ticket #8841 · refund request', agent: 'support', state: 'done', seconds: 4.2 },
      { id: 2, title: 'Draft reply to Acme Corp', agent: 'support', state: 'running', seconds: 1.2 },
      { id: 1, title: 'Refund $10,000 · Order #48213', agent: 'billing', state: 'approval', seconds: 0 },
    ],
    spend: [
      { agent: 'Support', amount: 210, delta: -2 },
      { agent: 'Billing', amount: 248, delta: 6 },
      { agent: 'Research', amount: 231, delta: -1 },
      { agent: 'Lead', amount: 264, delta: 9 },
      { agent: 'Triage', amount: 229, delta: -4 },
      { agent: 'Others', amount: 300.6, delta: 12 },
    ],
    spendBars,
    budget: { used: 390, limit: 500, alertAt: 0.9, recentFrom: 236 },
    latency: { p50: [-0.4, 1.2, 2.1, -0.3, -0.6], p95: [-0.2, -0.8, 3.4, 0.5, -0.1], base50: 1.8, base95: 3.6 },
    notices: [
      { id: 1, tone: 'bad', title: 'Research Agent failed', body: 'Source fetch timed out. A retry is ready.', agent: 'research' },
      { id: 2, tone: 'warn', title: 'Billing Agent needs approval', body: 'Refund $10,000 on order #48213.', agent: 'billing' },
      { id: 3, tone: 'good', title: 'Support Agent is healthy', body: '18 runs in the last hour, no errors.', agent: 'support' },
    ],
    nextTaskId: 4,
    // One open incident per failed agent, so the Incidents page and the
    // Failed counter always agree.
    incidents: [
      {
        id: 'INC-214',
        agent: 'research',
        title: 'Source fetch timed out',
        severity: 'high',
        status: 'open',
        startedAgo: 18,
        events: [
          { ago: 18, text: 'Run R-48127 failed: fetch to source timed out after 30s' },
          { ago: 17, text: 'Automatic retry 1 of 2 failed the same way' },
          { ago: 16, text: 'Agent paused, retry ready' },
        ],
      },
      {
        id: 'INC-213',
        agent: 'pricing',
        title: 'Price feed returned stale data',
        severity: 'medium',
        status: 'open',
        startedAgo: 42,
        events: [
          { ago: 42, text: 'Validation failed: feed timestamp older than 2 hours' },
          { ago: 41, text: 'Agent stopped before writing prices' },
        ],
      },
      {
        id: 'INC-212',
        agent: 'insights',
        title: 'Tool error: warehouse query over limit',
        severity: 'low',
        status: 'acknowledged',
        startedAgo: 95,
        events: [
          { ago: 95, text: 'warehouse.query rejected: scan exceeds 50 GB limit' },
          { ago: 70, text: 'Acknowledged by on-call' },
        ],
      },
      {
        id: 'INC-209',
        agent: 'support',
        title: 'Latency above 4s for 10 minutes',
        severity: 'medium',
        status: 'resolved',
        startedAgo: 260,
        events: [
          { ago: 260, text: 'p95 latency crossed 4s' },
          { ago: 248, text: 'Model fallback switched on' },
          { ago: 244, text: 'Latency back under 2s, resolved' },
        ],
      },
    ],
    approvals: [
      { id: 'APR-88', agent: 'billing', action: 'Refund $10,000 · Order #48213', amount: 10000, reason: 'Over the $2,500 auto-approve limit', ago: 6, status: 'pending' },
      { id: 'APR-87', agent: 'refunds', action: 'Refund $1,900 · Order #48177', amount: 1900, reason: 'Under the limit, approved by policy', ago: 52, status: 'approved' },
      { id: 'APR-86', agent: 'outreach', action: 'Email 4,200 leads · Winter promo', amount: 0, reason: 'Bulk send over 1,000 recipients', ago: 130, status: 'approved' },
      { id: 'APR-85', agent: 'billing', action: 'Credit $3,400 · Acme Corp', amount: 3400, reason: 'Over the $2,500 auto-approve limit', ago: 205, status: 'declined' },
    ],
    settings: {
      workspace: 'Acme operations',
      autoApprove: 2500,
      refreshSec: 2,
      models: { 'Atlas L': true, 'Atlas S': true, 'Nova M': true, 'Local 70B': true },
      notify: { failures: true, approvals: true, budget: true, digest: false },
    },
  };
}

const NEW_TASKS: [string, string][] = [
  ['Classify inbound email from Northwind', 'triage'],
  ['Summarize call with Globex', 'summarize'],
  ['Draft follow-up to Initech', 'lead'],
  ['Answer chat #22107 · shipping delay', 'support'],
  ['Translate FAQ update to Arabic', 'translate'],
  ['Check invoice #9312 for duplicates', 'billing'],
  ['Route ticket #8862 to tier 2', 'routing'],
  ['Write release note for v2.14', 'docs'],
  ['Score 40 new leads from webinar', 'lead'],
  ['Reply to review on order #48190', 'support'],
];

const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** One live step: about every 2 seconds. Pure, so it is easy to test. */
export function step(s: State, r: () => number = Math.random): State {
  const tick = s.tick + 1;
  const agents = s.agents.map((a) => ({ ...a }));

  // Runs land on running agents.
  let newRuns = 0;
  for (const a of agents) {
    if (a.status === 'running' && r() < 0.35) {
      a.runsToday += 1;
      newRuns += 1;
      if (r() < 0.5) a.runsLastHour += 1;
      a.tokensK += r() < 0.5 ? 1 : 0;
    }
  }
  // Now and then an idle agent picks up work and a running one goes idle,
  // so the running count moves without drifting.
  if (r() < 0.12) {
    const idle = agents.filter((a) => a.status === 'idle');
    const running = agents.filter((a) => a.status === 'running' && a.id !== 'support');
    if (idle.length && running.length) {
      idle[Math.floor(r() * idle.length)].status = 'running';
      running[Math.floor(r() * running.length)].status = 'idle';
    }
  }
  const support = agents.find((a) => a.id === 'support')!;
  support.latency = round(clamp(support.latency + (r() - 0.5) * 0.2, 0.9, 1.6));
  const h = support.hourly.slice();
  h[NOW_HOUR] = clamp(h[NOW_HOUR] + (r() - 0.5) * 6, 70, 96);
  support.hourly = h;

  // Success rate: only the newest half hour moves.
  const success = s.success.slice();
  const last = success.length - 1;
  success[last] = round(clamp(success[last] + (r() - 0.5) * 0.4, 96.9, 97.6));
  const volume = s.volume.slice();

  // Tasks: the running one ticks up, finishes, and a new one arrives.
  let tasks = s.tasks.map((t) => ({ ...t }));
  let nextTaskId = s.nextTaskId;
  for (const t of tasks) if (t.state === 'running') t.seconds = round(t.seconds + 0.4 + r() * 0.6);
  const run = tasks.find((t) => t.state === 'running');
  if (run && run.seconds > 3 + r() * 4) {
    run.state = 'done';
    const [title, agent] = NEW_TASKS[nextTaskId % NEW_TASKS.length];
    tasks = [{ id: nextTaskId++, title, agent, state: 'running' as const, seconds: 0.2 }, ...tasks];
  }
  // Keep tasks that wait on someone, plus the newest few.
  const waiting = tasks.filter((t) => t.state === 'approval' || t.state === 'failed');
  const rest = tasks.filter((t) => t.state !== 'approval' && t.state !== 'failed').slice(0, Math.max(1, 3 - waiting.length));
  tasks = [...rest, ...waiting].slice(0, 6);

  // Spend: small amounts per agent.
  const spend = s.spend.map((c) => ({ ...c }));
  const added = round(0.2 + r() * 1.4, 2);
  const col = spend[Math.floor(r() * spend.length)];
  col.amount = round(col.amount + added, 2);
  const spendBars = s.spendBars.slice();
  spendBars[spendBars.length - 1] += added * 3;
  if (tick % 5 === 0) {
    spendBars.shift();
    spendBars.push(6 + r() * 18);
  }
  const budget = { ...s.budget, used: round(Math.min(s.budget.limit * 1.2, s.budget.used + (r() < 0.3 ? added : 0)), 2) };

  // Latency deltas wander a little around where they are.
  const wobble = (v: number) => round(clamp(v + (r() - 0.5) * 0.2, -1.5, 4));
  const latency = {
    ...s.latency,
    base50: round(clamp(s.latency.base50 + (r() - 0.5) * 0.1, 1.5, 2.2)),
    p50: s.latency.p50.map(wobble),
    p95: s.latency.p95.map(wobble),
  };

  volume[last] += newRuns;
  return { ...s, tick, agents, runs: s.runs + newRuns, success, volume, tasks, nextTaskId, spend, spendBars, budget, latency };
}

export function retryAgent(s: State, id: string): State {
  return {
    ...s,
    agents: s.agents.map((a) => (a.id === id ? { ...a, status: 'running' } : a)),
    notices: s.notices.filter((n) => n.agent !== id || n.tone !== 'bad'),
    tasks: s.tasks.map((t) => (t.agent === id && t.state === 'failed' ? { ...t, state: 'running', seconds: 0.1 } : t)),
    incidents: s.incidents.map((i) =>
      i.agent === id && i.status !== 'resolved'
        ? { ...i, status: 'resolved', events: [...i.events, { ago: 0, text: 'Retried from the console, agent running again' }] }
        : i,
    ),
  };
}

export function setIncident(s: State, id: string, status: IncidentStatus): State {
  const inc = s.incidents.find((i) => i.id === id);
  if (!inc) return s;
  // Resolving an incident retries its agent, so the Failed counter follows.
  if (status === 'resolved') return retryAgent(s, inc.agent);
  return {
    ...s,
    incidents: s.incidents.map((i) => (i.id === id ? { ...i, status, events: [...i.events, { ago: 0, text: 'Acknowledged from the console' }] } : i)),
  };
}

/** Start or stop an agent by hand from the Agents page. */
export function setAgentRunning(s: State, id: string, on: boolean): State {
  return { ...s, agents: s.agents.map((a) => (a.id === id && (a.status === 'running' || a.status === 'idle') ? { ...a, status: on ? 'running' : 'idle' } : a)) };
}

export function resolveApproval(s: State, id: string, approve: boolean): State {
  return {
    ...s,
    agents: s.agents.map((a) => (a.id === id ? { ...a, status: approve ? 'running' : 'idle' } : a)),
    notices: s.notices.filter((n) => n.agent !== id || n.tone !== 'warn'),
    tasks: s.tasks.map((t) =>
      t.agent === id && t.state === 'approval' ? { ...t, state: approve ? 'running' : 'done', seconds: approve ? 0.1 : 0, title: approve ? t.title : t.title + ' · declined' } : t,
    ),
    approvals: s.approvals.map((a) => (a.agent === id && a.status === 'pending' ? { ...a, status: approve ? 'approved' : 'declined', ago: 0 } : a)),
  };
}

export const spendTotal = (s: State) => s.spend.reduce((n, c) => n + c.amount, 0);
