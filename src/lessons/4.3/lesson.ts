/**
 * LEKCJA 4.3 „Arytmetyka zegarowa” — modulo, NWD, przepełnienie; liczby komputera to zegar 2^32.
 *
 * Układ plików lekcji:
 *   model.ts   — stałe i rachunki (reszta, różnica na zegarze, krok o stałej długości, przepis, drugi odczyt),
 *   scene.ts   — tarcza, duża tarcza 2^32, pasek liczb,
 *   lesson.ts  — stan, osiem kroków, obraz i animacje (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan = faza + krok wskazówki z suwaka (krok 5) + drugi odczyt licznika z generatora lekcji (krok 8).
 * Wszystkie pozostałe liczby są stałe — reszta z dzielenia nie zależy od losowania.
 */
import { mixLabels, phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtInt, fmtList, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { ActorSpec, Env, FormulaTerm, LabelItem, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ADD,
  BIG_SAMPLE,
  CLOCK,
  COUNTER,
  COUNTER_SECONDS,
  DAY,
  OVERFLOW,
  RECIPE,
  SAMPLE,
  STEP_ORDER,
  STRIDE,
  SUB,
  TIMES,
  WORD,
  clockDiff,
  drawReading,
  fmtClockTime,
  gcd,
  lapsOf,
  loopWalk,
  mod,
  visitedCount,
  walk,
  type Reading,
  type StepId,
} from './model';
import {
  CAM_STEPS,
  barActors,
  barWindow,
  bigDialActors,
  dialActors,
  fadeActors,
  klatek,
  label,
  lapTicks,
  miejsc,
  obiegow,
  probek,
  walkArcs,
  walkKinds,
  type BarLook,
  type BigDialLook,
  type DialLook,
  type SlotKind,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stałe przebiegu ─────────────────────────────

const PLACE = mod(SAMPLE, CLOCK);
const LAPS = lapsOf(SAMPLE, CLOCK);
const BIG_LAPS = lapsOf(BIG_SAMPLE, CLOCK);
const BIG_PLACE = mod(BIG_SAMPLE, CLOCK);
const ADD_SUM = ADD.from + ADD.by;
const ADD_PLACE = mod(ADD_SUM, CLOCK);
const DAY_SUM = DAY.start + DAY.duration;
const DAY_END = mod(DAY_SUM, DAY.minutes);
const SUB_RAW = SUB.to - SUB.from;
const SUB_DIFF = clockDiff(SUB.from, SUB.to, CLOCK);
const TIMES_LOOP = loopWalk(TIMES.start, TIMES.a, 0, CLOCK);
const TIMES_LAST = TIMES_LOOP[TIMES_LOOP.length - 2];
const TIMES_PROD = TIMES.a * TIMES_LAST;
const RECIPE_LOOP = loopWalk(RECIPE.start, RECIPE.a, RECIPE.c, CLOCK);
const RECIPE_LEN = RECIPE_LOOP.length - 1;
const RECIPE_LAST = RECIPE_LOOP[RECIPE_LOOP.length - 2];
const RECIPE_RAW = RECIPE.a * RECIPE_LAST + RECIPE.c;
const OV_SUM = OVERFLOW.a + OVERFLOW.b;
const OV_RES = mod(OV_SUM, WORD);
const C_RAW = COUNTER.end - COUNTER.start;
const C_FRAMES = clockDiff(COUNTER.start, COUNTER.end, WORD);
const C_FPS = C_FRAMES / COUNTER_SECONDS;
/** Ile lat licznik potrzebuje na pełny obieg przy tym FPS. */
const LAP_YEARS = WORD / C_FPS / (365 * 86_400);
/** Pełne lata, przez które licznik doszedł od zera do odczytu z pytania (przy tym samym FPS). */
export const UPTIME_YEARS = Math.floor(COUNTER.start / C_FPS / (365 * 86_400));
/** Najmniejszy stan, w który ciąg od RECIPE.start nie trafia (z niego startuje druga pętla). */
export const RECIPE_OTHER = Array.from({ length: CLOCK }, (_, x) => x).find((x) => !RECIPE_LOOP.includes(x)) ?? RECIPE.start;
/** Krok 6: przykład „wolno zawijać przed mnożeniem” — mała liczba i ta sama po jednym obiegu więcej. */
const WRAP_SMALL = 11;
const WRAP_BIG = WRAP_SMALL + CLOCK;
const wrapCalc = (x: number): string => {
  const p = TIMES.a * x;
  return `${n(TIMES.a)} × ${n(x)} = ${n(p)} → ${n(p)} − ${n(p - mod(p, CLOCK))} = ${n(mod(p, CLOCK))}`;
};
/** Górny koniec paska w kroku 7 (trochę za sumą). */
const OV_BAR_HI = 4_600_000_000;
/** Okno paska w kroku 8: tyle wartości po obu stronach przekręcenia. */
const WRAP_WINDOW = 20_000;

const n = fmtInt;
/** „co drugie”, „co czwarte”… (rodzaj nijaki); dalej liczebnik z kropką. */
const ORD = ['', '', 'drugie', 'trzecie', 'czwarte', 'piąte', 'szóste', 'siódme', 'ósme'];
const everyNth = (g: number): string => ORD[g] ?? `${n(g)}.`;

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Krok wskazówki w kroku 5 (suwak „krok”). */
  stride: number;
  /** Drugi odczyt licznika z logu (krok 8) — z generatora lekcji. */
  reading: Reading;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function setup(env: Env): State {
  return { phase: 'pytanie', stride: STRIDE.short, reading: drawReading(env) };
}

// ───────────────────────────── części obrazu ─────────────────────────────

interface Parts {
  title: string;
  dial: DialLook | null;
  big: BigDialLook | null;
  bar: BarLook;
  info: string[];
  caption: string;
}

const lapBar = (lo: number, hi: number, title: string, markers: BarLook['markers'], spans: BarLook['spans']): BarLook => ({ lo, hi, ticks: lapTicks(lo, hi, CLOCK), markers, spans, title });

/** Bufor po wrzuceniu próbek 0…k−1 (k = 0: pusta tarcza). */
function bufferParts(k: number): Parts {
  const last = (p: number): number | null => {
    let v: number | null = null;
    for (let s = p; s < k; s += CLOCK) v = s;
    return v;
  };
  const count = (p: number): number => (p < k ? Math.floor((k - 1 - p) / CLOCK) + 1 : 0);
  const v = Math.max(0, k - 1);
  const full = lapsOf(v, CLOCK) * CLOCK;
  const dial: DialLook = {
    m: CLOCK,
    kind: (p) => (count(p) === 0 ? 'pusty' : count(p) === 1 ? 'odwiedzony' : 'powtorka'),
    inner: (p) => {
      const x = last(p);
      return x === null ? null : n(x);
    },
    hand: k > 0 ? mod(k - 1, CLOCK) : 0,
    arcs: [],
    info: (p) => {
      const x = last(p);
      return x === null ? `miejsce ${n(p)}: puste` : `miejsce ${n(p)}: próbka ${n(x)}${count(p) > 1 ? ` (nadpisała próbkę ${n(x - CLOCK)})` : ''}`;
    },
  };
  const bar = lapBar(
    0,
    3 * CLOCK,
    'numer próbki',
    k > 0 ? [{ key: 'liczba', v, text: `próbka ${n(v)}`, color: 'accent' }] : [],
    k > 0 ? [
      { key: 'obiegi', from: 0, to: full, color: 'blue' },
      { key: 'reszta', from: full, to: v, color: 'accent' },
    ] : [],
  );
  return { title: '', dial, big: null, bar, info: [], caption: '' };
}

/** Skoki co `stride` od 0: `jumps` skoków, ostatni w kolorze bieżącego kroku. */
function strideParts(stride: number, jumps: number): Parts {
  const path = walk(0, 1, stride, CLOCK, jumps);
  const kinds = walkKinds(path, CLOCK);
  const total = jumps * stride;
  const w = barWindow(total, CLOCK);
  const dial: DialLook = { m: CLOCK, kind: kinds, hand: path[path.length - 1], arcs: walkArcs(path, 1) };
  const bar = lapBar(
    w.lo,
    w.hi,
    'droga wskazówki (suma skoków)',
    jumps > 0 ? [{ key: 'liczba', v: total, text: `${n(jumps)} × ${n(stride)} = ${n(total)}`, color: 'accent' }] : [],
    jumps > 0 ? [{ key: 'obiegi', from: w.lo, to: total, color: 'blue' }] : [],
  );
  return { title: `skoki co ${n(stride)} od miejsca 0`, dial, big: null, bar, info: [], caption: '' };
}

/** Wspólne dzielniki dwóch liczb, rosnąco. */
const commonDivisors = (a: number, b: number): number[] => Array.from({ length: gcd(a, b) }, (_, i) => i + 1).filter((d) => a % d === 0 && b % d === 0);

function parts(s: State): Parts {
  switch (s.phase) {
    case 'pytanie': {
      const p = bufferParts(0);
      return { ...p, title: `tarcza: ${miejsc(CLOCK)}, od 0 do ${n(CLOCK - 1)}`, caption: `Tarcza o ${n(CLOCK)} miejscach i pasek liczb. Na razie wskazówka stoi w 0.` };
    }
    case 'bufor': {
      const p = bufferParts(SAMPLE + 1);
      return {
        ...p,
        title: `bufor kołowy: próbki 0–${n(SAMPLE)} na ${n(CLOCK)} miejscach`,
        info: [`próbka ${n(SAMPLE)} → miejsce ${n(PLACE)}`, `${obiegow(LAPS)} + reszta ${n(PLACE)}`, 'pomarańczowe: próbki nadpisane'],
        caption: 'W klockach: numer próbki, która tam leży. Pomarańczowe klocki dostały drugą próbkę i straciły pierwszą. Na pasku: pełny obieg na niebiesko, reszta w kolorze wyróżnienia.',
      };
    }
    case 'tysiac': {
      const w = barWindow(BIG_SAMPLE, CLOCK);
      const full = BIG_LAPS * CLOCK;
      const dial: DialLook = {
        m: CLOCK,
        kind: (p) => (p === BIG_PLACE ? 'biezacy' : 'pusty'),
        inner: (p) => (p === BIG_PLACE ? n(BIG_SAMPLE) : null),
        hand: BIG_PLACE,
        arcs: [],
      };
      return {
        title: `próbka ${n(BIG_SAMPLE)} na tarczy ${n(CLOCK)}`,
        dial,
        big: null,
        bar: lapBar(w.lo, w.hi, 'numer próbki (ostatnie obiegi)', [
          { key: 'liczba', v: BIG_SAMPLE, text: `próbka ${n(BIG_SAMPLE)}`, color: 'accent' },
          { key: 'obiegi-koniec', v: full, text: `${n(BIG_LAPS)} × ${n(CLOCK)} = ${n(full)}`, color: 'blue', row: 1 },
        ], [
          { key: 'obiegi', from: w.lo, to: full, color: 'blue' },
          { key: 'reszta', from: full, to: BIG_SAMPLE, color: 'accent' },
        ]),
        info: [`próbka ${n(BIG_SAMPLE)} → miejsce ${n(BIG_PLACE)}`, `${obiegow(BIG_LAPS)} + reszta ${n(BIG_PLACE)}`],
        caption: `Pasek pokazuje tylko ostatnie obiegi przed próbką ${n(BIG_SAMPLE)}. Odcinek w kolorze wyróżnienia to reszta — tyle miejsc za ostatnim pełnym obiegiem.`,
      };
    }
    case 'dodawanie': {
      const dial: DialLook = { m: CLOCK, kind: (p): SlotKind => (p === ADD_PLACE ? 'biezacy' : p === ADD.from ? 'odwiedzony' : 'pusty'), hand: ADD_PLACE, arcs: [{ key: 'a0', from: ADD.from, to: ADD_PLACE, color: 'accent' }] };
      return {
        title: `dodawanie: ${n(ADD.from)} + ${n(ADD.by)} na zegarze ${n(CLOCK)}`,
        dial,
        big: null,
        bar: lapBar(0, 3 * CLOCK, 'liczba przed zawinięciem', [
          { key: 'start', v: ADD.from, text: `start ${n(ADD.from)}`, color: 'blue' },
          { key: 'liczba', v: ADD_SUM, text: `${n(ADD.from)} + ${n(ADD.by)} = ${n(ADD_SUM)}`, color: 'accent', row: 1 },
        ], [{ key: 'reszta', from: ADD.from, to: ADD_SUM, color: 'accent' }]),
        info: [`${n(ADD.from)} + ${n(ADD.by)} = ${n(ADD_SUM)} → miejsce ${n(ADD_PLACE)}`, `doba: minuta ${n(DAY.start)} + ${n(DAY.duration)} → ${fmtClockTime(DAY_END)}`],
        caption: `Łuk ze strzałką: przeskok o ${n(ADD.by)} miejsca przez zero. Na pasku ta sama droga bez zawijania.`,
      };
    }
    case 'odejmowanie': {
      const dial: DialLook = { m: CLOCK, kind: (p): SlotKind => (p === SUB.to ? 'biezacy' : p === SUB.from ? 'odwiedzony' : 'pusty'), hand: SUB.to, arcs: [{ key: 'a0', from: SUB.from, to: SUB.to, color: 'accent' }] };
      return {
        title: `odejmowanie: od miejsca ${n(SUB.from)} do miejsca ${n(SUB.to)}`,
        dial,
        big: null,
        bar: lapBar(-CLOCK, 2 * CLOCK, 'liczba (także ujemna)', [
          { key: 'ujemna', v: SUB_RAW, text: `${n(SUB.to)} − ${n(SUB.from)} = ${n(SUB_RAW)}`, color: 'orange' },
          { key: 'liczba', v: SUB_DIFF, text: `${n(SUB_RAW)} + ${n(CLOCK)} = ${n(SUB_DIFF)}`, color: 'accent', row: 1 },
        ], [{ key: 'obieg', from: SUB_RAW, to: SUB_DIFF, color: 'orange' }]),
        info: [`od ${n(SUB.from)} do ${n(SUB.to)}: ${probek(SUB_DIFF)}`, `${n(SUB_RAW)} i ${n(SUB_DIFF)}: ta sama wskazówka`],
        caption: `Na pasku ${n(SUB_RAW)} i ${n(SUB_DIFF)} dzieli dokładnie jeden obieg (pomarańczowy odcinek), więc na tarczy wskazują to samo miejsce.`,
      };
    }
    case 'krok': {
      const k = visitedCount(s.stride, CLOCK);
      const g = gcd(s.stride, CLOCK);
      const p = strideParts(s.stride, k);
      return {
        ...p,
        info: [`krok ${n(s.stride)}: ${miejsc(k)}`, `NWD(${n(s.stride)}, ${n(CLOCK)}) = ${n(g)}`, `${n(CLOCK)} / ${n(g)} = ${n(k)}`],
        caption: `Niebieskie klocki: miejsca, w które trafiła wskazówka. Pomarańczowy: miejsce 0, do którego wróciła ${k === 1 ? 'od razu' : `po ${fmtCount(k, 'skoku', 'skokach', 'skokach')}`}. Łuk w kolorze wyróżnienia to ostatni skok.`,
      };
    }
    case 'mnozenie': {
      const path = RECIPE_LOOP;
      const dial: DialLook = { m: CLOCK, kind: walkKinds(path, CLOCK), hand: path[path.length - 1], arcs: walkArcs(path, 1) };
      const w = barWindow(RECIPE_RAW, CLOCK);
      return {
        title: `przepis: (${n(RECIPE.a)} × stan + ${n(RECIPE.c)}) modulo ${n(CLOCK)}, od ${n(RECIPE.start)}`,
        dial,
        big: null,
        bar: lapBar(w.lo, w.hi, 'liczba przed zawinięciem (ostatni krok)', [
          { key: 'liczba', v: RECIPE_RAW, text: `${n(RECIPE.a)} × ${n(RECIPE_LAST)} + ${n(RECIPE.c)} = ${n(RECIPE_RAW)}`, color: 'accent' },
        ], [{ key: 'obiegi', from: w.lo, to: RECIPE_RAW, color: 'blue' }]),
        info: [`pętla: ${n(RECIPE_LEN)} z ${miejsc(CLOCK)}`, `razy ${n(TIMES.a)} od ${n(TIMES.start)}: ${TIMES_LOOP.map(n).join(', ')}`],
        caption: `Niebieskie klocki: stany ciągu od ${n(RECIPE.start)}. Wygaszone: stany, w które ciąg od ${n(RECIPE.start)} nigdy nie trafia — tworzą osobną pętlę (np. od ${n(RECIPE_OTHER)}). Pomarańczowy: ${n(RECIPE_LOOP[RECIPE_LOOP.length - 1])}, gdzie pętla się zamyka.`,
      };
    }
    case 'komputer':
      return {
        title: `zegar liczby 32-bitowej: ${n(WORD)} wartości`,
        dial: null,
        big: bigLook(OVERFLOW.a, OVERFLOW.b, `start ${n(OVERFLOW.a)}`, `wynik ${n(OV_RES)}`),
        bar: overflowBar(),
        info: [],
        caption: `Wskazówka startuje w niebieskim położeniu i przechodzi przez zero (pomarańczowa kreska u góry). Łuk w kolorze wyróżnienia to dodane ${n(OVERFLOW.b)}.`,
      };
    case 'odpowiedz':
      return {
        title: `licznik klatek: ${fmtClockTime(COUNTER.startMin)} i ${fmtClockTime(COUNTER.endMin)}`,
        dial: null,
        big: bigLook(COUNTER.start, C_FRAMES, `${fmtClockTime(COUNTER.startMin)}: ${n(COUNTER.start)}`, `${fmtClockTime(COUNTER.endMin)}: ${n(COUNTER.end)}`),
        bar: wrapBar(),
        info: [],
        caption: `Na tarczy obie wskazówki stoją tuż obok zera: ${klatek(C_FRAMES)} to drobny ułamek obiegu. Pasek u dołu powiększa okolicę zera.`,
      };
  }
}

function bigLook(start: number, travelled: number, startText: string, endText: string): BigDialLook {
  return { word: WORD, start, end: mod(start + travelled, WORD), travelled, startText, endText, zeroText: `0 (= ${n(WORD)})` };
}

function overflowBar(): BarLook {
  const ticks: BarLook['ticks'] = [{ v: 0, label: '0' }, { v: WORD, label: n(WORD) }];
  for (let v = 1e9; v < OV_BAR_HI; v += 1e9) ticks.push({ v });
  return {
    lo: 0,
    hi: OV_BAR_HI,
    ticks,
    title: 'liczba bez zawijania',
    markers: [
      { key: 'start', v: OVERFLOW.a, text: n(OVERFLOW.a), color: 'blue' },
      { key: 'suma', v: OV_SUM, text: `suma ${n(OV_SUM)}`, color: 'orange', row: 1 },
      { key: 'liczba', v: OV_RES, text: `wynik ${n(OV_RES)}`, color: 'accent' },
    ],
    spans: [
      { key: 'obiegi', from: OVERFLOW.a, to: WORD, color: 'blue' },
      { key: 'reszta', from: WORD, to: OV_SUM, color: 'orange' },
      { key: 'wynik', from: 0, to: OV_RES, color: 'accent' },
    ],
  };
}

/** Pasek kroku 8: okolica przekręcenia; liczby po lewej stronie zera to wartości tuż przed 4 294 967 296. */
function wrapBar(): BarLook {
  const rel = (v: number): number => (v > WORD / 2 ? v - WORD : v);
  const ticks: BarLook['ticks'] = [];
  for (let v = -WRAP_WINDOW; v <= WRAP_WINDOW; v += WRAP_WINDOW / 4) ticks.push(v % WRAP_WINDOW === 0 ? { v, label: n(mod(v, WORD)) } : { v });
  return {
    lo: -WRAP_WINDOW,
    hi: WRAP_WINDOW,
    ticks,
    title: 'wartość licznika w okolicy przekręcenia',
    markers: [
      { key: 'start', v: rel(COUNTER.start), text: `start ${n(COUNTER.start)}`, color: 'blue' },
      { key: 'przekrecenie', v: 0, text: 'przekręcenie', color: 'orange', row: 1 },
      { key: 'liczba', v: rel(COUNTER.end), text: `koniec ${n(COUNTER.end)}`, color: 'accent' },
    ],
    spans: [{ key: 'wynik', from: rel(COUNTER.start), to: rel(COUNTER.end), color: 'accent' }],
  };
}

const INFO_X = 1.2;
const INFO_Y = [6.6, 5.6, 4.6];

function textLabels(p: Parts): LabelItem[] {
  return [
    label('tytul', [0, 10.3, 0.3], p.title, { style: 'title', keepLit: true }),
    ...p.info.map((t, i) => label(`info${i}`, [INFO_X, INFO_Y[i], 0.3], t, { anchor: 'left', style: i === 0 ? 'value' : 'normal', keepLit: true })),
  ];
}

function compose(p: Parts, o: { dial?: number; big?: number; bar?: number; labels?: LabelItem[] } = {}): SceneSpec {
  const actors: ActorSpec[] = [];
  if (p.dial) actors.push(...dialActors(p.dial, undefined, o.dial ?? 1));
  if (p.big) actors.push(...bigDialActors(p.big, o.big ?? 1));
  actors.push(...barActors(p.bar, o.bar ?? 1));
  actors.push({ kind: 'labels', id: 'podpisy', items: o.labels ?? textLabels(p) });
  return { camera: CAM_STEPS, actors, caption: p.caption };
}

function view(s: State): SceneSpec {
  return compose(parts(s));
}

// ───────────────────────────── animacje ─────────────────────────────

/** Krok 1: próbki 0…21 wpadają po kolei do bufora. */
function bufferFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const k = Math.min(SAMPLE + 1, Math.floor(((SAMPLE + 1) * Math.max(0, t - 0.04)) / 0.86));
  const p = bufferParts(k);
  const from = textLabels(parts(prev));
  const to = textLabels(parts(next));
  return compose({ ...p, caption: 'Próbki wpadają do bufora jedna po drugiej.' }, { labels: mixLabels(from, to.slice(0, 1), phase(t, 0, 0.1)) });
}

const STRIDE_CACHE = new Map<string, { from: LabelItem[]; to: LabelItem[] }>();

/** Krok 5: najpierw skoki co 3 (cały zegar), potem co krok z suwaka (domyślnie 4). */
function strideFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const key = `${prev.phase}-${next.stride}`;
  let cached = STRIDE_CACHE.get(key);
  if (!cached) {
    cached = { from: textLabels(parts(prev)), to: textLabels(parts(next)) };
    STRIDE_CACHE.set(key, cached);
  }
  const full = visitedCount(STRIDE.full, CLOCK);
  const k = visitedCount(next.stride, CLOCK);
  const first = t < 0.58;
  const jumps = first ? Math.min(full, Math.floor((full * Math.max(0, t - 0.04)) / 0.5)) : Math.min(k, Math.floor((k * Math.max(0, t - 0.62)) / 0.33));
  const p = strideParts(first ? STRIDE.full : next.stride, jumps);
  const title = label('tytul', [0, 10.3, 0.3], p.title, { style: 'title', keepLit: true });
  const labels = t < 0.1 ? mixLabels(cached.from, [title], phase(t, 0, 0.1)) : t > 0.9 ? mixLabels([title], cached.to, phase(t, 0.9, 1)) : [title];
  return compose({ ...p, caption: 'Wskazówka skacze o stałą liczbę miejsc.' }, { labels });
}

