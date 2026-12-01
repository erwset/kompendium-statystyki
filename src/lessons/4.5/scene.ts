/**
 * Lekcja 4.5 — budowa scen: sześcian-klatka, chmura sond (kule), płaszczyzny jako obwody przekrojów,
 * cienie sond na ścianach, kamery (persp z ukosa albo ortho z suwaków azymutu i elewacji).
 * Sześcian ma środek `c`; liczby 0–1 (pierwsza, druga, trzecia) → (x, z, y) sceny.
 */
import { fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { EDGE, HALF, SPHERE_C, TEST_R, planePolygon, planeValues, viewDir } from './model';

export const ORIGIN: Vec3 = [0, 0, 0];
/** Średnica kuli-sondy w metrach. */
const DOT = 0.09;

/** Punkt 0–1 (pierwsza, druga, trzecia) → punkt sceny w sześcianie o środku c. */
export const toScene = (t: readonly number[], c: Vec3 = ORIGIN): Vec3 => [c[0] + (t[0] - 0.5) * EDGE, c[1] + (t[2] - 0.5) * EDGE, c[2] + (t[1] - 0.5) * EDGE];

/** Wektor „w prawo na ekranie” dla azymutu (kamera z pionem w górę). */
export const screenRight = (az: number): Vec3 => {
  const a = (az * Math.PI) / 180;
  return [Math.cos(a), 0, -Math.sin(a)];
};
export const shifted = (c: Vec3, dir: Vec3, k: number): Vec3 => [c[0] + dir[0] * k, c[1] + dir[1] * k, c[2] + dir[2] * k];

// ───────────────────────────── kamery ─────────────────────────────

/** Kamera z ukosa w perspektywie (krok 3: obracana myszą). */
export function perspCam(az: number, el: number, orbit: boolean, target: Vec3 = ORIGIN, width = 13): CameraSpec {
  const d = viewDir(az, el);
  return { mode: 'persp', position: shifted(target, d, 21), target, fov: 40, viewWidth: width, orbit };
}

/** Kamera ortograficzna z suwaków: patrzy wzdłuż kierunku (azymut, elewacja). */
export function orthoCam(az: number, el: number, target: Vec3 = ORIGIN, width = 13, height = 12.5): CameraSpec {
  const d = viewDir(az, el);
  return { mode: 'ortho', position: shifted(target, d, 40), target, viewHeight: height, viewWidth: width, orbit: false };
}

// ───────────────────────────── klatka ─────────────────────────────

const CORNERS: Vec3[] = [];
for (let i = 0; i < 8; i++) CORNERS.push([i & 1, (i >> 1) & 1, (i >> 2) & 1]);
const EDGES: Array<[number, number]> = [];
for (let i = 0; i < 8; i++) for (let bit = 0; bit < 3; bit++) if (!((i >> bit) & 1)) EDGES.push([i, i | (1 << bit)]);

/** Krawędzie sześcianu (`ink`) i podłoga (`floor`). */
export function cubeActors(prefix: string, c: Vec3 = ORIGIN): ActorSpec[] {
  return [
    { kind: 'plane', id: `${prefix}-podloga`, center: [c[0], c[1] - HALF, c[2]], size: [EDGE, EDGE], normal: 'y', color: 'floor', opacity: 0.35 },
    { kind: 'lines', id: `${prefix}-klatka`, series: EDGES.map(([i, j], k) => ({ key: k, points: [toScene(CORNERS[i], c), toScene(CORNERS[j], c)], color: 'ink' as Color, width: 1.5, opacity: 0.8 })) },
  ];
}

/**
 * Podpisy osi przy końcach krawędzi wychodzących z narożnika (0, 0, 0). Podpisy dwóch osi poziomych stoją
 * pod końcami krawędzi; gdy na ekranie wypadają blisko siebie, rozchodzą się na boki.
 */
export function axisTitles(prefix: string, az: number, el: number, c: Vec3 = ORIGIN, opacity = 1): ActorSpec {
  const r = screenRight(az);
  const d = viewDir(az, el);
  const up: Vec3 = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]]; // d × r (jak w rzucie silnika)
  const scr = (p: Vec3): [number, number] => {
    const q = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
    return [q[0] * r[0] + q[2] * r[2], q[0] * up[0] + q[1] * up[1] + q[2] * up[2]];
  };
  const m = `0–${fmtInt(EDGE)} m`;
  const tx = `pierwsza liczba (${m})`;
  const tz = `druga liczba (${m})`;
  const px = toScene([1.06, 0, 0], c);
  const pz = toScene([0, 1.06, 0], c);
  const [sx, ux] = scr(px);
  const [sz, uz] = scr(pz);
  // ok. 48 px na jednostkę, znak ok. 6,6 px: czy wyśrodkowane podpisy by na siebie weszły
  const close = Math.abs(sx - sz) * 48 < ((tx.length + tz.length) * 6.6) / 2 + 20 && Math.abs(ux - uz) * 48 < 24;
  const ax: LabelItem['anchor'] = close ? (sx >= sz ? 'left' : 'right') : 'top';
  const azA: LabelItem['anchor'] = close ? (sx >= sz ? 'right' : 'left') : 'top';
  const items: LabelItem[] = [
    { key: 'x', pos: px, text: tx, style: 'muted', anchor: ax, opacity },
    { key: 'z', pos: pz, text: tz, style: 'muted', anchor: azA, opacity },
    { key: 'y', pos: toScene([0, 0, 1.04], c), text: `trzecia liczba (${m})`, style: 'muted', anchor: 'bottom', opacity },
  ];
  return { kind: 'labels', id: `${prefix}-osie`, items };
}

