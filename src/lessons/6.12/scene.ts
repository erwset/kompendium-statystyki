/**
 * Lekcja 6.12 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec. Scena płaska (kamera ortograficzna).
 *
 * Widok pojedynczy (kroki 1–3, 6, piaskownica, pułapka 2, zadania):
 *   góra — taśma 50 sesji (pomarańczowy = awaria, niebieski = bez awarii, szary = jeszcze nie zapalona)
 *          i liczniki a, b;
 *   środek — oś „odsetek awarii” 0–30%: przekonanie wstępne (szara przerywana), zaktualizowane (pomarańczowa),
 *          pole na prawo od progu (wypełnione słupkami), pionowa kreska progu, odczyt „szansa > 5%”;
 *   pod osią — przedział wiarygodności (pomarańczowy odcinek) i przedział Wilsona (szary, krok 6).
 * Widok pasów (kroki 4, 5, 7): trzy wykresy jeden pod drugim, każdy z własną skalą wysokości, tabela w rogu.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, linearScale, niceTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, OverlaySpec, Vec3 } from '../../engine/types';
import { AXIS, CRASH_AT, GRID_N, LEVEL, N, OLD, PRIOR_IDS, PRIOR_NAME, curve, type Prior, type PriorId, type Summary } from './model';

// ───────────────────────────── formaty i odmiany ─────────────────────────────

export const pct2 = (x: number): string => fmtPct(x, 2);
export const pct1 = (x: number): string => fmtPct(x, 1);
/** Szansa: zawsze trzy miejsca. */
export const ch3 = (x: number): string => fmtFixed(x, 3);
/** a, b przekonania (całe albo ułamek do dwóch miejsc). */
export const fab = (x: number): string => fmtNum(x, 2);
export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const awarii = (n: number): string => fmtCount(n, 'awaria', 'awarie', 'awarii');
/** „beta(24, 426)”. */
export const betaText = (p: Prior): string => `beta(${fab(p.a)}, ${fab(p.b)})`;
/** „od 3,26 do 18,88%”. */
export const rangeText = (ci: [number, number]): string => `${fmtFixed(ci[0] * 100, 2)}–${pct2(ci[1])}`;

// ───────────────────────────── kamera i podziałka ─────────────────────────────

export const CAM: CameraSpec = { mode: 'ortho', position: [0.4, 0, 30], target: [0.4, 0, 0], viewHeight: 21.6, viewWidth: 23.4 };
/** Pułapki i zadania (niższy obszar sceny): ta sama szerokość, mniej wysokości, podobna liczba pikseli na jednostkę. */
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [0.4, 0.6, 30], target: [0.4, 0.6, 0], viewHeight: 15.4, viewWidth: 23.4 };
/** Wiersz nagłówka w scenach CAM_SMALL. */
export const SMALL_HEAD = 7.6;
export const X0 = -9.6;
export const X1 = 10.4;
export const pX = linearScale(AXIS, [X0, X1]);
const GRID_X: number[] = Array.from({ length: GRID_N }, (_, i) => AXIS[0] + ((AXIS[1] - AXIS[0]) * i) / (GRID_N - 1));
const DX = (X1 - X0) / (GRID_N - 1);

/** Wykres w widoku pojedynczym. */
export const SINGLE = { y0: -4.6, h: 10 };
/** Trzy pasy (płaskie, słabe, mocne) — od góry. */
export const BANDS: ReadonlyArray<{ y0: number; h: number }> = [
  { y0: 1.4, h: 3.2 },
  { y0: -3.4, h: 3.2 },
  { y0: -8.2, h: 3.2 },
];

// ───────────────────────────── taśma ─────────────────────────────

export const TAPE = { y: 9.0, title: 10.05, rowA: 7.95, rowB: 7.25, pitch: 0.4, size: 0.32 };
const tapeX = (i: number): number => -(TAPE.pitch * (N - 1)) / 2 + 0.4 + i * TAPE.pitch;

/** Czy sesja i (od 0) skończyła się awarią. */
export const isCrash = (i: number): boolean => CRASH_AT.includes(i + 1);