/** Krok 7: mała tarcza gaśnie, na dużej wskazówka przechodzi przez zero. */
function overflowFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const a = parts(prev);
  const b = parts(next);
  const fadeIn = phase(t, 0, 0.2);
  const travelled = OVERFLOW.b * phase(t, 0.25, 0.9);
  const now = mod(OVERFLOW.a + travelled, WORD);
  const big = { ...bigLook(OVERFLOW.a, travelled, `start ${n(OVERFLOW.a)}`, `teraz ${n(Math.round(now))}`) };
  const actors: ActorSpec[] = [];
  if (a.dial) actors.push(...fadeActors(dialActors(a.dial), 1 - fadeIn));
  actors.push(...bigDialActors(big, phase(t, 0.2, 0.35)));
  actors.push(...(t < 0.5 ? barActors(a.bar, 1 - phase(t, 0, 0.2)) : barActors(b.bar, phase(t, 0.85, 1))));
  actors.push({ kind: 'labels', id: 'podpisy', items: mixLabels(textLabels(a), textLabels(b), fadeIn) });
  return { camera: CAM_STEPS, actors, caption: 'Dodajemy pół miliarda do liczby blisko końca zakresu.' };
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (lbl: string, value: number, text: string = n(value), tag?: string): FormulaTerm => ({ label: lbl, value, text, ...(tag ? { tag } : {}) });

