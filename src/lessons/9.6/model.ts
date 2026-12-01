/**
 * Lekcja 9.6 — dane i rachunki (bez tekstów).
 * Generator lokalny: 240 sesji Areny (po 120 na słabym i mocnym sprzęcie), obiekty (setki) jednostajnie 2–8.
 * Prosta każdej klasy przechodzi przez jej średni czas klatki przy 500 obiektach (świat: 25 / 20 / 16 ms):
 *   mocny: 13 + 0,6 × obiekty, słaby: 15 + 2,0 × obiekty (+ szum 1,2 ms), średni (piaskownica): w połowie drogi.
 * Każda sesja zużywa zawsze tyle samo losowań, więc przełączniki i suwaki nie przestawiają pozostałych kolumn.
 * Kroki 1–2: stałe tabele (8 sesji dwóch buildów; po 4 sesje trzech klas o średnich ze świata).
 */
import type { Env } from '../../engine/types';
import { dummyCode, interactionColumn, linearRegression, type CoefficientRow, type LinearRegressionFit } from '../../stats/models';
import type { Rng } from '../../stats/rng';
import { HARDWARE_SHARES, zoneFrameMs } from '../../world';

export const UNIT = 100;
export const STREAM_DATA = 1;
export const DEFAULT_SEED_96 = 199;
export const OBJ_MIN = 2, OBJ_MAX = 8, MID = 5;
export const WEAK = 0, MIDDLE = 1, STRONG = 2;
export const HW_NAME = ['słaby', 'średni', 'mocny'] as const;
/** Średni czas klatki Areny według klasy sprzętu: 25 / 20 / 16 ms (świat Stacji). */
export const ARENA_MS: readonly number[] = [0, 1, 2].map((h) => zoneFrameMs('arena', h as 0 | 1 | 2));

