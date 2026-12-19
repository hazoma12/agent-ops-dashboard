// A small 3D "stage" for the pages other than the overview: a podium with
// towers, glass slabs, glowing planes and data links on it, in the same
// look as the agent city (façades, lit crowns, soft shadows, bloom).
// Each page turns its own data into a StageData and hands it over; the
// stage animates from one set to the next.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { facade, glowTexture, groundTexture } from '../city/scene';

export type Tone = 'violet' | 'red' | 'lime' | 'amber' | 'green' | 'blue' | 'teal' | 'gray' | 'white';

/** HDR colours: above 1 they bloom. Same hues as the city's roofs. */
const TONE: Record<Tone, [number, number, number]> = {
  violet: [0.66, 0.56, 1.45],
  red: [1.5, 0.22, 0.26],
  lime: [0.95, 1.2, 0.22],
  amber: [1.45, 0.95, 0.2],
  green: [0.3, 1.2, 0.52],
  blue: [0.38, 0.72, 1.55],
  teal: [0.3, 1.15, 1.05],
  gray: [0.42, 0.42, 0.48],
  white: [1.25, 1.22, 1.35],
};

export interface Item {
  id: string;
  /** Centre on the podium, in world units. */
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  /** Base height, for stacked pieces. */
  y?: number;
  tone: Tone;
  /** tower: façade with a lit crown, like the city. glass: tinted slab with a lit top. */
  kind?: 'tower' | 'glass';
  dim?: boolean;
  /** Pulsing rings around the base. */
  beacon?: boolean;
}

/** A glass sheet across the whole podium at a height, like a limit. */
export interface Plane {
  id: string;
  y: number;
  tone: Tone;
}

/** A lit line on the podium with pulses running from a to b. */
export interface Link {
  id: string;
  a: [number, number];
  b: [number, number];
  tone: Tone;
  pulses?: number;
  dim?: boolean;
}

/** A point to project for a label that has no mesh of its own. */
export interface Anchor {
  id: string;
  x: number;
  y: number;
  z: number;
}

export interface StageData {
  /** Podium size: width (x) and depth (z). */
  size: [number, number];
  items: Item[];
  planes?: Plane[];
  links?: Link[];
  anchors?: Anchor[];
}

export interface Projected {
  x: number;
  y: number;
  visible: boolean;
}

export interface StageOptions {
  /** Pixels of the canvas that the content must stay clear of. */
  inset: () => { left: number; top: number; right: number; bottom: number };
  onProject: (p: Record<string, Projected>) => void;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
}

export interface StageHandle {
  set(d: StageData): void;
  resize(): void;
  dispose(): void;
}

const EL = THREE.MathUtils.degToRad(33);
const AZ = THREE.MathUtils.degToRad(45);

interface LiveItem {
  item: Item;
  mesh: THREE.Mesh;
  crown: THREE.Group;
  crownMat: THREE.MeshBasicMaterial;
  glassMat: THREE.MeshBasicMaterial | null;
  edgeMat: THREE.LineBasicMaterial | null;
  beacons: THREE.Mesh[];
  geoH: number;
  geoKey: string;
  h: number;
  y: number;
  x: number;
  z: number;
  dimT: number;
  /** 1 while shown, falls to 0 before removal. */
  life: number;
  gone: boolean;
}

interface LivePlane {
  id: string;
  group: THREE.Group;
  y: number;
  ty: number;
  tone: Tone;
  life: number;
  gone: boolean;
}

interface LiveLink {
  id: string;
  group: THREE.Group;
  strip: THREE.Mesh;
  stripMat: THREE.MeshBasicMaterial;
  dots: THREE.Mesh[];
  a: THREE.Vector2;
  b: THREE.Vector2;
  phase: number[];
  dim: boolean;
}