function bufferFormulas(): LiveFormula[] {
  return [
    {
      result: term('miejsce w buforze', PLACE, n(PLACE), 'biezacy'),
      expr: [term('numer próbki', SAMPLE, n(SAMPLE), 'liczba'), '−', term('zegar', CLOCK), '×', term('liczba pełnych obiegów', LAPS, n(LAPS), 'obiegi')],
      note: `Zapis krótki: ${n(SAMPLE)} modulo ${n(CLOCK)} = ${n(PLACE)}.`,
    },
  ];
}

function bigSampleFormulas(): LiveFormula[] {
  return [
    {
      result: term('numer próbki podzielony przez zegar', BIG_SAMPLE / CLOCK, fmtNum(BIG_SAMPLE / CLOCK, 2)),
      expr: [term('numer próbki', BIG_SAMPLE, n(BIG_SAMPLE), 'liczba'), '/', term('zegar', CLOCK)],
      note: `Pełnych obiegów jest ${n(BIG_LAPS)}: liczymy tylko część przed przecinkiem.`,
    },
    {
      result: term('miejsce w buforze', BIG_PLACE, n(BIG_PLACE), 'reszta'),
      expr: [term('numer próbki', BIG_SAMPLE, n(BIG_SAMPLE), 'liczba'), '−', term('zegar', CLOCK), '×', term('liczba pełnych obiegów', BIG_LAPS, n(BIG_LAPS), 'obiegi')],
    },
  ];
}