export const STEP_ORDER = ['kategoria', 'klasy', 'rownolegle', 'interakcja', 'zero', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
/** Wartość w setkach obiektów → liczba obiektów. */
export const objects = (setki: number): number => Math.round(setki * UNIT);

// ───────────── kroki 1–2: stałe tabele ─────────────

/** Krok 1: sesje w kolejności tabeli (naprzemiennie stary / nowy build): czas klatki w Arenie. */
export const BUILD_OLD = [21, 19, 22, 20] as const;
export const BUILD_NEW = [18, 20, 19, 19] as const;
export interface BuildRow { build: 0 | 1; ms: number }
export const BUILD_ROWS: readonly BuildRow[] = BUILD_OLD.flatMap((ms, i) => [{ build: 0 as const, ms }, { build: 1 as const, ms: BUILD_NEW[i] }]);

/** Krok 2: odchylenia sesji od średniej klasy (suma zero), więc średnie klas są dokładnie średnimi ze świata. */
export const CLASS_OFFSETS = [-1, 1, -2, 2] as const;
export interface ClassRow { hw: 0 | 1 | 2; ms: number }
/** Kolejność tabeli: słaby, średni, mocny, słaby, … */
export const CLASS_ROWS: readonly ClassRow[] = CLASS_OFFSETS.flatMap((o) => ([0, 1, 2] as const).map((hw) => ({ hw, ms: ARENA_MS[hw] + o })));

export const meanOf = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

// ───────────── generator 240 sesji ─────────────

export interface Gen { n: number; slopeStrong: number; slopeWeak: number; diff500: number; noise: number; third: boolean }
export const DEFAULT_GEN: Gen = {
  n: 120, slopeStrong: 0.6, slopeWeak: 2.0, diff500: ARENA_MS[WEAK] - ARENA_MS[STRONG], noise: 1.2, third: false,
};

export interface TruthLine { intercept: number; slope: number }
/** Prawdziwe proste generatora (tylko w symulacji) według klasy. */
export function truthLines(g: Gen): TruthLine[] {
  const at500 = [ARENA_MS[STRONG] + g.diff500, ARENA_MS[STRONG] + (g.diff500 * (ARENA_MS[MIDDLE] - ARENA_MS[STRONG])) / (ARENA_MS[WEAK] - ARENA_MS[STRONG]), ARENA_MS[STRONG]];
  const slope = [g.slopeWeak, (g.slopeWeak + g.slopeStrong) / 2, g.slopeStrong];
  return [0, 1, 2].map((h) => ({ slope: slope[h], intercept: at500[h] - MID * slope[h] }));
}

export interface Data { obj: number[]; hw: number[]; ms: number[]; clipped: number }

export function drawData(rng: Rng, g: Gen): Data {
  const lines = truthLines(g), obj: number[] = [], hw: number[] = [], ms: number[] = [];
  let clipped = 0;
  for (let j = 0; j < g.n; j++) {
    for (const h of [WEAK, MIDDLE, STRONG]) {
      const u = rng.float(), e = rng.normal();
      if (h === MIDDLE && !g.third) continue;
      const o = round(OBJ_MIN + (OBJ_MAX - OBJ_MIN) * u, 2);
      let t = round(lines[h].intercept + lines[h].slope * o + g.noise * e, 1);
      if (t < 1) { t = 1; clipped++; }
      obj.push(o); hw.push(h); ms.push(t);
    }
  }
  return { obj, hw, ms, clipped };
}
export const drawMain = (env: Env, g: Partial<Gen> = {}): Data => drawData(env.rng(STREAM_DATA), { ...DEFAULT_GEN, ...g });

// ───────────── dopasowania ─────────────

export interface ModelOpts { inter: boolean; ref: number; centered: boolean }
export const MAIN_OPTS: ModelOpts = { inter: true, ref: STRONG, centered: false };

export interface Model {
  opts: ModelOpts;
  fit: LinearRegressionFit;
  rows: CoefficientRow[];
  /** Klasy z własnymi kolumnami (bez odniesienia) rosnąco, i wszystkie klasy w danych. */
  others: number[];
  groups: number[];
  b0: number; bx: number;
  d: Record<number, number>;
  xd: Record<number, number>;
}

const cache = new WeakMap<object, Map<string, Model>>();
/** Regresja czasu klatki na obiekty, kolumny 0/1 klas (bez odniesienia) i — opcjonalnie — kolumny interakcji. */
export function fitModel(d: Data, o: ModelOpts): Model {
  const key = `${o.inter}|${o.ref}|${o.centered}`;
  let byKey = cache.get(d.ms);
  if (!byKey) { byKey = new Map(); cache.set(d.ms, byKey); }
  const hit = byKey.get(key);
  if (hit) return hit;
  const x = o.centered ? d.obj.map((v) => v - MID) : d.obj;
  const dc = dummyCode(d.hw, o.ref);
  const others = dc.levels.filter((l) => l !== dc.reference).map(Number);
  const cols: ArrayLike<number>[] = [x, ...dc.columns];
  const names = [o.centered ? 'obiekty − 5' : 'obiekty', ...others.map((h) => HW_NAME[h])];
  if (o.inter) { dc.columns.forEach((c, i) => { cols.push(interactionColumn(x, c)); names.push(`obiekty × ${HW_NAME[others[i]]}`); }); }
  const fit = linearRegression(cols, d.ms, { names });
  const c = fit.coefficients, k = others.length;
  const model: Model = {
    opts: o, fit, rows: fit.table, others, groups: dc.levels.map(Number),
    b0: c[0], bx: c[1],
    d: Object.fromEntries(others.map((h, i) => [h, c[2 + i]])),
    xd: o.inter ? Object.fromEntries(others.map((h, i) => [h, c[2 + k + i]])) : Object.fromEntries(others.map((h) => [h, 0])),
  };
  byKey.set(key, model);
  return model;
}

/** Nachylenie klasy (ms na 100 obiektów): odniesienia plus jej współczynnik interakcji. */
export const slopeOf = (m: Model, h: number): number => m.bx + (h === m.opts.ref ? 0 : m.xd[h]);
/** Przewidywanie modelu dla klasy przy `setki` setkach obiektów (liczonych od zera, także gdy model jest wyśrodkowany). */
export function predictAt(m: Model, h: number, setki: number): number {
  const xc = setki - (m.opts.centered ? MID : 0), own = h === m.opts.ref ? 0 : m.d[h] + m.xd[h] * xc;
  return m.b0 + m.bx * xc + own;
}
/** Przewidywanie klasy minus przewidywanie klasy odniesienia przy `setki` setkach obiektów. */
export const gapAt = (m: Model, h: number, setki: number): number => predictAt(m, h, setki) - predictAt(m, m.opts.ref, setki);
/** Prosta klasy w układzie „obiekty od zera”: przesunięcie i nachylenie. */
export function lineOf(m: Model, h: number): TruthLine {
  const slope = slopeOf(m, h);
  return { slope, intercept: predictAt(m, h, 0) };
}
export const rowOf = (m: Model, name: string): CoefficientRow => m.rows.find((r) => r.name === name)!;


// ───────────── pułapka 1: numerowanie klas 0 / 1 / 2 ─────────────

export type Coding = 'dwie' | 'wg-sprzetu' | 'inna';
/** Numery klas (słaby, średni, mocny) w kodowaniu jedną kolumną. */
export const ORDINAL_CODES: Record<'wg-sprzetu' | 'inna', readonly number[]> = { 'wg-sprzetu': [0, 1, 2], inna: [1, 0, 2] };
/**
 * Przewidywania klas z kodowania jedną kolumną: prosta przez trzy średnie klas, ważona udziałami klas w świecie
 * (25 / 45 / 30%). Kodowanie dwiema kolumnami 0/1 odtwarza średnie dokładnie.
 */
export function classPredictions(coding: Coding): number[] {
  if (coding === 'dwie') return [...ARENA_MS];
  const codes = ORDINAL_CODES[coding];
  const f = linearRegression([codes], ARENA_MS, { weights: HARDWARE_SHARES });
  return codes.map((c) => f.coefficients[0] + f.coefficients[1] * c);
}

// ───────────── kroki 1–2: dopasowania na stałych tabelach ─────────────

/** Zaokrąglenie do 2 miejsc tak jak w sicie testów (pół w górę po wartości bezwzględnej). */
export const r2 = (x: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 100 * (1 + Number.EPSILON))) / 100;

/** Krok 1: czas klatki od kolumny „nowy build” (0 / 1). */
export const buildFit = linearRegression([BUILD_ROWS.map((r) => r.build)], BUILD_ROWS.map((r) => r.ms), { names: ['nowy build'] });
/** Krok 2: czas klatki od kolumn „słaby” i „mocny”; średni sprzęt jest kategorią odniesienia. */
const classDummies = dummyCode(CLASS_ROWS.map((r) => r.hw), MIDDLE);
export const classFit = linearRegression(classDummies.columns, CLASS_ROWS.map((r) => r.ms), { names: classDummies.names.map((n) => HW_NAME[Number(n)]) });

/** Wspólna liczba z lekcji 9.4, od której zaczyna się pytanie: „100 obiektów = +1 ms”. */
export const ONE_NUMBER_94 = 1;

/** Przesunięcie prostej wyższej klasy generatora: różnica sprzętów przy x setkach obiektów (prawda, tylko w symulacji). */
export const truthGap = (x: number, g: Gen = DEFAULT_GEN): number => {
  const t = truthLines(g);
  return t[WEAK].intercept + t[WEAK].slope * x - (t[STRONG].intercept + t[STRONG].slope * x);
};
