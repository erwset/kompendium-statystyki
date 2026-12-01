/**
 * Aktorzy sceny: klocki, linie, osie, podpisy, płaszczyzny.
 *
 * Każdy widok aktora pamięta trzy rzeczy dla każdego swojego elementu:
 *   skąd  (wygląd w chwili, gdy przyszedł nowy opis),
 *   dokąd (wygląd z nowego opisu),
 *   teraz (mieszanka obu — to, co widać).
 * Scena (stage.ts) woła `setTarget(nowy opis)` i potem w każdej klatce `update(ile sekund minęło)`.
 * Elementy łączone są po kluczu (`key`), więc klocek o tym samym kluczu płynnie jedzie w nowe
 * miejsce, nowy wyrasta, a usunięty maleje do zera.
 */
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import type {
  ActorSpec,
  AxisSpec,
  BlockItem,
  BlocksSpec,
  Color,
  LabelItem,
  LabelsSpec,
  LineSeries,
  LinesSpec,
  PlaneSpec,
  Vec3,
} from './types';
import { clamp01, easeInOutCubic, labelFadeProgress } from './timeline';

// ───────────────────────────── paleta ─────────────────────────────

type Rgb = [number, number, number];

/** Zamienia role kolorów (ColorRole) na barwy odczytane ze zmiennych CSS --c-* bieżącego motywu. */
export class Palette {
  private cache = new Map<string, Rgb>();
  private style: CSSStyleDeclaration | null = null;
  private readonly tmp = new THREE.Color();

  constructor(private readonly root: Element) {}

  /** Po zmianie motywu: zapomnij odczytane barwy. */
  refresh(): void {
    this.cache.clear();
    this.style = null;
  }

  private cssValue(name: string): string {
    if (!this.style) this.style = getComputedStyle(this.root);
    return this.style.getPropertyValue(name).trim();
  }

  /** Barwa w liniowej przestrzeni roboczej Three.js. */
  rgb(color: Color | string): Rgb {
    const hit = this.cache.get(color);
    if (hit) return hit;
    let css = color.startsWith('#') ? color : this.cssValue(`--c-${color}`);
    if (!css) css = '#888888';
    try {
      this.tmp.setStyle(css);
    } catch {
      this.tmp.set(0x888888);
    }
    const out: Rgb = [this.tmp.r, this.tmp.g, this.tmp.b];
    this.cache.set(color, out);
    return out;
  }

  /** Dowolna zmienna CSS (np. --scene-bg) jako barwa Three.js. */
  variable(name: string, fallback = '#888888'): THREE.Color {
    const css = this.cssValue(name) || fallback;
    const c = new THREE.Color();
    try {
      c.setStyle(css);
    } catch {
      c.setStyle(fallback);
    }
    return c;
  }

  /** Zapis dla CSS: rola → zmienna (sama zmieni się z motywem), '#rrggbb' bez zmian. */
  css(color: Color): string {
    return color.startsWith('#') ? color : `var(--c-${color})`;
  }
}

// ───────────────────────────── wspólne ─────────────────────────────

export interface ViewContext {
  palette: Palette;
  /** Wysokość widocznego obszaru (w jednostkach sceny) dla kamery z opisu — skala kresek i odstępów. */
  viewSize: number;
}

export interface Timing {
  /** Czas przejścia jednego elementu w sekundach (0 = natychmiast). */
  duration: number;
  /** Odstęp startu kolejnych elementów w sekundach. */
  stagger: number;
}

/** Łączne opóźnienie startu elementów jednego aktora nie przekracza tylu sekund. */
export const MAX_STAGGER_SPREAD = 2.5;
/** Mnożnik przezroczystości elementów przygaszonych. */
const DIM_BLOCK = 0.16;
const DIM_LINE = 0.18;
const DIM_PLANE = 0.35;

export interface PickHit {
  distance: number;
  item: BlockItem;
  center: Vec3;
  size: Vec3;
}

export interface ActorView {
  readonly kind: ActorSpec['kind'];
  readonly object: THREE.Object3D;
  /** Czy widok może przyjąć ten opis (ten sam rodzaj i kształt); jeśli nie — scena tworzy nowy. */
  accepts(spec: ActorSpec): boolean;
  /** Nowy cel. `null` = aktor znika. Zwraca łączny czas przejścia w sekundach. */
  setTarget(spec: ActorSpec | null, timing: Timing, ctx: ViewContext): number;
  update(elapsed: number): void;
  setHighlight(tags: ReadonlySet<string> | null): void;
  /** true, gdy aktor zniknął i można go usunąć ze sceny. */
  readonly gone: boolean;
  pick?(ray: THREE.Ray): PickHit | null;
  dispose(): void;
}

function isLit(tags: readonly string[] | undefined, set: ReadonlySet<string> | null): boolean {
  if (!set) return true;
  if (!tags) return false;
  for (const t of tags) if (set.has(t)) return true;
  return false;
}

function spreadFor(count: number, timing: Timing): number {
  if (timing.duration <= 0 || count < 2) return 0;
  return Math.min(Math.max(0, timing.stagger) * (count - 1), MAX_STAGGER_SPREAD);
}

function size3(size: Vec3 | number): Vec3 {
  return typeof size === 'number' ? [size, size, size] : size;
}

// ───────────────────────────── klocki ─────────────────────────────

/** Pola jednego klocka: położenie (3), rozmiar (3), barwa (3), krycie (1), lampka (1). */
const STRIDE = 11;

const blockGeometries = new Map<string, THREE.BufferGeometry>();
function blockGeometry(shape: BlocksSpec['shape']): THREE.BufferGeometry {
  let g = blockGeometries.get(shape);
  if (!g) {
    g =
      shape === 'sphere'
        ? new THREE.SphereGeometry(0.5, 16, 10)
        : shape === 'cylinder'
          ? new THREE.CylinderGeometry(0.5, 0.5, 1, 20)
          : new THREE.BoxGeometry(1, 1, 1);
    blockGeometries.set(shape, g);
  }
  return g;
}

/** Materiał z kryciem na instancję (atrybut instanceAlpha) — dla klocków półprzezroczystych. */
function alphaMaterial(): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, depthWrite: false });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float instanceAlpha;\nvarying float vInstanceAlpha;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInstanceAlpha = instanceAlpha;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vInstanceAlpha;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vInstanceAlpha;');
  };
  mat.customProgramCacheKey = () => 'klocki-alpha';
  return mat;
}