function addFormulas(): LiveFormula[] {
  return [
    {
      result: term('nowe miejsce', ADD_PLACE, n(ADD_PLACE), 'biezacy'),
      expr: [term('miejsce startu', ADD.from, n(ADD.from), 'start'), '+', term('liczba próbek dalej', ADD.by), '−', term('zegar', CLOCK)],
      note: 'Dodajemy zwyczajnie; suma przekroczyła zegar raz, więc odejmujemy jeden obieg.',
    },
    {
      result: term('minuta końca sesji', DAY_END, n(DAY_END)),
      expr: [term(`minuta startu (${fmtClockTime(DAY.start)})`, DAY.start), '+', term('długość sesji w minutach', DAY.duration), '−', term('minuty doby', DAY.minutes)],
      note: `Minuta ${n(DAY_END)} to godzina ${fmtClockTime(DAY_END)} następnego dnia.`,
    },
  ];
}

function subFormulas(): LiveFormula[] {
  return [
    {
      result: term('liczba próbek między miejscami', SUB_DIFF, n(SUB_DIFF), 'biezacy'),
      expr: [term('miejsce końca', SUB.to), '−', term('miejsce startu', SUB.from, n(SUB.from), 'odwiedzony'), '+', term('zegar', CLOCK, n(CLOCK), 'obieg')],
      note: `Samo odejmowanie daje ${n(SUB_RAW)}; dodany obieg zamienia to na miejsce na tarczy.`,
    },
  ];
}

