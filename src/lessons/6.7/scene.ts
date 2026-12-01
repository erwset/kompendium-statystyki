/**
 * Lekcja 6.7 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Scena płaska (kamera ortograficzna), trzy części:
 *   • u góry szereg: niebieskie klocki próby od najmniejszego (oś x = numer w szeregu, wysokość = czas klatki),
 *     pionowe kreski w kolorze osi przy numerach z kroku, lampki na pomiarach granicznych, przerywana linia = prawda;
 *   • z prawej pasek wartości: własna, powiększona oś ms, pomarańczowy odcinek przedziału z kropką oszacowania,
 *     przerywana kreska prawdy; brak górnej granicy = strzałka w górę ze znakiem „?”;
 *   • u dołu jedno z trzech: histogram dwumianowy „ile sesji poniżej prawdy” (pomarańczowe słupki ze wzoru,
 *     szare wąskie słupki z prób maszyny, zacienione ogony), wykres „szansa, że wszystkie n sesji leżą poniżej
 *     prawdziwego percentyla” (skala log) albo stos przedziałów z wielu prób.
 * Id aktorów są stałe we wszystkich trybach.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, linearScale, logAxisTicks, logScale } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, FormulaTerm, LabelItem, LineSeries, PlaneSpec, SceneSpec } from '../../engine/types';
import { coversTruth, type Trial } from './model';

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const sesjiGen = (n: number): string => fmtCountCase(n, 'sesji', 'sesji');
export const sesjach = (n: number): string => fmtCountCase(n, 'sesji', 'sesjach');
export const pomiarow = (n: number): string => fmtCount(n, 'pomiar', 'pomiary', 'pomiarów');
export const miejsc = (n: number): string => fmtCount(n, 'miejsce', 'miejsca', 'miejsc');
export const prob = (n: number): string => fmtCount(n, 'próba', 'próby', 'prób');
/** „95 ze 100”, „12 z 20”. */
export const ofCount = (k: number, n: number): string => `${fmtInt(k)} ${n >= 100 && n < 200 ? 'ze' : 'z'} ${fmtInt(n)}`;
export const f1 = (x: number): string => fmtFixed(x, 1);
export const f2 = (x: number): string => fmtFixed(x, 2);
export const ms = (x: number, d = 1): string => `${fmtFixed(x, d)} ms`;
/** Nazwa miary: „mediana”, „p95”, „p99,9”. */
export const measureName = (pct: number): string => (pct === 50 ? 'mediana' : `p${fmtNum(pct, 1)}`);
/** Miara w dopełniaczu: „mediany”, „p95”. */
export const measureGen = (pct: number): string => (pct === 50 ? 'mediany' : `p${fmtNum(pct, 1)}`);
/** „prawdziwej mediany”, „prawdziwego p95”. */
export const truthGen = (pct: number): string => (pct === 50 ? 'prawdziwej mediany' : `prawdziwego p${fmtNum(pct, 1)}`);
/** Liczba z dwoma miejscami, a gdy dokładna wartość ma trzy — z trzema („26,60”, „26,605”). */
export const exactText = (x: number): string => (Math.abs(x * 100 - Math.round(x * 100)) < 1e-6 ? fmtFixed(x, 2) : fmtFixed(x, 3));
/** Odsetek jako ułamek z dwoma miejscami: „0,95”. */
export const share = (pct: number): string => fmtFixed(pct / 100, pct % 1 === 0 ? 2 : 3);

export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });

// ───────────────────────────── układy ─────────────────────────────

export interface Layout {
  cam: CameraSpec;
  /** Szereg: zakres x, dolna i górna krawędź (y). */
  sx: [number, number];
  sy: [number, number];
  /** Pasek wartości: x osi i zakres y. */
  px: number;
  py: [number, number];
  /** Część dolna: zakres x, podstawa i wysokość. */
  bx: [number, number];
  base: number;
  bh: number;
  /** Rzędy podpisów kresek numerów (y). */
  markRows: [number, number, number];
  /** Prawa krawędź kadru (x) i szerokość znaku podpisu. */
  edge: number;
  char: number;
}