export class BlocksView implements ActorView {
  readonly kind = 'blocks' as const;
  readonly object = new THREE.Group();
  private readonly shape: BlocksSpec['shape'];
  private readonly geometry: THREE.BufferGeometry;
  private readonly alphaGeometry: THREE.BufferGeometry;

  private n = 0; // wszystkie elementy (żywe + znikające)
  private live = 0; // elementy z bieżącego opisu
  private from = new Float32Array(0);
  private to = new Float32Array(0);
  private cur = new Float32Array(0);
  private delay = new Float32Array(0);
  private dim = new Uint8Array(0);
  private items: BlockItem[] = [];
  private index = new Map<string | number, number>();
  private duration = 0;
  private spread = 0;
  private highlight: ReadonlySet<string> | null = null;
  private removed = false;

  private capacity = 0;
  private opaque: THREE.InstancedMesh | null = null;
  private clear: THREE.InstancedMesh | null = null;
  private alphaAttr: THREE.InstancedBufferAttribute | null = null;
  private lampCapacity = 0;
  /** Najmniejsza średnica lampki (BlocksSpec.glowMinSize), w jednostkach sceny. */
  private glowMin = 0;
  private lamp: THREE.InstancedMesh | null = null;
  private halo: THREE.InstancedMesh | null = null;
  private readonly opaqueMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  private readonly clearMat = alphaMaterial();
  private readonly lampMat = new THREE.MeshBasicMaterial({ color: 0xffd400 });
  private readonly haloMat = new THREE.MeshBasicMaterial({
    color: 0xffd400,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });

  constructor(spec: BlocksSpec) {
    this.shape = spec.shape;
    this.geometry = blockGeometry(spec.shape);
    // Osobna geometria dla siatki przezroczystej: dostaje własny atrybut krycia instancji.
    this.alphaGeometry = this.geometry.clone();
    this.object.name = `blocks:${spec.id}`;
  }

  accepts(spec: ActorSpec): boolean {
    return spec.kind === 'blocks' && spec.shape === this.shape;
  }

  get gone(): boolean {
    return this.removed && this.n === 0;
  }

  setTarget(spec: ActorSpec | null, timing: Timing, ctx: ViewContext): number {
    const items = spec && spec.kind === 'blocks' ? spec.items : [];
    this.removed = spec === null;
    if (spec && spec.kind === 'blocks') this.glowMin = Math.max(0, spec.glowMinSize ?? 0);
    const animate = timing.duration > 0;
    const oldIndex = this.index;
    const oldCur = this.cur;
    const oldTo = this.to;
    const oldLive = this.live;
    const oldN = this.n;

    const newIndex = new Map<string | number, number>();
    for (let i = 0; i < items.length; i++) newIndex.set(items[i].key, i);

    // Elementy, których nie ma w nowym opisie: maleją do zera (tylko przy animacji).
    const leaving: number[] = [];
    if (animate) {
      for (const [key, j] of oldIndex) if (!newIndex.has(key)) leaving.push(j);
      for (let j = oldLive; j < oldN; j++) leaving.push(j); // te, które już znikały
    }

    const live = items.length;
    const n = live + leaving.length;
    const from = new Float32Array(n * STRIDE);
    const to = new Float32Array(n * STRIDE);
    const delay = new Float32Array(n);
    const spread = spreadFor(live, timing);
    const palette = ctx.palette;

    for (let i = 0; i < live; i++) {
      const it = items[i];
      const o = i * STRIDE;
      const s = size3(it.size);
      const c = palette.rgb(it.color);
      to[o] = it.pos[0];
      to[o + 1] = it.pos[1];
      to[o + 2] = it.pos[2];
      to[o + 3] = s[0];
      to[o + 4] = s[1];
      to[o + 5] = s[2];
      to[o + 6] = c[0];
      to[o + 7] = c[1];
      to[o + 8] = c[2];
      to[o + 9] = it.opacity ?? 1;
      to[o + 10] = it.glow ? 1 : 0;
      const j = animate ? oldIndex.get(it.key) : undefined;
      if (j !== undefined) {
        const q = j * STRIDE;
        for (let k = 0; k < STRIDE; k++) from[o + k] = oldCur[q + k];
      } else {
        for (let k = 0; k < STRIDE; k++) from[o + k] = to[o + k];
        if (animate) {
          // nowy klocek wyrasta z punktu
          from[o + 3] = 0;
          from[o + 4] = 0;
          from[o + 5] = 0;
          from[o + 10] = 0;
        }
      }
      delay[i] = live > 1 ? (spread * i) / (live - 1) : 0;
    }
    for (let m = 0; m < leaving.length; m++) {
      const j = leaving[m];
      const o = (live + m) * STRIDE;
      const q = j * STRIDE;
      for (let k = 0; k < STRIDE; k++) {
        from[o + k] = oldCur[q + k];
        to[o + k] = j >= oldLive ? oldTo[q + k] : oldCur[q + k];
      }
      to[o + 3] = 0;
      to[o + 4] = 0;
      to[o + 5] = 0;
      to[o + 10] = 0;
    }

    this.from = from;
    this.to = to;
    this.cur = new Float32Array(from);
    this.delay = delay;
    this.items = items;
    this.index = newIndex;
    this.live = live;
    this.n = n;
    this.duration = timing.duration;
    this.spread = spread;
    this.dim = new Uint8Array(n);
    this.applyDim();
    this.ensureCapacity(n);
    this.lampMat.color.copy(palette.variable('--c-glow', '#ffd400'));
    this.haloMat.color.copy(palette.variable('--c-glow-halo', '#ffd400'));
    return timing.duration + spread;
  }

  update(elapsed: number): void {
    const { from, to, cur, delay, duration } = this;
    if (duration <= 0 || elapsed >= duration + this.spread) {
      // koniec przejścia: bierzemy cel wprost i wyrzucamy elementy, które zniknęły
      if (this.n !== this.live) {
        this.n = this.live;
        this.from = from.slice(0, this.n * STRIDE);
        this.to = to.slice(0, this.n * STRIDE);
        this.cur = this.to.slice();
      } else {
        cur.set(to);
      }
    } else {
      const n = this.n;
      for (let i = 0; i < n; i++) {
        const p = easeInOutCubic(clamp01((elapsed - delay[i]) / duration));
        const o = i * STRIDE;
        if (p <= 0) {
          for (let k = 0; k < STRIDE; k++) cur[o + k] = from[o + k];
        } else if (p >= 1) {
          for (let k = 0; k < STRIDE; k++) cur[o + k] = to[o + k];
        } else {
          for (let k = 0; k < STRIDE; k++) cur[o + k] = from[o + k] + (to[o + k] - from[o + k]) * p;
        }
      }
    }
    this.write();
  }