function strideFormulas(s: State): LiveFormula[] {
  const g = gcd(s.stride, CLOCK);
  const k = visitedCount(s.stride, CLOCK);
  return [
    {
      result: term('liczba odwiedzonych miejsc', k, n(k), 'odwiedzony'),
      expr: [term('zegar', CLOCK), '/', term(`NWD(krok ${n(s.stride)}, zegar)`, g)],
      note: `Wspólne dzielniki ${n(s.stride)} i ${n(CLOCK)}: ${fmtList(commonDivisors(s.stride, CLOCK).map(n))}. Największy z nich to NWD.`,
    },
  ];
}

function multFormulas(): LiveFormula[] {
  return [
    {
      result: term(`ostatni krok „razy ${n(TIMES.a)}”`, TIMES.start, n(TIMES.start)),
      expr: [term('mnożnik', TIMES.a), '×', term('stan', TIMES_LAST), '−', term(`${obiegow(lapsOf(TIMES_PROD, CLOCK))} zegara`, lapsOf(TIMES_PROD, CLOCK) * CLOCK)],
      note: `Pętla „razy ${n(TIMES.a)}” od ${n(TIMES.start)}: ${TIMES_LOOP.map(n).join(' → ')}.`,
    },
    {
      result: term('część zegara w pętli', RECIPE_LEN / CLOCK, fmtPct(RECIPE_LEN / CLOCK), 'odwiedzony'),
      expr: [term('długość pętli', RECIPE_LEN, n(RECIPE_LEN), 'odwiedzony'), '/', term('zegar', CLOCK, n(CLOCK), 'tarcza')],
      note: `Przepis od ${n(RECIPE.start)}: ${RECIPE_LOOP.map(n).join(' → ')}.`,
    },
  ];
}

function overflowFormulas(): LiveFormula[] {
  return [
    {
      result: term('wynik w liczbie 32-bitowej', OV_RES, n(OV_RES), 'koniec'),
      expr: [term('pierwsza liczba', OVERFLOW.a, n(OVERFLOW.a), 'start'), '+', term('druga liczba', OVERFLOW.b), '−', term('zegar liczby 32-bitowej', WORD, n(WORD), 'zero')],
      note: 'Suma przekracza zakres raz, więc zostaje reszta po odjęciu jednego obiegu; licznik klienta nie zgłasza przy tym błędu.',
    },
  ];
}

function answerFormulas(s: State): LiveFormula[] {
  const r = s.reading;
  const raw = r.end - r.start;
  const frames = clockDiff(r.start, r.end, WORD);
  return [
    {
      result: term('liczba klatek', C_FRAMES, n(C_FRAMES), 'luk'),
      expr: [term(`licznik o ${fmtClockTime(COUNTER.endMin)}`, COUNTER.end, n(COUNTER.end), 'koniec'), '−', term(`licznik o ${fmtClockTime(COUNTER.startMin)}`, COUNTER.start, n(COUNTER.start), 'start'), '+', term('zegar licznika', WORD, n(WORD), 'zero')],
      note: `Samo odejmowanie daje ${n(C_RAW)}; dodany obieg to „modulo ${n(WORD)}”.`,
    },
    {
      result: term('średni FPS', C_FPS, fmtNum(C_FPS, 1)),
      expr: [term('liczba klatek', C_FRAMES, n(C_FRAMES), 'luk'), '/', term('czas w sekundach', COUNTER_SECONDS)],
    },
    {
      result: term('klatki w drugim oknie z logu', frames, n(frames)),
      expr: [term('licznik na końcu okna', r.end), '−', term('licznik na początku okna', r.start), '+', term('zegar licznika', WORD)],
      note: `Odczyty wylosowane generatorem kompendium (kliknij „Nowe ziarno” pod sceną, a dostaniesz inne). Samo odejmowanie daje ${n(raw)}.`,
    },
  ];
}

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_PLACE = '4.3-p-tysiac';
export const PREDICT_STRIDE = '4.3-p-krok';
const BIG_FRACTION = BIG_SAMPLE / CLOCK - BIG_LAPS;

const predictPlace: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_PLACE,
  title: `miejsce próbki ${n(BIG_SAMPLE)}`,
  prompt: `Bufor ma ${miejsc(CLOCK)}, od 0 do ${n(CLOCK - 1)}; próbka 0 trafia na miejsce 0, a po miejscu ${n(CLOCK - 1)} następna wraca na 0.\n\n**W którym miejscu bufora wyląduje próbka numer ${n(BIG_SAMPLE)}?**`,
  input: { type: 'number', min: 0, max: BIG_SAMPLE, format: (v) => fmtNum(v, 2) },
  hints: [
    'Nie przewijaj próbek jedna po drugiej. Pomyśl, ile pełnych obiegów tarczy mieści się w tej liczbie.',
    `Jeden pełny obieg to ${probek(CLOCK)}. Policz, ile całych obiegów się mieści, i ile próbek to zajmuje.`,
    `${n(BIG_SAMPLE)} / ${n(CLOCK)} = ${fmtNum(BIG_SAMPLE / CLOCK, 1)}, więc pełnych obiegów jest ${n(BIG_LAPS)}. ${n(BIG_LAPS)} × ${n(CLOCK)} = ${n(BIG_LAPS * CLOCK)}, a ${n(BIG_SAMPLE)} − ${n(BIG_LAPS * CLOCK)} = ${n(BIG_PLACE)}.`,
  ],
  explanation: `Miejsce = numer próbki − zegar × liczba pełnych obiegów = ${n(BIG_SAMPLE)} − ${n(CLOCK)} × ${n(BIG_LAPS)} = ${n(BIG_PLACE)}.`,
  reveal(answer) {
    const a = Number(answer);
    const truth = `miejsce ${n(BIG_PLACE)}`;
    const calc = `${n(BIG_SAMPLE)} − ${n(CLOCK)} × ${n(BIG_LAPS)} = ${n(BIG_PLACE)}`;
    if (a === BIG_PLACE) return { truthText: truth, verdict: 'trafione', comment: `Tak: ${obiegow(BIG_LAPS)} ${verbFor(BIG_LAPS, 'zajmuje', 'zajmują', 'zajmuje')} ${probek(BIG_LAPS * CLOCK)}, zostaje ${calc}.` };
    if (a === BIG_LAPS) return { truthText: truth, verdict: 'daleko', comment: `${n(BIG_LAPS)} to liczba pełnych obiegów, a pytanie jest o miejsce. Pełne obiegi wracają wskazówkę na start, więc liczy się to, co zostaje: ${calc}.` };
    if (Math.abs(a - BIG_SAMPLE / CLOCK) < 1e-9 || a === Math.round(BIG_FRACTION * 10)) {
      return { truthText: truth, verdict: 'daleko', comment: `${n(BIG_SAMPLE)} / ${n(CLOCK)} = ${fmtNum(BIG_SAMPLE / CLOCK, 2)}, ale część po przecinku to nie reszta. Ułamek ${fmtNum(BIG_FRACTION, 2)} mówi, jaką część obiegu przeszła wskazówka: ${fmtNum(BIG_FRACTION, 2)} × ${n(CLOCK)} = ${n(BIG_PLACE)}. Reszta to ${calc}.` };
    }
    return { truthText: truth, verdict: 'daleko', comment: `Odejmij pełne obiegi: ${obiegow(BIG_LAPS)} to ${probek(BIG_LAPS * CLOCK)}, zostaje ${calc}.` };
  },
  samples: { correct: BIG_PLACE, wrong: BIG_LAPS },
};