export function createStage(canvas: HTMLCanvasElement, opts: StageOptions): StageHandle {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  const BG = 0x0c0b10;
  renderer.setClearColor(BG, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.environment = envTex;
  scene.environmentIntensity = 0.3;

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);

  scene.add(new THREE.AmbientLight(0x6a6a76, 0.36));
  scene.add(new THREE.HemisphereLight(0xa4a3b4, 0x1c1a24, 0.32));
  const key = new THREE.DirectionalLight(0xe4e2ff, 1.75);
  key.position.set(-14, 40, 30);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 120;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  key.shadow.radius = 5;
  key.shadow.intensity = 0.75;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0x8f6bff, 0.16);
  rim.position.set(30, 8, -20);
  scene.add(rim);

  // ---- podium ---------------------------------------------------------------------

  const podium = new THREE.Group();
  scene.add(podium);
  const floorTex = groundTexture();
  const podiumMat = new THREE.MeshStandardMaterial({ color: 0x9c9aa8, map: floorTex, roughness: 0.7, metalness: 0.22 });
  const podiumSide = new THREE.MeshStandardMaterial({ color: 0x18171d, roughness: 0.55, metalness: 0.4 });
  const glowTex = glowTexture();
  // Violet light spilling onto the "floor" under the podium.
  const underCanvas = document.createElement('canvas');
  underCanvas.width = underCanvas.height = 128;
  {
    const g = underCanvas.getContext('2d')!;
    const grd = g.createRadialGradient(64, 64, 10, 64, 64, 64);
    grd.addColorStop(0, 'rgba(120,90,255,0.4)');
    grd.addColorStop(0.5, 'rgba(90,60,220,0.12)');
    grd.addColorStop(1, 'rgba(60,40,160,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
  }
  const underMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(underCanvas), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  let podiumSize: [number, number] = [0, 0];
  const buildPodium = (w: number, d: number) => {
    if (podiumSize[0] === w && podiumSize[1] === d) return;
    podiumSize = [w, d];
    for (const c of [...podium.children]) {
      podium.remove(c);
      if (c instanceof THREE.Mesh || c instanceof THREE.LineSegments || c instanceof THREE.Line) c.geometry.dispose();
    }
    const PW = w + 2.4;
    const PD = d + 2.4;
    const T = 0.55;
    const slab = new THREE.Mesh(new RoundedBoxGeometry(PW, T, PD, 3, 0.2), podiumMat);
    slab.position.y = -T / 2;
    slab.receiveShadow = true;
    podium.add(slab);
    floorTex.repeat.set(PW / 7, PD / 7);
    // A lit rim along the top edge.
    const rimGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(PW - 0.18, 0.001, PD - 0.18));
    const rimLine = new THREE.LineSegments(rimGeo, new THREE.LineBasicMaterial({ color: new THREE.Color(0.75, 0.62, 1.6), toneMapped: false, transparent: true, opacity: 0.55 }));
    rimLine.position.y = 0.012;
    podium.add(rimLine);
    // Second, dimmer step below, so it reads as an object, not a floor.
    const base = new THREE.Mesh(new RoundedBoxGeometry(PW + 1.2, 0.35, PD + 1.2, 3, 0.16), podiumSide);
    base.position.y = -T - 0.175;
    base.receiveShadow = true;
    podium.add(base);
    const baseRim = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(PW + 1.1, 0.001, PD + 1.1)),
      new THREE.LineBasicMaterial({ color: new THREE.Color(0.5, 0.4, 1.1), toneMapped: false, transparent: true, opacity: 0.22 }),
    );
    baseRim.position.y = -T + 0.005;
    podium.add(baseRim);
    const under = new THREE.Mesh(new THREE.PlaneGeometry(PW * 2.2, PD * 2.2).rotateX(-Math.PI / 2), underMat);
    under.position.y = -T - 0.4;
    under.renderOrder = -2;
    podium.add(under);
    const S = Math.max(PW, PD) / 2 + 4;
    key.shadow.camera.left = -S;
    key.shadow.camera.right = S;
    key.shadow.camera.top = S;
    key.shadow.camera.bottom = -S;
    key.shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
  };

  // ---- materials --------------------------------------------------------------------

  const kinds = ['grid', 'ribs', 'bands'] as const;
  const worldUv = (m: THREE.MeshStandardMaterial) => {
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
        .replace('#include <map_fragment>', '#include <map_fragment>\nfloat roof = smoothstep(0.55, 0.8, vNy);\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.083, 0.1), roof);')
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - roof;\ntotalEmissiveRadiance += vec3(0.30, 0.15, 0.8) * 0.06 * smoothstep(1.2, 0.0, vWorldY);',
        );
    };
  };
  const facades = kinds.map((k, i) => facade(k, 7 + i * 13));
  const towerMat = facades.map(([map, em]) => {
    const m = new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: em, emissiveIntensity: 0.95, roughness: 0.42, metalness: 0.35 });
    worldUv(m);
    return m;
  });
  const towerDim = facades.map(([map, em]) => {
    const m = new THREE.MeshStandardMaterial({ map, color: 0x6c6b74, emissive: 0xffffff, emissiveMap: em, emissiveIntensity: 0.18, roughness: 0.5, metalness: 0.3 });
    worldUv(m);
    return m;
  });
  const glassCache = new Map<string, THREE.MeshStandardMaterial>();
  const glassMatFor = (tone: Tone, dim: boolean) => {
    const k = tone + (dim ? ':d' : '');
    let m = glassCache.get(k);
    if (!m) {
      const [r, g, b] = TONE[tone];
      const n = Math.max(r, g, b);
      m = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0.03 + (r / n) * 0.07, 0.03 + (g / n) * 0.07, 0.04 + (b / n) * 0.08),
        emissive: new THREE.Color(r / n, g / n, b / n),
        emissiveIntensity: dim ? 0.03 : 0.3,
        roughness: 0.32,
        metalness: 0.25,
        transparent: dim,
        opacity: dim ? 0.45 : 1,
      });
      glassCache.set(k, m);
    }
    return m;
  };
  const geoCache = new Map<string, THREE.BufferGeometry>();
  const bodyGeo = (w: number, h: number, d: number) => {
    const key = `${w.toFixed(2)}|${h.toFixed(2)}|${d.toFixed(2)}`;
    let g = geoCache.get(key);
    if (!g) {
      g = new RoundedBoxGeometry(w, h, d, 2, Math.min(0.08, h / 4, w / 4));
      g.translate(0, h / 2, 0);
      geoCache.set(key, g);
    }
    return [g, key] as const;
  };
  const ringGeo = new THREE.RingGeometry(0.9, 1, 56).rotateX(-Math.PI / 2);
  const dotGeo = new RoundedBoxGeometry(0.34, 0.12, 0.34, 2, 0.05);

  // ---- live content -------------------------------------------------------------------

  const content = new THREE.Group();
  scene.add(content);
  const items = new Map<string, LiveItem>();
  const planes = new Map<string, LivePlane>();
  const links = new Map<string, LiveLink>();
  let anchors: Anchor[] = [];
  let maxTop = 4;
  let maxTopNow = 4;
  let dirty = true;

  const toneColor = (t: Tone, k = 1) => {
    const [r, g, b] = TONE[t];
    return new THREE.Color(r * k, g * k, b * k);
  };

  const makeItem = (it: Item): LiveItem => {
    const glass = it.kind === 'glass';
    const [geo, geoKey] = bodyGeo(it.w, it.h, it.d);
    const mi = Math.abs(hash(it.id)) % 3;
    const mesh = new THREE.Mesh(geo, glass ? glassMatFor(it.tone, !!it.dim) : (it.dim ? towerDim : towerMat)[mi]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.id = it.id;
    mesh.userData.mi = mi;
    const crown = new THREE.Group();
    const crownMat = new THREE.MeshBasicMaterial({ color: toneColor(it.tone), toneMapped: false, transparent: true });
    let glassMat: THREE.MeshBasicMaterial | null = null;
    let edgeMat: THREE.LineBasicMaterial | null = null;
    if (glass) {
      const top = new THREE.Mesh(new RoundedBoxGeometry(it.w * 0.9, 0.06, it.d * 0.9, 2, 0.025), crownMat);
      top.position.y = 0.035;
      crown.add(top);
    } else {
      const core = new THREE.Mesh(new RoundedBoxGeometry(it.w * 0.56, 0.22, it.d * 0.56, 2, 0.05), crownMat);
      core.position.y = 0.11;
      crown.add(core);
      glassMat = new THREE.MeshBasicMaterial({ color: toneColor(it.tone, 0.55), transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending });
      const gg = new THREE.BoxGeometry(it.w * 0.74, 0.8, it.d * 0.74).translate(0, 0.46, 0);
      crown.add(new THREE.Mesh(gg, glassMat));
      edgeMat = new THREE.LineBasicMaterial({ color: toneColor(it.tone, 0.85), transparent: true, opacity: 0.42, toneMapped: false });
      crown.add(new THREE.LineSegments(new THREE.EdgesGeometry(gg), edgeMat));
    }
    const beacons: THREE.Mesh[] = [];
    for (let k = 0; k < 2; k++) {
      const b = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: toneColor(it.tone), toneMapped: false, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      b.visible = false;
      beacons.push(b);
      content.add(b);
    }
    content.add(mesh, crown);
    const y = it.y ?? 0;
    return { item: it, mesh, crown, crownMat, glassMat, edgeMat, beacons, geoH: it.h, geoKey, h: 0.02, y, x: it.x, z: it.z, dimT: it.dim ? 1 : 0, life: 1, gone: false };
  };

  const applyItem = (li: LiveItem, it: Item) => {
    const prev = li.item;
    li.item = it;
    li.gone = false;
    li.life = 1;
    const glass = it.kind === 'glass';
    if (prev.w !== it.w || prev.d !== it.d || prev.tone !== it.tone || prev.kind !== it.kind) {
      // Shape or colour changed: rebuild in place, keeping the animated height.
      const h = li.h;
      disposeItem(li);
      const fresh = makeItem(it);
      Object.assign(li, fresh, { h, x: li.x, z: li.z });
      return;
    }
    if (Math.abs(li.geoH - it.h) > 0.01) {
      const [geo, key] = bodyGeo(it.w, it.h, it.d);
      li.mesh.geometry = geo;
      li.geoKey = key;
      li.geoH = it.h;
    }
    li.mesh.material = glass ? glassMatFor(it.tone, !!it.dim) : (it.dim ? towerDim : towerMat)[li.mesh.userData.mi as number];
  };

  const disposeItem = (li: LiveItem) => {
    content.remove(li.mesh, li.crown);
    for (const b of li.beacons) {
      content.remove(b);
      (b.material as THREE.Material).dispose();
    }
    li.crown.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  };

  const makePlane = (p: Plane): LivePlane => {
    const [w, d] = podiumSize;
    const group = new THREE.Group();
    const sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(w + 1.4, d + 1.4).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: toneColor(p.tone, 0.5), transparent: true, opacity: 0.09, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
    );
    group.add(sheet);
    const edge = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 1.4, 0.001, d + 1.4)),
      new THREE.LineBasicMaterial({ color: toneColor(p.tone), transparent: true, opacity: 0.8, toneMapped: false }),
    );
    group.add(edge);
    content.add(group);
    return { id: p.id, group, y: 0, ty: p.y, tone: p.tone, life: 1, gone: false };
  };

  const makeLink = (l: Link): LiveLink => {
    const a = new THREE.Vector2(...l.a);
    const b = new THREE.Vector2(...l.b);
    const len = a.distanceTo(b);
    const group = new THREE.Group();
    const stripMat = new THREE.MeshBasicMaterial({ map: glowTex, color: toneColor(l.tone, l.dim ? 0.25 : 0.9), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.42).rotateX(-Math.PI / 2), stripMat);
    strip.position.set((a.x + b.x) / 2, 0.025, (a.y + b.y) / 2);
    strip.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
    group.add(strip);
    const core = new THREE.Mesh(
      new THREE.PlaneGeometry(len, 0.05).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: toneColor(l.tone, l.dim ? 0.3 : 1.2), toneMapped: false, transparent: true, depthWrite: false }),
    );
    core.position.copy(strip.position);
    core.position.y = 0.03;
    core.rotation.y = strip.rotation.y;
    group.add(core);
    const dots: THREE.Mesh[] = [];
    const phase: number[] = [];
    const n = l.dim ? 0 : l.pulses ?? 2;
    for (let k = 0; k < n; k++) {
      const m = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: toneColor(l.tone, 1.6), toneMapped: false }));
      group.add(m);
      dots.push(m);
      phase.push(k / n);
    }
    content.add(group);
    return { id: l.id, group, strip, stripMat, dots, a, b, phase, dim: !!l.dim };
  };

  const disposeGroup = (g: THREE.Object3D) => {
    content.remove(g);
    g.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
        if (o.geometry !== dotGeo) o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  };

  const set = (d: StageData) => {
    buildPodium(d.size[0], d.size[1]);
    const seen = new Set<string>();
    for (const it of d.items) {
      seen.add(it.id);
      const li = items.get(it.id);
      if (li) applyItem(li, it);
      else items.set(it.id, makeItem(it));
    }
    for (const [id, li] of items) if (!seen.has(id)) li.gone = true;
    const seenP = new Set<string>();
    for (const p of d.planes ?? []) {
      seenP.add(p.id);
      const lp = planes.get(p.id);
      if (lp && lp.tone === p.tone) {
        lp.ty = p.y;
        lp.gone = false;
      } else {
        if (lp) disposeGroup(lp.group);
        planes.set(p.id, makePlane(p));
      }
    }
    for (const [id, lp] of planes) if (!seenP.has(id)) lp.gone = true;
    // Links are cheap: rebuild those that changed.
    const seenL = new Set<string>();
    for (const l of d.links ?? []) {
      seenL.add(l.id);
      const ll = links.get(l.id);
      if (ll && ll.dim === !!l.dim && ll.a.x === l.a[0] && ll.a.y === l.a[1] && ll.b.x === l.b[0] && ll.b.y === l.b[1] && ll.dots.length === (l.dim ? 0 : l.pulses ?? 2)) continue;
      if (ll) disposeGroup(ll.group);
      links.set(l.id, makeLink(l));
    }
    for (const [id, ll] of links)
      if (!seenL.has(id)) {
        disposeGroup(ll.group);
        links.delete(id);
      }
    anchors = d.anchors ?? [];
    maxTop = Math.max(1.5, ...d.items.map((i) => (i.y ?? 0) + i.h + 0.9), ...(d.planes ?? []).map((p) => p.y + 0.3), ...anchors.map((a) => a.y));
    renderer.shadowMap.needsUpdate = true;
    dirty = true;
  };

  // ---- camera --------------------------------------------------------------------

  let W = 1;
  let H = 1;
  let upp = 0.05;
  let uppTo = 0.05;
  let cyFrac = 0;
  let az = AZ;
  let azUser = 0;
  let azVel = 0;
  let lastTouch = -1e9;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const composerRt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, composerRt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.22, 0.86);
  if (new URLSearchParams(location.search).get('bloom') !== '0') composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const resize = () => {
    const el = canvas.parentElement!;
    W = Math.max(1, el.clientWidth);
    H = Math.max(1, el.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    composer.setPixelRatio(dpr);
    composer.setSize(W, H);
    key.shadow.mapSize.set(W < 700 ? 1024 : 2048, W < 700 ? 1024 : 2048);
    fit(true);
    dirty = true;
  };

  /** World units per pixel and vertical placement that keep the podium in view at any angle. */
  const fit = (snap = false) => {
    const R = Math.hypot(podiumSize[0] + 3.6, podiumSize[1] + 3.6) / 2;
    const yMin = -R * Math.sin(EL) - 0.9 * Math.cos(EL);
    const yMax = R * Math.sin(EL) + maxTopNow * Math.cos(EL);
    const ins = opts.inset();
    const aw = Math.max(80, W - ins.left - ins.right);
    const ah = Math.max(80, H - ins.top - ins.bottom);
    uppTo = Math.max((2 * R) / aw, (yMax - yMin) / ah) * 1.04;
    if (snap) upp = uppTo;
    cyFrac = (yMax + yMin) / 2;
  };

  const updateCamera = () => {
    const ins = opts.inset();
    const aw = Math.max(80, W - ins.left - ins.right);
    const ah = Math.max(80, H - ins.top - ins.bottom);
    const cx = ins.left + aw / 2;
    const cy = ins.top + ah / 2 + cyFrac / upp;
    camera.left = -cx * upp;
    camera.right = (W - cx) * upp;
    camera.top = cy * upp;
    camera.bottom = -(H - cy) * upp;
    const dir = new THREE.Vector3(Math.cos(EL) * Math.cos(az), Math.sin(EL), Math.cos(EL) * Math.sin(az));
    camera.position.copy(dir.multiplyScalar(120));
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  };

  // ---- interaction ------------------------------------------------------------------

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const pick = (cx: number, cy: number): string | null => {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const meshes = [...items.values()].filter((l) => !l.gone).map((l) => l.mesh);
    const hit = ray.intersectObjects(meshes, false)[0];
    return (hit?.object.userData.id as string) ?? null;
  };
  let drag: { x: number; y: number; moved: boolean; id: number; t: number } | null = null;
  let hovered: string | null = null;
  const setHover = (id: string | null) => {
    if (id === hovered) return;
    hovered = id;
    canvas.style.cursor = id ? 'pointer' : 'grab';
    opts.onHover(id);
    dirty = true;
  };
  const onDown = (e: PointerEvent) => {
    drag = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId, t: performance.now() };
    lastTouch = performance.now();
  };
  const onMove = (e: PointerEvent) => {
    if (drag && drag.id === e.pointerId) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) > 5 && Math.abs(dx) > Math.abs(dy)) {
        drag.moved = true;
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = 'grabbing';
      }
      if (drag.moved) {
        const step = dx * 0.0075;
        azUser += step;
        const now = performance.now();
        azVel = step / Math.max(1, now - drag.t) * 16;
        drag.t = now;
        drag.x = e.clientX;
        drag.y = e.clientY;
        lastTouch = now;
        dirty = true;
        return;
      }
    }
    if (e.pointerType === 'mouse') setHover(pick(e.clientX, e.clientY));
  };
  const onUp = (e: PointerEvent) => {
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.moved) {
      const id = pick(e.clientX, e.clientY);
      if (id) opts.onSelect(id);
    } else canvas.style.cursor = 'grab';
    drag = null;
    lastTouch = performance.now();
  };
  const onLeave = () => setHover(null);
  canvas.style.cursor = 'grab';
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', onLeave);

  // ---- loop -------------------------------------------------------------------------

  const tmp = new THREE.Vector3();
  const project = () => {
    const out: Record<string, Projected> = {};
    const put = (id: string, x: number, y: number, z: number) => {
      tmp.set(x, y, z).project(camera);
      const px = ((tmp.x + 1) / 2) * W;
      const py = ((1 - tmp.y) / 2) * H;
      out[id] = { x: px, y: py, visible: px > -20 && px < W + 20 && py > -20 && py < H + 20 };
    };
    for (const [id, li] of items) if (!li.gone) put(id, li.x, li.y + li.h + (li.item.kind === 'glass' ? 0.08 : 0.3), li.z);
    for (const a of anchors) put(a.id, a.x, a.y, a.z);
    for (const [id, lp] of planes) if (!lp.gone) put(id, -podiumSize[0] / 2 - 0.7, lp.y, podiumSize[1] / 2 + 0.7);
    opts.onProject(out);
  };

  let visible = true;
  const io = new IntersectionObserver((e) => (visible = e[0].isIntersecting));
  io.observe(canvas);
  let raf = 0;
  let last = performance.now();
  let t = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    // rAF time can be a little earlier than the time the stage was made.
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
    last = now;
    if (!visible || document.hidden) return;
    t += dt;
    const k = 1 - Math.exp(-dt * 5.5);
    let moving = false;
    let top = 1.5;
    for (const [id, li] of items) {
      const it = li.item;
      if (li.gone) {
        li.life -= dt * 3;
        if (li.life <= 0) {
          disposeItem(li);
          items.delete(id);
          renderer.shadowMap.needsUpdate = true;
          continue;
        }
      }
      const th = li.gone ? 0.02 : it.h;
      const ty = it.y ?? 0;
      const dh = th - li.h;
      if (Math.abs(dh) > 0.002 || Math.abs(ty - li.y) > 0.002 || Math.abs(it.x - li.x) > 0.002 || Math.abs(it.z - li.z) > 0.002) {
        li.h += dh * k;
        li.y += (ty - li.y) * k;
        li.x += (it.x - li.x) * k;
        li.z += (it.z - li.z) * k;
        moving = true;
      } else {
        li.h = th;
        li.y = ty;
        li.x = it.x;
        li.z = it.z;
      }
      const sy = li.h / li.geoH;
      li.mesh.scale.set(1, sy, 1);
      li.mesh.position.set(li.x, li.y, li.z);
      li.crown.position.set(li.x, li.y + li.h, li.z);
      const dt2 = (it.dim ? 1 : 0) - li.dimT;
      if (Math.abs(dt2) > 0.002) {
        li.dimT += dt2 * k;
        moving = true;
      }
      // Hovered pieces brighten; dimmed ones fade.
      const glow = (hovered === id ? 1.35 : 1) * (1 - 0.86 * li.dimT) * Math.max(0, li.life);
      const [r, g, b] = TONE[it.tone];
      li.crownMat.color.setRGB(r * glow, g * glow, b * glow);
      if (li.glassMat) li.glassMat.opacity = 0.16 * (1 - 0.8 * li.dimT);
      if (li.edgeMat) li.edgeMat.opacity = 0.42 * (1 - 0.8 * li.dimT);
      // Beacons: two rings breathing out from the base.
      const showB = !!it.beacon && !li.gone && !it.dim;
      for (let i = 0; i < li.beacons.length; i++) {
        const bm = li.beacons[i];
        bm.visible = showB;
        if (!showB) continue;
        const p = (t * 0.55 + i * 0.5) % 1;
        const s = Math.min(Math.max(it.w, it.d), 2.6) * (0.75 + p * 1.1);
        bm.scale.set(s, 1, s);
        bm.position.set(li.x, li.y + 0.03, li.z);
        (bm.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.85;
      }
      if (!li.gone) top = Math.max(top, li.y + Math.max(li.h, it.h) + 0.9);
    }
    for (const [id, lp] of planes) {
      if (lp.gone) {
        lp.life -= dt * 3;
        if (lp.life <= 0) {
          disposeGroup(lp.group);
          planes.delete(id);
          continue;
        }
      }
      if (Math.abs(lp.ty - lp.y) > 0.002) {
        lp.y += (lp.ty - lp.y) * k;
        moving = true;
      } else lp.y = lp.ty;
      lp.group.position.y = lp.y;
      lp.group.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (m && 'opacity' in m) m.visible = lp.life > 0.05;
      });
      top = Math.max(top, lp.y + 0.3);
    }
    for (const ll of links.values()) {
      const n = ll.dots.length;
      for (let i = 0; i < n; i++) {
        const p = (ll.phase[i] + t * 0.32) % 1;
        const x = ll.a.x + (ll.b.x - ll.a.x) * p;
        const z = ll.a.y + (ll.b.y - ll.a.y) * p;
        ll.dots[i].position.set(x, 0.08, z);
        ll.dots[i].rotation.y = ll.strip.rotation.y;
        (ll.dots[i].material as THREE.MeshBasicMaterial).color.copy(toneColor('white', 0.6 + Math.sin(p * Math.PI) * 0.9));
      }
    }
    top = Math.max(top, ...anchors.map((a) => a.y));
    maxTopNow += (Math.max(top, maxTop * 0.6) - maxTopNow) * k;
    fit();
    upp += (uppTo - upp) * k;
    // Rotation: the user's drag with a little glide, plus a slow sway when idle.
    if (!drag) {
      azUser += azVel;
      azVel *= Math.pow(0.04, dt);
      if (Math.abs(azVel) < 1e-5) azVel = 0;
    }
    const idle = now - lastTouch > 3500 && !reduced;
    const sway = idle ? Math.sin(t * 0.16) * 0.2 : 0;
    const azT = AZ + azUser + sway;
    az += (azT - az) * (idle ? 0.03 : 0.35);
    if (moving) renderer.shadowMap.needsUpdate = true;
    updateCamera();
    composer.render(dt);
    project();
    dirty = false;
  };
  void dirty;

  const ro = new ResizeObserver(resize);
  ro.observe(canvas.parentElement!);
  resize();
  raf = requestAnimationFrame(frame);

  return {
    set,
    resize,
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
      for (const li of items.values()) disposeItem(li);
      for (const g of geoCache.values()) g.dispose();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
          o.geometry.dispose();
          const m = o.material;
          (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
        }
      });
      envTex.dispose();
      composerRt.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}