// ───────────────────────────── sondy ─────────────────────────────

const itemCache = new WeakMap<readonly Vec3[], Map<string, BlockItem[]>>();

/** Sondy jako kule (jeden aktor). Wynik zapamiętany dla tej samej tablicy trójek. */
export function dotItems(ts: readonly Vec3[], c: Vec3 = ORIGIN, color: Color = 'blue', size = DOT): BlockItem[] {
  const key = `${c.join(',')}|${color}|${size}`;
  let m = itemCache.get(ts);
  if (!m) {
    m = new Map();
    itemCache.set(ts, m);
  }
  const hit = m.get(key);
  if (hit) return hit;
  const out = ts.map((t, i) => ({ key: i, pos: toScene(t, c), size, color, tags: ['sonda'] }));
  m.set(key, out);
  return out;
}

export const dotsActor = (id: string, ts: readonly Vec3[], c: Vec3 = ORIGIN, color: Color = 'blue', size = DOT): ActorSpec => ({
  kind: 'blocks',
  id,
  shape: 'sphere',
  items: dotItems(ts, c, color, size),
});

/** Cienie sond na podłodze i dwóch ścianach dalekich od kamery z ukosa (azymut 120°). */
export function shadowActors(ts: readonly Vec3[], c: Vec3 = ORIGIN, opacity = 1): ActorSpec[] {
  const lift = 0.02;
  const mk = (id: string, f: (t: Vec3) => Vec3): ActorSpec => ({
    kind: 'blocks',
    id,
    shape: 'box',
    items: ts.map((t, i) => ({ key: i, pos: f(t), size: [0.05, 0.05, 0.05] as Vec3, color: 'neutral' as Color, opacity, tags: ['rzut'] })),
  });
  return [
    mk('rzut-gora', (t) => { const p = toScene(t, c); return [p[0], c[1] - HALF + lift, p[2]]; }),
    mk('rzut-bok', (t) => { const p = toScene(t, c); return [c[0] - HALF + lift, p[1], p[2]]; }),
    mk('rzut-przod', (t) => { const p = toScene(t, c); return [p[0], p[1], c[2] + HALF - lift]; }),
  ];
}

// ───────────────────────────── płaszczyzny i kula ─────────────────────────────

/** Obwody przekrojów płaszczyzn h · (u, v, w) = k z sześcianem: tyle linii, ile płaszczyzn. */
export function planeSeries(h: readonly number[], c: Vec3 = ORIGIN, opacity = 0.75): LineSeries[] {
  return planeValues(h).map((k) => {
    const poly = planePolygon(h, k).map((p) => toScene(p, c));
    return { key: `p${k}`, points: [...poly, poly[0]], color: 'orange' as Color, width: 1.5, opacity, tags: ['plaszczyzny'] };
  });
}
export const planesActor = (id: string, h: readonly number[], c: Vec3 = ORIGIN, opacity = 0.75): ActorSpec => ({ kind: 'lines', id, series: planeSeries(h, c, opacity) });

/** Kula testowa (pomarańczowa, półprzezroczysta) w pół drogi między dwiema płaszczyznami. */
export const sphereActor = (c: Vec3 = ORIGIN, grow = 1): ActorSpec => ({
  kind: 'blocks',
  id: 'kula',
  shape: 'sphere',
  items: [{ key: 'kula', pos: toScene(SPHERE_C, c), size: Math.max(0.001, 2 * TEST_R * grow), color: 'orange', opacity: 0.55, tags: ['kula'], info: `kula testowa: promień ${fmtNum(TEST_R)} m` }],
});