const S6 = STRIDE.predict;
const S6_K = visitedCount(S6, CLOCK);
const S6_G = gcd(S6, CLOCK);
const S6_PATH = walk(0, 1, S6, CLOCK, S6_K - 1);

const predictStride: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_STRIDE,
  title: `krok ${n(S6)} na zegarze ${n(CLOCK)}`,
  prompt: `Wskazówka startuje w 0 i skacze co ${n(S6)} miejsc na zegarze ${n(CLOCK)}: 0, ${n(S6)}, ${n(2 * S6)}, potem ${n(3 * S6)} zawija się i tak dalej.\n\n**Ile różnych miejsc odwiedzi, zanim wróci do 0?** Wliczamy samo 0.`,
  input: { type: 'number', min: 1, max: CLOCK, step: 1, format: (v) => miejsc(v) },
  hints: [
    'Zapisz kilka pierwszych miejsc i zawijaj. Zobacz, czy trafiasz w miejsca nieparzyste.',
    `Zarówno krok, jak i zegar są parzyste. Suma liczb parzystych jest parzysta, a odjęcie ${n(CLOCK)} parzystości nie zmienia.`,
    `Wskazówka trafia tylko w miejsca parzyste: ${S6_PATH.map(n).join(', ')} i wraca do 0. Miejsc parzystych na zegarze ${n(CLOCK)} jest ${n(CLOCK / 2)}.`,
  ],
  explanation: `Liczba odwiedzonych miejsc = zegar / NWD(krok, zegar) = ${n(CLOCK)} / NWD(${n(S6)}, ${n(CLOCK)}) = ${n(CLOCK)} / ${n(S6_G)} = ${n(S6_K)}.`,
  reveal(answer) {
    const a = Math.round(Number(answer));
    const truth = miejsc(S6_K);
    const calc = `${n(CLOCK)} / ${n(S6_G)} = ${n(S6_K)}`;
    if (a === S6_K) return { truthText: truth, verdict: 'trafione', comment: `Tak: ${n(S6)} i ${n(CLOCK)} dzielą się przez ${n(S6_G)}, więc wskazówka trafia tylko w co ${everyNth(S6_G)} miejsce: ${calc}. Ustaw suwak na ${n(S6)} i sprawdź na tarczy.` };
    if (a === Math.floor(CLOCK / S6)) return { truthText: truth, verdict: 'daleko', comment: `To ${n(CLOCK)} / ${n(S6)} zaokrąglone w dół — tyle skoków mieści się w jednym obiegu. Ale wskazówka nie kończy na jednym obiegu: zawija i trafia w nowe miejsca. Liczy się wspólny dzielnik kroku i zegara (${n(S6_G)}), a nie sam krok: ${calc}. Ustaw suwak na ${n(S6)} i policz klocki.` };
    if (a === CLOCK) return { truthText: truth, verdict: 'daleko', comment: `Kusi, bo ${n(S6)} nie dzieli ${n(CLOCK)}. Ale liczy się wspólny dzielnik: obie liczby są parzyste, więc miejsca nieparzyste nigdy nie wypadną. ${calc}. Ustaw suwak na ${n(S6)} i policz klocki.` };
    return { truthText: truth, verdict: 'daleko', comment: `Krok i zegar dzielą się przez ${n(S6_G)}: ${calc}. Ustaw suwak na ${n(S6)} i policz niebieskie klocki.` };
  },
  samples: { correct: S6_K, wrong: CLOCK },
};

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

const pathText = (from: number, steps: number): string => Array.from({ length: steps + 1 }, (_, i) => n(mod(from + i, CLOCK))).join(' → ');

function strideWhat(s: State): string {
  const full = visitedCount(STRIDE.full, CLOCK);
  const k = visitedCount(s.stride, CLOCK);
  const g = gcd(s.stride, CLOCK);
  const places = walk(0, 1, s.stride, CLOCK, k - 1).sort((x, y) => x - y);
  const second =
    k === CLOCK
      ? `Potem co ${n(s.stride)}: też obchodzi wszystkie ${miejsc(CLOCK)}, zanim wróci do 0.`
      : `Potem co ${n(s.stride)}: wraca do 0 już po ${fmtCount(k, 'skoku', 'skokach', 'skokach')} i ${k === 1 ? 'nie odwiedza żadnego innego miejsca' : `odwiedza tylko ${miejsc(k)}: ${fmtList(places.map(n))}`}. Pomarańczowy klocek 0 to powrót.`;
  return `Wskazówka startuje w 0 i skacze co ${n(STRIDE.full)}: obchodzi wszystkie ${miejsc(full)} i dopiero potem wraca do 0. ${second}\n\nDecyduje [[największy wspólny dzielnik]] (greatest common divisor (gcd), w skrócie NWD): największa liczba, przez którą dzielą się bez reszty obie — krok i zegar. Tu NWD(${n(s.stride)}, ${n(CLOCK)}) = ${n(g)}, więc liczba odwiedzonych miejsc = ${n(CLOCK)} / ${n(g)} = ${n(k)}. Suwakiem pod kartą zmienisz krok.`;
}

