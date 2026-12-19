// Turning a cluster into a 3D stage: nodes are city blocks, pods are towers.
import type { Item, Link, StageData, Tone } from '../three/stage';
import { podTone, type PodTone } from './fmt';
import type { KPod, Snapshot } from './types';

export const POD_TONE: Record<PodTone, Tone> = { ok: 'violet', pending: 'lime', bad: 'red', done: 'gray' };
const PLATE_H = 0.3;
const PITCH = 1.02;
const POD_W = 0.7;

export interface CityOpts {
  /** Namespace to keep lit; others are dimmed. */
  ns: string;
  status: 'all' | 'ok' | 'pending' | 'bad';
  selectedNode: string | null;
}

/** Pod tower height: square root of memory in use, so a 10 GiB database doesn't dwarf the rest. */
export const podHeight = (p: KPod, maxMem: number) => (p.phase === 'Pending' ? 0.9 : p.phase === 'Succeeded' ? 0.35 : 0.5 + Math.sqrt(Math.max(p.mem, 30) / maxMem) * 7.4);

export function clusterCity(s: Snapshot, o: CityOpts): { data: StageData; plateOf: Record<string, [number, number]>; nameAnchors: string[] } {
  const pending = s.pods.filter((p) => !p.node);
  const blocks = [...s.nodes.map((n) => ({ id: n.name, pods: s.pods.filter((p) => p.node === n.name) }))];
  if (pending.length) blocks.push({ id: '__unscheduled', pods: pending });
  const per = Math.max(4, ...blocks.map((b) => b.pods.length));
  const k = Math.ceil(Math.sqrt(per));
  const plate = k * PITCH + 0.7;
  const street = 1.5;
  const step = plate + street;
  const cols = blocks.length <= 3 ? blocks.length : blocks.length <= 4 ? 2 : blocks.length <= 9 ? 3 : 4;
  const rows = Math.ceil(blocks.length / cols);
  const maxMem = Math.max(512, ...s.pods.map((p) => p.mem));
  const items: Item[] = [];
  const links: Link[] = [];
  const plateOf: Record<string, [number, number]> = {};
  blocks.forEach((b, i) => {
    const cx = ((i % cols) - (cols - 1) / 2) * step;
    const cz = (Math.floor(i / cols) - (rows - 1) / 2) * step;
    plateOf[b.id] = [cx, cz];
    const node = s.nodes.find((n) => n.name === b.id);
    const size = node ? plate : Math.ceil(Math.sqrt(Math.max(1, b.pods.length))) * PITCH + 0.7;
    const tone: Tone = !node ? 'amber' : !node.ready ? 'red' : node.pressure.length ? 'amber' : node.roles.includes('control-plane') ? 'blue' : 'violet';
    items.push({ id: `node:${b.id}`, x: cx, z: cz, w: size, d: size, h: PLATE_H, tone, kind: 'glass', dim: !!o.selectedNode && o.selectedNode !== b.id, beacon: !!node && (!node.ready || node.pressure.length > 0) });
    // Biggest pods in the middle, like a skyline.
    const sorted = [...b.pods].sort((a, c) => c.mem - a.mem);
    const order = spiral(k);
    sorted.forEach((p, j) => {
      const kk = node ? k : Math.ceil(Math.sqrt(Math.max(1, b.pods.length)));
      const [gx, gz] = (node ? order[j] : spiral(kk)[j]) ?? [j % k, Math.floor(j / k)];
      const t = podTone(p);
      const dim = (o.ns !== 'all' && p.namespace !== o.ns) || (o.status !== 'all' && t !== o.status) || (!!o.selectedNode && o.selectedNode !== b.id);
      items.push({
        id: `pod:${p.uid}`,
        x: cx + (gx - (kk - 1) / 2) * PITCH,
        z: cz + (gz - (kk - 1) / 2) * PITCH,
        y: PLATE_H,
        w: POD_W,
        d: POD_W,
        h: podHeight(p, maxMem),
        tone: POD_TONE[t],
        dim,
        beacon: t === 'bad' || (t === 'pending' && p.phase === 'Pending'),
      });
    });
  });
  // Streets between neighbouring blocks carry traffic.
  blocks.forEach((b, i) => {
    const [x, z] = plateOf[b.id];
    const right = blocks[i + 1];
    if (right && (i + 1) % cols !== 0 && right.id !== '__unscheduled') {
      const [x2] = plateOf[right.id];
      links.push({ id: `l-${b.id}-r`, a: [x + plate / 2, z], b: [x2 - plate / 2, z], tone: 'violet', pulses: 2 });
    }
    const down = blocks[i + cols];
    if (down && down.id !== '__unscheduled') {
      const [, z2] = plateOf[down.id];
      links.push({ id: `l-${b.id}-d`, a: [x, z + plate / 2], b: [x, z2 - plate / 2], tone: 'violet', pulses: 1 });
    }
  });
  // A name tag at the front corner of each block.
  const anchors = blocks.map((b) => {
    const [x, z] = plateOf[b.id];
    const half = (b.id === '__unscheduled' ? Math.ceil(Math.sqrt(Math.max(1, b.pods.length))) * PITCH + 0.7 : plate) / 2;
    return { id: `name:${b.id}`, x: x - half + 0.15, y: 0.05, z: z + half + 0.35 };
  });
  return { data: { size: [cols * step + 0.6, rows * step + 0.6], items, links, anchors }, plateOf, nameAnchors: anchors.map((a) => a.id) };
}

/** Grid cells ordered from the centre outwards. */
function spiral(k: number): [number, number][] {
  const c = (k - 1) / 2;
  const cells: [number, number][] = [];
  for (let x = 0; x < k; x++) for (let z = 0; z < k; z++) cells.push([x, z]);
  return cells.sort((a, b) => Math.hypot(a[0] - c, a[1] - c) - Math.hypot(b[0] - c, b[1] - c) || a[1] - b[1] || a[0] - b[0]);
}
