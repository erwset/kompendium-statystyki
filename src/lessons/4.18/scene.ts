/**
 * Lekcja 4.18 — budowa scen. Hala (bryła Areny) z sondami, dziurą i najbliższą parą; wykres zbiegania (płaski);
 * pomocniki do scen pułapek i zadań. Układ sceny: środek hali nad punktem (0, 0, 0), podłoga na y = 0, y w górę.
 * Hala ma zawsze te same aktorzy (te same id), żeby animacje i przejścia między krokami były płynne.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import type { Coverage, Conv } from './model';
import { CONV_N, METHOD_NAME, SEGMENT_POINTS, randomError } from './model';

export const AZ = 35;
export const EL = 30;

/** Kierunek od celu do kamery dla azymutu i elewacji (stopnie). */
export function viewDir(az: number, el: number): Vec3 {
  const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
}
/** Punkt hali (metry od rogu) → punkt sceny (środek hali nad zerem, podłoga na y = 0). */
export const toScene = (p: readonly number[], size: readonly number[]): Vec3 => [p[0] - size[0] / 2, p[1], p[2] - size[2] / 2];

/** Kamera: perspektywa z ukosa (można obracać) albo rzut z góry (ortho). */
export function hallCamera(size: readonly number[], az: number = AZ, el: number = EL, top = false): CameraSpec {
  const target: Vec3 = [0, size[1] / 2, 0];
  if (top) return { mode: 'ortho', position: [0, size[1] / 2 + 40, 0], target, viewHeight: size[2] + 6, viewWidth: size[0] + 9, orbit: false };
  const diag = Math.hypot(size[0], size[1], size[2]);
  const d = viewDir(az, el), dist = Math.max(26, diag * 1.9);
  return { mode: 'persp', position: [target[0] + d[0] * dist, target[1] + d[1] * dist, target[2] + d[2] * dist], target, fov: 40, viewWidth: diag * 1.1, orbit: true };
}

/** Średnica kuli-sondy (m): mniejsza przy tysiącach punktów. */
export const probeSize = (n: number): number => (n <= 128 ? 0.34 : n <= 600 ? 0.2 : 0.12);

export interface HallView {
  size: Vec3;
  pts: readonly Vec3[];
  /** Ile pierwszych sond pokazać (domyślnie wszystkie). */
  shown?: number;
  /** 0…1: skala rozmiaru sond (pojawianie się). */
  grow?: number;
  /** 0…1: przezroczystość sond. */
  opacity?: number;
  color?: Color;
  /** Kratki k × k × k na trzech ścianach (podłoga i dwie dalekie ściany). */
  cells?: number | null;
  cellsOpacity?: number;
  /** Średnica przezroczystych kul wokół sond (dla dysku Poissona = promień). */
  disk?: number | null;
  /** Dziura i najbliższa para z `cov`; 0…1 = jak mocno widoczne. */
  cov?: Coverage | null;
  holeOpacity?: number;
  pairOpacity?: number;
  /** Ile punktów odcinka (0…8) pokazać wzdłuż przedniej krawędzi podłogi i z jaką przezroczystością. */
  segment?: number;
  segmentOpacity?: number;
  az?: number;
  el?: number;
  top?: boolean;
  caption?: string;
  emphasize?: string[];
}

const EDGE_PAIRS: Array<[number, number]> = [];
for (let i = 0; i < 8; i++) for (let b = 0; b < 3; b++) if (!((i >> b) & 1)) EDGE_PAIRS.push([i, i | (1 << b)]);

const meters = (v: number): string => `${fmtFixed(v, 2)} m`;

// ───────────────────────────── rozstawianie podpisów ─────────────────────────────

interface PxBox { x0: number; y0: number; x1: number; y1: number }
const NOMINAL = { W: 684, H: 631 };   // obszar sceny kroków i piaskownicy (src/engine/pixels.ts)