function strideWhy(s: State): string {
  const g = gcd(s.stride, CLOCK);
  const lead =
    g === 1
      ? `Przy kroku ${n(s.stride)} NWD wynosi 1, więc wskazówka obchodzi cały zegar. Ustaw krok parzysty, a połowa miejsc zgaśnie.`
      : `Wskazówka trafia tylko w wielokrotności NWD — tu w co ${everyNth(g)} miejsce. Cały zegar obchodzi tylko krok, który z zegarem nie ma wspólnego dzielnika poza 1.`;
  return `${lead} Ta reguła zdecyduje w lekcji 4.4, czy generator przejdzie przez wszystkie stany. Na razie wskazówka tylko dodawała; w następnym kroku zacznie mnożyć.`;
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'bufor',
    title: 'Bufor kołowy',
    what: () =>
      `Klient zapisuje próbki pozycji do bufora o ${fmtCountCase(CLOCK, 'miejscu', 'miejscach')}, od 0 do ${n(CLOCK - 1)}: próbka 0 na miejsce 0, próbka 1 na miejsce 1 i tak dalej. Po miejscu ${n(CLOCK - 1)} następna próbka wraca na miejsce 0 i nadpisuje najstarszą. Taki bufor to bufor kołowy (ring buffer). Wrzuciliśmy próbki od 0 do ${n(SAMPLE)}: próbki ${n(CLOCK)}–${n(SAMPLE)} trafiły na miejsca 0–${n(PLACE)} (pomarańczowe klocki), a próbka ${n(SAMPLE)} stoi na miejscu ${n(PLACE)}.\n\nNa pasku liczb widać, skąd to ${n(PLACE)}: ${n(SAMPLE)} to ${obiegow(LAPS)} (${n(LAPS * CLOCK)}) i jeszcze ${n(PLACE)}. To, co zostaje po odjęciu pełnych obiegów, to reszta z dzielenia — krótko [[modulo]] (modulo, remainder): ${n(SAMPLE)} modulo ${n(CLOCK)} daje ${n(PLACE)}. Liczenie, w którym po największej wartości wraca się do zera jak wskazówka zegara, to [[arytmetyka zegarowa]] (modular arithmetic).`,
    why: () =>
      `„Modulo” to po prostu położenie wskazówki po wszystkich zawinięciach. Nie trzeba przewijać próbek jedna po drugiej: wystarczy odjąć tyle pełnych obiegów, ile się mieści. W następnym kroku sprawdzimy to na próbce o numerze tak dużym, że skok po skoku nikt by jej nie przewijał.`,
    formulas: () => bufferFormulas(),
    apply: (s) => ({ ...s, phase: 'bufor' }),
    animate: { duration: 6, frame: bufferFrame, lead: `Wrzucamy do bufora próbki od 0 do ${n(SAMPLE)}, jedną po drugiej.` },
  },
  {
    id: 'tysiac',
    title: `Próbka numer ${n(BIG_SAMPLE)}`,
    predict: predictPlace,
    what: () =>
      `Dzielimy numer próbki przez zegar: ${n(BIG_SAMPLE)} / ${n(CLOCK)} = ${fmtNum(BIG_SAMPLE / CLOCK, 2)}. Pełnych obiegów jest ${n(BIG_LAPS)} — część po przecinku nie jest jeszcze obiegiem. ${obiegow(BIG_LAPS)} to ${n(BIG_LAPS)} × ${n(CLOCK)} = ${probek(BIG_LAPS * CLOCK)}. Zostaje ${n(BIG_SAMPLE)} − ${n(BIG_LAPS * CLOCK)} = ${n(BIG_PLACE)}: próbka ${n(BIG_SAMPLE)} ląduje na miejscu ${n(BIG_PLACE)}.`,
    why: () =>
      `Reszta to nie część po przecinku (${fmtNum(BIG_FRACTION, 2)}), tylko to, co zostaje po odjęciu pełnych obiegów (${n(BIG_PLACE)}). Ułamek mówi, jaką część obiegu przeszła wskazówka: ${fmtNum(BIG_FRACTION, 2)} × ${n(CLOCK)} = ${n(BIG_PLACE)} — ta sama reszta, zapisana inaczej. Umiemy już wskazać miejsce; w następnym kroku zaczniemy na zegarze liczyć.`,
    formulas: () => bigSampleFormulas(),
    apply: (s) => ({ ...s, phase: 'tysiac' }),
  },
  {
    id: 'dodawanie',
    title: 'Dodawanie z zawinięciem',
    what: () =>
      `Wskazówka stoi w ${n(ADD.from)}. Przesuwamy ją o ${probek(ADD.by)} dalej: ${n(ADD.from)} + ${n(ADD.by)} = ${n(ADD_SUM)}. Miejsca ${n(ADD_SUM)} nie ma, więc zawijamy: ${n(ADD_SUM)} − ${n(CLOCK)} = ${n(ADD_PLACE)}. Wskazówka przeszła ${pathText(ADD.from, ADD.by)}.\n\nTo samo na innym zegarze. Doba ma ${n(DAY.minutes)} minut. Sesja zaczyna się o ${fmtClockTime(DAY.start)}, czyli w minucie ${n(DAY.start)}, i trwa ${n(DAY.duration)} minut: ${n(DAY.start)} + ${n(DAY.duration)} = ${n(DAY_SUM)}, a ${n(DAY_SUM)} − ${n(DAY.minutes)} = ${n(DAY_END)}. Minuta ${n(DAY_END)} to ${fmtClockTime(DAY_END)} następnego dnia.`,
    why: () =>
      'Reguła: dodawaj zwyczajnie, zawiń raz na końcu. W trakcie dodawania nie trzeba pilnować zera — wynik wychodzi ten sam. Trudniej jest w drugą stronę: ile próbek dzieli dwa miejsca, gdy po drodze przeszliśmy przez zero? To następny krok.',
    formulas: () => addFormulas(),
    apply: (s) => ({ ...s, phase: 'dodawanie' }),
  },
  {
    id: 'odejmowanie',
    title: 'Odejmowanie na zegarze',
    what: () =>
      `Ile próbek dzieli miejsce ${n(SUB.from)} i miejsce ${n(SUB.to)}? Odejmujemy: ${n(SUB.to)} − ${n(SUB.from)} = ${n(SUB_RAW)}. Liczba ujemna nie jest miejscem na tarczy, więc dodajemy jeden obieg: ${n(SUB_RAW)} + ${n(CLOCK)} = ${n(SUB_DIFF)}. Odpowiedź: ${probek(SUB_DIFF)} (${pathText(SUB.from, SUB_DIFF)}). Na pasku ${n(SUB_RAW)} i ${n(SUB_DIFF)} leżą dokładnie jeden obieg od siebie, więc na tarczy wskazują to samo miejsce.`,
    why: () =>
      'Wynik ujemny po odjęciu znaczy tylko tyle, że po drodze przeszliśmy przez zero. To jest sedno pytania lekcji: licznik klatek „spadł”, bo przeszedł przez zero. W następnym kroku wskazówka będzie skakać ciągle o tę samą liczbę miejsc — i nie zawsze trafi wszędzie.',
    formulas: () => subFormulas(),
    apply: (s) => ({ ...s, phase: 'odejmowanie' }),
  },
  {
    id: 'krok',
    title: 'Stały krok',
    predict: predictStride,
    controls: ['krok'],
    what: (s) => strideWhat(s),
    why: (s) => strideWhy(s),
    formulas: (s) => strideFormulas(s),
    apply: (s, env) => ({ ...s, phase: 'krok', stride: Math.min(CLOCK - 1, Math.max(1, Math.round(num(env.params.krok, STRIDE.short)))) }),
    animate: { duration: 8, frame: strideFrame, lead: `Wskazówka startuje w 0 i skacze co ${n(STRIDE.full)}, a potem o krok z suwaka.` },
  },
  {
    id: 'mnozenie',
    title: 'Mnożenie i przepis „razy mnożnik plus przyrost”',
    what: () => {
      const laps = lapsOf(TIMES_PROD, CLOCK);
      const loop = TIMES_LOOP.slice(0, -1);
      return `Mnożenie też można zawijać. „Razy ${n(TIMES.a)} na zegarze ${n(CLOCK)}” od ${n(TIMES.start)}: ${fmtList(loop.map(n))}, a potem ${n(TIMES.a)} × ${n(TIMES_LAST)} = ${n(TIMES_PROD)}, czyli ${n(TIMES_PROD)} − ${n(laps * CLOCK)} = ${n(TIMES.start)}. Wracamy do ${n(TIMES.start)}: pętla długości ${n(loop.length)}. Reszta z iloczynu nie zależy od tego, kiedy zawijamy: ${n(WRAP_BIG)} i ${n(WRAP_SMALL)} to to samo miejsce (${n(WRAP_BIG)} − ${n(CLOCK)} = ${n(WRAP_SMALL)}), a ${wrapCalc(WRAP_BIG)} oraz ${wrapCalc(WRAP_SMALL)}. Słownie: (pierwsza × druga) modulo zegar = ((pierwsza modulo zegar) × (druga modulo zegar)) modulo zegar. Dlatego liczby nie muszą rosnąć — po każdym kroku zostawiamy tylko resztę.\n\nTeraz [[przepis przejścia]] z lekcji 4.1 w nowym zapisie: \`nowy stan = (${n(RECIPE.a)} × stan + ${n(RECIPE.c)}) modulo ${n(CLOCK)}\`, od ${n(RECIPE.start)}: ${RECIPE_LOOP.map(n).join(', ')}. Pętla ma ${n(RECIPE_LEN)} z ${miejsc(CLOCK)}; pozostałe są wygaszone.`;
    },
    why: () =>
      `To dokładnie budowa generatora z lekcji 4.1: tam „dwie ostatnie cyfry” to modulo 100. Ciąg od ${n(RECIPE.start)} nie obszedł zegara: ${n(CLOCK - RECIPE_LEN)} z ${miejsc(CLOCK)} nigdy w nim nie wypada (to druga pętla, do której trzeba wystartować np. z ${n(RECIPE_OTHER)}), więc [[okres]] ma ${n(RECIPE_LEN)}, a nie ${n(CLOCK)}. W lekcji 4.4 dobierzemy mnożnik i przyrost tak, żeby przepis obiegł wszystko. Najpierw jednak zegar, który ma w sobie każdy komputer.`,
    formulas: () => multFormulas(),
    apply: (s) => ({ ...s, phase: 'mnozenie' }),
  },
  {
    id: 'komputer',
    title: 'Komputer jest zegarem',
    what: () =>
      `Liczba 32-bitowa bez znaku ma ${n(WORD)} możliwych wartości (2 do potęgi 32): od 0 do ${n(WORD - 1)}. Po największej wraca do zera — tak jak bufor po miejscu ${n(CLOCK - 1)}. Komputer liczy więc na zegarze ${n(WORD)}. Dodajemy ${n(OVERFLOW.a)} + ${n(OVERFLOW.b)} = ${n(OV_SUM)}. To więcej niż zegar, więc zostaje ${n(OV_SUM)} − ${n(WORD)} = ${n(OV_RES)}.\n\nWynik, który nie mieści się w zakresie liczby i zawija się na zegarze, to [[przepełnienie]] (overflow). W liczbach o stałej szerokości, takich jak licznik klatek klienta, przepełnienie zwykle nie jest zgłaszane jako błąd — zostaje sama reszta. Niektóre środowiska, np. BigQuery, przerywają wtedy rachunek (trzecia pułapka).`,
    why: () =>
      `Generatory z lekcji 4.4 i 4.11 dostają „modulo 2 do potęgi 32” (albo 64) za darmo: wystarczy liczyć na liczbach o stałej szerokości, a komputer sam zawija. Z tego samego powodu licznik klatek „spada”: po ${n(WORD - 1)} przychodzi 0. W następnym kroku wracamy do pytania lekcji.`,
    formulas: () => overflowFormulas(),
    apply: (s) => ({ ...s, phase: 'komputer' }),
    animate: { duration: 6, frame: overflowFrame, lead: `Dodajemy ${n(OVERFLOW.b)} do ${n(OVERFLOW.a)} na zegarze ${n(WORD)}.` },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const r = s.reading;
      const frames = clockDiff(r.start, r.end, WORD);
      return `Licznik o ${fmtClockTime(COUNTER.startMin)} pokazywał ${n(COUNTER.start)}, o ${fmtClockTime(COUNTER.endMin)} — ${n(COUNTER.end)}. Różnicę liczymy na zegarze licznika: ${n(COUNTER.end)} − ${n(COUNTER.start)} = ${n(C_RAW)}. Wynik ujemny znaczy tylko, że licznik przeszedł przez zero, więc dodajemy jeden obieg: ${n(C_RAW)} + ${n(WORD)} = ${n(C_FRAMES)}. Przez ${n(COUNTER_SECONDS)} sekund to ${n(C_FRAMES)} / ${n(COUNTER_SECONDS)} = ${fmtNum(C_FPS, 1)} klatek na sekundę. To zwykłe tempo gry. Najprostsze wyjaśnienie to przekręcenie licznika, a nie restart z ${n(COUNTER.endMin - COUNTER.startMin)} minutami luki. Pewność da sprawdzenie, czy sesja ma ten sam identyfikator i czy wiersze idą bez przerwy.\n\nTa sama reguła na innym oknie z logu, wylosowanym generatorem kompendium: start ${n(r.start)}, koniec ${n(r.end)}, czyli ${n(r.end)} − ${n(r.start)} + ${n(WORD)} = ${n(frames)}. Tyle klatek minęło w tym oknie.`;
    },
    why: () =>
      `Reguła: różnicę dwóch odczytów licznika zawsze licz modulo zakres licznika. Działa, dopóki między odczytami licznik nie obiegnie całego zegara — przy ${fmtNum(C_FPS, 1)} klatkach na sekundę trwałoby to ok. ${fmtNum(LAP_YEARS, 1)} roku. Restart rozpoznamy po czymś innym: po nowym identyfikatorze sesji, liczniku zaczynającym od zera i luce w czasie między wierszami. Sam spadek wartości licznika restartu nie dowodzi.`,
    formulas: (s) => answerFormulas(s),
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 4.3: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno wybiera tylko drugi odczyt licznika w kroku 8; dowolne daje poprawny przebieg. */
export const DEFAULT_SEED_4_3 = 1;