  setHighlight(tags: ReadonlySet<string> | null): void {
    this.highlight = tags;
    this.applyDim();
    this.write();
  }

  private applyDim(): void {
    const set = this.highlight;
    const dim = this.dim;
    for (let i = 0; i < this.n; i++) {
      dim[i] = set && i < this.live ? (isLit(this.items[i].tags, set) ? 0 : 1) : 0;
    }
  }

  private ensureCapacity(n: number): void {
    if (n <= this.capacity) return;
    const capacity = Math.max(64, Math.ceil(n * 1.25));
    this.disposeMeshes();
    const opaque = new THREE.InstancedMesh(this.geometry, this.opaqueMat, capacity);
    opaque.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    const clear = new THREE.InstancedMesh(this.alphaGeometry, this.clearMat, capacity);
    clear.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    const alphaAttr = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    this.alphaGeometry.setAttribute('instanceAlpha', alphaAttr);
    for (const mesh of [opaque, clear]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      // puste macierze zamiast śmieci: reszta wypełniana w write()
      (mesh.instanceMatrix.array as Float32Array).fill(0);
      this.object.add(mesh);
    }
    alphaAttr.setUsage(THREE.DynamicDrawUsage);
    clear.renderOrder = 2;
    this.opaque = opaque;
    this.clear = clear;
    this.alphaAttr = alphaAttr;
    this.capacity = capacity;
  }

  private ensureLamps(count: number): void {
    if (count <= this.lampCapacity) return;
    const capacity = Math.max(32, Math.ceil(count * 1.5));
    for (const mesh of [this.lamp, this.halo]) {
      if (mesh) {
        this.object.remove(mesh);
        mesh.dispose();
      }
    }
    const geo = blockGeometry('sphere');
    const lamp = new THREE.InstancedMesh(geo, this.lampMat, capacity);
    const halo = new THREE.InstancedMesh(geo, this.haloMat, capacity);
    for (const mesh of [lamp, halo]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.object.add(mesh);
    }
    halo.renderOrder = 3;
    this.lamp = lamp;
    this.halo = halo;
    this.lampCapacity = capacity;
  }

  /** Przepisuje bieżący wygląd do buforów instancji (nieprzezroczyste / przezroczyste / lampki). */
  private write(): void {
    const opaque = this.opaque;
    const clear = this.clear;
    const alphaAttr = this.alphaAttr;
    if (!opaque || !clear || !alphaAttr) return;
    const cur = this.cur;
    const dim = this.dim;
    const n = this.n;
    const om = opaque.instanceMatrix.array as Float32Array;
    const oc = opaque.instanceColor!.array as Float32Array;
    const tm = clear.instanceMatrix.array as Float32Array;
    const tc = clear.instanceColor!.array as Float32Array;
    const ta = alphaAttr.array as Float32Array;

    let lampCount = 0;
    for (let i = 0; i < n; i++) if (cur[i * STRIDE + 10] > 0.02) lampCount++;
    if (lampCount > 0) this.ensureLamps(lampCount);
    const lm = this.lamp ? (this.lamp.instanceMatrix.array as Float32Array) : null;
    const hm = this.halo ? (this.halo.instanceMatrix.array as Float32Array) : null;

    let io = 0;
    let it = 0;
    let il = 0;
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE;
      const sx = cur[o + 3];
      const sy = cur[o + 4];
      const sz = cur[o + 5];
      if (sx <= 1e-5 && sy <= 1e-5 && sz <= 1e-5) continue;
      const dimmed = dim[i] === 1;
      const alpha = cur[o + 9] * (dimmed ? DIM_BLOCK : 1);
      if (alpha < 0.004) continue;
      let m: Float32Array;
      let c: Float32Array;
      let k: number;
      if (alpha >= 0.995) {
        m = om;
        c = oc;
        k = io++;
      } else {
        m = tm;
        c = tc;
        ta[it] = alpha;
        k = it++;
      }
      const mo = k * 16;
      m[mo] = sx;
      m[mo + 1] = 0;
      m[mo + 2] = 0;
      m[mo + 3] = 0;
      m[mo + 4] = 0;
      m[mo + 5] = sy;
      m[mo + 6] = 0;
      m[mo + 7] = 0;
      m[mo + 8] = 0;
      m[mo + 9] = 0;
      m[mo + 10] = sz;
      m[mo + 11] = 0;
      m[mo + 12] = cur[o];
      m[mo + 13] = cur[o + 1];
      m[mo + 14] = cur[o + 2];
      m[mo + 15] = 1;
      const co = k * 3;
      c[co] = cur[o + 6];
      c[co + 1] = cur[o + 7];
      c[co + 2] = cur[o + 8];

      const glow = cur[o + 10];
      if (lm && hm && glow > 0.02 && !dimmed && il < this.lampCapacity) {
        // lampka: mała kula nad klockiem + poświata
        const r = Math.max(0.04, this.glowMin / 2, Math.min(sx, sz) * 0.24) * glow;
        const y = cur[o + 1] + sy / 2 + r * 0.9;
        const lo = il * 16;
        for (const [arr, d] of [
          [lm, r * 2],
          [hm, r * 3.4],
        ] as Array<[Float32Array, number]>) {
          arr.fill(0, lo, lo + 16);
          arr[lo] = d;
          arr[lo + 5] = d;
          arr[lo + 10] = d;
          arr[lo + 12] = cur[o];
          arr[lo + 13] = y;
          arr[lo + 14] = cur[o + 2];
          arr[lo + 15] = 1;
        }
        il++;
      }
    }
    opaque.count = io;
    clear.count = it;
    opaque.instanceMatrix.needsUpdate = true;
    opaque.instanceColor!.needsUpdate = true;
    clear.instanceMatrix.needsUpdate = true;
    clear.instanceColor!.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    if (this.lamp && this.halo) {
      this.lamp.count = il;
      this.halo.count = il;
      this.lamp.instanceMatrix.needsUpdate = true;
      this.halo.instanceMatrix.needsUpdate = true;
    }
  }

  /** Najbliższy klocek przecięty promieniem (test na prostopadłościanie otaczającym). */
  pick(ray: THREE.Ray): PickHit | null {
    const cur = this.cur;
    const ox = ray.origin.x;
    const oy = ray.origin.y;
    const oz = ray.origin.z;
    const dx = ray.direction.x;
    const dy = ray.direction.y;
    const dz = ray.direction.z;
    const ix = 1 / dx;
    const iy = 1 / dy;
    const iz = 1 / dz;
    let best = -1;
    let bestT = Infinity;
    for (let i = 0; i < this.live; i++) {
      const o = i * STRIDE;
      if (cur[o + 9] < 0.05) continue;
      const hx = cur[o + 3] / 2;
      const hy = cur[o + 4] / 2;
      const hz = cur[o + 5] / 2;
      if (hx <= 0 && hy <= 0 && hz <= 0) continue;
      let t1 = (cur[o] - hx - ox) * ix;
      let t2 = (cur[o] + hx - ox) * ix;
      let tmin = Math.min(t1, t2);
      let tmax = Math.max(t1, t2);
      t1 = (cur[o + 1] - hy - oy) * iy;
      t2 = (cur[o + 1] + hy - oy) * iy;
      tmin = Math.max(tmin, Math.min(t1, t2));
      tmax = Math.min(tmax, Math.max(t1, t2));
      t1 = (cur[o + 2] - hz - oz) * iz;
      t2 = (cur[o + 2] + hz - oz) * iz;
      tmin = Math.max(tmin, Math.min(t1, t2));
      tmax = Math.min(tmax, Math.max(t1, t2));
      if (tmax >= Math.max(tmin, 0) && tmin < bestT) {
        bestT = tmin;
        best = i;
      }
    }
    if (best < 0) return null;
    const o = best * STRIDE;
    return {
      distance: bestT,
      item: this.items[best],
      center: [cur[o], cur[o + 1], cur[o + 2]],
      size: [cur[o + 3], cur[o + 4], cur[o + 5]],
    };
  }

  private disposeMeshes(): void {
    for (const mesh of [this.opaque, this.clear]) {
      if (mesh) {
        this.object.remove(mesh);
        mesh.dispose();
      }
    }
    this.opaque = null;
    this.clear = null;
    this.capacity = 0;
  }

  dispose(): void {
    this.disposeMeshes();
    for (const mesh of [this.lamp, this.halo]) {
      if (mesh) {
        this.object.remove(mesh);
        mesh.dispose();
      }
    }
    this.lamp = null;
    this.halo = null;
    this.alphaGeometry.dispose();
    this.opaqueMat.dispose();
    this.clearMat.dispose();
    this.lampMat.dispose();
    this.haloMat.dispose();
  }
}

