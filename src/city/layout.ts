// The city as drawn in the design. Buildings are given where they appear in
// the 1440 x 1043 design frame (roof centre in pixels, roof width in pixels,
// height in world units) and converted to ground positions with the same
// camera the scene uses, so the default view lines up with the design.

export const AZ_DEG = 45;
export const EL_DEG = 39;
/** World units per screen pixel at zoom 1 on wide screens. */
export const UPP = 0.043;
export const BASE_TARGET: [number, number, number] = [0.5, 0, 0.5];
/** The design frame and how far the city centre is pushed (side panel). */
const FRAME = { w: 1440, h: 1043, ox: 245, oy: -6 };

const az = (AZ_DEG * Math.PI) / 180;
const el = (EL_DEG * Math.PI) / 180;
const D = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
const X = [Math.sin(az), 0, -Math.cos(az)];
// Y = D x X
const Y = [D[1] * X[2] - D[2] * X[1], D[2] * X[0] - D[0] * X[2], D[0] * X[1] - D[1] * X[0]];
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Ground point (x, z) under a screen point of the design frame at height h. */
export function fromDesign(sx: number, sy: number, h: number): [number, number] {
  const bx = (sx - FRAME.w / 2 - FRAME.ox) * UPP + dot(BASE_TARGET, X);
  const by = -(sy - FRAME.h / 2 - FRAME.oy) * UPP + dot(BASE_TARGET, Y) - h * Y[1];
  // Solve [X0 X2; Y0 Y2] [x z] = [bx by].
  const det = X[0] * Y[2] - X[2] * Y[0];
  return [(bx * Y[2] - X[2] * by) / det, (X[0] * by - bx * Y[0]) / det];
}

/** Where a world point lands in the design frame. */
export function toDesign(x: number, y: number, z: number): [number, number] {
  const q = [x - BASE_TARGET[0], y - BASE_TARGET[1], z - BASE_TARGET[2]];
  return [FRAME.w / 2 + FRAME.ox + dot(q, X) / UPP, FRAME.h / 2 + FRAME.oy - dot(q, Y) / UPP];
}

export interface DesignBuilding {
  x: number;
  z: number;
  /** Footprint side in world units. */
  s: number;
  h: number;
  agent?: string;
}

// [roof x, roof y, roof width] in design pixels, height in world units, agent.
const RAW: [number, number, number, number, string?][] = [
  [652, 192, 60, 10.7, 'research'],
  [560, 235, 70, 5.7, 'onboarding'],
  [595, 285, 57, 5.3, 'sales'],
  [530, 360, 65, 2.5],
  [570, 385, 50, 2.0],
  [712, 237, 55, 4, 'ops'],
  [832, 145, 55, 3.3, 'translate'],
  [875, 122, 45, 2.5],
  [900, 223, 50, 6.8, 'security'],
  [950, 170, 58, 11, 'triage'],
  [850, 358, 50, 4, 'summarize'],
  [747, 417, 65, 6.1, 'lead'],
  [682, 495, 60, 2],
  [790, 530, 70, 3.2, 'refunds'],
  [862, 497, 72, 3.2, 'search'],
  [975, 312, 75, 6, 'data'],
  [1102, 378, 92, 7.7, 'compliance'],
  [1070, 77, 98, 22, 'support'],
  [1151, 213, 68, 9, 'routing'],
  [1195, 305, 70, 8.6, 'billing'],
  [1285, 247, 90, 2.7, 'moderation'],
  [1396, 230, 63, 13, 'qa'],
  [1243, 125, 52, 3.3, 'scheduler'],
  [1387, 500, 62, 5.4, 'pricing'],
  [1298, 600, 78, 3.3, 'retention'],
  [1354, 642, 38, 1.6, 'docs'],
  [1120, 651, 60, 4.5, 'insights'],
  [1235, 672, 100, 3],
  [1440, 600, 50, 4],
  [962, 60, 45, 4, 'outreach'],
  [1310, 90, 50, 2],
  [1400, 130, 60, 3],
  [940, 40, 50, 3],
];

export const DESIGN_BUILDINGS: DesignBuilding[] = RAW.map(([sx, sy, w, h, agent]) => {
  const [x, z] = fromDesign(sx, sy, h);
  return { x, z, s: (w * UPP) / Math.SQRT2, h, agent };
});

/**
 * Runs today per unit of tower height. Every agent has a tower in the design
 * view, and the sample runs (model.ts) are these heights times this number,
 * so the towers add up to the day's 1,284 runs.
 */
export const RUNS_PER_UNIT = 8.3;

/** Lit street lines traced from the design, in world units: x1, z1, x2, z2. */
export const DESIGN_LINES: [number, number, number, number][] = [
  [-22, -8.1, -15.9, -8.1],
  [-15.9, -8.1, -15.9, -10.2],
  [-15, -6.8, -12.6, -6.8],
  [-15.4, 2.4, -4.8, 2.4],
  [-11.3, -1.6, -11.3, 10.6],
  [-11.3, 10.6, -9.2, 10.6],
  [-15.2, 6.9, -11.3, 6.9],
  [-5.7, -0.7, 8.3, -0.7],
  [-0.2, -5.2, -0.2, 3.5],
  [-0.2, 3.5, 1.7, 3.5],
  [1.7, 3.5, 1.7, 6.0],
  [1.7, 6.0, 8.3, 6.0],
  [8.3, -13.6, 8.3, 6.0],
  [8.3, -6.2, 15.4, -6.2],
  [12.1, -10.1, 12.1, -6.2],
  [-1.2, -16.8, 3.3, -16.8],
  [3.3, -20.7, 3.3, -16.8],
  [9, -17.1, 11.8, -17.1],
  [-16.8, -18.8, -16.8, -17.2],
  [-20.5, -18.2, -16.8, -18.2],
  // Beyond the first view, so the network carries on when panning.
  [8.3, -0.7, 34, -0.7],
  [8.3, 6.0, 8.3, 34],
  [15.4, -6.2, 34, -6.2],
  [-15.9, -10.2, -15.9, -34],
  [-22, -8.1, -34, -8.1],
  [-34, 2.4, -15.4, 2.4],
];

/** True when a ground point falls inside the part of the design that is drawn by hand. */
export function inDesignView(x: number, z: number, h: number): boolean {
  const sy = toDesign(x, h, z)[1];
  const [bx, by] = toDesign(x, 0, z);
  return bx > 470 && bx < 1480 && by > -40 && sy < 790;
}
