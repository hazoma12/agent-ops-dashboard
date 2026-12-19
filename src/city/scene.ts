// The isometric "agent city": one tower per agent among darker filler
// blocks, glowing data lines in the streets and pulses running along them.
// Plain three.js, no framework, so React only feeds it agent status.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AGENT_IDS, rng, type AgentStatus } from '../data/model';
import { AZ_DEG, BASE_TARGET as BT, DESIGN_BUILDINGS, DESIGN_LINES, EL_DEG, RUNS_PER_UNIT, UPP, inDesignView } from './layout';

export interface AgentVis {
  id: string;
  status: AgentStatus;
  runsToday: number;
}

export interface Projected {
  x: number;
  y: number;
  /** Top of the tower, for hover tooltips. */
  topY: number;
  visible: boolean;
}

export interface CityOptions {
  /** Pixels to push the city centre to the right (room for the side panel). */
  offsetX: () => number;
  /** Pixels to push the city centre down. */
  offsetY: () => number;
  onProject: (p: Record<string, Projected>) => void;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
}

export interface CityHandle {
  setAgents(a: AgentVis[]): void;
  setLive(on: boolean): void;
  setSelected(id: string | null): void;
  /** Light up only the towers with this status (null: all). */
  setFocus(status: AgentStatus | null): void;
  zoomBy(f: number): void;
  reset(): void;
  focus(id: string): void;
  resize(): void;
  dispose(): void;
}

// ---- layout ----------------------------------------------------------------

const P = 7; // block pitch (block + street)
const B = 5.1; // block size
const N = 5; // blocks from centre to edge, so the grid is 11 x 11
const AZ = THREE.MathUtils.degToRad(AZ_DEG); // camera azimuth from +x towards +z
const EL = THREE.MathUtils.degToRad(EL_DEG); // camera elevation
const BASE_TARGET = new THREE.Vector3(...BT);

interface Lot {
  x: number;
  z: number;
  w: number;
  d: number;
  bi: number;
  bj: number;
}

function lotsFor(bi: number, bj: number, r: () => number): Lot[] {
  const cx = bi * P;
  const cz = bj * P;
  const g = 0.55;
  const kind = r();
  const lots: Lot[] = [];
  if (kind < 0.38) lots.push({ x: cx, z: cz, w: B, d: B, bi, bj });
  else if (kind < 0.6) {
    const w = (B - g) / 2;
    lots.push({ x: cx - (w + g) / 2, z: cz, w, d: B, bi, bj }, { x: cx + (w + g) / 2, z: cz, w, d: B, bi, bj });
  } else if (kind < 0.8) {
    const d = (B - g) / 2;
    lots.push({ x: cx, z: cz - (d + g) / 2, w: B, d, bi, bj }, { x: cx, z: cz + (d + g) / 2, w: B, d, bi, bj });
  } else {
    const s = (B - g) / 2;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) lots.push({ x: cx + (sx * (s + g)) / 2, z: cz + (sz * (s + g)) / 2, w: s, d: s, bi, bj });
  }
  return lots;
}

// ---- textures ----------------------------------------------------------------