// ───────────────────────────── linie ─────────────────────────────

interface SeriesState {
  key: string | number;
  line: LineSegments2;
  geometry: LineSegmentsGeometry;
  material: LineMaterial;
  /** Liczba punktów łamanej. */
  count: number;
  from: Float32Array;
  to: Float32Array;
  cur: Float32Array;
  colFrom: Rgb;
  colTo: Rgb;
  opFrom: number;
  opTo: number;
  opCur: number;
  dashed: boolean;
  tags?: string[];
  leaving: boolean;
  dim: boolean;
  delay: number;
  /** Długość bufora odcinków aktualnie wgranego do geometrii. */
  uploaded: number;
}

function flatten(points: Vec3[]): Float32Array {
  const out = new Float32Array(points.length * 3);
  for (let i = 0; i < points.length; i++) {
    out[i * 3] = points[i][0];
    out[i * 3 + 1] = points[i][1];
    out[i * 3 + 2] = points[i][2];
  }
  return out;
}

/** Przepróbkowuje łamaną o `m` punktach na `n` punktów (równo po numerach punktów). */
function resample(src: Float32Array, m: number, n: number): Float32Array {
  const out = new Float32Array(n * 3);
  if (m === 0) return out;
  for (let i = 0; i < n; i++) {
    const u = n > 1 ? (i / (n - 1)) * (m - 1) : 0;
    const a = Math.min(m - 1, Math.floor(u));
    const b = Math.min(m - 1, a + 1);
    const f = u - a;
    for (let k = 0; k < 3; k++) out[i * 3 + k] = src[a * 3 + k] + (src[b * 3 + k] - src[a * 3 + k]) * f;
  }
  return out;
}

export class LinesView implements ActorView {
  readonly kind = 'lines' as const;
  readonly object = new THREE.Group();
  private series = new Map<string | number, SeriesState>();
  private ghosts: SeriesState[] = [];
  private duration = 0;
  private spread = 0;
  private highlight: ReadonlySet<string> | null = null;
  private removed = false;
  private viewSize = 12;
  private readonly tmpColor = new THREE.Color();

  constructor(spec: LinesSpec) {
    this.object.name = `lines:${spec.id}`;
  }

  accepts(spec: ActorSpec): boolean {
    return spec.kind === 'lines';
  }

  get gone(): boolean {
    return this.removed && this.series.size === 0 && this.ghosts.length === 0;
  }

  private create(s: LineSeries): SeriesState {
    const geometry = new LineSegmentsGeometry();
    const material = new LineMaterial({
      color: 0xffffff,
      linewidth: s.width ?? 2,
      transparent: true,
      opacity: 1,
      dashed: !!s.dashed,
    });
    const line = new LineSegments2(geometry, material);
    line.frustumCulled = false;
    line.renderOrder = 1;
    this.object.add(line);
    return {
      key: s.key,
      line,
      geometry,
      material,
      count: 0,
      from: new Float32Array(0),
      to: new Float32Array(0),
      cur: new Float32Array(0),
      colFrom: [1, 1, 1],
      colTo: [1, 1, 1],
      opFrom: 0,
      opTo: 0,
      opCur: 0,
      dashed: !!s.dashed,
      tags: s.tags,
      leaving: false,
      dim: false,
      delay: 0,
      uploaded: -1,
    };
  }

