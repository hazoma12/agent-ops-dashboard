// Shared layout helpers for the 3D view on each page.
import type { AgentStatus, State } from '../data/model';
import { MODELS, metaFor, type Model } from '../data/details';
import type { Tone } from '../three/stage';

/** Agents stand in a 6 x 4 grid, in the same order everywhere. */
export const FLEET_PITCH = 3.3;
export const FLEET_W = 2.05;
export const FLEET_SIZE: [number, number] = [6 * FLEET_PITCH, 4 * FLEET_PITCH];
export const fleetXZ = (i: number): [number, number] => [((i % 6) - 2.5) * FLEET_PITCH, (Math.floor(i / 6) - 1.5) * FLEET_PITCH];

export const STATUS_TONE: Record<AgentStatus, Tone> = { running: 'violet', failed: 'red', approval: 'lime', idle: 'gray' };
export const STATUS_LABEL: Record<AgentStatus, 'good' | 'bad' | 'warn' | 'idle'> = { running: 'good', failed: 'bad', approval: 'warn', idle: 'idle' };
export const STATUS_TEXT: Record<AgentStatus, string> = { running: 'Running', failed: 'Failed', approval: 'Needs approval', idle: 'Idle' };

export const MODEL_TONE: Record<Model, Tone> = { 'Atlas L': 'violet', 'Atlas S': 'blue', 'Nova M': 'amber', 'Local 70B': 'teal' };
export const MODEL_CSS: Record<Model, string> = { 'Atlas L': 'm-violet', 'Atlas S': 'm-blue', 'Nova M': 'm-amber', 'Local 70B': 'm-teal' };

const NAMED = ['support', 'billing', 'research', 'lead', 'triage'];

/**
 * Spend per agent today. The five named agents have their own column in
 * the spend data; "Others" is split by each other agent's runs, so the
 * agents add up to the day total.
 */
export function agentSpend(s: State): Record<string, number> {
  const out: Record<string, number> = {};
  NAMED.forEach((id, i) => (out[id] = s.spend[i].amount));
  const others = s.agents.filter((a) => !NAMED.includes(a.id));
  const runs = others.reduce((n, a) => n + a.runsToday, 0) || 1;
  for (const a of others) out[a.id] = (s.spend[5].amount * a.runsToday) / runs;
  return out;
}

export function modelSpend(s: State): Record<Model, number> {
  const per = agentSpend(s);
  const out = Object.fromEntries(MODELS.map((m) => [m, 0])) as Record<Model, number>;
  for (const [id, v] of Object.entries(per)) out[metaFor(id).model] += v;
  return out;
}