const lesson: Lesson<State> = {
  id: '4.3',
  title: 'Licznik klatek spadł — restart czy przekręcenie?',
  part: 4,
  level: 'rdzeń',
  requires: ['4.1'],
  defaultSeed: DEFAULT_SEED_4_3,
  question: () =>
    `Klient Stacji liczy klatki licznikiem 32-bitowym: to liczby od 0 do ${n(WORD - 1)}. Klient na serwerze testowym działa bez restartu od ponad ${fmtCountCase(UPTIME_YEARS, 'roku', 'lat')}. O ${fmtClockTime(COUNTER.startMin)} licznik pokazywał ${n(COUNTER.start)}, o ${fmtClockTime(COUNTER.endMin)} — ${n(COUNTER.end)}. Raport alarmuje: „licznik spadł, klient się zrestartował, brakuje ${n(COUNTER.endMin - COUNTER.startMin)} minut danych”. **Czy na pewno? Ile klatek naprawdę minęło i jaka to średnia liczba klatek na sekundę (FPS)?**`,
  params: [
    {
      id: 'krok',
      label: 'Krok wskazówki',
      help: `O ile miejsc skacze wskazówka na zegarze ${n(CLOCK)}.`,
      kind: 'slider',
      default: STRIDE.short,
      min: 1,
      max: CLOCK - 1,
      step: 1,
      format: (v) => miejsc(v),
    },
  ],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