  setTarget(spec: ActorSpec | null, timing: Timing, ctx: ViewContext): number {
    const list = spec && spec.kind === 'lines' ? spec.series : [];
    this.removed = spec === null;
    this.viewSize = ctx.viewSize;
    const animate = timing.duration > 0;
    const next = new Map<string | number, SeriesState>();
    const spread = spreadFor(list.length, timing);
    list.forEach((s, i) => {
      let st = this.series.get(s.key);
      const col = ctx.palette.rgb(s.color);
      const to = flatten(s.points);
      const n = s.points.length;
      if (st && animate) {
        st.from = st.count === n ? st.cur.slice() : resample(st.cur, st.count, n);
        st.colFrom = this.currentColor(st);
        st.opFrom = st.opCur;
      } else {
        if (!st) st = this.create(s);
        st.from = to.slice();
        st.colFrom = col;
        st.opFrom = animate ? 0 : (s.opacity ?? 1);
      }
      st.count = n;
      st.to = to;
      st.cur = st.from.slice();
      st.colTo = col;
      st.opTo = s.opacity ?? 1;
      st.tags = s.tags;
      st.leaving = false;
      st.delay = list.length > 1 ? (spread * i) / (list.length - 1) : 0;
      st.material.linewidth = s.width ?? 2;
      if (st.dashed !== !!s.dashed) {
        st.dashed = !!s.dashed;
        st.material.dashed = st.dashed;
        st.material.needsUpdate = true;
      }
      st.dim = !isLit(st.tags, this.highlight);
      next.set(s.key, st);
    });
    // serie usunięte: gasną
    for (const [key, st] of this.series) {
      if (next.has(key)) continue;
      if (animate) {
        st.from = st.cur.slice();
        st.to = st.cur.slice();
        st.colFrom = st.colTo = this.currentColor(st);
        st.opFrom = st.opCur;
        st.opTo = 0;
        st.leaving = true;
        st.delay = 0;
        this.ghosts.push(st);
      } else {
        this.destroySeries(st);
      }
    }
    if (!animate) {
      for (const g of this.ghosts) this.destroySeries(g);
      this.ghosts = [];
    }
    this.series = next;
    this.duration = timing.duration;
    this.spread = spread;
    return timing.duration + spread;
  }

  private currentColor(st: SeriesState): Rgb {
    const c = st.material.color;
    return [c.r, c.g, c.b];
  }

  update(elapsed: number): void {
    const done = this.duration <= 0 || elapsed >= this.duration + this.spread;
    for (const st of this.series.values()) this.updateSeries(st, elapsed, done);
    for (const st of this.ghosts) this.updateSeries(st, elapsed, done);
    if (done && this.ghosts.length) {
      for (const g of this.ghosts) this.destroySeries(g);
      this.ghosts = [];
    }
  }

  private updateSeries(st: SeriesState, elapsed: number, done: boolean): void {
    const p = done ? 1 : easeInOutCubic(clamp01((elapsed - st.delay) / this.duration));
    const { from, to, cur } = st;
    if (p >= 1) cur.set(to);
    else for (let i = 0; i < cur.length; i++) cur[i] = from[i] + (to[i] - from[i]) * p;
    this.tmpColor.setRGB(
      st.colFrom[0] + (st.colTo[0] - st.colFrom[0]) * p,
      st.colFrom[1] + (st.colTo[1] - st.colFrom[1]) * p,
      st.colFrom[2] + (st.colTo[2] - st.colFrom[2]) * p,
    );
    st.material.color.copy(this.tmpColor);
    st.opCur = st.opFrom + (st.opTo - st.opFrom) * p;
    this.upload(st);
    this.applyOpacity(st);
  }

  private applyOpacity(st: SeriesState): void {
    const op = st.opCur * (st.dim ? DIM_LINE : 1);
    st.material.opacity = op;
    st.line.visible = st.count >= 2 && op > 0.004;
  }

  /** Wgrywa bieżące punkty do geometrii jako pary końców odcinków. */
  private upload(st: SeriesState): void {
    const n = st.count;
    if (n < 2) return;
    const len = (n - 1) * 6;
    const cur = st.cur;
    let arr: Float32Array;
    const reuse = st.uploaded === len;
    if (reuse) {
      arr = (st.geometry.attributes.instanceStart as THREE.InterleavedBufferAttribute).data.array as Float32Array;
    } else {
      arr = new Float32Array(len);
    }
    for (let i = 0; i < n - 1; i++) {
      const a = i * 3;
      const o = i * 6;
      arr[o] = cur[a];
      arr[o + 1] = cur[a + 1];
      arr[o + 2] = cur[a + 2];
      arr[o + 3] = cur[a + 3];
      arr[o + 4] = cur[a + 4];
      arr[o + 5] = cur[a + 5];
    }
    if (reuse) {
      (st.geometry.attributes.instanceStart as THREE.InterleavedBufferAttribute).data.needsUpdate = true;
    } else {
      // inna liczba odcinków: potrzebna nowa geometria (stary bufor GPU ma inny rozmiar)
      st.geometry.dispose();
      st.geometry = new LineSegmentsGeometry();
      st.geometry.setPositions(arr);
      st.line.geometry = st.geometry;
      st.uploaded = len;
    }
    if (st.dashed) {
      const unit = this.viewSize / 60;
      st.material.dashSize = unit * 1.4;
      st.material.gapSize = unit;
      st.line.computeLineDistances();
    }
  }

  setHighlight(tags: ReadonlySet<string> | null): void {
    this.highlight = tags;
    for (const st of this.series.values()) {
      st.dim = !isLit(st.tags, tags);
      this.applyOpacity(st);
    }
  }

  private destroySeries(st: SeriesState): void {
    this.object.remove(st.line);
    st.geometry.dispose();
    st.material.dispose();
  }

  dispose(): void {
    for (const st of this.series.values()) this.destroySeries(st);
    for (const st of this.ghosts) this.destroySeries(st);
    this.series.clear();
    this.ghosts = [];
  }
}

// ───────────────────────────── podpisy (wspólne dla osi i 'labels') ─────────────────────────────

type Anchor = NonNullable<LabelItem['anchor']>;

interface LabelDom {
  obj: CSS2DObject;
  outer: HTMLDivElement;
  inner: HTMLSpanElement;
}

function makeLabel(extraClass = ''): LabelDom {
  const outer = document.createElement('div');
  outer.className = 'sl';
  const inner = document.createElement('span');
  inner.className = `sl-in ${extraClass}`.trim();
  outer.appendChild(inner);
  const obj = new CSS2DObject(outer);
  return { obj, outer, inner };
}

/** Która krawędź podpisu jest przypięta do punktu sceny. */
function setAnchor(label: LabelDom, anchor: Anchor): void {
  const c = label.obj.center;
  if (anchor === 'left') c.set(0, 0.5);
  else if (anchor === 'right') c.set(1, 0.5);
  else if (anchor === 'top') c.set(0.5, 0);
  else if (anchor === 'bottom') c.set(0.5, 1);
  else c.set(0.5, 0.5);
  label.inner.dataset.anchor = anchor;
}

interface LabelState extends LabelDom {
  key: string | number;
  from: Vec3;
  to: Vec3;
  opFrom: number;
  opTo: number;
  opCur: number;
  tags?: string[];
  /** LabelItem.keepLit — nie przygasa przy wyróżnianiu (emphasize, wskazany składnik wzoru). */
  keepLit?: boolean;
  delay: number;
}

/**
 * Kolor TEKSTU podpisu dla roli: najpierw osobny odcień dla tekstu (--t-<rola>, np. ciemniejszy pomarańcz
 * w jasnym motywie, żeby litery miały kontrast co najmniej 4,5:1 z tłem sceny), a bez niego — barwa roli.
 */