/** Przybliżony rzut punktu sceny na piksele obszaru NOMINAL (ta sama geometria co w silniku: dopasowanie viewWidth, kamera patrząca z góry). */
function pixelOf(cam: CameraSpec, p: Vec3): [number, number] {
  const { W, H } = NOMINAL, aspect = W / H;
  let pos: Vec3 = [...cam.position];
  const t = cam.target, fov = ((cam.fov ?? 40) * Math.PI) / 180;
  if (cam.mode === 'persp' && cam.viewWidth) {
    const dist = Math.hypot(pos[0] - t[0], pos[1] - t[1], pos[2] - t[2]);
    const visible = 2 * dist * Math.tan(fov / 2) * aspect;
    if (visible < cam.viewWidth) { const k = cam.viewWidth / visible; pos = [t[0] + (pos[0] - t[0]) * k, t[1] + (pos[1] - t[1]) * k, t[2] + (pos[2] - t[2]) * k]; }
  }
  if (Math.hypot(pos[0] - t[0], pos[2] - t[2]) < Math.abs(pos[1] - t[1]) * 1e-4) pos[2] += Math.max(Math.abs(pos[1] - t[1]), 1) * 2e-4;
  const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
  const f = unit(sub(t, pos)), r = unit(cross(f, [0, 1, 0])), u = cross(r, f), d = sub(p, pos);
  if (cam.mode === 'ortho') {
    const vh = Math.max(cam.viewHeight ?? 12, cam.viewWidth ? cam.viewWidth / aspect : 0), ppu = H / vh;
    return [W / 2 + dot(d, r) * ppu, H / 2 - dot(d, u) * ppu];
  }
  const z = dot(d, f), tn = Math.tan(fov / 2);
  return [W / 2 + (dot(d, r) / (z * tn * aspect)) * (W / 2), H / 2 - (dot(d, u) / (z * tn)) * (H / 2)];
}
/** Prostokąt podpisu (szerokość z liczby znaków jak w teście sceny: styl „value” 8,8 px na znak, „muted” 6,6). */
function pxBox(cam: CameraSpec, p: Vec3, text: string, style: 'value' | 'muted', anchor: 'top' | 'bottom' | 'left'): PxBox {
  const [px, py] = pixelOf(cam, p);
  const w = text.length * (style === 'value' ? 8.8 : 6.6) + 10, h = (style === 'value' ? 15 : 12) * 1.25 + 2;
  if (anchor === 'left') return { x0: px + 2, y0: py - h / 2 - 2, x1: px + 4 + w + 2, y1: py + h / 2 + 2 };
  const y0 = anchor === 'top' ? py + 3 : py - 3 - h;
  return { x0: px - w / 2 - 2, y0: y0 - 2, x1: px + w / 2 + 2, y1: y0 + h + 2 };
}
/** Kolejne próby przesunięcia podpisu (m): w górę, w dół i na boki (rzut z góry nie widzi przesunięć w pionie). */
const PLACEMENT_SHIFTS: Array<[number, number, number]> = [[0, 0, 0], [0, 1.4, 0], [0, 2.8, 0], [0, 4.2, 0], [0, -1.4, 0], [0, 0, 1.8], [0, 0, -1.8], [0, 0, 3.6], [0, 0, -3.6], [-3, 0, 0], [3, 0, 0]];
const overlaps = (a: PxBox, b: PxBox): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