/** Façade textures: [albedo, emissive]. One world unit is 64 px. */
export function facade(kind: 'grid' | 'ribs' | 'bands', seed: number): [THREE.Texture, THREE.Texture] {
  const S = 512;
  const r = rng(seed);
  const a = document.createElement('canvas');
  const e = document.createElement('canvas');
  a.width = a.height = e.width = e.height = S;
  const ca = a.getContext('2d')!;
  const ce = e.getContext('2d')!;
  ca.fillStyle = '#3d3c45';
  ca.fillRect(0, 0, S, S);
  ce.fillStyle = '#000';
  ce.fillRect(0, 0, S, S);
  const lit = (x: number, y: number, w: number, h: number, p: number) => {
    if (r() > p) return;
    const v = 110 + r() * 120;
    const warm = r() < 0.75;
    ce.fillStyle = warm ? `rgb(${v},${v * 0.93},${v * 0.86})` : `rgb(${v * 0.75},${v * 0.72},${v})`;
    ce.fillRect(x, y, w, h);
  };
  if (kind === 'grid') {
    for (let y = 0; y < S; y += 20)
      for (let x = 0; x < S; x += 16) {
        ca.fillStyle = r() < 0.5 ? '#302f37' : '#34333b';
        ca.fillRect(x + 4, y + 5, 8, 11);
      }
    // Lit windows come in short vertical runs, like the design.
    for (let x = 0; x < S; x += 16) {
      if (r() > 0.3) continue;
      const y0 = Math.floor(r() * 26) * 20;
      const n = 2 + Math.floor(r() * 6);
      for (let k = 0; k < n; k++) lit(x + 6, ((y0 + k * 20) % S) + 7, 4, 7, 0.75);
    }
  } else if (kind === 'ribs') {
    for (let x = 0; x < S; x += 12) {
      ca.fillStyle = '#56555e';
      ca.fillRect(x, 0, 2, S);
      ca.fillStyle = '#2c2b32';
      ca.fillRect(x + 3, 0, 8, S);
    }
    for (let x = 0; x < S; x += 12) {
      if (r() > 0.22) continue;
      const y0 = Math.floor(r() * 28) * 18;
      const n = 2 + Math.floor(r() * 8);
      for (let k = 0; k < n; k++) lit(x + 4, ((y0 + k * 18) % S) + 5, 4, 9, 0.8);
    }
  } else {
    for (let y = 0; y < S; y += 26) {
      ca.fillStyle = '#2a2930';
      ca.fillRect(0, y + 8, S, 12);
      // Long lit strips, the "office floor" look in the design.
      if (r() < 0.22) {
        const x0 = Math.floor(r() * 4) * 128;
        const len = 64 + Math.floor(r() * 3) * 64;
        ce.fillStyle = `rgba(235,232,245,${0.55 + r() * 0.4})`;
        ce.fillRect(x0 + 2, y + 10, len - 4, 7);
      }
    }
  }
  const mk = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / 8, 1 / 8); // 512 px = 8 units
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return [mk(a, true), mk(e, true)];
}

export function groundTexture(): THREE.Texture {
  // 4 x 4 paving slabs; each slab is half a block (3.5 units).
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const r = rng(77);
  const cell = S / 4;
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      const v = 40 + Math.round(r() * 7);
      g.fillStyle = `rgb(${v},${v - 1},${v + 5})`;
      g.fillRect(i * cell, j * cell, cell, cell);
      // A faint inner grid on some slabs.
      if (r() < 0.5) {
        g.strokeStyle = 'rgba(0,0,0,0.1)';
        g.lineWidth = 2;
        for (let k = 1; k < 3; k++) {
          g.beginPath();
          g.moveTo(i * cell + (k * cell) / 3, j * cell);
          g.lineTo(i * cell + (k * cell) / 3, (j + 1) * cell);
          g.moveTo(i * cell, j * cell + (k * cell) / 3);
          g.lineTo((i + 1) * cell, j * cell + (k * cell) / 3);
          g.stroke();
        }
      }
    }
  g.strokeStyle = 'rgba(8,8,12,0.5)';
  g.lineWidth = 3;
  for (let k = 0; k <= 4; k++) {
    g.beginPath();
    g.moveTo(k * cell, 0);
    g.lineTo(k * cell, S);
    g.moveTo(0, k * cell);
    g.lineTo(S, k * cell);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export function glowTexture(): THREE.Texture {
  // Soft falloff across the width of a street light line.
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, 0, 64);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.5, 'rgba(255,255,255,1)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 4, 64);
  return new THREE.CanvasTexture(c);
}

/** Tower body with softly rounded edges, base at y = 0. Façade UVs come from the shader. */
function towerGeo(w: number, h: number, d: number): THREE.BufferGeometry {
  const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(0.07, h / 4));
  g.translate(0, h / 2, 0);
  return g;
}