export function labelColor(color: string): string {
  return color.startsWith('#') ? color : `var(--t-${color}, var(--c-${color}))`;
}

export class LabelsView implements ActorView {
  readonly kind = 'labels' as const;
  readonly object = new THREE.Group();
  private labels = new Map<string | number, LabelState>();
  private ghosts: LabelState[] = [];
  private duration = 0;
  private spread = 0;
  private highlight: ReadonlySet<string> | null = null;
  private removed = false;

  constructor(spec: LabelsSpec) {
    this.object.name = `labels:${spec.id}`;
  }

  accepts(spec: ActorSpec): boolean {
    return spec.kind === 'labels';
  }

  get gone(): boolean {
    return this.removed && this.labels.size === 0 && this.ghosts.length === 0;
  }

  setTarget(spec: ActorSpec | null, timing: Timing, _ctx: ViewContext): number {
    const items = spec && spec.kind === 'labels' ? spec.items : [];
    this.removed = spec === null;
    const animate = timing.duration > 0;
    const next = new Map<string | number, LabelState>();
    const spread = spreadFor(items.length, timing);
    items.forEach((it, i) => {
      const op = clamp01(it.opacity ?? 1);
      let st = this.labels.get(it.key);
      if (st && animate) {
        const p = st.obj.position;
        st.from = [p.x, p.y, p.z];
        st.opFrom = st.opCur;
      } else {
        if (!st) {
          const dom = makeLabel();
          st = { ...dom, key: it.key, from: it.pos, to: it.pos, opFrom: 0, opTo: 1, opCur: 0, delay: 0 };
          this.object.add(st.obj);
        }
        st.from = it.pos;
        st.opFrom = animate ? 0 : op;
      }
      st.to = it.pos;
      st.opTo = op;
      st.tags = it.tags;
      st.keepLit = it.keepLit === true;
      st.delay = items.length > 1 ? (spread * i) / (items.length - 1) : 0;
      if (st.inner.textContent !== it.text) st.inner.textContent = it.text;
      st.inner.className = `sl-in sl-${it.style ?? 'normal'}`;
      st.inner.style.color = it.color ? labelColor(it.color) : '';
      setAnchor(st, it.anchor ?? 'center');
      st.inner.classList.toggle('is-dim', !st.keepLit && !isLit(st.tags, this.highlight));
      next.set(it.key, st);
    });
    for (const [key, st] of this.labels) {
      if (next.has(key)) continue;
      if (animate) {
        const p = st.obj.position;
        st.from = st.to = [p.x, p.y, p.z];
        st.opFrom = st.opCur;
        st.opTo = 0;
        st.delay = 0;
        this.ghosts.push(st);
      } else {
        this.object.remove(st.obj);
      }
    }
    if (!animate) {
      for (const g of this.ghosts) this.object.remove(g.obj);
      this.ghosts = [];
    }
    this.labels = next;
    this.duration = timing.duration;
    this.spread = spread;
    return timing.duration + spread;
  }

  update(elapsed: number): void {
    const done = this.duration <= 0 || elapsed >= this.duration + this.spread;
    const step = (st: LabelState): void => {
      const raw = done ? 1 : clamp01((elapsed - st.delay) / this.duration);
      const p = done ? 1 : easeInOutCubic(raw);
      st.obj.position.set(
        st.from[0] + (st.to[0] - st.from[0]) * p,
        st.from[1] + (st.to[1] - st.from[1]) * p,
        st.from[2] + (st.to[2] - st.from[2]) * p,
      );
      // bez przenikania: stary podpis gaśnie, zanim pojawi się nowy (labelFadeProgress)
      st.opCur = st.opFrom + (st.opTo - st.opFrom) * (done ? 1 : labelFadeProgress(st.opFrom, st.opTo, raw));
      st.outer.style.opacity = st.opCur >= 0.999 ? '' : String(st.opCur);
    };
    for (const st of this.labels.values()) step(st);
    for (const st of this.ghosts) step(st);
    if (done && this.ghosts.length) {
      for (const g of this.ghosts) this.object.remove(g.obj);
      this.ghosts = [];
    }
  }

  setHighlight(tags: ReadonlySet<string> | null): void {
    this.highlight = tags;
    for (const st of this.labels.values()) st.inner.classList.toggle('is-dim', !st.keepLit && !isLit(st.tags, tags));
  }

  dispose(): void {
    for (const st of this.labels.values()) this.object.remove(st.obj);
    for (const st of this.ghosts) this.object.remove(st.obj);
    this.labels.clear();
    this.ghosts = [];
  }
}

// ───────────────────────────── oś ─────────────────────────────

interface AxisGeom {
  from: Vec3;
  to: Vec3;
  tickDir: Vec3;
  ticks: number[];
  gridDir: Vec3;
  gridLen: number;
}

function lerp3(a: Vec3, b: Vec3, p: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p];
}

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-9 ? [v[0] / len, v[1] / len, v[2] / len] : [0, -1, 0];
}

/** Po której stronie punktu ma stać podpis, gdy kreski odstają w kierunku `dir`. */
function anchorForDir(dir: Vec3): Anchor {
  const ax = Math.abs(dir[0]);
  const ay = Math.abs(dir[1]);
  const az = Math.abs(dir[2]);
  if (ax > ay && ax > az) return dir[0] < 0 ? 'right' : 'left';
  if (ay >= az) return dir[1] <= 0 ? 'top' : 'bottom';
  return 'top';
}

export class AxisView implements ActorView {
  readonly kind = 'axis' as const;
  readonly object = new THREE.Group();
  private readonly axisMat = new LineMaterial({ color: 0xffffff, linewidth: 1.6, transparent: true });
  private readonly gridMat = new LineMaterial({ color: 0xffffff, linewidth: 1, transparent: true });
  private axisGeo = new LineSegmentsGeometry();
  private gridGeo = new LineSegmentsGeometry();
  private readonly axisLine: LineSegments2;
  private readonly gridLine: LineSegments2;
  private tickLabels: LabelDom[] = [];
  private title: LabelDom | null = null;
  private from: AxisGeom | null = null;
  private to: AxisGeom | null = null;
  private cur: AxisGeom | null = null;
  private opFrom = 0;
  private opTo = 1;
  private opCur = 0;
  private duration = 0;
  private removed = false;
  private viewSize = 12;
  private hasGrid = false;
  private builtSig = '';