const cam = (vh: number): CameraSpec => ({ mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: vh, viewWidth: 23.4 });

export const L_STEPS: Layout = { cam: cam(21.6), sx: [-9.4, 5.4], sy: [1.9, 8.6], px: 7.1, py: [1.9, 7.2], bx: [-9.4, 9.4], base: -8.0, bh: 5.0, markRows: [9.0, 9.65, 10.3], edge: 11.6, char: 0.25 };
export const L_SMALL: Layout = { cam: cam(17.6), sx: [-9.4, 5.4], sy: [1.6, 6.6], px: 7.1, py: [1.6, 5.6], bx: [-9.4, 9.4], base: -6.3, bh: 4.0, markRows: [6.85, 7.6, 8.35], edge: 11.6, char: 0.29 };

// ───────────────────────────── opis obrazu ─────────────────────────────

export interface SeriesLook {
  /** Wartości w kolejności wyświetlania i klucz (stały numer sesji) każdej pozycji. */
  values: ArrayLike<number>;
  keys: ArrayLike<number>;
  domain: [number, number];
  axisTitle: string;
  /** Kreski przy numerach (od 1) z podpisem; rząd podpisu 0 albo 1. */
  marks: Array<{ rank: number; text: string; row: 0 | 1 | 2 }>;
  /** Numery z lampką. */
  lamps: number[];
  truth?: { value: number; text: string } | null;
  /** Jednostka i tytuł osi wartości (domyślnie ms i „czas klatki (ms)”). */
  unit?: string;
  valueTitle?: string;
}

export interface StripLook {
  domain: [number, number];
  title: string;
  est: number | null;
  lo: number | null;
  /** null — górnej granicy brak (strzałka „?”). */
  hi: number | null;
  truth: number | null;
  /** Podpisy (już sformatowane), od dołu do góry ustawiane same. */
  labels: Array<{ key: string; value: number; text: string; color?: 'orange' | 'ink' }>;
}

export interface HistLook {
  domain: [number, number];
  title: string;
  /** Szansa każdej liczby od domain[0] do domain[1] (wzór). */
  pmf: ArrayLike<number>;
  /** Granice środka [L, U − 1]: poza nimi ogony zacienione. */
  middle: [number, number] | null;
  /** Udział każdej liczby w próbach maszyny (null — brak). */
  machine: ArrayLike<number> | null;
  /** Podpis nad środkiem. */
  note?: string;
}

export interface CurveLook {
  /** Krzywe p^n; punkt na krzywej przy n z suwaka. */
  curves: Array<{ pct: number; text: string; dashed: boolean }>;
  n: number;
  threshold: number;
  nDomain: [number, number];
  marker: string;
}

export interface StackLook {
  rows: Trial[];
  domain: [number, number];
  truth: number;
  truthText: string;
  axisTitle: string;
  counter: string;
}

export interface Look {
  series?: SeriesLook | null;
  strip?: StripLook | null;
  hist?: HistLook | null;
  curve?: CurveLook | null;
  stack?: StackLook | null;
  caption: string;
  emphasize?: string[];
}

const clampTo = (d: [number, number], v: number): number => Math.min(Math.max(d[0], d[1]), Math.max(Math.min(d[0], d[1]), v));

/** Podpisy ustawione od dołu do góry z odstępem co najmniej `gap` (przesuwa w górę, potem całość w dół, jeśli wystaje). */
function spread(ys: number[], gap: number, top: number): number[] {
  const order = ys.map((y, i) => [y, i] as const).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(ys.length);
  let prev = -Infinity;
  for (const [y, i] of order) {
    const v = Math.max(y, prev + gap);
    out[i] = v;
    prev = v;
  }
  const over = Math.max(0, prev - top);
  return out.map((v) => v - over);
}