export function hallScene(v: HallView): SceneSpec {
  const { size, pts } = v;
  const [W, H, D] = size;
  const n = pts.length;
  const shown = Math.min(n, v.shown ?? n);
  const grow = v.grow ?? 1;
  const corners: Vec3[] = Array.from({ length: 8 }, (_, i) => [(i & 1 ? W : 0) - W / 2, i & 2 ? H : 0, (i & 4 ? D : 0) - D / 2]);
  const d = probeSize(n);
  const detail = n <= 256;
  const sondy: BlockItem[] = [];
  for (let i = 0; i < shown; i++) {
    const p = pts[i];
    sondy.push({
      key: i, pos: toScene(p, size), size: Math.max(0.001, d * grow), color: v.color ?? 'blue', opacity: v.opacity ?? 1, tags: ['sonda'],
      ...(detail ? { info: `sonda ${fmtInt(i + 1)}: ${fmtNum(p[0], 1)} m wzdłuż, ${fmtNum(p[1], 1)} m wysoko, ${fmtNum(p[2], 1)} m w głąb` } : {}),
    });
  }
  const dyski: BlockItem[] = v.disk ? pts.slice(0, shown).map((p, i) => ({ key: i, pos: toScene(p, size), size: Math.max(0.001, v.disk! * grow), color: 'blueSoft' as Color, opacity: 0.16, tags: ['sonda'] })) : [];
  const cov = v.cov ?? null;
  const dziura: BlockItem[] = cov ? [{ key: 'dziura', pos: toScene(cov.holeAt, size), size: Math.max(0.001, 2 * cov.hole), color: 'orange', opacity: 0.3 * (v.holeOpacity ?? 1), tags: ['dziura'], info: `największa dziura: ${meters(cov.hole)} od najbliższej sondy` }] : [];
  const pair = cov?.pair ? [toScene(pts[cov.pair[0]], size), toScene(pts[cov.pair[1]], size)] : null;
  const po = v.pairOpacity ?? 1, ho = v.holeOpacity ?? 1;

  // siatka kratek na podłodze i dwóch dalekich ścianach
  const gridLines: LineSeries[] = [];
  if (v.cells && v.cells > 1) {
    const k = v.cells;
    for (let i = 1; i < k; i++) {
      const x = -W / 2 + (W * i) / k, y = (H * i) / k, z = -D / 2 + (D * i) / k;
      const g = { color: 'grid' as Color, width: 1, opacity: v.cellsOpacity ?? 1, tags: ['kratki'] };
      gridLines.push(
        { key: `px${i}`, points: [[x, 0, -D / 2], [x, 0, D / 2]], ...g }, { key: `pz${i}`, points: [[-W / 2, 0, z], [W / 2, 0, z]], ...g },
        { key: `bx${i}`, points: [[x, 0, -D / 2], [x, H, -D / 2]], ...g }, { key: `by${i}`, points: [[-W / 2, y, -D / 2], [W / 2, y, -D / 2]], ...g },
        { key: `lz${i}`, points: [[-W / 2, 0, z], [-W / 2, H, z]], ...g }, { key: `ly${i}`, points: [[-W / 2, y, -D / 2], [-W / 2, y, D / 2]], ...g },
      );
    }
  }
  // odcinek 0–1 wzdłuż przedniej krawędzi podłogi (animacja ciągu Haltona)
  const so = v.segmentOpacity ?? 1, segN = Math.min(SEGMENT_POINTS.length, v.segment ?? 0);
  const odcinek: BlockItem[] = SEGMENT_POINTS.slice(0, segN).map((x, i) => ({ key: i, pos: [-W / 2 + x * W, 0.05, D / 2], size: 0.4, color: 'accent', opacity: so, tags: ['odcinek'] }));
  const numery: LabelItem[] = SEGMENT_POINTS.slice(0, segN).map((x, i) => ({ key: i, pos: [-W / 2 + x * W, 0, D / 2], text: fmtInt(i + 1), style: 'muted', anchor: 'top', opacity: so }));

  const labels: LabelItem[] = [{ key: 'wymiary', pos: [W / 2 + 0.3, 0, D / 2], text: `${fmtNum(W)} × ${fmtNum(H)} × ${fmtNum(D)} m`, style: 'muted', anchor: 'left' }];
  const camera = hallCamera(size, v.az, v.el, v.top);
  const podpisy: LabelItem[] = [];
  // podpisy dziury i pary stawiamy tak, żeby (na obrazie z domyślnej kamery) nie zachodziły na siebie ani na podpis wymiarów
  const placed: PxBox[] = [pxBox(camera, labels[0].pos, labels[0].text, 'muted', 'left')];
  const put = (key: string, base: Vec3, text: string, opacity: number, tag: string): void => {
    let pos = base;
    for (const [dx, dy, dz] of PLACEMENT_SHIFTS) {
      pos = [base[0] + dx, base[1] + dy, base[2] + dz];
      const box = pxBox(camera, pos, text, 'value', 'bottom');
      if (box.x0 >= 0 && box.x1 <= NOMINAL.W && box.y0 >= 0 && box.y1 <= NOMINAL.H && !placed.some((o) => overlaps(o, box))) { placed.push(box); break; }
    }
    podpisy.push({ key, pos, text, style: 'value', color: 'orange', anchor: 'bottom', tags: [tag], opacity });
  };
  if (cov?.pair && cov.minGap !== null && po > 0.05) {
    const [a, b] = pair!;
    put('para', [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.7, (a[2] + b[2]) / 2], `odstęp ${meters(cov.minGap)}`, po, 'para');
  }
  if (cov && ho > 0.05) put('dziura', toScene(cov.holeAt, size), `dziura ${meters(cov.hole)}`, ho, 'dziura');
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'podloga', center: [0, 0, 0], size: [W, D], normal: 'y', color: 'floor', opacity: 0.35 },
    { kind: 'lines', id: 'hala', series: EDGE_PAIRS.map(([i, j], k) => ({ key: k, points: [corners[i], corners[j]], color: 'ink' as Color, width: 1.5, opacity: 0.8 })) },
    { kind: 'lines', id: 'kratki', series: gridLines },
    { kind: 'blocks', id: 'dyski', shape: 'sphere', items: dyski },
    { kind: 'blocks', id: 'sondy', shape: 'sphere', items: sondy },
    { kind: 'blocks', id: 'dziura', shape: 'sphere', items: dziura },
    { kind: 'lines', id: 'para', series: pair ? [{ key: 'para', points: pair, color: 'orange', width: 4, opacity: po, tags: ['para'] }] : [] },
    { kind: 'blocks', id: 'odcinek', shape: 'sphere', items: odcinek },
    { kind: 'labels', id: 'numery', items: numery },
    { kind: 'labels', id: 'wymiary', items: labels },
    { kind: 'labels', id: 'podpisy', items: podpisy },
  ];
  return { camera, actors, caption: v.caption, ...(v.emphasize ? { emphasize: v.emphasize } : {}) };
}

