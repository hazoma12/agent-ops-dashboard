// The home screen keeps the city exactly as the design draws it: 24 towers
// at fixed places and heights. Each tower carries one workload. The biggest
// workload by memory takes the tallest tower, a failing one takes the tower
// the design paints red, one that isn't ready takes the lime one, and the
// rest follow by memory, tallest tower first.
import { DESIGN_BUILDINGS, RUNS_PER_UNIT } from '../../city/layout';
import type { AgentStatus } from '../../data/model';
import { podTone, podsOf } from '../fmt';
import type { KWorkload, Snapshot } from '../types';

export interface Slot {
  /** The design tower's id, which the scene places and labels. */
  id: string;
  w: KWorkload | null;
  name: string;
  status: AgentStatus;
  /** The scene sizes towers by this; it stays the design height. */
  runsToday: number;
  mem: number;
}

const TOWERS = DESIGN_BUILDINGS.filter((b) => b.agent).sort((a, b) => b.h - a.h);
const HEIGHT = Object.fromEntries(TOWERS.map((b) => [b.agent!, b.h]));
const RED = 'research';
const LIME = 'billing';
const TOP = 'support';

export const wkey = (w: KWorkload) => `${w.namespace}/${w.name}`;

export function workloadStatus(s: Snapshot, w: KWorkload): AgentStatus {
  if (w.kind === 'CronJob') return 'idle';
  const pods = podsOf(s, w);
  if (pods.some((p) => podTone(p) === 'bad')) return 'failed';
  if (w.ready < w.desired || pods.some((p) => p.phase === 'Pending')) return 'approval';
  return 'running';
}

export function slotsFor(s: Snapshot, prev?: Map<string, string>): { slots: Slot[]; byWorkload: Map<string, string> } {
  const mem = (w: KWorkload) => w.mem[w.mem.length - 1] ?? 0;
  const list = [...s.workloads].sort((a, b) => mem(b) - mem(a)).slice(0, TOWERS.length);
  const taken = new Map<string, KWorkload>();
  const byWorkload = new Map<string, string>();
  const put = (slot: string, w: KWorkload) => {
    taken.set(slot, w);
    byWorkload.set(wkey(w), slot);
  };
  // Keep a workload on its tower while it stays in the same state, so towers don't swap every few seconds.
  const want = (w: KWorkload) => {
    const st = workloadStatus(s, w);
    return st === 'failed' ? RED : st === 'approval' ? LIME : null;
  };
  for (const w of list) {
    const forced = want(w);
    if (forced && !taken.has(forced)) put(forced, w);
  }
  const rest = list.filter((w) => !byWorkload.has(wkey(w)));
  if (rest.length && !taken.has(TOP)) put(TOP, rest.shift()!);
  for (const w of rest) {
    const old = prev?.get(wkey(w));
    if (old && !taken.has(old) && old !== RED && old !== LIME) put(old, w);
  }
  const free = TOWERS.map((t) => t.agent!).filter((id) => !taken.has(id) && id !== RED && id !== LIME);
  for (const w of rest) if (!byWorkload.has(wkey(w))) put(free.shift() ?? TOWERS.find((t) => !taken.has(t.agent!))!.agent!, w);

  const slots: Slot[] = TOWERS.map((t) => {
    const w = taken.get(t.agent!) ?? null;
    return {
      id: t.agent!,
      w,
      name: w?.name ?? '',
      status: w ? workloadStatus(s, w) : 'idle',
      runsToday: Math.round(HEIGHT[t.agent!] * RUNS_PER_UNIT),
      mem: w ? mem(w) : 0,
    };
  });
  return { slots, byWorkload };
}