/** Klocki taśmy: pierwsze `lit` zapalone; `opacity` — całość (znikanie w widoku pasów). */
export function tapeBlocks(lit: number, opacity = 1): BlockItem[] {
  return Array.from({ length: N }, (_, i) => {
    const on = i < lit;
    const crash = isCrash(i);
    return {
      key: `s${i}`,
      pos: [tapeX(i), TAPE.y, 0] as Vec3,
      size: [TAPE.size, TAPE.size * 1.6, TAPE.size] as Vec3,
      color: on ? (crash ? 'orange' : 'blue') : 'neutral',
      opacity: (on ? 1 : 0.35) * opacity,
      tags: on ? ['tasma', crash ? 'awarie' : 'bez-awarii'] : ['tasma'],
      info: on ? `sesja ${fmtInt(i + 1)}: ${crash ? 'awaria' : 'bez awarii'}` : `sesja ${fmtInt(i + 1)}: jeszcze nie zapalona`,
    };
  });
}

/** Podpisy taśmy: tytuł i liczniki a, b (prior = wirtualne, k awarii w n sesjach). */
export function tapeLabels(prior: Prior | null, k: number, n: number, opacity = 1): LabelItem[] {
  const out: LabelItem[] = [
    { key: 'tasma-tytul', pos: [-10.6, TAPE.title, 0], text: `taśma: ${sesji(N)} nowego buildu, zapalone: ${fmtInt(n)}`, style: 'title', anchor: 'left', opacity, keepLit: true },
  ];
  if (prior) {
    out.push(
      { key: 'licznik-a', pos: [-10.6, TAPE.rowA, 0], text: `a = ${fab(prior.a)} + ${fmtInt(k)} = ${fab(prior.a + k)} (wirtualne awarie + awarie)`, anchor: 'left', color: 'orange', tags: ['awarie'], opacity },
      { key: 'licznik-b', pos: [-10.6, TAPE.rowB, 0], text: `b = ${fab(prior.b)} + ${fmtInt(n - k)} = ${fab(prior.b + n - k)} (wirtualne bez awarii + bez awarii)`, anchor: 'left', color: 'blue', tags: ['bez-awarii'], opacity },
    );
  }
  return out;
}

// ───────────────────────────── wykres krzywych ─────────────────────────────

const curveCache = new Map<string, Float64Array>();
/** Krzywa beta na siatce (pamięć podręczna — klatki animacji nie liczą jej od nowa). */
export function cachedCurve(p: Prior): Float64Array {
  const key = `${p.a}|${p.b}`;
  let c = curveCache.get(key);
  if (!c) {
    if (curveCache.size > 400) curveCache.clear();
    curveCache.set(key, (c = curve(p)));
  }
  return c;
}
/** Największa wysokość krzywej bez punktu w samym zerze (tam krzywa z a < 1 ucieka w nieskończoność). */
const maxOf = (c: Float64Array): number => c.reduce((m, v, i) => (i === 0 ? m : Math.max(m, v)), 0);
/** Podpis na środku odcinka, ale cały w kadrze (szacunek szerokości: ok. 7 px na znak, ok. 29 px na jednostkę). */
const centerIn = (x: number, text: string): number => {
  const half = (text.length * 7 + 10) / 2 / 28;
  return Math.min(12.0 - half, Math.max(-11.2 + half, x));
};

/** Skala wysokości: szczyt przekonania zaktualizowanego albo wstępnego (wstępne najwyżej 2,5 raza wyżej). */
export function scaleFor(post: Prior, prior: Prior | null): number {
  const mp = maxOf(cachedCurve(post));
  const mq = prior ? maxOf(cachedCurve(prior)) : 0;
  return Math.max(mp, Math.min(mq, 2.5 * mp), 1e-9);
}

export interface Chart {
  /** Przyrostek id aktorów (stały między krokami). */
  id: string;
  y0: number;
  h: number;
  yMax: number;
  prior?: Prior | null;
  post?: Prior | null;
  threshold?: number;
  /** Krycie całego wykresu (przejścia). */
  opacity?: number;
  /** Pole na prawo od progu i jego odczyt. */
  fill?: boolean;
  chanceText?: string;
  /** Przedział wiarygodności (pomarańczowy) i Wilsona (szary) — pod osią albo przy podstawie pasa. */
  ci?: [number, number];
  ciText?: string;
  wilson?: [number, number];
  wilsonText?: string;
  /** Podpisy osi x (tylko najniższy pas). */
  xLabels: boolean;
  yTitle?: string;
  title?: string;
  readout?: string;
  guess?: { at: number; text: string };
  /** Odcinki przedziałów pod osią (widok pojedynczy) albo przy podstawie (pasy). */
  under?: boolean;
}

