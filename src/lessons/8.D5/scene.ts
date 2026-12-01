/**
 * Lekcja 8.D5 — kluczowy obraz: powierzchnia średnich build × sprzęt w 3D.
 * Podłoga to siatka 2 × 3 komórek: oś x = klasa sprzętu (słaby, średni, mocny), głębia = build (1.4 z przodu, 1.5 z tyłu),
 * oś pionowa = czas klatki. W komórce słupek do wysokości średniej i klocki-sesje; przez wierzchołki słupków biegną profile
 * buildów, „schodki” (efekt buildu w klasie), a między profilami siatka linii udająca powierzchnię (silnik nie ma dowolnych
 * trójkątów). Obrót kamery robimy obrotem geometrii przy stałej kamerze ortograficznej szablonu karty (rzut ortograficzny
 * daje ten sam obraz): `yaw` — obrót wokół osi pionowej, `pitch` — nachylenie (0 = widok poziomy).
 */
import { fmtFixed, fmtP, fmtPct } from '../../engine/format';
import { frameBounds, unitsPerPixel, type PixelArea } from '../../engine/pixels';
import { niceTicks } from '../../engine/scales';
import { BANDS, CARD_AREA, CARD_CAMERA, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { BUILDS, HW_NAMES, SHOWN, type Analysis, type Cells } from './model';

/** Lewa kolumna kadru kroków (pasy TOP i MIDDLE razem). */
export const CARD_REGION: Band = { x0: BANDS.top.x0, x1: BANDS.top.x1, y0: BANDS.middle.y0, y1: BANDS.top.y1 };
export const CARD_UPP = unitsPerPixel(CARD_CAMERA, CARD_AREA);

const rad = (deg: number): number => (deg * Math.PI) / 180;
export const VIEWS = {
  skos: { yaw: rad(35), pitch: rad(22) },
  bok: { yaw: 0, pitch: 0 },
  przod: { yaw: rad(90), pitch: 0 },
} as const;
export type ViewName = keyof typeof VIEWS;

/** Co i jak mocno widać (0…1) oraz kąt widoku; interpolowane w animacjach. */
export interface Pose {
  yaw: number;
  pitch: number;
  bars: number;
  sessions: number;
  profiles: number;
  steps: number;
  surface: number;
  /** 0 = profile przez średnie z danych, 1 = profile modelu bez interakcji. */
  model: number;
  resid: number;
  range: number;
  summary: string;
}

export const POSE_FULL: Omit<Pose, 'yaw' | 'pitch' | 'summary'> = { bars: 1, sessions: 1, profiles: 1, steps: 1, surface: 1, model: 0, resid: 0, range: 0 };

const lerpN = (a: number, b: number, t: number): number => a + (b - a) * t;
export function mixPose(a: Pose, b: Pose, t: number): Pose {
  const m = (k: Exclude<keyof Pose, 'summary'>): number => lerpN(a[k], b[k], t);
  return { yaw: m('yaw'), pitch: m('pitch'), bars: m('bars'), sessions: m('sessions'), profiles: m('profiles'), steps: m('steps'), surface: m('surface'), model: m('model'), resid: m('resid'), range: m('range'), summary: t < 0.5 ? a.summary : b.summary };
}

export interface SurfaceInput {
  cells: Cells;
  an: Analysis;
  pose: Pose;
  region: Band;
  upp: number;
  domain: [number, number];
  scale?: 'linear' | 'log';
  /** Podpis pod osią czasu, np. „oś od 12 ms”. */
  axisNote?: string;
  /** Efekty w klasach do podpisów przy przedziałach (tekst, np. „−3,0”). */
  effectTexts?: string[];
}

const KX = 62;
const KZ = 84;
const HY_MAX = 150;
const BOTTOM = 48;
const LEGEND = 28;
const AXIS_W = 62;
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** „p = 0,023” albo „p < 0,001” (bez „= <”). */
export const pEq = (p: number): string => (p < 0.001 ? 'p < 0,001' : `p = ${fmtP(p)}`);
/** Udział klasy: całkowite procenty, a dla jednej trzeciej jedno miejsce („33,3%”). */
export const shareText = (v: number): string => (Math.abs(v * 100 - Math.round(v * 100)) < 1e-9 ? fmtPct(v) : fmtPct(v, 1));
const COLORS = ['blue', 'orange'] as const;

/** Aktorzy powierzchni (stałe klucze; ukryte elementy mają krycie 0). */
export function surfaceActors(o: SurfaceInput): ActorSpec[] {
  const { an, pose, region: r, upp: u } = o;
  const wPx = (r.x1 - r.x0) / u;
  const hPx = (r.y1 - r.y0) / u;
  const s = Math.min(wPx / 354, hPx / 296);
  const cy = Math.cos(pose.yaw);
  const sy = Math.sin(pose.yaw);
  const cp = Math.cos(pose.pitch);
  const sp = Math.sin(pose.pitch);
  const dHalf = 1.5 * KX * s * Math.abs(sy) + 1.0 * KZ * s * Math.abs(cy);
  const avail = hPx - BOTTOM - LEGEND;
  const hy = Math.max(60, Math.min(HY_MAX * s, (avail - 2 * dHalf * sp) / cp));
  const floorBase = BOTTOM + dHalf * sp;
  const cx = AXIS_W + (wPx - AXIS_W - 8) / 2;
  const [lo, hi] = o.domain;
  const log = o.scale === 'log';
  const yPx = (v: number): number => {
    const x = Math.max(v, lo * 0.5);
    const t = log ? (Math.log(x) - Math.log(lo)) / (Math.log(hi) - Math.log(lo)) : (x - lo) / (hi - lo);
    return t * hy;
  };
  /** Punkt świata (klasa x, wysokość w px osi, build z) → piksele kadru i głębia. */
  const at = (x: number, h: number, z: number): { px: number; py: number; d: number } => {
    const X = (x - 1) * KX * s;
    const Z = (z - 0.5) * KZ * s;
    const d = -X * sy + Z * cy;
    return { px: cx + X * cy + Z * sy, py: floorBase + h * cp + d * sp, d };
  };
  const pos = (x: number, h: number, z: number, lift = 0): Vec3 => {
    const p = at(x, h, z);
    return [r.x0 + p.px * u, r.y0 + p.py * u, -p.d * u * 0.5 + lift];
  };
  const pt = (x: number, v: number, z: number, lift = 0): Vec3 => pos(x, yPx(v), z, lift);

  const model = (b: number, k: number): number => lerpN(an.cell[b][k], an.add[b][k], pose.model);
  /** Profil buildu b w dowolnym x ∈ [0, 2] (łamana przez trzy średnie). */
  const profileAt = (b: number, x: number): number => {
    const k = Math.min(1, Math.floor(x));
    return lerpN(model(b, k), model(b, k + 1), x - k);
  };

  // podłoga: obrys i linie między komórkami
  const floor: LineSeries[] = [
    { key: 'obrys', points: [pos(-0.5, 0, -0.5), pos(2.5, 0, -0.5), pos(2.5, 0, 1.5), pos(-0.5, 0, 1.5), pos(-0.5, 0, -0.5)], color: 'grid', width: 1.5 },
    { key: 'x1', points: [pos(0.5, 0, -0.5), pos(0.5, 0, 1.5)], color: 'grid', width: 1 },
    { key: 'x2', points: [pos(1.5, 0, -0.5), pos(1.5, 0, 1.5)], color: 'grid', width: 1 },
    { key: 'z1', points: [pos(-0.5, 0, 0.5), pos(2.5, 0, 0.5)], color: 'grid', width: 1 },
  ];

  const bars: BlockItem[] = [];
  const sessions: BlockItem[] = [];
  const barW = (0.46 * KX * Math.abs(cy) + 0.34 * KZ * Math.abs(sy)) * s * u;
  const dot = 7 * u;
  for (let b = 0; b < 2; b++) {
    for (let k = 0; k < 3; k++) {
      const top = pt(k, an.cell[b][k], b);
      const base = pos(k, 0, b);
      const h = Math.max(top[1] - base[1], 0.001);
      bars.push({
        key: `b${b}${k}`, pos: [top[0], base[1] + h / 2, top[2] - 0.01], size: [barW, h, 0.02], color: COLORS[b], opacity: 0.4 * pose.bars,
        tags: ['slupki'], info: `build ${BUILDS[b]}, sprzęt ${HW_NAMES[k]}: średnia ${fmtFixed(an.cell[b][k], 1)} ms`,
      });
      const shown = cells(o.cells, b, k);
      const m = shown.length;
      shown.forEach((v, i) => {
        const jx = ((((i * 5) % m) / Math.max(m - 1, 1)) - 0.5) * 0.4;
        const jz = ((((i * 3 + 1) % m) / Math.max(m - 1, 1)) - 0.5) * 0.26;
        sessions.push({ key: `s${b}${k}-${i}`, pos: pt(k + jx, v, b + jz, 0.02), size: dot, color: COLORS[b], opacity: 0.95 * pose.sessions, tags: ['sesje'], info: `build ${BUILDS[b]}, sprzęt ${HW_NAMES[k]}, sesja ${i + 1}: ${fmtFixed(v, 1)} ms` });
      });
    }
  }

  const profiles: LineSeries[] = [0, 1].map((b) => ({
    key: `p${b}`, points: [0, 1, 2].map((k) => pt(k, model(b, k), b, 0.04)), color: COLORS[b], width: 3.5, opacity: pose.profiles, tags: ['profil'],
  }));
  const stepLines: LineSeries[] = [0, 1, 2].map((k) => ({
    key: `st${k}`, points: [pt(k, model(0, k), 0, 0.05), pt(k, model(1, k), 1, 0.05)], color: 'ink', width: 3, opacity: pose.steps, tags: ['efekt'],
  }));
  const RULINGS = 17;
  const surface: LineSeries[] = Array.from({ length: RULINGS }, (_, i) => {
    const x = (2 * i) / (RULINGS - 1);
    return { key: `w${i}`, points: [pt(x, profileAt(0, x), 0, 0.01), pt(x, profileAt(1, x), 1, 0.01)], color: 'neutral', width: 1, opacity: 0.45 * pose.surface, tags: ['powierzchnia'] };
  });
  const resid: LineSeries[] = [];
  for (let b = 0; b < 2; b++) for (let k = 0; k < 3; k++) resid.push({ key: `r${b}${k}`, points: [pt(k, an.add[b][k], b, 0.06), pt(k, an.cell[b][k], b, 0.06)], color: 'accent', width: 4, opacity: pose.resid, tags: ['reszta'] });

  // zakres efektu: poziom „bez efektu” (średnia 1.4) i przedział wokół średniej 1.5, z tyłu za buildem 1.5
  const ZR = 1.3;
  const range: LineSeries[] = [];
  const rangeDots: BlockItem[] = [];
  const rangeLabels: LabelItem[] = [];
  for (let k = 0; k < 3; k++) {
    const base = an.cell[0][k];
    range.push({ key: `zero${k}`, points: [pt(k, base, 0, 0.05), pt(k, base, ZR, 0.05)], color: 'ink', width: 1.5, dashed: true, opacity: pose.range, tags: ['zakres'] });
    range.push({ key: `ci${k}`, points: [pt(k, base + an.ci[k].lo, ZR, 0.05), pt(k, base + an.ci[k].hi, ZR, 0.05)], color: 'orange', width: 4, opacity: pose.range, tags: ['zakres'] });
    rangeDots.push({ key: `d${k}`, pos: pt(k, an.cell[1][k], ZR, 0.07), size: 9 * u, color: 'orange', opacity: pose.range, tags: ['zakres'] });
    const lab = at(k, yPx(an.cell[1][k]), ZR);
    rangeLabels.push({ key: `e${k}`, pos: [r.x0 + (lab.px + 8) * u, r.y0 + lab.py * u, 0], text: o.effectTexts?.[k] ?? fmtFixed(an.effect[k], 1), style: 'normal', anchor: 'left', opacity: pose.range, tags: ['zakres'] });
  }

  // podpisy: legenda u góry, klasy przy podłodze (z boku i ze skosu), buildy przy podłodze (z przodu), podsumowanie na dole
  // podpisy klas widać tylko, gdy ich odstęp (≥ ok. 47 px) mieści szerokość napisów; podpisy buildów — tylko z przodu
  const ow = clamp01((Math.abs(cy) - 0.75) / 0.05);
  const ob = clamp01((Math.abs(sy) - 0.85) / 0.1);
  const labels: LabelItem[] = [
    { key: 'leg0', pos: [r.x0 + 4 * u, r.y1 - 12 * u, 0], text: `build ${BUILDS[0]}`, style: 'normal', color: 'blue', anchor: 'left', keepLit: true },
    { key: 'leg1', pos: [r.x0 + 82 * u, r.y1 - 12 * u, 0], text: `build ${BUILDS[1]}`, style: 'normal', color: 'orange', anchor: 'left', keepLit: true },
    { key: 'nota', pos: [r.x1 - 4 * u, r.y1 - 12 * u, 0], text: o.axisNote ?? `oś od ${fmtFixed(lo, 0)} ms`, style: 'muted', anchor: 'right', keepLit: true },
  ];
  HW_NAMES.forEach((name, k) => {
    const p = at(k, 0, -0.5);
    labels.push({ key: `h${k}`, pos: [r.x0 + p.px * u, r.y0 + (p.py - 4) * u, 0], text: name, style: 'muted', anchor: 'top', opacity: ow, keepLit: true });
  });
  BUILDS.forEach((name, b) => {
    const p = at(1, 0, b);
    labels.push({ key: `bb${b}`, pos: [r.x0 + p.px * u, r.y0 + (p.py - 4) * u, 0], text: `build ${name}`, style: 'muted', color: COLORS[b], anchor: 'top', opacity: ob, keepLit: true });
  });
  labels.push({ key: 'summary', pos: [r.x0 + 4 * u, r.y0 + 12 * u, 0], text: pose.summary, style: 'normal', anchor: 'left', keepLit: true });

  const ticks = niceTicks(lo, hi, 5).map((v) => ({ t: yPx(v) / hy, label: fmtFixed(v, 0) }));
  const a0 = pos(-0.5, 0, -0.5);
  const a1 = pos(-0.5, hy, -0.5);
  const id = (name: string): string => name;
  return [
    { kind: 'axis', id: id('os-y'), from: a0, to: a1, ticks, tickDir: [-1, 0, 0] },
    { kind: 'lines', id: id('podloga'), series: floor },
    { kind: 'blocks', id: id('slupki'), shape: 'box', items: bars },
    { kind: 'lines', id: id('powierzchnia'), series: surface },
    { kind: 'lines', id: id('reszty'), series: resid },
    { kind: 'lines', id: id('profile'), series: profiles },
    { kind: 'lines', id: id('schodki'), series: stepLines },
    { kind: 'lines', id: id('zakres'), series: range },
    { kind: 'blocks', id: id('zakres-punkty'), shape: 'box', items: rangeDots },
    { kind: 'blocks', id: id('sesje'), shape: 'box', items: sessions },
    { kind: 'labels', id: id('zakres-podpisy'), items: rangeLabels },
    { kind: 'labels', id: id('podpisy'), items: labels },
  ];
}

/** Pierwsze SHOWN sesji komórki (resztę liczy tylko analiza). */
const cells = (c: Cells, b: number, k: number): number[] => c[b][k].slice(0, SHOWN);

/** Pas w płaskim kadrze (pułapki, zadania, piaskownica): cały kadr z małym marginesem. */
export function flatRegion(cam: CameraSpec, area: PixelArea): { region: Band; upp: number } {
  const u = unitsPerPixel(cam, area);
  const f = frameBounds(cam, area);
  return { region: { x0: f.left + 6 * u, x1: f.right - 6 * u, y0: f.bottom + 6 * u, y1: f.top - 6 * u }, upp: u };
}

export function flatSurface(input: Omit<SurfaceInput, 'region' | 'upp'>, cam: CameraSpec, area: PixelArea): ActorSpec[] {
  return surfaceActors({ ...input, ...flatRegion(cam, area) });
}

// ───────────────────────────── pułapka 2: wagi klas ─────────────────────────────

/**
 * Efekt buildu w klasach jako słupki o szerokości proporcjonalnej do udziału klasy w populacji; przerywana linia to
 * średnia ważona, czyli efekt dla gracza o takim składzie. Pole pod słupkami / szerokość = średnia ważona.
 */
export function weightsActors(effects: readonly number[], shares: readonly number[], avg: number, cam: CameraSpec, area: PixelArea): ActorSpec[] {
  const { region: r, upp: u } = flatRegion(cam, area);
  const wPx = (r.x1 - r.x0) / u - 40;
  const x0 = r.x0 + 30 * u;
  const y0 = r.y1 - 90 * u;
  const pxPerMs = Math.min(40, ((r.y1 - r.y0) / u - 210) / 4.5);
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [];
  let cursor = 0;
  effects.forEach((e, k) => {
    const w = shares[k] * wPx;
    const cxp = cursor + w / 2;
    cursor += w;
    const h = Math.max(Math.abs(e) * pxPerMs, 0.001);
    items.push({ key: `e${k}`, pos: [x0 + cxp * u, y0 + (e >= 0 ? h / 2 : -h / 2) * u, 0], size: [Math.max(w - 6, 1) * u, h * u, 0.05], color: 'orange', opacity: 0.55, tags: ['efekt'], info: `sprzęt ${HW_NAMES[k]}: efekt ${fmtFixed(e, 1)} ms, udział ${shareText(shares[k])}` });
    labels.push({ key: `v${k}`, pos: [x0 + cxp * u, y0 - 12 * u, 0], text: fmtFixed(e, 1), style: 'normal', anchor: 'top', tags: ['efekt'] });
    labels.push({ key: `n${k}`, pos: [x0 + cxp * u, y0 - (Math.max(...effects.map((v) => Math.abs(v))) * pxPerMs + 28) * u, 0], text: HW_NAMES[k], style: 'muted', anchor: 'top', keepLit: true });
    labels.push({ key: `w${k}`, pos: [x0 + cxp * u, y0 - (Math.max(...effects.map((v) => Math.abs(v))) * pxPerMs + 48) * u, 0], text: `udział ${shareText(shares[k])}`, style: 'muted', anchor: 'top', keepLit: true });
  });
  labels.push({ key: 'sr', pos: [r.x0 + 6 * u, r.y1 - 14 * u, 0], text: `przerywana linia: efekt dla gracza o tym składzie, ${fmtFixed(avg, 2)} ms`, style: 'normal', color: 'accent', anchor: 'left', keepLit: true });
  const ya = y0 + avg * pxPerMs * u;
  return [
    { kind: 'lines', id: 'zero', series: [{ key: 'z', points: [[x0, y0, 0.01], [x0 + wPx * u, y0, 0.01]], color: 'ink', width: 2 }] },
    { kind: 'blocks', id: 'efekty', shape: 'box', items },
    { kind: 'lines', id: 'srednia', series: [{ key: 'a', points: [[x0, ya, 0.1], [x0 + wPx * u, ya, 0.1]], color: 'accent', width: 3.5, dashed: true }] },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
}