export function scene(L: Layout, look: Look): SceneSpec {
  const axes: AxisSpec[] = [];
  const blocks: BlockItem[] = [];
  const lamps: BlockItem[] = [];
  const bars: BlockItem[] = [];
  const marks: BlockItem[] = [];
  const planes: PlaneSpec[] = [];
  const lines: LineSeries[] = [];
  const labels: LabelItem[] = [];

  // ── szereg
  const s = look.series;
  if (s) {
    const n = s.values.length;
    const w = (L.sx[1] - L.sx[0]) / n;
    const xr = (k: number): number => L.sx[0] + (k - 0.5) * w;
    const y = linearScale(s.domain, L.sy);
    const lit = new Set(s.lamps);
    for (let j = 0; j < n; j++) {
      const v = s.values[j];
      const top = y(clampTo(s.domain, v));
      const h = Math.max(0.02, top - L.sy[0]);
      const key = `s${s.keys[j]}`;
      blocks.push({ key, pos: [xr(j + 1), L.sy[0] + h / 2, 0], size: [w * 0.82, h, 0.05], color: 'blue', opacity: 0.85, tags: ['sesje'], info: `pomiar nr ${fmtInt(j + 1)}: ${fmtNum(v, 2)} ${s.unit ?? 'ms'}` });
      if (lit.has(j + 1)) lamps.push({ key, pos: [xr(j + 1), top + 0.18, 0.1], size: 0.2, color: 'orange', glow: true, tags: ['granice'], info: `pomiar nr ${fmtInt(j + 1)}: ${fmtNum(v, 2)} ${s.unit ?? 'ms'}` });
    }
    const every = n <= 50 ? 5 : n <= 100 ? 10 : n <= 250 ? 20 : n <= 600 ? 50 : n <= 1200 ? 100 : 250;
    const nums = [1, ...Array.from({ length: Math.floor(n / every) }, (_, i) => (i + 1) * every)];
    axes.push({ kind: 'axis', id: 'numery', from: [L.sx[0], L.sy[0], 0], to: [L.sx[1], L.sy[0], 0], ticks: nums.map((k) => ({ t: (k - 0.5) / n, label: fmtInt(k) })), title: s.axisTitle });
    axes.push({ kind: 'axis', id: 'wartosci', from: [L.sx[0], L.sy[0], 0], to: [L.sx[0], L.sy[1], 0], ticks: axisTicks(s.domain, 5, (v) => fmtNum(v, 1)), tickDir: [-1, 0, 0], title: s.valueTitle ?? 'czas klatki (ms)' });
    for (const m of s.marks) {
      const x = xr(m.rank);
      const yTop = L.markRows[m.row] - 0.3;
      lines.push({ key: `kreska${m.row}${m.text}`, points: [[x, L.sy[0], 0.12], [x, yTop, 0.12]], color: 'ink', width: 1, opacity: 0.8, tags: ['numery'] });
      labels.push({ key: `kreska${m.row}${m.text}`, pos: [x, L.markRows[m.row], 0.2], text: m.text, anchor: 'center', tags: ['numery'], keepLit: true });
    }
    if (s.truth) {
      const ty = y(clampTo(s.domain, s.truth.value));
      lines.push({ key: 'prawda-szereg', points: [[L.sx[0], ty, 0.15], [L.sx[1] + 0.3, ty, 0.15]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] });
    }
  }

  // ── pasek wartości
  const p = look.strip;
  if (p) {
    const y = linearScale(p.domain, L.py);
    const yc = (v: number): number => y(clampTo(p.domain, v));
    axes.push({ kind: 'axis', id: 'pasek', from: [L.px, L.py[0], 0], to: [L.px, L.py[1], 0], ticks: axisTicks(p.domain, 5, (v) => fmtNum(v, 1)), tickDir: [-1, 0, 0], title: p.title });
    if (p.lo !== null) {
      const top = p.hi === null ? L.py[1] + 0.2 : yc(p.hi);
      bars.push({ key: 'odcinek', pos: [L.px + 0.35, (yc(p.lo) + top) / 2, 0.05], size: [0.16, Math.max(0.04, top - yc(p.lo)), 0.04], color: 'orange', tags: ['przedzial'] });
    }
    if (p.est !== null) bars.push({ key: 'oszacowanie', pos: [L.px + 0.35, yc(p.est), 0.1], size: [0.42, 0.1, 0.05], color: 'orange', tags: ['oszacowanie'] });
    const arrow = p.hi === null && p.lo !== null;
    if (arrow) {
      const t = L.py[1] + 0.2;
      lines.push({ key: 'strzalka', points: [[L.px + 0.12, t - 0.3, 0.12], [L.px + 0.35, t, 0.12], [L.px + 0.58, t - 0.3, 0.12]], color: 'orange', width: 3, tags: ['przedzial'] });
      labels.push({ key: 'pytajnik', pos: [L.px + 0.85, L.py[1] - 0.05, 0.2], text: '?', style: 'value', color: 'orange', anchor: 'left', tags: ['przedzial'], keepLit: true });
    }
    if (p.truth !== null) lines.push({ key: 'prawda-pasek', points: [[L.px, yc(p.truth), 0.15], [L.px + 0.7, yc(p.truth), 0.15]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] });
    const ys = spread(p.labels.map((l) => yc(l.value)), 0.66, arrow ? L.py[1] - 0.7 : L.py[1] + 0.1);
    p.labels.forEach((l, i) => {
      labels.push({ key: `pasek-${l.key}`, pos: [L.px + 0.85, ys[i], 0.2], text: l.text, anchor: 'left', color: l.color ?? 'orange', tags: [l.key], keepLit: true });
    });
  }

  // ── histogram dwumianowy
  const h = look.hist;
  if (h) {
    const [a, b] = h.domain;
    const x = linearScale([a - 0.5, b + 0.5], L.bx);
    const step = x(a + 1) - x(a);
    let top = 0;
    for (let i = 0; i < h.pmf.length; i++) top = Math.max(top, h.pmf[i], h.machine?.[i] ?? 0);
    const hh = (v: number): number => (top > 0 ? (v / top) * L.bh : 0);
    for (let k = a; k <= b; k++) {
      const v = h.pmf[k - a];
      const inMid = !h.middle || (k >= h.middle[0] && k <= h.middle[1]);
      const hb = Math.max(0.02, hh(v));
      const dx = h.machine ? -step * 0.18 : 0;
      marks.push({ key: `p${k}`, pos: [x(k) + dx, L.base + hb / 2, 0], size: [step * (h.machine ? 0.42 : 0.7), hb, 0.04], color: 'orange', opacity: inMid ? 1 : 0.55, tags: [inMid ? 'srodek' : 'ogony'], info: `${fmtInt(k)}: szansa ${fmtPct(v, 1)}` });
      if (h.machine) {
        const m = h.machine[k - a];
        const hm = Math.max(0.02, hh(m));
        marks.push({ key: `m${k}`, pos: [x(k) + step * 0.24, L.base + hm / 2, 0.02], size: [step * 0.3, hm, 0.04], color: 'neutral', opacity: m > 0 ? 0.9 : 0, tags: ['maszyna'], info: `${fmtInt(k)}: ${fmtPct(m, 1)} prób maszyny` });
      }
    }
    if (h.middle) {
      const [m0, m1] = h.middle;
      const left = [a - 0.5, Math.min(b + 0.5, m0 - 0.5)];
      const right = [Math.max(a - 0.5, m1 + 0.5), b + 0.5];
      for (const [key, [u, v]] of [['ogon-l', left], ['ogon-p', right]] as const) {
        const wpx = x(v) - x(u);
        planes.push({ kind: 'plane', id: key, center: [(x(u) + x(v)) / 2, L.base + (L.bh + 0.3) / 2, -0.05], size: [Math.max(0.001, wpx), L.bh + 0.3], normal: 'z', color: 'orangeSoft', opacity: wpx > 0.01 ? 0.45 : 0, tags: ['ogony'] });
      }
    } else {
      for (const key of ['ogon-l', 'ogon-p']) planes.push({ kind: 'plane', id: key, center: [0, L.base, -0.05], size: [0.001, 0.001], normal: 'z', color: 'orangeSoft', opacity: 0, tags: ['ogony'] });
    }
    const span = b - a;
    const tickStep = span > 60 ? 20 : span > 30 ? 10 : 5;
    const ticks: number[] = [];
    for (let k = Math.ceil(a / tickStep) * tickStep; k <= b; k += tickStep) ticks.push(k);
    axes.push({ kind: 'axis', id: 'licznik', from: [L.bx[0], L.base, 0], to: [L.bx[1], L.base, 0], ticks: ticks.map((k) => ({ t: (k - a + 0.5) / (span + 1), label: fmtInt(k) })), title: h.title });
    if (h.note) labels.push({ key: 'srodek', pos: [h.middle ? x((h.middle[0] + h.middle[1]) / 2) : 0, L.base + L.bh + 0.6, 0.2], text: h.note, anchor: 'center', tags: ['srodek'], keepLit: true });
  }

  // ── wykres p^n
  const c = look.curve;
  if (c) {
    const yd: [number, number] = [0.001, 1];
    const x = logScale(c.nDomain, L.bx);
    const y = logScale(yd, [L.base, L.base + L.bh]);
    axes.push({ kind: 'axis', id: 'licznik', from: [L.bx[0], L.base, 0], to: [L.bx[1], L.base, 0], ticks: logAxisTicks(c.nDomain, 5, fmtInt), title: 'liczba sesji w próbie (skala logarytmiczna)' });
    axes.push({ kind: 'axis', id: 'szansa', from: [L.bx[0], L.base, 0], to: [L.bx[0], L.base + L.bh, 0], ticks: [0.001, 0.01, 0.1, 1].map((v) => ({ t: (Math.log10(v) + 3) / 3, label: fmtPct(v, v < 0.01 ? 1 : 0) })), tickDir: [-1, 0, 0], title: 'szansa (log)' });
    const ty = y(c.threshold);
    lines.push({ key: 'prog', points: [[L.bx[0], ty, 0.05], [L.bx[1], ty, 0.05]], color: 'neutral', width: 2, tags: ['prog'] });
    labels.push({ key: 'prog', pos: [L.bx[1], ty - 0.4, 0.2], text: `próg ${fmtPct(c.threshold, 1)}`, anchor: 'right', tags: ['prog'], keepLit: true });
    const K = 80;
    c.curves.forEach((cv, i) => {
      const pts: Array<[number, number, number]> = [];
      for (let j = 0; j <= K; j++) {
        const n = c.nDomain[0] * (c.nDomain[1] / c.nDomain[0]) ** (j / K);
        const v = (cv.pct / 100) ** n;
        pts.push([x(n), y(Math.max(yd[0], v)), 0.1]);
      }
      lines.push({ key: `krzywa${i}`, points: pts, color: 'orange', width: 3, dashed: cv.dashed, tags: [`krzywa${i}`] });
      labels.push({ key: `krzywa${i}`, pos: [L.bx[1], L.base + L.bh - 0.4 - 0.6 * i, 0.2], text: cv.text, anchor: 'right', color: 'orange', tags: [`krzywa${i}`], keepLit: true });
      const vn = (cv.pct / 100) ** c.n;
      if (vn >= yd[0]) marks.push({ key: `kropka${i}`, pos: [x(c.n), y(vn), 0.2], size: [0.24, 0.24, 0.05], color: 'accent', tags: ['suwak'] });
    });
    const mx = x(c.n);
    lines.push({ key: 'suwak', points: [[mx, L.base, 0.08], [mx, L.base + L.bh, 0.08]], color: 'accent', width: 2, tags: ['suwak'] });
    const w = c.marker.length * L.char;
    labels.push({ key: 'suwak', pos: [Math.min(L.bx[1] - w / 2, Math.max(L.bx[0] + 2.1 + w / 2, mx)), L.base + L.bh + 1.35, 0.2], text: c.marker, anchor: 'center', tags: ['suwak'], keepLit: true });
  }

  // ── stos przedziałów
  const st = look.stack;
  if (st) {
    const x = linearScale(st.domain, L.bx);
    const xc = (v: number): number => x(clampTo(st.domain, v));
    const pitch = Math.min(0.3, L.bh / Math.max(1, st.rows.length));
    st.rows.forEach((r, j) => {
      const yy = L.base + 0.15 + (j + 0.5) * pitch;
      const hit = coversTruth(r, st.truth);
      const a = Number.isNaN(r.lo) ? L.bx[0] : xc(r.lo);
      const b2 = Number.isNaN(r.hi) ? L.bx[1] : xc(r.hi);
      bars.push({ key: `r${j}`, pos: [(a + b2) / 2, yy, 0], size: [Math.max(0.02, b2 - a), hit ? Math.max(0.025, pitch * 0.35) : Math.max(0.05, pitch * 0.8), 0.04], color: 'orange', opacity: hit ? 0.45 : 1, tags: ['przedzial'], info: `próba ${fmtInt(j + 1)}: ${Number.isNaN(r.lo) ? 'brak dolnej' : fmtNum(r.lo, 2)} – ${Number.isNaN(r.hi) ? 'brak górnej' : fmtNum(r.hi, 2)}` });
      if (!hit) lamps.push({ key: `r${j}`, pos: [st.truth < (Number.isNaN(r.lo) ? -Infinity : r.lo) ? a : b2, yy, 0.08], size: 0.14, color: 'orange', glow: true, tags: ['chybia'] });
    });
    const tx = xc(st.truth);
    lines.push({ key: 'prawda-stos', points: [[tx, L.base, 0.15], [tx, L.base + L.bh + 0.3, 0.15]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] });
    const tw = st.truthText.length * L.char;
    labels.push({ key: 'prawda-stos', pos: [Math.min(L.bx[1] - tw / 2, Math.max(L.bx[0] + tw / 2, tx)), L.base + L.bh + 0.75, 0.2], text: st.truthText, anchor: 'center', tags: ['prawda'], keepLit: true });
    labels.push({ key: 'licznik-stos', pos: [L.bx[0], L.base + L.bh + 1.6, 0.2], text: st.counter, anchor: 'left', style: 'value', color: 'orange', tags: ['trafienia'], keepLit: true });
    axes.push({ kind: 'axis', id: 'licznik', from: [L.bx[0], L.base, 0], to: [L.bx[1], L.base, 0], ticks: axisTicks(st.domain, 8, (v) => fmtNum(v, 1)), title: st.axisTitle });
  }

  const actors: ActorSpec[] = [
    ...axes,
    ...planes,
    { kind: 'blocks', id: 'szereg', shape: 'box', items: blocks },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: marks },
    { kind: 'blocks', id: 'przedzialy', shape: 'box', items: bars },
    { kind: 'blocks', id: 'lampki', shape: 'sphere', items: lamps, glowMinSize: L.cam.viewHeight! * 0.014 },
    { kind: 'lines', id: 'linie', series: lines },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: L.cam, actors, caption: look.caption, ...(look.emphasize ? { emphasize: look.emphasize } : {}) };
}

/** Zakres paska wartości: obejmuje podane liczby z marginesem, zaokrąglony do pół jednostki (co najmniej 2 jednostki). */
export function stripDomain(values: number[], unitStep = 0.5): [number, number] {
  const v = values.filter((x) => Number.isFinite(x));
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  const pad = Math.max((hi - lo) * 0.2, unitStep);
  let a = Math.floor((lo - pad) / unitStep) * unitStep;
  let b = Math.ceil((hi + pad) / unitStep) * unitStep;
  if (b - a < 4 * unitStep) {
    const mid = (a + b) / 2;
    a = mid - 2 * unitStep;
    b = mid + 2 * unitStep;
  }
  return [a, b];
}