/** Aktory jednego wykresu (osie, krzywe, pole, kreski) i jego podpisy. */
export function chartActors(c: Chart): { actors: ActorSpec[]; labels: LabelItem[] } {
  const op = c.opacity ?? 1;
  const thr = c.threshold ?? OLD;
  const yOf = (v: number): number => c.y0 + Math.min(v / c.yMax, 1.04) * c.h;
  const series: LineSeries[] = [];
  const pts = (p: Prior): Vec3[] => {
    const cv = cachedCurve(p);
    return GRID_X.map((x, i) => [pX(x), yOf(cv[i]), 0.1] as Vec3);
  };
  if (c.prior) series.push({ key: 'wstepne', points: pts(c.prior), color: 'neutral', width: 2, dashed: true, opacity: op, tags: ['wstepne'] });
  if (c.post) series.push({ key: 'zaktualizowane', points: pts(c.post), color: 'orange', width: 2.5, opacity: op, tags: ['zaktualizowane'] });
  series.push({ key: 'prog', points: [[pX(thr), c.y0, 0.15], [pX(thr), c.y0 + c.h, 0.15]], color: 'ink', width: 1.5, opacity: op, tags: ['prog'] });
  if (c.guess) series.push({ key: 'typ', points: [[pX(c.guess.at), c.y0, 0.2], [pX(c.guess.at), c.y0 + c.h * 0.6, 0.2]], color: 'accent', width: 2.5, opacity: op, tags: ['typ'] });
  const lo = c.under ? c.y0 - 2.3 : c.y0 + 0.12;
  if (c.ci) series.push({ key: 'przedzial', points: [[pX(c.ci[0]), lo, 0.25], [pX(Math.min(c.ci[1], AXIS[1])), lo, 0.25]], color: 'orange', width: 5, opacity: op, tags: ['przedzial'] });
  if (c.wilson) series.push({ key: 'wilson', points: [[pX(c.wilson[0]), lo - 1.4, 0.25], [pX(Math.min(c.wilson[1], AXIS[1])), lo - 1.4, 0.25]], color: 'neutral', width: 5, opacity: op, tags: ['wilson'] });

  const fill: BlockItem[] = [];
  if (c.fill && c.post) {
    const cv = cachedCurve(c.post);
    GRID_X.forEach((x, i) => {
      if (x < thr - 1e-12) return;
      const h = Math.max(0.001, yOf(cv[i]) - c.y0);
      fill.push({ key: `f${i}`, pos: [pX(x), c.y0 + h / 2, -0.1], size: [DX * 1.02, h, 0.05], color: 'orangeSoft', opacity: 0.6 * op, tags: ['pole'] });
    });
  }

  const yTicks = niceTicks(0, c.yMax, 2)
    .filter((v) => v > 0 && v <= c.yMax + 1e-9)
    .map((v) => ({ t: v / c.yMax, label: v >= 1 ? fmtInt(v) : fmtNum(v, 2) }));
  const actors: ActorSpec[] = [
    {
      kind: 'axis',
      id: `os-x-${c.id}`,
      from: [X0, c.y0, 0],
      to: [X1, c.y0, 0],
      ticks: axisTicks(AXIS, 6, (v) => fmtPct(v)).map((t) => (c.xLabels ? t : { t: t.t })),
      title: c.xLabels ? 'odsetek awarii nowego buildu' : undefined,
      opacity: op,
    },
    { kind: 'axis', id: `os-y-${c.id}`, from: [X0, c.y0, 0], to: [X0, c.y0 + c.h, 0], ticks: yTicks, title: c.yTitle, tickDir: [-1, 0, 0], opacity: op },
    { kind: 'lines', id: `krzywe-${c.id}`, series },
    { kind: 'blocks', id: `pole-${c.id}`, shape: 'box', items: fill },
  ];

  const labels: LabelItem[] = [];
  const L = (l: LabelItem): void => {
    labels.push({ ...l, key: `${c.id}-${l.key}`, opacity: (l.opacity ?? 1) * op });
  };
  if (c.title) L({ key: 'tytul', pos: [X0 + 0.1, c.y0 + c.h + 0.35, 0.3], text: c.title, style: 'title', anchor: 'left', keepLit: true });
  if (c.under) L({ key: 'prog', pos: [pX(thr) + 0.12, c.y0 + c.h - 0.6, 0.3], text: `próg ${fmtPct(thr, Math.abs(thr * 100 - Math.round(thr * 100)) < 1e-9 ? 0 : 1)}`, style: 'muted', anchor: 'left', tags: ['prog'] });
  if (c.chanceText) L({ key: 'szansa', pos: [X1 + 0.2, c.under ? c.y0 + c.h - 1.6 : c.y0 + c.h * 0.72, 0.3], text: c.chanceText, style: 'value', color: 'orange', anchor: 'right', tags: ['pole'] });
  if (c.readout) L({ key: 'odczyt', pos: [X1 + 0.2, c.y0 + c.h * 0.36, 0.3], text: c.readout, style: 'muted', anchor: 'right', tags: ['zaktualizowane'] });
  if (c.ci && c.ciText && c.under) L({ key: 'przedzial', pos: [centerIn(pX((c.ci[0] + Math.min(c.ci[1], AXIS[1])) / 2), c.ciText), lo - 0.6, 0.3], text: c.ciText, color: 'orange', tags: ['przedzial'] });
  if (c.wilson && c.wilsonText && c.under) L({ key: 'wilson', pos: [centerIn(pX((c.wilson[0] + Math.min(c.wilson[1], AXIS[1])) / 2), c.wilsonText), lo - 2.0, 0.3], text: c.wilsonText, color: 'neutral', tags: ['wilson'] });
  if (c.guess) L({ key: 'typ', pos: [pX(c.guess.at) + 0.15, c.y0 + c.h * 0.55, 0.3], text: c.guess.text, style: 'value', color: 'accent', anchor: 'left', tags: ['typ'] });
  return { actors, labels };
}