  constructor(spec: AxisSpec) {
    this.object.name = `axis:${spec.id}`;
    this.axisLine = new LineSegments2(this.axisGeo, this.axisMat);
    this.gridLine = new LineSegments2(this.gridGeo, this.gridMat);
    for (const l of [this.axisLine, this.gridLine]) {
      l.frustumCulled = false;
      l.visible = false;
      this.object.add(l);
    }
    this.gridLine.renderOrder = -1;
  }

  accepts(spec: ActorSpec): boolean {
    return spec.kind === 'axis';
  }

  get gone(): boolean {
    return this.removed && this.opCur <= 0.001;
  }

  setTarget(spec: ActorSpec | null, timing: Timing, ctx: ViewContext): number {
    const animate = timing.duration > 0;
    this.duration = timing.duration;
    this.viewSize = ctx.viewSize;
    this.axisMat.color.setRGB(...ctx.palette.rgb('ink'));
    this.gridMat.color.setRGB(...ctx.palette.rgb('grid'));
    if (!spec || spec.kind !== 'axis') {
      this.removed = true;
      this.opFrom = this.opCur;
      this.opTo = 0;
      this.from = this.cur;
      this.to = this.cur;
      return timing.duration;
    }
    this.removed = false;
    const target: AxisGeom = {
      from: spec.from,
      to: spec.to,
      tickDir: normalize3(spec.tickDir ?? [0, -1, 0]),
      ticks: spec.ticks.map((t) => t.t),
      gridDir: spec.grid ? normalize3(spec.grid.dir) : [0, 1, 0],
      gridLen: spec.grid ? spec.grid.length : 0,
    };
    this.hasGrid = !!spec.grid;
    const op = clamp01(spec.opacity ?? 1);
    const prev = this.cur;
    if (animate && prev) {
      this.from = prev.ticks.length === target.ticks.length ? prev : { ...prev, ticks: target.ticks };
      this.opFrom = this.opCur;
    } else {
      this.from = target;
      this.opFrom = animate ? 0 : op;
    }
    this.to = target;
    this.opTo = op;

    // podpisy kresek: po jednym na kreskę, tekst od razu docelowy
    const anchor = anchorForDir(target.tickDir);
    while (this.tickLabels.length > spec.ticks.length) {
      const l = this.tickLabels.pop()!;
      this.object.remove(l.obj);
    }
    while (this.tickLabels.length < spec.ticks.length) {
      const l = makeLabel('sl-tick');
      this.tickLabels.push(l);
      this.object.add(l.obj);
    }
    spec.ticks.forEach((t, i) => {
      const l = this.tickLabels[i];
      const text = t.label ?? '';
      if (l.inner.textContent !== text) l.inner.textContent = text;
      l.obj.visible = text !== '';
      setAnchor(l, anchor);
    });
    if (spec.title) {
      if (!this.title) {
        this.title = makeLabel('sl-axis-title');
        this.object.add(this.title.obj);
      }
      if (this.title.inner.textContent !== spec.title) this.title.inner.textContent = spec.title;
    } else if (this.title) {
      this.object.remove(this.title.obj);
      this.title = null;
    }
    return timing.duration;
  }

  update(elapsed: number): void {
    const { from, to } = this;
    if (!from || !to) return;
    const raw = this.duration <= 0 ? 1 : clamp01(elapsed / this.duration);
    const p = easeInOutCubic(raw);
    const cur: AxisGeom =
      p >= 1
        ? to
        : {
            from: lerp3(from.from, to.from, p),
            to: lerp3(from.to, to.to, p),
            tickDir: normalize3(lerp3(from.tickDir, to.tickDir, p)),
            ticks: to.ticks.map((t, i) => from.ticks[i] + (t - from.ticks[i]) * p),
            gridDir: to.gridDir,
            gridLen: from.gridLen + (to.gridLen - from.gridLen) * p,
          };
    this.cur = cur;
    this.opCur = this.opFrom + (this.opTo - this.opFrom) * p;
    this.build(cur);
    this.axisMat.opacity = this.opCur;
    this.gridMat.opacity = this.opCur;
    const visible = this.opCur > 0.004;
    this.axisLine.visible = visible;
    this.gridLine.visible = visible && this.hasGrid && cur.ticks.length > 0 && cur.gridLen > 0;
    // podpisy kresek i tytuł bez przenikania ze starą osią (labelFadeProgress); linie przechodzą płynnie
    const labelOp = this.opFrom + (this.opTo - this.opFrom) * labelFadeProgress(this.opFrom, this.opTo, raw);
    const op = labelOp >= 0.999 ? '' : String(labelOp);
    for (const l of this.tickLabels) l.outer.style.opacity = op;
    if (this.title) this.title.outer.style.opacity = op;
  }

  private build(g: AxisGeom): void {
    // ta sama geometria co ostatnio (np. kolejna klatka animacji kroku) — nic do roboty
    const sig = `${this.viewSize}|${g.from}|${g.to}|${g.tickDir}|${g.ticks}|${g.gridDir}|${g.gridLen}|${this.title ? 1 : 0}`;
    if (sig === this.builtSig) return;
    this.builtSig = sig;
    const tickLen = this.viewSize * 0.012;
    const d = g.tickDir;
    const pos: number[] = [g.from[0], g.from[1], g.from[2], g.to[0], g.to[1], g.to[2]];
    const grid: number[] = [];
    g.ticks.forEach((t, i) => {
      const x = g.from[0] + (g.to[0] - g.from[0]) * t;
      const y = g.from[1] + (g.to[1] - g.from[1]) * t;
      const z = g.from[2] + (g.to[2] - g.from[2]) * t;
      pos.push(x, y, z, x + d[0] * tickLen, y + d[1] * tickLen, z + d[2] * tickLen);
      if (g.gridLen > 0) {
        grid.push(x, y, z, x + g.gridDir[0] * g.gridLen, y + g.gridDir[1] * g.gridLen, z + g.gridDir[2] * g.gridLen);
      }
      const l = this.tickLabels[i];
      if (l) l.obj.position.set(x + d[0] * tickLen * 1.6, y + d[1] * tickLen * 1.6, z + d[2] * tickLen * 1.6);
    });
    this.axisGeo.dispose();
    this.axisGeo = new LineSegmentsGeometry();
    this.axisGeo.setPositions(pos);
    this.axisLine.geometry = this.axisGeo;
    if (grid.length) {
      this.gridGeo.dispose();
      this.gridGeo = new LineSegmentsGeometry();
      this.gridGeo.setPositions(grid);
      this.gridLine.geometry = this.gridGeo;
    }
    if (this.title) {
      const anchor = anchorForDir(d);
      if (anchor === 'left' || anchor === 'right') {
        // oś pionowa: tytuł nad jej końcem, żeby nie wchodził na podpisy kresek o różnej szerokości
        const dir = normalize3([g.to[0] - g.from[0], g.to[1] - g.from[1], g.to[2] - g.from[2]]);
        const off = this.viewSize * 0.03;
        this.title.obj.position.set(g.to[0] + dir[0] * off, g.to[1] + dir[1] * off, g.to[2] + dir[2] * off);
        setAnchor(this.title, dir[1] >= 0 ? 'bottom' : 'top');
      } else {
        const off = this.viewSize * 0.07;
        this.title.obj.position.set(
          (g.from[0] + g.to[0]) / 2 + d[0] * off,
          (g.from[1] + g.to[1]) / 2 + d[1] * off,
          (g.from[2] + g.to[2]) / 2 + d[2] * off,
        );
        setAnchor(this.title, anchor);
      }
    }
  }