/** Soft dark patch under a building, a cheap stand-in for ambient occlusion. */
export function aoTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 18, 64, 64, 64);
  grd.addColorStop(0, 'rgba(0,0,0,0.85)');
  grd.addColorStop(0.55, 'rgba(0,0,0,0.45)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// ---- scene -------------------------------------------------------------------

interface Tower {
  id: string;
  mesh: THREE.Mesh;
  crown: THREE.Group;
  crownCore: THREE.MeshBasicMaterial;
  glassMat: THREE.MeshBasicMaterial;
  edgeMat: THREE.LineBasicMaterial;
  strip: THREE.Mesh | null;
  builtH: number;
  h: number;
  w: number;
  d: number;
  x: number;
  z: number;
  targetH: number;
  glow: number;
  targetGlow: number;
}

interface Edge {
  a: number;
  b: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  len: number;
}

export function createCity(canvas: HTMLCanvasElement, opts: CityOptions): CityHandle {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setClearColor(0x0b0a0e, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // The city is still most of the time, so the shadow map is redrawn only
  // when a tower grows.
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0b0a0e, 125, 175);
  // Soft studio reflections on glass and metal.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.environment = envTex;
  scene.environmentIntensity = 0.26;

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  const target = BASE_TARGET.clone();
  let az = AZ;
  let zoom = 1;
  let zoomTo = 1;
  const targetTo = target.clone();
  let azTo = az;

  // Lights: cool key from the upper left, violet bounce from the streets.
  const params = new URLSearchParams(location.search);
  scene.add(new THREE.AmbientLight(0x6a6a76, 0.32));
  const hemi = new THREE.HemisphereLight(0xa4a3b4, 0x1c1a24, 0.3);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xe4e2ff, 1.7);
  key.position.set(-14, 50, 40);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -58;
  key.shadow.camera.right = 58;
  key.shadow.camera.top = 58;
  key.shadow.camera.bottom = -58;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 140;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  key.shadow.radius = 5;
  key.shadow.intensity = 0.75;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0x8f6bff, 0.12);
  rim.position.set(40, 10, -20);
  scene.add(rim);
  // Ground: one paved plane; slab seams fall on the street lines.
  const ext = (N + 1.5) * P;
  const groundTex = groundTexture();
  groundTex.repeat.set((2 * ext) / 14, (2 * ext) / 14);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(ext * 2, ext * 2),
    new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.72, metalness: 0.2 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const aoMat = new THREE.MeshBasicMaterial({ map: aoTexture(), transparent: true, depthWrite: false, opacity: 0.75 });
  const aoGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const addAO = (x: number, z: number, w: number, d: number) => {
    const m = new THREE.Mesh(aoGeo, aoMat);
    m.position.set(x, 0.01, z);
    m.scale.set(w + 1.6, 1, d + 1.6);
    m.renderOrder = -1;
    scene.add(m);
  };

  // Façade materials.
  const kinds = ['grid', 'ribs', 'bands'] as const;
  const sideMats = kinds.map((k, i) => {
    const [map, em] = facade(k, 7 + i * 13);
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map,
      emissive: 0xffffff,
      emissiveMap: em,
      emissiveIntensity: 0.95,
      roughness: 0.42,
      metalness: 0.35,
    });
  });
  // Violet light from the streets on the lower floors, as in the design.
  // Façades are mapped in world space, so windows keep their size however
  // tall a tower grows, and violet light from the streets reaches the lower
  // floors, as in the design.
  for (const m of sideMats) {
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vWorldY;\nvarying float vNy;')
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vec4 wpos = modelMatrix * vec4(transformed, 1.0);
          vec3 wn = normalize(mat3(modelMatrix) * objectNormal);
          vec2 wuv = vec2(abs(wn.x) > 0.5 ? wpos.z * sign(wn.x) : -wpos.x * sign(wn.z), wpos.y);
          vMapUv = (mapTransform * vec3(wuv, 1.0)).xy;
          vEmissiveMapUv = (emissiveMapTransform * vec3(wuv, 1.0)).xy;
          vWorldY = wpos.y;
          vNy = wn.y;`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vWorldY;\nvarying float vNy;')
        // Roofs: plain lighter concrete, no windows.
        .replace('#include <map_fragment>', '#include <map_fragment>\nfloat roof = smoothstep(0.55, 0.8, vNy);\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.083, 0.1), roof);')
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - roof;\ntotalEmissiveRadiance += vec3(0.30, 0.15, 0.8) * 0.05 * smoothstep(1.4, 0.0, vWorldY);',
        );
    };
  }
  const roofInsetMat = new THREE.MeshStandardMaterial({ color: 0x2a2930, roughness: 0.7, metalness: 0.1 });
  const insetGeo = new THREE.BoxGeometry(1, 0.06, 1);

  const r = rng(1234);
  const city = new THREE.Group();
  scene.add(city);
  const towers = new Map<string, Tower>();
  const placed: { x: number; z: number; w: number; d: number }[] = [];
  const free = (x: number, z: number, w: number, d: number) =>
    placed.every((p) => Math.abs(p.x - x) > (p.w + w) / 2 + 0.4 || Math.abs(p.z - z) > (p.d + d) / 2 + 0.4);

  const addRoof = (parent: THREE.Object3D, w: number, d: number, h: number) => {
    const inset = new THREE.Mesh(insetGeo, roofInsetMat);
    inset.scale.set(w - 0.26, 1, d - 0.26);
    inset.position.y = h + 0.01;
    parent.add(inset);
  };

  const addFiller = (x: number, z: number, fw: number, fd: number, h: number, mat: THREE.Material, stepped: boolean) => {
    const mesh = new THREE.Mesh(towerGeo(fw, h, fd), mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(x, 0, z);
    addAO(x, z, fw, fd);
    city.add(mesh);
    addRoof(mesh, fw, fd, h);
    if (stepped) {
      const tw = fw * 0.6;
      const td = fd * 0.6;
      const th = 0.6 + r() * 1.2;
      const top = new THREE.Mesh(towerGeo(tw, th, td), mat);
      top.castShadow = true;
      top.receiveShadow = true;
      top.position.y = h;
      mesh.add(top);
      addRoof(top, tw, td, th);
    }
    placed.push({ x, z, w: fw, d: fd });
  };

  const addAgent = (id: string, x: number, z: number, fw: number, fd: number, mat: THREE.Material) => {
    const mesh = new THREE.Mesh(towerGeo(fw, 0.5, fd), mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(x, 0, z);
    mesh.userData.agent = id;
    addAO(x, z, fw, fd);
    city.add(mesh);
    // Glowing roof: a lit slab inside a glass box.
    const crown = new THREE.Group();
    const crownCore = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.66, 0.56, 1.45), toneMapped: false, transparent: true });
    const core = new THREE.Mesh(new RoundedBoxGeometry(fw * 0.56, 0.24, fd * 0.56, 2, 0.05), crownCore);
    core.position.y = 0.12;
    crown.add(core);
    const glassMat = new THREE.MeshBasicMaterial({
      color: 0x7b5cff,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glassGeo = new THREE.BoxGeometry(fw * 0.74, 0.85, fd * 0.74);
    glassGeo.translate(0, 0.5, 0);
    crown.add(new THREE.Mesh(glassGeo, glassMat));
    const edgeMat = new THREE.LineBasicMaterial({ color: new THREE.Color(0.8, 0.72, 1.4), transparent: true, opacity: 0.4, toneMapped: false });
    crown.add(new THREE.LineSegments(new THREE.EdgesGeometry(glassGeo), edgeMat));
    const rimInset = new THREE.Mesh(insetGeo, roofInsetMat);
    rimInset.scale.set(fw - 0.3, 1, fd - 0.3);
    rimInset.position.y = 0.01;
    crown.add(rimInset);
    city.add(crown);
    // A thin vertical data line up the busiest tower, as in the design.
    let strip: THREE.Mesh | null = null;
    if (id === 'support') {
      strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 1, 0.04).translate(0, 0.5, 0),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 0.7, 1.3), toneMapped: false }),
      );
      strip.position.set(x + fw * 0.22, 0, z + fd / 2 + 0.03);
      city.add(strip);
    }
    towers.set(id, { id, mesh, crown, crownCore, glassMat, edgeMat, strip, builtH: 0.5, h: 0.5, w: fw, d: fd, x, z, targetH: 6, glow: 0, targetGlow: 0 });
    placed.push({ x, z, w: fw, d: fd });
  };

  // 1. The buildings drawn in the design, where the design has them.
  for (const b of DESIGN_BUILDINGS) {
    const mat = sideMats[b.agent ? (b.agent === 'support' ? 1 : Math.floor(r() * 2)) : Math.floor(r() * 3)];
    if (b.agent) addAgent(b.agent, b.x, b.z, b.s, b.s, mat);
    else addFiller(b.x, b.z, b.s, b.s, b.h, mat, false);
  }

  // 2. The rest of the city, outside the first view, for when you pan.
  const waiting = AGENT_IDS.filter((id) => !towers.has(id));
  const blocks: [number, number][] = [];
  for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) blocks.push([i, j]);
  blocks.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  for (const [i, j] of blocks) {
    for (const lot of lotsFor(i, j, r)) {
      const agent = waiting.length > 0 && r() < 0.5;
      if (!agent && r() < 0.3) continue; // a plaza
      const fw = agent ? Math.min(lot.w * 0.8, 3.0) : Math.min(lot.w * (0.55 + r() * 0.3), 3.8);
      const fd = agent ? Math.min(lot.d * 0.8, 3.0) : Math.min(lot.d * (0.55 + r() * 0.3), 3.8);
      const tall = r();
      const h = agent ? 12 : tall < 0.55 ? 0.5 + r() * 1.1 : tall < 0.88 ? 1.6 + r() * 1.6 : 3.2 + r() * 3.2;
      const x = lot.x + (lot.w - fw) * (r() - 0.5) * 0.5;
      const z = lot.z + (lot.d - fd) * (r() - 0.5) * 0.5;
      const mat = sideMats[agent ? Math.floor(r() * 2) : Math.floor(r() * 3)];
      const stepped = h > 3 && r() < 0.35;
      if (inDesignView(x, z, h + (stepped ? 1.8 : 0)) || !free(x, z, fw, fd)) continue;
      if (agent) addAgent(waiting.shift()!, x, z, fw, fd, mat);
      else addFiller(x, z, fw, fd, h, mat, stepped);
    }
  }

  // ---- streets: lit lines, nodes and pulses ---------------------------------

  // Lines traced from the design. Split them where they meet, so pulses can
  // turn at every junction.
  const edges: Edge[] = [];
  const adj = new Map<number, number[]>();
  {
    const segs = DESIGN_LINES.map(([ax, az2, bx, bz]) => ({ ax, az: az2, bx, bz }));
    const pts: [number, number][] = [];
    for (const g of segs) pts.push([g.ax, g.az], [g.bx, g.bz]);
    // Crossings of horizontal and vertical lines are junctions too.
    for (const g of segs)
      for (const k of segs) {
        if (g.az === g.bz && k.ax === k.bx) {
          const [x0, x1] = [Math.min(g.ax, g.bx), Math.max(g.ax, g.bx)];
          const [z0, z1] = [Math.min(k.az, k.bz), Math.max(k.az, k.bz)];
          if (k.ax > x0 && k.ax < x1 && g.az > z0 && g.az < z1) pts.push([k.ax, g.az]);
        }
      }
    const keyOf = new Map<string, number>();
    const node = (x: number, z: number) => {
      const key = `${Math.round(x * 5)},${Math.round(z * 5)}`;
      if (!keyOf.has(key)) keyOf.set(key, keyOf.size);
      return keyOf.get(key)!;
    };
    for (const g of segs) {
      const len = Math.hypot(g.bx - g.ax, g.bz - g.az);
      const along = (x: number, z: number) => ((x - g.ax) * (g.bx - g.ax) + (z - g.az) * (g.bz - g.az)) / (len * len);
      const cuts = pts
        .filter(([x, z]) => {
          const t = along(x, z);
          const px = g.ax + (g.bx - g.ax) * t;
          const pz = g.az + (g.bz - g.az) * t;
          return t > 0.001 && t < 0.999 && Math.hypot(px - x, pz - z) < 0.25;
        })
        .map(([x, z]) => along(x, z));
      const ts = [0, ...cuts.sort((p, q) => p - q), 1];
      for (let k = 0; k < ts.length - 1; k++) {
        if (ts[k + 1] - ts[k] < 0.01) continue;
        const ax = g.ax + (g.bx - g.ax) * ts[k];
        const az3 = g.az + (g.bz - g.az) * ts[k];
        const bx = g.ax + (g.bx - g.ax) * ts[k + 1];
        const bz = g.az + (g.bz - g.az) * ts[k + 1];
        const e: Edge = { a: node(ax, az3), b: node(bx, bz), ax, az: az3, bx, bz, len: Math.hypot(bx - ax, bz - az3) };
        const idx = edges.push(e) - 1;
        for (const n of [e.a, e.b]) adj.set(n, [...(adj.get(n) ?? []), idx]);
      }
    }
  }

  const lineMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.68, 0.52, 1.45), toneMapped: false });
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0x7a4dff,
    map: glowTexture(),
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const lineGeo = new THREE.BoxGeometry(1, 0.03, 0.06);
  const haloGeo = new THREE.PlaneGeometry(1, 1.2).rotateX(-Math.PI / 2);
  const lines = new THREE.InstancedMesh(lineGeo, lineMat, edges.length);
  const halos = new THREE.InstancedMesh(haloGeo, haloMat, edges.length);
  {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    edges.forEach((e, k) => {
      const ang = Math.atan2(-(e.bz - e.az), e.bx - e.ax);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ang);
      p.set((e.ax + e.bx) / 2, 0.02, (e.az + e.bz) / 2);
      s.set(e.len, 1, 1);
      lines.setMatrixAt(k, m.compose(p, q, s));
      p.y = 0.015;
      halos.setMatrixAt(k, m.compose(p, q, s));
    });
  }
  scene.add(halos, lines);

  // Bright nodes where lit streets meet.
  const nodeSet = new Map<number, [number, number]>();
  for (const e of edges) {
    nodeSet.set(e.a, [e.ax, e.az]);
    nodeSet.set(e.b, [e.bx, e.bz]);
  }
  const nodeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.15, 1.05, 1.6), toneMapped: false });
  const nodes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.05, 0.2), nodeMat, nodeSet.size);
  {
    const m = new THREE.Matrix4();
    let k = 0;
    for (const [, [x, z]] of nodeSet) nodes.setMatrixAt(k++, m.makeTranslation(x, 0.03, z));
  }
  scene.add(nodes);

  // Pulses: random walks along lit edges.
  const PULSES = 16;
  const pulseMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.25, 2.2), toneMapped: false });
  const pulses = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.05, 0.09), pulseMat, PULSES);
  scene.add(pulses);
  const pr = rng(5);
  const pulseState = Array.from({ length: PULSES }, () => {
    const e = Math.floor(pr() * edges.length);
    return { e, t: pr(), fwd: pr() < 0.5, speed: 3 + pr() * 4 };
  });

  // ---- composer ---------------------------------------------------------------

  // Multisampled, half-float target: smooth edges and clean bloom.
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.2, 0.86);
  if (params.get('bloom') !== '0') composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---- camera framing ------------------------------------------------------------

  let W = 1;
  let H = 1;
  let upp = UPP; // world units per pixel at zoom 1
  // Resolution steps down on slow devices so motion stays smooth.
  let dprCap = 2;
  const resize = () => {
    const el = canvas.parentElement!;
    W = Math.max(1, el.clientWidth);
    H = Math.max(1, el.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, W < 700 ? 2 : 1.75, dprCap);
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    composer.setPixelRatio(dpr);
    composer.setSize(W, H);
    upp = W >= 1100 ? UPP : UPP * Math.pow(1100 / W, W < 700 ? 0.62 : 0.5);
    dirty = true;
  };

  const updateCamera = () => {
    const hw = (W * upp) / 2 / zoom;
    const hh = (H * upp) / 2 / zoom;
    camera.left = -hw;
    camera.right = hw;
    camera.top = hh;
    camera.bottom = -hh;
    // Shift the projection so the city centre sits right of the side panel.
    const ox = opts.offsetX();
    const oy = opts.offsetY();
    camera.setViewOffset(W, H, -ox, -oy, W, H);
    const dir = new THREE.Vector3(Math.cos(EL) * Math.cos(az), Math.sin(EL), Math.cos(EL) * Math.sin(az));
    camera.position.copy(target).addScaledVector(dir, 120);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  };

  // ---- state from React -------------------------------------------------------------

  let selected: string | null = null;
  let focus: AgentStatus | null = null;
  let hovered: string | null = null;
  let live = true;
  const statusOf = new Map<string, AgentStatus>();
  // Tower height is proportional to runs today, as the legend says.
  const heightFor = (runs: number) => Math.max(1.6, Math.min(runs, 260) / RUNS_PER_UNIT);

  const setAgents = (list: AgentVis[]) => {
    for (const a of list) {
      const t = towers.get(a.id);
      if (!t) continue;
      t.targetH = heightFor(a.runsToday);
      t.targetGlow = a.status === 'idle' ? 0 : 1;
      statusOf.set(a.id, a.status);
    }
    dirty = true;
  };

  // ---- interaction ------------------------------------------------------------------

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const agentMeshes = () => [...towers.values()].map((t) => t.mesh);
  const pick = (cx: number, cy: number): string | null => {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(agentMeshes(), false)[0];
    return (hit?.object.userData.agent as string) ?? null;
  };

  let drag: { x: number; y: number; tx: number; tz: number; moved: boolean; id: number } | null = null;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch: { d: number; z: number } | null = null;

  const panBy = (dx: number, dy: number, from: { tx: number; tz: number }) => {
    // Screen drag to ground-plane motion.
    const k = upp / zoom;
    const right = new THREE.Vector3(-Math.sin(az), 0, Math.cos(az));
    const fwd = new THREE.Vector3(-Math.cos(az), 0, -Math.sin(az));
    const m = right.multiplyScalar(-dx * k).add(fwd.multiplyScalar((-dy * k) / Math.sin(EL)));
    const lim = N * P * 0.7;
    targetTo.set(THREE.MathUtils.clamp(from.tx + m.x, -lim, lim), 0, THREE.MathUtils.clamp(from.tz + m.z, -lim, lim));
    dirty = true;
  };

  const onDown = (e: PointerEvent) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: zoomTo };
      drag = null;
      return;
    }
    // On touch, one finger scrolls the page; two fingers move the map.
    if (e.pointerType === 'touch') return;
    drag = { x: e.clientX, y: e.clientY, tx: targetTo.x, tz: targetTo.z, moved: false, id: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      zoomTo = THREE.MathUtils.clamp((pinch.z * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d, 0.6, 2.6);
      dirty = true;
      return;
    }
    if (drag && drag.id === e.pointerId) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      if (drag.moved) {
        canvas.style.cursor = 'grabbing';
        panBy(dx, dy, drag);
      }
      return;
    }
    if (e.pointerType === 'mouse') {
      const id = pick(e.clientX, e.clientY);
      if (id !== hovered) {
        hovered = id;
        canvas.style.cursor = id ? 'pointer' : 'grab';
        opts.onHover(id);
        dirty = true;
      }
    }
  };
  const onUp = (e: PointerEvent) => {
    const wasDrag = drag?.moved;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (drag && drag.id === e.pointerId) {
      drag = null;
      canvas.style.cursor = hovered ? 'pointer' : 'grab';
    }
    if (!wasDrag && e.type === 'pointerup') {
      const id = pick(e.clientX, e.clientY);
      if (id) opts.onSelect(id);
    }
  };
  const onWheel = (e: WheelEvent) => {
    // Pinch on a trackpad arrives as ctrl+wheel; plain wheel scrolls the page.
    if (!e.ctrlKey) return;
    e.preventDefault();
    zoomTo = THREE.MathUtils.clamp(zoomTo * Math.exp(-e.deltaY * 0.01), 0.6, 2.6);
    dirty = true;
  };
  const onLeave = () => {
    if (hovered) {
      hovered = null;
      opts.onHover(null);
    }
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.style.cursor = 'grab';

  // ---- loop ---------------------------------------------------------------------------

  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  let dirty = true;
  let shadowsDirty = true;
  let frames = 0;
  let slowFrames = 0;
  let raf = 0;
  let last = performance.now();
  let visible = true;
  const io = new IntersectionObserver((es) => {
    visible = es.some((x) => x.isIntersecting);
    if (visible) loop();
  });
  io.observe(canvas);

  const mtx = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3(1, 1, 1);
  const pv = new THREE.Vector3();
  const v = new THREE.Vector3();
  const projected: Record<string, Projected> = {};

  const frame = (now: number) => {
    const raw = Math.max(0, Math.min(0.25, (now - last) / 1000));
    const dt = Math.min(0.05, raw);
    last = now;
    // Easing uses real time, so slow devices settle as fast as quick ones.
    const ease = 1 - Math.pow(0.0015, raw);

    let moving = false;
    if (Math.abs(zoom - zoomTo) > 1e-4) {
      zoom += (zoomTo - zoom) * ease;
      moving = true;
    }
    if (target.distanceToSquared(targetTo) > 1e-6) {
      // Panning follows the finger closely but still glides.
      target.lerp(targetTo, drag ? 1 - Math.pow(0.00002, raw) : ease);
      moving = true;
    }
    if (Math.abs(az - azTo) > 1e-5) {
      az += (azTo - az) * ease;
      moving = true;
    }

    for (const t of towers.values()) {
      const dh = t.targetH - t.h;
      const dg = t.targetGlow - t.glow;
      if (Math.abs(dh) > 1e-3 || Math.abs(dg) > 1e-3) moving = true;
      t.h += dh * ease;
      t.glow += dg * ease;
      // Rebuild rather than scale, so the rounded edges keep their size.
      if (Math.abs(t.h - t.builtH) > 0.12 || (Math.abs(dh) < 1e-3 && t.builtH !== t.h)) {
        t.mesh.geometry.dispose();
        t.mesh.geometry = towerGeo(t.w, t.h, t.d);
        t.builtH = t.h;
        shadowsDirty = true;
      }
      t.crown.position.set(t.x, t.h, t.z);
      const st = statusOf.get(t.id);
      const pulse = st === 'approval' || st === 'failed' ? 0.75 + 0.25 * Math.sin(now / 380) : 1;
      // Roof colour is the status: violet running, red failed, lime waiting on approval.
      const [cr, cg, cb] = st === 'failed' ? [1.5, 0.22, 0.26] : st === 'approval' ? [0.95, 1.2, 0.22] : [0.66, 0.56, 1.45];
      const off = focus !== null && st !== focus;
      const sel = (selected === t.id || hovered === t.id ? 1.35 : 1) * (focus !== null && !off ? 1.3 : 1);
      const dim = off ? 0.1 : 1;
      t.crownCore.opacity = t.glow * dim;
      t.crownCore.color.setRGB(cr * pulse * sel, cg * pulse * sel, cb * pulse * sel);
      t.glassMat.color.setRGB(cr * 0.45, cg * 0.45, cb * 0.45);
      t.glassMat.opacity = 0.16 * t.glow * sel * dim;
      t.edgeMat.color.setRGB(cr * 0.8, cg * 0.8, cb * 0.8);
      t.edgeMat.opacity = 0.4 * t.glow * dim;
      if (t.strip) {
        t.strip.scale.y = t.h * 0.86;
        t.strip.visible = t.glow > 0.2;
      }
    }

    // Pulses.
    if (live && !reduce) {
      for (const p of pulseState) {
        const e = edges[p.e];
        p.t += (p.speed * dt) / e.len;
        if (p.t >= 1) {
          const end = p.fwd ? e.b : e.a;
          const next = (adj.get(end) ?? []).filter((k) => k !== p.e);
          const ne = next.length ? next[Math.floor(Math.random() * next.length)] : p.e;
          p.fwd = ne === p.e ? !p.fwd : edges[ne].a === end;
          p.e = ne;
          p.t = 0;
        }
      }
      moving = true;
    }
    pulseState.forEach((p, k) => {
      const e = edges[p.e];
      const t = p.fwd ? p.t : 1 - p.t;
      pv.set(e.ax + (e.bx - e.ax) * t, 0.05, e.az + (e.bz - e.az) * t);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-(e.bz - e.az), e.bx - e.ax));
      pulses.setMatrixAt(k, mtx.compose(pv, q, sc));
    });
    pulses.instanceMatrix.needsUpdate = true;

    // Watch frame time over ~2 s of motion and drop resolution if it lags.
    if (moving) {
      slowFrames += raw > 0.028 ? 1 : 0;
      frames += 1;
      if (frames >= 120) {
        if (slowFrames > 60 && dprCap > 1) {
          dprCap = Math.max(1, Math.min(dprCap, window.devicePixelRatio || 1) - 0.5);
          resize();
        }
        frames = 0;
        slowFrames = 0;
      }
    }
    if (shadowsDirty) {
      renderer.shadowMap.needsUpdate = true;
      shadowsDirty = false;
      dirty = true;
    }
    if (moving || dirty) {
      updateCamera();
      composer.render();
      dirty = false;
      // Anchor points for the HTML labels.
      for (const t of towers.values()) {
        v.set(t.x - t.w * 0.08, Math.max(t.h * 0.55, t.h - 2.4), t.z + t.d / 2);
        v.project(camera);
        const x = (v.x * 0.5 + 0.5) * W;
        const y = (-v.y * 0.5 + 0.5) * H;
        v.set(t.x, t.h + 1.1, t.z).project(camera);
        projected[t.id] = { x, y, topY: (-v.y * 0.5 + 0.5) * H, visible: x > -40 && x < W + 40 && y > -40 && y < H + 40 };
      }
      opts.onProject(projected);
    }
  };

  const loop = () => {
    cancelAnimationFrame(raf);
    const run = (now: number) => {
      if (!visible || document.hidden) return;
      frame(now);
      raf = requestAnimationFrame(run);
    };
    raf = requestAnimationFrame(run);
  };

  const onVis = () => {
    if (!document.hidden) {
      last = performance.now();
      loop();
    }
  };
  document.addEventListener('visibilitychange', onVis);

  resize();
  updateCamera();
  loop();

  return {
    setAgents,
    setLive(on) {
      live = on;
      dirty = true;
    },
    setFocus(st) {
      focus = st;
      dirty = true;
    },
    setSelected(id) {
      selected = id;
      dirty = true;
    },
    zoomBy(f) {
      zoomTo = THREE.MathUtils.clamp(zoomTo * f, 0.6, 2.6);
      dirty = true;
    },
    reset() {
      zoomTo = 1;
      targetTo.copy(BASE_TARGET);
      azTo = AZ;
      dirty = true;
    },
    focus(id) {
      const t = towers.get(id);
      if (!t) return;
      targetTo.set(t.x - 4, 0, t.z - 4);
      zoomTo = Math.max(zoomTo, 1.25);
      dirty = true;
    },
    resize,
    dispose() {
      cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('wheel', onWheel);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const mt of mats) {
          for (const val of Object.values(mt)) if (val instanceof THREE.Texture) val.dispose();
          mt.dispose();
        }
      });
      composer.dispose();
      rt.dispose();
      envTex.dispose();
      renderer.dispose();
    },
  };
}