/** Legenda kolorów krzywych (prawy górny róg wykresu pojedynczego). */
export function legendLabels(withPrior: boolean, terms: boolean, opacity = 1): LabelItem[] {
  const out: LabelItem[] = [];
  const y = SINGLE.y0 + SINGLE.h;
  if (withPrior) out.push({ key: 'legenda-wstepne', pos: [X1 + 0.2, y + 1.0, 0.3], text: `szara przerywana: ${terms ? 'przekonanie wstępne' : 'przed danymi'}`, style: 'muted', anchor: 'right', tags: ['wstepne'], opacity });
  out.push({ key: 'legenda-zaktualizowane', pos: [X1 + 0.2, y + 0.3, 0.3], text: `pomarańczowa: ${terms ? 'przekonanie zaktualizowane' : 'po danych'}`, style: 'muted', anchor: 'right', tags: ['zaktualizowane'], opacity });
  return out;
}

// ───────────────────────────── pasy ─────────────────────────────

/** Trzy pasy (płaskie / słabe / mocne) i tabela w rogu. */
export function bandsScene(rows: Record<PriorId, Summary>, tableTitle: string, opacity = 1): { actors: ActorSpec[]; labels: LabelItem[]; table: OverlaySpec } {
  const actors: ActorSpec[] = [];
  const labels: LabelItem[] = [];
  PRIOR_IDS.forEach((id, b) => {
    const s = rows[id];
    const band = BANDS[b];
    const c = chartActors({
      id: `p${b}`,
      y0: band.y0,
      h: band.h,
      yMax: scaleFor(s.post, s.prior),
      prior: s.prior,
      post: s.post,
      fill: true,
      ci: s.ci,
      xLabels: b === BANDS.length - 1,
      title: `${PRIOR_NAME[id]}: ${betaText(s.prior)} → ${betaText(s.post)}`,
      chanceText: `szansa > ${fmtPct(OLD)}: ${ch3(s.chance)}`,
      readout: `średnia ${pct2(s.mean)}`,
      opacity,
    });
    actors.push(...c.actors);
    labels.push(...c.labels);
  });
  const table: OverlaySpec = {
    kind: 'table',
    id: 'tabela',
    placement: 'corner',
    title: tableTitle,
    columns: ['średnia', `przedział ${fmtPct(LEVEL)}`, `szansa > ${fmtPct(OLD)}`],
    rows: PRIOR_IDS.map((id) => ({
      header: PRIOR_NAME[id],
      cells: [
        { text: pct2(rows[id].mean), tag: 'zaktualizowane' },
        { text: rangeText(rows[id].ci), tag: 'przedzial' },
        { text: ch3(rows[id].chance), tag: 'pole', strong: true },
      ],
    })),
  };
  return { actors, labels, table };
}