  setHighlight(): void {
    // osie są tłem odniesienia: nie przygasają
  }

  dispose(): void {
    for (const l of this.tickLabels) this.object.remove(l.obj);
    if (this.title) this.object.remove(this.title.obj);
    this.tickLabels = [];
    this.title = null;
    this.axisGeo.dispose();
    this.gridGeo.dispose();
    this.axisMat.dispose();
    this.gridMat.dispose();
  }
}

// ───────────────────────────── płaszczyzna ─────────────────────────────

const planeGeometry = new THREE.PlaneGeometry(1, 1);
/** Obrys kwadratu jednostkowego w płaszczyźnie XY (cztery odcinki). */
const OUTLINE = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, -0.5, -0.5, 0];

interface PlaneState {
  center: Vec3;
  size: [number, number];
  color: Rgb;
  opacity: number;
}

export class PlaneView implements ActorView {
  readonly kind = 'plane' as const;
  readonly object = new THREE.Group();
  private readonly material = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  private readonly mesh: THREE.Mesh;
  private readonly outlineGeo = new LineSegmentsGeometry();
  private readonly outlineMat = new LineMaterial({ color: 0xffffff, linewidth: 1.6, transparent: true });
  private readonly outline: LineSegments2;
  private from: PlaneState | null = null;
  private to: PlaneState | null = null;
  private cur: PlaneState | null = null;
  private duration = 0;
  private removed = false;
  private tags?: string[];
  private dim = false;
  private highlight: ReadonlySet<string> | null = null;
  private hasOutline = false;

  constructor(spec: PlaneSpec) {
    this.object.name = `plane:${spec.id}`;
    this.mesh = new THREE.Mesh(planeGeometry, this.material);
    this.outlineGeo.setPositions(OUTLINE);
    this.outline = new LineSegments2(this.outlineGeo, this.outlineMat);
    this.outline.frustumCulled = false;
    this.object.add(this.mesh, this.outline);
    this.object.visible = false;
  }

  accepts(spec: ActorSpec): boolean {
    return spec.kind === 'plane';
  }

  get gone(): boolean {
    return this.removed && (!this.cur || this.cur.opacity <= 0.001);
  }

  setTarget(spec: ActorSpec | null, timing: Timing, ctx: ViewContext): number {
    const animate = timing.duration > 0;
    this.duration = timing.duration;
    if (!spec || spec.kind !== 'plane') {
      this.removed = true;
      this.from = this.cur;
      this.to = this.cur ? { ...this.cur, opacity: 0 } : null;
      return timing.duration;
    }
    this.removed = false;
    const target: PlaneState = {
      center: spec.center,
      size: spec.size,
      color: ctx.palette.rgb(spec.color),
      opacity: spec.opacity ?? 1,
    };
    this.from = animate ? (this.cur ?? { ...target, opacity: 0 }) : target;
    this.to = target;
    this.tags = spec.tags;
    this.hasOutline = !!spec.outline;
    // Płaszczyzna bez etykiet to tło (np. podłoga) — nie przygasa.
    this.dim = !!this.tags && !isLit(this.tags, this.highlight);
    // ustawienie w przestrzeni: prostokąt leży prostopadle do osi `normal`
    this.object.rotation.set(0, 0, 0);
    if (spec.normal === 'y') this.object.rotation.x = -Math.PI / 2;
    else if (spec.normal === 'x') this.object.rotation.y = Math.PI / 2;
    return timing.duration;
  }

  update(elapsed: number): void {
    const { from, to } = this;
    if (!from || !to) return;
    const p = this.duration <= 0 ? 1 : easeInOutCubic(clamp01(elapsed / this.duration));
    const cur: PlaneState =
      p >= 1
        ? to
        : {
            center: lerp3(from.center, to.center, p),
            size: [from.size[0] + (to.size[0] - from.size[0]) * p, from.size[1] + (to.size[1] - from.size[1]) * p],
            color: lerp3(from.color, to.color, p),
            opacity: from.opacity + (to.opacity - from.opacity) * p,
          };
    this.cur = cur;
    this.apply();
  }

  private apply(): void {
    const cur = this.cur;
    if (!cur) return;
    this.object.position.set(cur.center[0], cur.center[1], cur.center[2]);
    this.object.scale.set(Math.max(cur.size[0], 1e-6), Math.max(cur.size[1], 1e-6), 1);
    this.material.color.setRGB(cur.color[0], cur.color[1], cur.color[2]);
    this.outlineMat.color.copy(this.material.color);
    const k = this.dim ? DIM_PLANE : 1;
    this.material.opacity = cur.opacity * k;
    // obrys jest wyraźniejszy od wypełnienia
    this.outlineMat.opacity = Math.min(1, cur.opacity * 2.5 + 0.2) * k * (cur.opacity > 0.004 ? 1 : 0);
    this.outline.visible = this.hasOutline;
    this.object.visible = cur.opacity > 0.004;
  }

  setHighlight(tags: ReadonlySet<string> | null): void {
    this.highlight = tags;
    this.dim = !!this.tags && !isLit(this.tags, tags);
    this.apply();
  }

  dispose(): void {
    this.material.dispose();
    this.outlineGeo.dispose();
    this.outlineMat.dispose();
  }
}

// ───────────────────────────── fabryka ─────────────────────────────

export function createActorView(spec: ActorSpec): ActorView {
  switch (spec.kind) {
    case 'blocks':
      return new BlocksView(spec);
    case 'lines':
      return new LinesView(spec);
    case 'axis':
      return new AxisView(spec);
    case 'labels':
      return new LabelsView(spec);
    case 'plane':
      return new PlaneView(spec);
  }
}