// ───────────────────────────── wykres zbiegania ─────────────────────────────

const CH = { x0: -6, x1: 6, y0: -5.8, y1: 5.8, eMin: 0.001, eMax: 0.1 };
const xOfN = (n: number): number => CH.x0 + ((CH.x1 - CH.x0) * Math.log(n / CONV_N[0])) / Math.log(CONV_N[CONV_N.length - 1] / CONV_N[0]);
const yOfE = (e: number): number => CH.y0 + ((CH.y1 - CH.y0) * Math.log(e / CH.eMin)) / Math.log(CH.eMax / CH.eMin);
const E_TICKS = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1];

/** Rozsuwa podpisy w pionie tak, żeby nie nachodziły (kolejność od góry do dołu). */
function spread(ys: number[], gap: number): number[] {
  const order = ys.map((y, i) => [y, i] as const).sort((a, b) => b[0] - a[0]);
  const out = [...ys];
  for (let k = 1; k < order.length; k++) {
    const prev = out[order[k - 1][1]], cur = order[k][1];
    if (prev - out[cur] < gap) out[cur] = prev - gap;
  }
  return out;
}

export function chartScene(conv: Conv, grow = 1): SceneSpec {
  const cam: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 18 };
  const ref: LineSeries = {
    key: 'ref', color: 'ink', width: 2, dashed: true, opacity: 0.7, tags: ['wzor'],
    points: CONV_N.map((n) => [xOfN(n), yOfE(randomError(conv.truth, n)), 0] as Vec3),
  };
  const cut = (pts: Vec3[]): Vec3[] => pts.slice(0, Math.max(2, Math.ceil(pts.length * grow)));
  const mk = (key: string, color: Color, width: number, xs: number[], es: number[], tag: string): LineSeries => ({ key, color, width, tags: [tag], points: cut(xs.map((x, i) => [xOfN(x), yOfE(es[i]), 0] as Vec3)) });
  const rows = conv.rows;
  const series: LineSeries[] = [
    ref,
    mk('drganie', 'neutral', 2.5, rows.map((r) => r.nJitter), rows.map((r) => r.drganie), 'drganie'),
    mk('halton', 'neutral', 2.5, rows.map((r) => r.n), rows.map((r) => r.halton), 'halton'),
    mk('losowe', 'blue', 4, rows.map((r) => r.n), rows.map((r) => r.losowe), 'losowe'),
    mk('sobol', 'accent', 4, rows.map((r) => r.n), rows.map((r) => r.sobol), 'sobol'),
  ];
  const dots: BlockItem[] = [];
  for (const [m, color, key] of [['losowe', 'blue', 'losowe'], ['sobol', 'accent', 'sobol']] as const) {
    rows.forEach((r, i) => dots.push({ key: `${key}${i}`, pos: [xOfN(r.n), yOfE(r[m]), 0.1], size: 0.2 * grow, color, tags: [key], info: `${METHOD_NAME[m]}, ${fmtInt(r.n)} punktów: typowy błąd ${fmtFixed(r[m], 4)}` }));
  }
  const last = rows[rows.length - 1];
  const ends = [
    { key: 'losowe', text: 'losowe', color: 'blue' as Color, y: yOfE(last.losowe) },
    { key: 'drganie', text: 'z drganiem', color: 'muted' as Color, y: yOfE(last.drganie) },
    { key: 'halton', text: 'Halton', color: 'muted' as Color, y: yOfE(last.halton) },
    { key: 'sobol', text: 'Sobol', color: 'accent' as Color, y: yOfE(last.sobol) },
  ];
  const ys = spread(ends.map((e) => e.y), 0.55);
  const labels: LabelItem[] = ends.map((e, i) => ({ key: e.key, pos: [CH.x1 + 0.25, ys[i], 0], text: e.text, style: 'normal', color: e.color, anchor: 'left', tags: [e.key], opacity: grow }));
  const nRef = Math.sqrt(CONV_N[1] * CONV_N[2]);
  labels.push({ key: 'ref', pos: [xOfN(nRef), yOfE(randomError(conv.truth, nRef)) + 0.8, 0], text: 'błąd maleje jak 1 / √(liczba punktów)', style: 'muted', anchor: 'left', tags: ['wzor'] });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [CH.x0, CH.y0 - 0.2, 0], to: [CH.x1, CH.y0 - 0.2, 0], ticks: CONV_N.map((n) => ({ t: (xOfN(n) - CH.x0) / (CH.x1 - CH.x0), label: fmtInt(n) })), tickDir: [0, -1, 0], title: 'liczba punktów (skala logarytmiczna)' },
    { kind: 'axis', id: 'os-y', from: [CH.x0 - 0.3, CH.y0, 0], to: [CH.x0 - 0.3, CH.y1, 0], ticks: E_TICKS.map((e) => ({ t: (yOfE(e) - CH.y0) / (CH.y1 - CH.y0), label: fmtNum(e, 3) })), tickDir: [-1, 0, 0], title: 'typowy błąd oszacowania' },
    { kind: 'lines', id: 'linie', series },
    { kind: 'blocks', id: 'punkty', shape: 'sphere', items: dots },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: cam, actors, caption: 'Obie osie mają skalę logarytmiczną. Niebieska linia to losowe punkty, linia akcentu to Sobol; kreskowana pokazuje wzór dla losowych.' };
}

/** Odsetek zapisany do dwóch miejsc („22,44%”). */
export const pct2 = (x: number): string => fmtPct(x, 2);
