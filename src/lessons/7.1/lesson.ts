/**
 * LEKCJA 7.1 „Czy po zmianie jest naprawdę inaczej?” — test permutacyjny przed/po (rozdz. 4.4 planu).
 *
 * Układ plików lekcji:
 *   model.ts   — stałe przebiegu i czyste obliczenia (bez sceny i tekstów),
 *   scene.ts   — budowa obrazu: tablica z dwoma rzędami sesji, histogram różnic z tasowań, siatka eksperymentów,
 *   lesson.ts  — stan, dziesięć kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika z tej lekcji.
 *
 * Stan to zwykłe dane: faza + surowe wyniki losowań (wartości sesji, etykiety pierwszych tasowań,
 * różnice z 10 000 tasowań, wyniki bootstrapu). Tasowania liczone są RAZ — w apply kroku 5 (i 10 dla
 * innej miary) — nigdy w view ani w klatce animacji. Każda liczba w tekstach, wzorach i podpisach
 * jest liczona z tych danych albo ze stałych z model.ts.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { ActorSpec, BlockItem, Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { max as maxOf, mean, min as minOf } from '../../stats/describe';
import { pValueFromCount } from '../../stats/permutation';
import { beforeAfterTruth } from '../../world';
import {
  ALPHA,
  BOOT_DRAWS,
  BUILDS,
  CI_LEVEL,
  MIDDLE,
  PERCENTILE,
  PER_GROUP,
  RESAMPLES,
  SHUFFLE_MILESTONES,
  SLOW_SHUFFLES,
  STREAM_BOOT,
  STREAM_SHUFFLE,
  STEP_ORDER,
  afterOf,
  beforeOf,
  bootInterval,
  bootstrapDiffs,
  isMeasure,
  labelDiff,
  lessonSessions,
  middleRange,
  normalQuantile,
  partitionDigits,
  pick,
  runTest,
  shownDiff,
  shownMean,
  shownMeasure,
  shownValue,
  shuffleLabels,
  shuffleSpreadGuess,
  tails,
  trueLabels,
  type Measure,
  type Sessions,
  type TestResult,
} from './model';
import {
  CAM_MAIN,
  FRONT,
  HIST,
  MEASURE_TEXT,
  clamp01,
  ease,
  frontFrameActors,
  frontMarks,
  histActors,
  histBlocks,
  makeBins,
  minus,
  mixBlocks,
  ms,
  msSigned,
  niceHalf,
  sesji,
  sessionBlocks,
  tasowan,
  tasowanGen,
  type Bins,
  type FrontOptions,
  type Tail,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { WIDTH_TASK, tasks } from './tasks';
import { traps } from './traps';

/** „95. percentyl” — nazwa miary z poziomem z model.ts. */
const P_NAME = MEASURE_TEXT.p95.name;

/** Numer zadania (od 1) w kolejności z tasks.ts — teksty kroków nie wpisują go na sztywno. */
function taskNo(id: string): number {
  const k = tasks.findIndex((t) => t.id === id);
  if (k < 0) throw new Error(`Lekcja 7.1: brak zadania ${id}.`);
  return k + 1;
}

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | 'dane' | 'sceptyk' | 'jedno' | 'dziesiec' | 'tysiace' | 'p' | 'strony' | 'znaczenie' | 'przedzial' | 'miara';

export interface State {
  phase: Phase;
  /** 40 sesji przed i 40 po: średni czas klatki, sprzęt, dzień tygodnia. */
  sessions: Sessions;
  /** Etykiety tasowań pokazanych powoli (krok 3: jedno, od kroku 4: dziesięć). 0 = „przed”, 1 = „po”. */
  shuffles: Uint8Array[];
  /** Test dla średniej: 10 000 tasowań (od kroku 5). Te same tasowania co `shuffles` — to ich początek. */
  test: TestResult | null;
  /** Krok 9: różnice średnich z losowań ze zwracaniem (bootstrap). */
  boot: Float64Array | null;
  /** Krok 10: test dla miary wybranej przełącznikiem (te same tasowania, inna miara). */
  measureTest: TestResult | null;
}

/** Id predykcji — pod tym kluczem w env.answers leży zaznaczony zakres (tylko do rysowania). */
export const PREDICT_RANGE = '7.1-p-zakres';
/** Oś pola predykcji (ms): zakres, w którym można zaznaczać. */
export const GUESS_AXIS = 4;
/** Predykcja pyta o zakres, w którym zmieści się tyle procent różnic — ta sama część co w kroku 5 i zadaniu 3. */
export const GUESS_SHARE = MIDDLE;

function setup(env: Env): State {
  return { phase: 'pytanie', sessions: lessonSessions(env), shuffles: [], test: null, boot: null, measureTest: null };
}

/** Miara wybrana przełącznikiem w kroku 10. */
function measureParam(env: Env): Measure {
  const v = env.params.measure;
  return isMeasure(v) ? v : 'median';
}

// ───────────────────────────── liczby wspólne dla obrazu i tekstów ─────────────────────────────

const labelsTrue = (s: State): Uint8Array => trueLabels(s.sessions.values.length, s.sessions.perGroup);

/** Zaobserwowana różnica średnich (prawdziwy podział). */
export function observedMean(s: State): number {
  return mean(afterOf(s.sessions)) - mean(beforeOf(s.sessions));
}

/**
 * Prawdziwa różnica tak, jak ją pokazujemy: miara „po” − miara „przed”, obie zaokrąglone do setnych
 * (dla średniej — z pokazanej sumy). Ta jedna liczba stoi we wzorach, tekstach i podpisach; wartość
 * dokładna służy tylko do położenia linii i do liczenia skrajnych tasowań.
 */
export function realShown(s: State, measure: Measure = 'mean'): number {
  return shownDiff(s.sessions.values, labelsTrue(s), measure);
}

/** Pół-szerokość osi histogramu dla średniej — z danych, zanim istnieje choć jedno tasowanie (stała w krokach 3–9). */
export function mainHalf(s: State): number {
  return niceHalf(Math.max(Math.abs(observedMean(s)) * 1.2, 4.2 * shuffleSpreadGuess(s.sessions.values, s.sessions.perGroup)));
}

export function mainBins(s: State): Bins {
  return makeBins(mainHalf(s), observedMean(s));
}

/** Przedziały histogramu dla testu innej miary: oś obejmuje zaobserwowaną różnicę i prawie wszystkie tasowania. */
export function measureBins(t: TestResult): Bins {
  const r = middleRange(t.diffs, 99.8);
  return makeBins(niceHalf(Math.max(Math.abs(t.observed) * 1.2, Math.abs(r.lo), Math.abs(r.hi))), t.observed);
}

/** Różnice pokazanych tasowań, gdy pełnego testu jeszcze nie ma (kroki 3–4). */
function slowDiffs(s: State): Float64Array {
  return Float64Array.from(s.shuffles, (l) => labelDiff(s.sessions.values, l, 'mean'));
}

const diffsOf = (s: State): Float64Array => s.test?.diffs ?? slowDiffs(s);

/** Pokazane miary obu grup i różnica dla przydziału etykiet. */
function shownSplit(values: ArrayLike<number>, labels: ArrayLike<number>, measure: Measure): { before: number; after: number; diff: number } {
  return { before: shownMeasure(pick(values, labels, 0), measure), after: shownMeasure(pick(values, labels, 1), measure), diff: shownDiff(values, labels, measure) };
}

/** Zakres zaznaczony w predykcji (jeśli jest) — tylko do rysowania. */
function guessOf(env: Env): [number, number] | null {
  const g = env.answers[PREDICT_RANGE];
  return Array.isArray(g) && typeof g[0] === 'number' && typeof g[1] === 'number' ? [Math.min(g[0], g[1]), Math.max(g[0], g[1])] : null;
}

// ───────────────────────────── obraz ─────────────────────────────

interface MainOptions {
  /** Etykiety klocków z przodu; null = jedna pula bez kolorów. */
  labels: Uint8Array | null;
  shuffled?: boolean;
  neutral?: boolean;
  doubt?: boolean;
  marks?: boolean;
  measure?: Measure;
  /** Bloki z przodu podane wprost (animacje). */
  blocks?: BlockItem[];
  /** Histogram: ile pierwszych różnic pokazać (0 = sama oś); null = bez histogramu. */
  histCount: number | null;
  /** Różnice do histogramu (domyślnie z testu albo z pokazanych tasowań). */
  diffs?: ArrayLike<number>;
  bins?: Bins;
  tail?: Tail;
  /** Prawdziwa różnica: położenie linii (wartość dokładna) i podpis (ta sama liczba co we wzorach — z pokazanych miar). */
  observed?: { value: number; shown: number; mirror: boolean };
  interval?: { lo: number; hi: number; center: number };
  guess?: [number, number] | null;
  drop?: { index: number; fall: number; opacity: number };
  measureName?: string;
  caption: string;
}

function mainScene(s: State, o: MainOptions): SceneSpec {
  const values = s.sessions.values;
  const domain = frontDomain(s);
  const front: FrontOptions = {
    values,
    perGroup: s.sessions.perGroup,
    labels: o.labels,
    shuffled: o.shuffled,
    neutral: o.neutral,
    doubt: o.doubt,
    marks: o.marks,
    measure: o.measure ?? 'mean',
    domain,
    info: { hardware: s.sessions.hardware, weekday: s.sessions.weekday },
  };
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'podloga', center: [0.4, 0, 0.5], size: [22, 9], normal: 'y', color: 'floor', opacity: 0.8 },
    { kind: 'plane', id: 'tablica', center: [(FRONT.x0 + FRONT.x1) / 2, 2.85, FRONT.z - 0.35], size: [FRONT.x1 - FRONT.x0 + 0.8, 6.4], normal: 'z', color: 'floor', opacity: 0.45 },
    { kind: 'blocks', id: 'sesje', shape: 'box', items: o.blocks ?? sessionBlocks(front) },
    ...frontFrameActors(front, BUILDS),
  ];
  if (o.marks && o.labels) {
    const m = frontMarks(front, shownSplit(values, o.labels, o.measure ?? 'mean'));
    actors.push({ kind: 'lines', id: 'znaczniki', series: m.lines }, { kind: 'labels', id: 'znaczniki-podpisy', items: m.labels });
  }
  if (o.histCount !== null) {
    const diffs = o.diffs ?? diffsOf(s);
    const bins = o.bins ?? mainBins(s);
    const hb = histBlocks({ diffs, count: o.histCount, bins, tail: o.tail, drop: o.drop });
    const name = o.measureName ?? MEASURE_TEXT.mean.plural;
    const tailText = o.tail === 'left' && s.test ? tailLabels(s.test) : undefined;
    actors.push(
      ...histActors(
        HIST,
        bins,
        hb.items,
        {
          title: `Różnice ${name} z tasowań`,
          unitText: o.histCount > 0 ? `1 klocek = ${tasowan(hb.unit)}` : 'tu odkładamy różnice z tasowań',
          observed: o.observed ? { value: o.observed.value, label: `prawdziwa: ${fmtSigned(o.observed.shown, 2)}`, shownMirror: o.observed.shown, mirror: o.observed.mirror } : undefined,
          guess: o.guess ?? null,
          interval: o.interval,
          tailText,
        },
      ),
    );
  }
  return { camera: CAM_MAIN, actors, caption: o.caption };
}

/**
 * Podział tasowań „co najmniej tak skrajnych” (|różnica| ≥ |zaobserwowana|, z tolerancją remisów jak w teście)
 * na lewy ogon (różnice ujemne) i prawy (dodatnie). left + right = liczba skrajnych w teście dwustronnym.
 */
export function twoSidedSplit(diffs: ArrayLike<number>, observed: number, tolerance: number, count: number = diffs.length): { left: number; right: number } {
  let left = 0;
  let right = 0;
  const thr = Math.abs(observed) - tolerance;
  for (let i = 0; i < Math.min(count, diffs.length); i++) {
    if (Math.abs(diffs[i]) < thr) continue;
    if (diffs[i] > 0) right++;
    else left++;
  }
  return { left, right };
}

function tailLabels(t: TestResult): { left: string; right: string } {
  const sp = twoSidedSplit(t.diffs, t.observed, t.tolerance);
  return { left: `lewy ogon: ${fmtInt(sp.left)}`, right: `prawy ogon: ${fmtInt(sp.right)}` };
}

/** Oś wartości z przodu: ta sama we wszystkich krokach (z danych). */
export function frontDomain(s: State): [number, number] {
  const v = s.sessions.values;
  const lo = minOf(v);
  const hi = maxOf(v);
  const step = hi - lo > 40 ? 10 : hi - lo > 20 ? 4 : 2;
  return [Math.floor((lo - 0.3) / step) * step, Math.ceil((hi + 0.3) / step) * step];
}

function measureTestView(s: State): SceneSpec {
  const t = s.measureTest!;
  const name = MEASURE_TEXT[t.measure];
  return mainScene(s, {
    labels: labelsTrue(s),
    marks: true,
    measure: t.measure,
    histCount: t.diffs.length,
    diffs: t.diffs,
    bins: measureBins(t),
    tail: 'two',
    observed: { value: t.observed, shown: realShown(s, t.measure), mirror: true },
    guess: null,
    measureName: name.plural,
    caption: `Miara: ${name.name}. Kreski z przodu pokazują ${name.acc} każdego rzędu, histogram — różnice ${name.plural} z tych samych ${tasowanGen(t.diffs.length)}.`,
  });
}

function view(s: State, env: Env): SceneSpec {
  const t = s.test;
  const obs = observedMean(s);
  switch (s.phase) {
    case 'pytanie':
      return mainScene(s, {
        labels: labelsTrue(s),
        histCount: null,
        caption: 'Każdy klocek to jedna sesja w Arenie: im dalej w prawo, tym dłuższy średni czas klatki. Górny rząd — sesje przed wdrożeniem, dolny — po.',
      });
    case 'dane':
      return mainScene(s, { labels: labelsTrue(s), marks: true, histCount: null, caption: 'Pionowe kreski: średnia każdego rzędu. Klamra: różnica średnich, po − przed.' });
    case 'sceptyk':
      return mainScene(s, {
        labels: labelsTrue(s),
        marks: true,
        doubt: true,
        histCount: null,
        caption: 'Te same sesje i te same wartości. Znak zapytania przy rzędach: sceptyk twierdzi, że podział na „przed” i „po” nic nie znaczy.',
      });
    case 'jedno':
      return mainScene(s, {
        labels: s.shuffles[0],
        shuffled: true,
        marks: true,
        histCount: 1,
        caption: `Po jednym tasowaniu kolory oznaczają nowy, losowy przydział: ${fmtInt(s.sessions.perGroup)} i ${fmtInt(s.sessions.perGroup)}. Z tyłu pierwszy klocek: różnica z tego tasowania.`,
      });
    case 'dziesiec':
      return mainScene(s, {
        labels: labelsTrue(s),
        marks: true,
        histCount: s.shuffles.length,
        caption: `Sesje wróciły do prawdziwych rzędów. Z tyłu: różnice z ${tasowanGen(s.shuffles.length)}, jeden klocek na tasowanie.`,
      });
    case 'tysiace': {
      const guess = guessOf(env);
      return mainScene(s, {
        labels: labelsTrue(s),
        marks: true,
        histCount: t!.diffs.length,
        guess,
        caption: `Histogram ${tasowanGen(t!.diffs.length)}: co potrafi sam przypadek.${guess ? ' Szary pas: Twój zakres.' : ''}`,
      });
    }
    case 'p':
    case 'znaczenie':
      return mainScene(s, {
        labels: labelsTrue(s),
        marks: true,
        histCount: t!.diffs.length,
        tail: 'two',
        observed: { value: obs, shown: realShown(s), mirror: true },
        caption: 'Fioletowa linia: prawdziwa różnica. Przerywana: jej lustro po drugiej stronie zera. Fioletowe klocki: tasowania co najmniej tak skrajne.',
      });
    case 'strony':
      return mainScene(s, {
        labels: labelsTrue(s),
        marks: true,
        histCount: t!.diffs.length,
        tail: 'left',
        observed: { value: obs, shown: realShown(s), mirror: true },
        caption: 'Lewy ogon (pełne fioletowe klocki): różnice co najmniej tak korzystne jak nasza. Prawy ogon (przygaszony) liczy się tylko w pytaniu „inaczej”.',
      });
    case 'przedzial': {
      const ci = bootInterval(s.boot!);
      return mainScene(s, {
        labels: labelsTrue(s),
        marks: true,
        histCount: t!.diffs.length,
        tail: 'two',
        observed: { value: obs, shown: realShown(s), mirror: false },
        interval: { lo: ci.lo, hi: ci.hi, center: obs },
        caption: `Gruby poziomy odcinek nad histogramem: przedział ${fmtInt(CI_LEVEL)}% dla różnicy z bootstrapu. Histogram stoi wokół zera, przedział — wokół prawdziwej różnicy.`,
      });
    }
    case 'miara':
      return measureTestView(s);
  }
}

// ───────────────────────────── animacje ─────────────────────────────

function frontOf(s: State, labels: Uint8Array | null, extra: Partial<FrontOptions> = {}): FrontOptions {
  return {
    values: s.sessions.values,
    perGroup: s.sessions.perGroup,
    labels,
    domain: frontDomain(s),
    info: { hardware: s.sessions.hardware, weekday: s.sessions.weekday },
    ...extra,
  };
}

/** Krok 3: kolory odpadają, klocki zbiegają się w jedną pulę, wracają do rzędów z nowym przydziałem; pierwszy klocek spada na oś. */
function oneShuffleFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const truth = labelsTrue(next);
  const shuffled = next.shuffles[0];
  const neutralTrue = sessionBlocks(frontOf(next, truth, { neutral: true }));
  const pool = sessionBlocks(frontOf(next, null));
  const neutralNew = sessionBlocks(frontOf(next, shuffled, { neutral: true, shuffled: true }));
  const colored = sessionBlocks(frontOf(next, shuffled, { shuffled: true }));
  let blocks: BlockItem[];
  let labels: Uint8Array | null = truth;
  let caption: string;
  if (t < 0.2) {
    blocks = mixBlocks(sessionBlocks(frontOf(prev, truth)), neutralTrue, ease(t / 0.2));
    caption = 'Zdejmujemy kolory: od teraz nie wiadomo, która sesja była „przed”, a która „po”.';
  } else if (t < 0.45) {
    blocks = mixBlocks(neutralTrue, pool, ease((t - 0.2) / 0.25));
    labels = null;
    caption = `Wszystkie ${sesji(next.sessions.values.length)} trafia do jednej puli.`;
  } else if (t < 0.7) {
    blocks = mixBlocks(pool, neutralNew, ease((t - 0.45) / 0.25));
    labels = null;
    caption = `Losujemy ${fmtInt(next.sessions.perGroup)} sesji do grupy „przed”; reszta idzie do „po”.`;
  } else {
    blocks = colored;
    labels = shuffled;
    caption = 'Kolory wracają według nowego przydziału. Różnica z tego tasowania ląduje na osi z tyłu.';
  }
  const q = clamp01((t - 0.7) / 0.3);
  return mainScene(next, {
    labels,
    shuffled: labels !== truth,
    neutral: t < 0.7,
    // kreski miar zostają, dopóki jest przydział (znikają tylko na czas wspólnej puli) — bez skoku na końcach animacji
    marks: labels !== null,
    blocks,
    histCount: t < 0.7 ? 0 : 1,
    drop: t < 0.7 ? undefined : { index: 0, fall: (1 - ease(q)) * 4, opacity: clamp01(q * 3) },
    caption,
  });
}

/** Krok 4: dziewięć kolejnych tasowań, powoli — klocki skaczą między rzędami, na osi przybywa klocek; na koniec powrót do prawdy. */
function tenShufflesFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const RETURN = 0.88;
  const count = next.shuffles.length;
  const truth = labelsTrue(next);
  const rows = (labels: Uint8Array): BlockItem[] => sessionBlocks(frontOf(next, labels, { shuffled: true }));
  if (t >= RETURN) {
    const p = ease((t - RETURN) / (1 - RETURN));
    return mainScene(next, {
      labels: truth,
      marks: true,
      blocks: mixBlocks(rows(next.shuffles[count - 1]), sessionBlocks(frontOf(next, truth)), p),
      histCount: count,
      caption: 'Sesje wracają do prawdziwych rzędów.',
    });
  }
  const slots = count - 1;
  const clock = (t / RETURN) * slots;
  const k = Math.min(slots - 1, Math.floor(clock)) + 1; // tasowanie numer k (od 0), k = 1…count−1
  const u = clock - (k - 1);
  const HOP = 0.35;
  const blocks = u < HOP ? mixBlocks(rows(next.shuffles[k - 1]), rows(next.shuffles[k]), ease(u / HOP)) : rows(next.shuffles[k]);
  const q = clamp01((u - HOP) / (1 - HOP));
  return mainScene(next, {
    // kreski miar pokazują przydział, w którym klocki właśnie stoją: poprzedni w trakcie skoku, nowy po nim
    labels: u < HOP ? next.shuffles[k - 1] : next.shuffles[k],
    shuffled: true,
    marks: true,
    blocks,
    histCount: k,
    drop: u < HOP ? undefined : { index: k, fall: (1 - ease(q)) * 3, opacity: clamp01(q * 3) },
    caption: `Tasowanie ${fmtInt(k + 1)} z ${fmtInt(count)}: nowy przydział, nowa różnica na osi.`,
  });
}

/** Krok 5: histogram rośnie do 1 000, chwila przerwy, potem do 10 000 tasowań. */
function manyShufflesFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const [a, b, c] = SHUFFLE_MILESTONES;
  let n: number;
  if (t < 0.42) n = Math.round(a * Math.pow(b / a, t / 0.42));
  else if (t < 0.56) n = b;
  else n = Math.round(b * Math.pow(c / b, Math.min(1, (t - 0.56) / 0.36)));
  n = Math.max(a, Math.min(c, n));
  const guess = guessOf(env);
  return mainScene(next, {
    labels: labelsTrue(next),
    marks: true,
    histCount: n,
    guess,
    caption: `Tasowań jest już ${fmtInt(n)}.${guess ? ' Szary pas: Twój zakres.' : ''}`,
  });
}

// ───────────────────────────── wzory ─────────────────────────────

function meanFormula(values: Float64Array, label: string, groupName: string, tag: string): LiveFormula {
  const m = shownMean(values);
  return {
    result: { label, value: m.mean, text: fmtFixed(m.mean, 2), tag },
    expr: [
      { label: `suma czasów klatki ${groupName} (ms)`, value: m.sum, text: fmtFixed(m.sum, 2), tag },
      '/',
      { label: `liczba sesji ${groupName}`, value: m.n, text: fmtInt(m.n), tag },
    ],
  };
}

function diffFormula(values: ArrayLike<number>, labels: ArrayLike<number>, measure: Measure, resultLabel: string, note?: string): LiveFormula {
  const sp = shownSplit(values, labels, measure);
  const name = MEASURE_TEXT[measure].name;
  return {
    result: { label: resultLabel, value: sp.diff, text: fmtFixed(sp.diff, 2), tag: 'roznica' },
    expr: minus(
      { label: `${name} „po” (ms)`, value: sp.after, text: fmtFixed(sp.after, 2), tag: 'miara-po' },
      { label: `${name} „przed” (ms)`, value: sp.before, text: fmtFixed(sp.before, 2), tag: 'miara-przed' },
    ),
    ...(note ? { note } : {}),
  };
}

/** wartość p = (liczba tasowań co najmniej tak skrajnych + 1) / (liczba tasowań + 1). */
function pFormula(extreme: number, resamples: number, label: string, extremeLabel: string, tag: string, note?: string): LiveFormula {
  const p = pValueFromCount(extreme, resamples);
  return {
    result: { label, value: p, text: fmtFixed(p, 4), tag: 'obserwowana' },
    expr: [
      '(',
      { label: extremeLabel, value: extreme, text: fmtInt(extreme), tag },
      '+',
      '1',
      ')',
      '/',
      '(',
      { label: 'liczba tasowań', value: resamples, text: fmtInt(resamples), tag: 'tasowania' },
      '+',
      '1',
      ')',
    ],
    ...(note ? { note } : {}),
  };
}

/** „spadł o 1,8 ms” / „wzrósł o 0,4 ms” / „prawie się nie zmienił” — z pokazanej różnicy. */
function changeWords(diff: number): string {
  const d = fmtFixed(Math.abs(diff), 1);
  if (d === fmtFixed(0, 1)) return 'prawie się nie zmienił';
  return `${diff < 0 ? 'spadł' : 'wzrósł'} o **${d} ms**`;
}

// ───────────────────────────── predykcja ─────────────────────────────

/** Środkowe GUESS_SHARE procent różnic z tasowań — „prawda” w predykcji. */
export function guessTruth(diffs: ArrayLike<number>): { lo: number; hi: number } {
  return middleRange(diffs, GUESS_SHARE);
}

/**
 * Do trzeciej podpowiedzi: rozrzut sesji z opisu świata i typowa różnica z tasowań. Każdy rachunek liczony
 * z liczb tak, jak stoją w tekście (pokazane składniki dają pokazany wynik).
 */
const GUESS_SD = shownValue(beforeAfterTruth({}).sdBefore, 1);
const GUESS_ROOT = shownValue(Math.sqrt(2 / PER_GROUP), 3);
const GUESS_SE = shownValue(GUESS_SD * GUESS_ROOT, 2);
const GUESS_Z = shownValue(normalQuantile(1 - (100 - GUESS_SHARE) / 200), 2);
const GUESS_HALF = shownValue(GUESS_Z * GUESS_SE, 2);
/** Próg werdyktu: tyle różnic musi leżeć w zakresie, żeby był „trafiony” / „blisko”. */
const GUESS_HIT = 0.85;
const GUESS_NEAR = 0.65;

const predictRange: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_RANGE,
  title: 'gdzie lądują różnice z tasowań',
  prompt: `Za chwilę dołożymy tasowania, aż będzie ich ${fmtInt(RESAMPLES)}. Każde da jedną różnicę średnich, tak jak ${fmtInt(SLOW_SHUFFLES)} klocków, które już stoją na osi.\n\n**Zaznacz zakres, w którym zmieści się ${fmtInt(GUESS_SHARE)}% wszystkich różnic z tasowań.** Nie bierz zakresu na zapas: liczy się, żeby był trafny i możliwie wąski.`,
  input: { type: 'range', min: -GUESS_AXIS, max: GUESS_AXIS, step: 0.1, format: (v) => `${fmtSigned(v, 1)} ms` },
  hints: [
    'Popatrz na klocki, które już stoją na osi. Wokół jakiej wartości się kręcą — wokół prawdziwej różnicy czy wokół zera? Tasowanie zrywa związek etykiet z buildem.',
    `Środek zakresu powinien leżeć przy zerze: w świecie sceptyka żadna strona nie jest uprzywilejowana. Szerokość odczytaj z rozrzutu pierwszych klocków — ale pamiętaj, że ${fmtInt(SLOW_SHUFFLES)} tasowań rzadko trafia w skrajne wyniki, więc prawdziwy zakres jest szerszy niż to, co widać.`,
    `Rachunek na skróty: typowa różnica z tasowań = rozrzut czasów klatki sesji × pierwiastek z (1 / liczba sesji przed + 1 / liczba sesji po) = ${fmtFixed(GUESS_SD, 1)} × ${fmtFixed(GUESS_ROOT, 3)} = ${fmtFixed(GUESS_SE, 2)} ms. ${fmtInt(GUESS_SHARE)}% wyników dzwonu leży w odległości ${fmtFixed(GUESS_Z, 2)} takiej różnicy od zera: ${fmtFixed(GUESS_Z, 2)} × ${fmtFixed(GUESS_SE, 2)} = ${fmtFixed(GUESS_HALF, 2)}, czyli zakres od ${fmtSigned(-GUESS_HALF, 1)} do ${fmtSigned(GUESS_HALF, 1)} ms. (Rozrzut sesji ${fmtFixed(GUESS_SD, 1)} ms to prawda o świecie; z danych wychodzi podobnie.)`,
  ],
  explanation: `Różnice z tasowań skupiają się wokół zera, bo tasowanie przydziela etykiety na ślepo. Ich rozrzut zależy tylko od rozrzutu sesji i od ich liczby — nie od buildu. To jest miara „co potrafi sam przypadek”: różnica, która mieści się w środku tego rozrzutu, niczego nie dowodzi.`,
  reveal(answer, state) {
    const s = state as State;
    const diffs = s.test!.diffs;
    const truth = guessTruth(diffs);
    const [lo, hi] = Array.isArray(answer) ? [Math.min(answer[0], answer[1]), Math.max(answer[0], answer[1])] : [Number(answer), Number(answer)];
    let inside = 0;
    for (let i = 0; i < diffs.length; i++) if (diffs[i] >= lo && diffs[i] <= hi) inside++;
    const share = inside / diffs.length;
    const trueWidth = truth.hi - truth.lo;
    const width = hi - lo;
    const center = (lo + hi) / 2;
    const obs = observedMean(s);
    const notes: string[] = [];
    if (Math.abs(center) > trueWidth / 4) {
      notes.push(
        Math.sign(center) === Math.sign(obs) && Math.abs(center - obs) < Math.abs(center)
          ? `Twój zakres leży przy prawdziwej różnicy (${fmtSigned(realShown(s), 2)} ms), a nie przy zerze. Tasowanie zrywa związek etykiet z buildem, więc różnice z tasowań skupiają się wokół zera.`
          : 'Twój zakres jest przesunięty od zera, a różnice z tasowań skupiają się wokół zera: żadna strona nie jest uprzywilejowana.',
      );
    }
    if (width > trueWidth * 1.6) notes.push(`Zakres jest szeroki: obejmuje dużo, ale mało mówi. ${fmtInt(GUESS_SHARE)}% różnic zajmuje tylko ${fmtFixed(trueWidth, 2)} ms.`);
    else if (share < GUESS_HIT && Math.abs(center) <= trueWidth / 4) notes.push(`Zakres jest za wąski: sam przypadek rozrzuca różnice szerzej, niż sugerowało ${fmtInt(SLOW_SHUFFLES)} pierwszych tasowań.`);
    const verdict = share >= GUESS_HIT && width <= trueWidth * 1.6 ? 'trafione' : share >= GUESS_NEAR && width <= trueWidth * 2.5 ? 'blisko' : 'daleko';
    return {
      truthText: `${fmtInt(GUESS_SHARE)}% różnic: od ${fmtSigned(truth.lo, 2)} do ${fmtSigned(truth.hi, 2)} ms`,
      verdict,
      comment: `W Twoim zakresie (od ${fmtSigned(lo, 1)} do ${fmtSigned(hi, 1)} ms) leży ${fmtPct(share)} z ${fmtInt(diffs.length)} różnic z tasowań. ${notes.join(' ')}`.trim(),
    };
  },
  samples: { correct: [-1.8, 1.8], wrong: [-3.5, -0.5] },
};

// ───────────────────────────── kroki ─────────────────────────────

const spadek = (diff: number): string => (diff < 0 ? 'szybciej' : 'wolniej');

/** Krok 3: pokazana różnica z jednego tasowania mniejsza co do wartości niż to (ms) — tekst mówi „prawie zero”. */
const NEAR_ZERO = 0.1;

/** Krok 9: granica przedziału bliżej zera niż to (ms) — pokazujemy ją z dwoma miejscami, żeby nie pisać „0,0”. */
const CI_FINE = 0.1;
const ciMs = (x: number): string => ms(Math.abs(x), Math.abs(x) < CI_FINE ? 2 : 1);

/** Krok 10: zdanie o wyższej / niższej wartości p — o tych sesjach, o które pyta miara (mediana: typowa, p95: najwolniejsze). */
function higherLowerP(measure: Measure, higher: boolean): string {
  const slow = measure === 'p95';
  if (higher) return slow ? 'Wyższe p nie znaczy tu „najwolniejsze sesje się nie poprawiły”.' : 'Wyższe p nie znaczy tu „typowa sesja się nie poprawiła”.';
  return slow ? 'Niższe p nie znaczy tu „najwolniejsze sesje poprawiły się bardziej”.' : 'Niższe p nie znaczy tu „typowa sesja poprawiła się bardziej”.';
}

const steps: Array<Step<State>> = [
  {
    id: 'dane',
    title: 'Dane i miara',
    what: (s) => {
      const b = beforeOf(s.sessions);
      const a = afterOf(s.sessions);
      return `Każdy klocek to jedna sesja w Arenie, ustawiona na osi według średniego czasu klatki w tej sesji. Górny rząd: ${sesji(b.length)} przed wdrożeniem (build ${BUILDS[0]}), dolny: ${sesji(a.length)} po (build ${BUILDS[1]}). Pionowa kreska w każdym rzędzie to jego [[średnia]] (mean), klamra między kreskami — różnica.`;
    },
    why: (s) => {
      const b = beforeOf(s.sessions);
      const a = afterOf(s.sessions);
      const d = shownDiff(s.sessions.values, labelsTrue(s), 'mean');
      return `Żeby porównać dwie grupy, ściskamy każdą do jednej liczby i odejmujemy. Wyszło ${msSigned(d)}: po wdrożeniu jest średnio ${spadek(d)}.\n\nAle sesje różnią się między sobą dużo bardziej: przed wdrożeniem od ${ms(minOf(b), 1)} do ${ms(maxOf(b), 1)}, po — od ${ms(minOf(a), 1)} do ${ms(maxOf(a), 1)}. Czy ${ms(Math.abs(d))} to dużo na tle takiego rozrzutu? Na oko nie da się tego rozstrzygnąć — następne kroki zbudują miarkę.`;
    },
    formulas: (s) => [
      meanFormula(beforeOf(s.sessions), 'średnia przed (ms)', 'przed', 'miara-przed'),
      meanFormula(afterOf(s.sessions), 'średnia po (ms)', 'po', 'miara-po'),
      diffFormula(s.sessions.values, labelsTrue(s), 'mean', 'różnica (ms)', 'Ujemna różnica znaczy: po wdrożeniu klatka rysuje się krócej. Średnie są zaokrąglone do setnych, a różnica to odejmowanie dokładnie tych pokazanych liczb.'),
    ],
    apply: (s) => ({ ...s, phase: 'dane' }),
  },
  {
    id: 'sceptyk',
    title: 'Głos sceptyka',
    what: () =>
      'Sceptyk mówi: „Build nic nie zmienił. Etykiety »przed« i »po« są bez znaczenia — to po prostu sesje, jakie i tak by się trafiły”. Na scenie nic się nie przesuwa; przy rzędach stają znaki zapytania.',
    why: (s) => {
      const n = s.sessions.values.length;
      const k = s.sessions.perGroup;
      return `Zdanie sceptyka ma nazwę: [[hipoteza zerowa]] (null hypothesis) — świat, w którym zmiana nic nie robi. Jeśli sceptyk ma rację, każda z ${fmtInt(n)} wartości byłaby taka sama bez względu na to, które sesje nazwiemy „przed”. Każdy podział ${sesji(n)} na ${fmtInt(k)} i ${fmtInt(k)} byłby równie możliwy, a takich podziałów jest liczba o ${fmtInt(partitionDigits(n, k))} cyfrach. Nasz podział to tylko jeden z nich.\n\nTo jest świat, z którym będziemy się porównywać. Plan: zobaczyć, jakie różnice dają inne podziały, i sprawdzić, czy nasza wypada wśród nich zwyczajnie, czy wyjątkowo.`;
    },
    formulas: (s) => [
      {
        result: { label: 'liczba wszystkich sesji', value: s.sessions.values.length, text: fmtInt(s.sessions.values.length), tag: 'sesje' },
        expr: [
          { label: 'sesje przed', value: s.sessions.perGroup, text: fmtInt(s.sessions.perGroup), tag: 'grupa-przed' },
          '+',
          { label: 'sesje po', value: s.sessions.values.length - s.sessions.perGroup, text: fmtInt(s.sessions.values.length - s.sessions.perGroup), tag: 'grupa-po' },
        ],
        note: 'Sceptyk zakłada, że sesja „przed” mogła równie dobrze być sesją „po”. To założenie wróci w pułapkach: porównanie w czasie potrafi je złamać.',
      },
    ],
    apply: (s) => ({ ...s, phase: 'sceptyk' }),
  },
  {
    id: 'jedno',
    title: 'Jedno tasowanie',
    what: (s) => {
      const d = shownDiff(s.sessions.values, s.shuffles[0], 'mean');
      return `Zdejmujemy kolory i wrzucamy wszystkie ${sesji(s.sessions.values.length)} do jednej puli. Losujemy z niej ${fmtInt(s.sessions.perGroup)} i nazywamy je „przed”, pozostałe ${fmtInt(s.sessions.values.length - s.sessions.perGroup)} — „po”. Wartości się nie zmieniają, zmienia się tylko przydział. Nowa różnica średnich: **${msSigned(d)}**. Klocek z tą różnicą ląduje na osi z tyłu.`;
    },
    why: (s) => {
      const d = shownDiff(s.sessions.values, s.shuffles[0], 'mean');
      const opening =
        Math.abs(d) < NEAR_ZERO
          ? `Tak wygląda jeden świat sceptyka: etykiety przydzielone na ślepo. Tym razem różnica wyszła prawie zero (${msSigned(d)}), ale to przypadek tego jednego przydziału — następne tasowania dadzą różnice w obie strony. Sam przypadek przydziału tworzy różnice.`
          : `Tak wygląda jeden świat sceptyka: etykiety przydzielone na ślepo. Różnica wyszła ${msSigned(d)}, a nie zero — choć z buildem nie ma już nic wspólnego. Sam przypadek przydziału tworzy różnice.`;
      return `${opening}\n\nPytanie brzmi więc nie „czy różnica jest różna od zera”, tylko „czy jest większa, niż zwykle daje sam przypadek”. Do tego trzeba wiele takich tasowań. To mieszanie etykiet to serce [[test permutacyjny|testu permutacyjnego]] (permutation test).`;
    },
    formulas: (s) => [diffFormula(s.sessions.values, s.shuffles[0], 'mean', 'różnica z tasowania (ms)', 'Grupy „przed” i „po” są tu wylosowane, więc ta różnica to czysty przypadek.')],
    apply: (s, env) => ({ ...s, phase: 'jedno', shuffles: shuffleLabels(env, 1, s.sessions.perGroup) }),
    animate: {
      duration: 5,
      frame: oneShuffleFrame,
      lead: (s) =>
        `Zdejmujemy kolory, wrzucamy wszystkie ${sesji(s.sessions.values.length)} do jednej puli i losujemy z niej nowe „przed” (${fmtInt(s.sessions.perGroup)}) i „po” (${fmtInt(s.sessions.values.length - s.sessions.perGroup)}). Patrz, jaka różnica wyjdzie z takiego przydziału.`,
    },
  },
  {
    id: 'dziesiec',
    title: tasowan(SLOW_SHUFFLES),
    what: (s) => {
      const d = slowDiffs(s);
      return `Tasujemy jeszcze ${fmtInt(s.shuffles.length - 1)} razy, powoli. Za każdym razem klocki skaczą między rzędami, a na osi z tyłu przybywa klocek z nową różnicą. Na koniec sesje wracają do prawdziwych rzędów. Różnice z ${tasowanGen(s.shuffles.length)}: od ${msSigned(minOf(d))} do ${msSigned(maxOf(d))}.`;
    },
    why: (s) =>
      `Każde tasowanie to inny, równie możliwy świat bez efektu buildu. Klocki na osi zaczynają pokazywać, jak duże różnice robi sam przypadek. Ale ${fmtInt(s.shuffles.length)} sztuk to za mało, żeby ocenić, co jest rzadkie — rzadkie wyniki z definicji trafiają się rzadko. Za chwilę dołożymy tysiące tasowań, a najpierw zgadniesz, gdzie się ułożą.`,
    formulas: (s) => {
      const d = slowDiffs(s);
      const hi = shownValue(maxOf(d), 2);
      const lo = shownValue(minOf(d), 2);
      return [
        {
          result: { label: `rozstęp różnic z ${tasowanGen(s.shuffles.length)} (ms)`, value: shownValue(hi - lo, 2), text: fmtFixed(hi - lo, 2), tag: 'tasowania' },
          expr: minus(
            { label: 'największa różnica z tasowań', value: hi, text: fmtFixed(hi, 2), tag: 'tasowania' },
            { label: 'najmniejsza różnica z tasowań', value: lo, text: fmtFixed(lo, 2), tag: 'tasowania' },
          ),
        },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 'dziesiec', shuffles: shuffleLabels(env, SLOW_SHUFFLES, s.sessions.perGroup) }),
    animate: {
      duration: 9,
      frame: tenShufflesFrame,
      lead: () => `Tasujemy jeszcze ${fmtInt(SLOW_SHUFFLES - 1)} razy, powoli. Przy każdym tasowaniu patrz, gdzie na osi z tyłu ląduje nowy klocek.`,
    },
  },
  {
    id: 'tysiace',
    title: `${SHUFFLE_MILESTONES.slice(1).map((m) => fmtInt(m)).join(' i ')} tasowań`,
    what: (s) => {
      const t = s.test!;
      return `Ten sam ruch powtarzamy szybko: najpierw do ${fmtInt(SHUFFLE_MILESTONES[1])}, potem do ${fmtInt(t.diffs.length)} tasowań. Tylu klocków nie da się narysować, więc jeden klocek oznacza teraz ${tasowan(histBlocks({ diffs: t.diffs, count: t.diffs.length, bins: mainBins(s) }).unit)}. Powstaje [[histogram]] (histogram): wysokość stosu mówi, ile tasowań dało różnicę z danego przedziału.`;
    },
    why: (s) => {
      const r = middleRange(s.test!.diffs, MIDDLE);
      return `To jest obraz tego, co potrafi sam przypadek przy tych ${fmtInt(s.sessions.values.length)} sesjach. Różnice skupiają się wokół zera, a środkowe ${fmtInt(MIDDLE)}% leży od ${msSigned(r.lo)} do ${msSigned(r.hi)}. Taki histogram to [[rozkład]] (distribution) różnic w świecie sceptyka.\n\nRóżnica ze środka histogramu niczego nie dowodzi — sam przypadek daje ją bez trudu. W następnym kroku postawimy obok prawdziwą różnicę i zobaczymy, gdzie wypada.`;
    },
    formulas: (s) => {
      const r = middleRange(s.test!.diffs, MIDDLE);
      const hi = shownValue(r.hi, 2);
      const lo = shownValue(r.lo, 2);
      return [
        {
          result: { label: `szerokość środkowych ${fmtInt(MIDDLE)}% różnic (ms)`, value: shownValue(hi - lo, 2), text: fmtFixed(hi - lo, 2), tag: 'tasowania' },
          expr: minus(
            { label: `${fmtNum(100 - (100 - MIDDLE) / 2, 1)}. percentyl różnic`, value: hi, text: fmtFixed(hi, 2), tag: 'tasowania' },
            { label: `${fmtNum((100 - MIDDLE) / 2, 1)}. percentyl różnic`, value: lo, text: fmtFixed(lo, 2), tag: 'tasowania' },
          ),
          note: `[[percentyl|Percentyl]] (percentile) to granica: poniżej ${fmtNum((100 - MIDDLE) / 2, 1)}. percentyla leży ${fmtNum((100 - MIDDLE) / 2, 1)}% różnic, poniżej ${fmtNum(100 - (100 - MIDDLE) / 2, 1)}. — ${fmtNum(100 - (100 - MIDDLE) / 2, 1)}%. Ta szerokość wróci w zadaniu ${fmtInt(taskNo(WIDTH_TASK))}.`,
        },
      ];
    },
    predict: predictRange,
    apply: (s, env) => ({ ...s, phase: 'tysiace', test: runTest(s.sessions.values, s.sessions.perGroup, 'mean', env.rng(STREAM_SHUFFLE), RESAMPLES) }),
    animate: {
      duration: 7,
      frame: manyShufflesFrame,
      lead: () => `Dokładamy tasowania szybko: najpierw do ${fmtInt(SHUFFLE_MILESTONES[1])}, potem do ${fmtInt(SHUFFLE_MILESTONES[2])}. Patrz, jak klocki układają się względem Twojego zakresu.`,
    },
  },
  {
    id: 'p',
    title: 'Wartość p',
    what: (s) => {
      const t = s.test!;
      const d = realShown(s);
      return `Stawiamy prawdziwą różnicę (${msSigned(d)}) na histogramie: fioletowa linia. Linia przerywana to jej lustro, ${msSigned(-d)}. Wyróżniamy wszystkie tasowania co najmniej tak skrajne, czyli leżące co najmniej tak daleko od zera jak prawdziwa różnica, w dowolną stronę. Jest ich ${fmtInt(t.extreme)} z ${fmtInt(t.diffs.length)}.`;
    },
    why: (s) => {
      const t = s.test!;
      const rare = t.pValue < ALPHA;
      return `[[wartość p|Wartość p]] (p-value) mówi, jak często sam przypadek daje różnicę co najmniej tak dużą jak nasza. Jedynka w liczniku i w mianowniku to prawdziwy podział: on też jest jednym z możliwych przydziałów etykiet. Dzięki niej wartość p nigdy nie wychodzi zero. Nawet gdyby żadne z ${tasowanGen(t.diffs.length)} nie dorównało prawdziwej różnicy, wiedzielibyśmy tylko, że jest rzadsza niż 1 na ${fmtInt(t.diffs.length + 1)}.\n\nWyszło ${fmtFixed(t.pValue, 4)}. ${rare ? `To rzadko: mniej niż ${fmtPct(ALPHA)} tasowań dorównało prawdziwej różnicy. Zwyczajowo poniżej ${fmtNum(ALPHA)} mówi się „wynik [[istotność statystyczna|istotny statystycznie]]” (statistically significant).` : `To więcej niż zwyczajowy próg ${fmtNum(ALPHA)}, więc wyniku nie nazywa się [[istotność statystyczna|istotnym statystycznie]] (statistically significant). Nie znaczy to, że build nic nie dał — tylko że sam przypadek też mógłby dać taką różnicę.`} Zanim cokolwiek ogłosimy, trzeba jeszcze ustalić, o co dokładnie pytamy.`;
    },
    formulas: (s) => {
      const t = s.test!;
      return [pFormula(t.extreme, t.diffs.length, 'wartość p', 'liczba tasowań co najmniej tak skrajnych', 'skrajne', 'Co najmniej tak skrajne = |różnica z tasowania| ≥ |prawdziwa różnica|, czyli w dowolną stronę od zera.')];
    },
    apply: (s) => ({ ...s, phase: 'p' }),
  },
  {
    id: 'strony',
    title: 'Jedna strona czy dwie',
    what: (s) => {
      const c = tails(s.test!);
      const better = s.test!.observed < 0;
      return `Ten sam histogram, dwa pytania. „Czy po wdrożeniu jest **${better ? 'lepiej' : 'gorzej'}**?” — liczą się tylko tasowania z różnicą nie ${better ? 'większą' : 'mniejszą'} niż prawdziwa: ${better ? 'lewy' : 'prawy'} ogon, ${fmtInt(better ? c.less : c.greater)}. „Czy jest **inaczej**?” — liczą się oba ogony: ${fmtInt(c.two)}.`;
    },
    why: (s) => {
      const t = s.test!;
      const c = tails(t);
      const one = pValueFromCount(t.observed < 0 ? c.less : c.greater, c.resamples);
      return `Pytanie o jedną stronę to [[test jednostronny]] (one-sided test). Patrzy na jeden ogon, więc daje mniej więcej połowę wartości p z pytania „inaczej”, czyli [[test dwustronny|testu dwustronnego]] (two-sided test): tu ${fmtFixed(one, 4)} zamiast ${fmtFixed(t.pValue, 4)}.\n\nKusi więc, żeby wybrać stronę po obejrzeniu danych. To błąd: wtedy przy zerowym efekcie fałszywych alarmów robi się dwa razy więcej, bo zawsze patrzymy na ten ogon, w który akurat wpadł wynik. Stronę wybiera się przed spojrzeniem w dane i tylko wtedy, gdy wynik w drugą stronę niczego by nie zmienił. ${t.observed < 0 ? 'Build mógł też pogorszyć czas klatki' : 'Build mógł też poprawić czas klatki'}, a to chcemy wiedzieć — dlatego w tej lekcji pytamy „inaczej”.`;
    },
    formulas: (s) => {
      const t = s.test!;
      const c = tails(t);
      const better = t.observed < 0;
      const side = better ? c.less : c.greater;
      const split = twoSidedSplit(t.diffs, t.observed, t.tolerance);
      return [
        pFormula(side, c.resamples, `wartość p jednostronna („${better ? 'lepiej' : 'gorzej'}”)`, `tasowania w ${better ? 'lewym' : 'prawym'} ogonie`, better ? 'skrajne-lewe' : 'skrajne-prawe'),
        {
          result: { label: 'wartość p dwustronna („inaczej”)', value: pValueFromCount(c.two, c.resamples), text: fmtFixed(pValueFromCount(c.two, c.resamples), 4), tag: 'obserwowana' },
          expr: [
            '(',
            { label: 'tasowania w lewym ogonie', value: split.left, text: fmtInt(split.left), tag: 'skrajne-lewe' },
            '+',
            { label: 'tasowania w prawym ogonie', value: split.right, text: fmtInt(split.right), tag: 'skrajne-prawe' },
            '+',
            '1',
            ')',
            '/',
            '(',
            { label: 'liczba tasowań', value: c.resamples, text: fmtInt(c.resamples), tag: 'tasowania' },
            '+',
            '1',
            ')',
          ],
          note: 'Ogony liczymy względem prawdziwej różnicy i jej lustra: lewy — różnice nie większe niż −|prawdziwa|, prawy — nie mniejsze niż +|prawdziwa|.',
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'strony' }),
  },
  {
    id: 'znaczenie',
    title: 'Co ten wynik znaczy',
    what: (s) =>
      `Czytamy wynik słowami: **gdyby build nic nie zmieniał, różnica taka jak nasza albo większa zdarzałaby się w ${fmtPct(shownValue(s.test!.pValue, 4), 2)} przypadków.** Tylko tyle mówi wartość p.`,
    why: (s) => {
      const p = shownValue(s.test!.pValue, 4);
      return `Czego nie mówi: to **nie** jest szansa, że build nic nie zmienił (${fmtPct(p, 2)}), ani szansa, że build działa (${fmtPct(1 - p, 2)}). Wartość p to szansa takich danych przy założeniu, że efektu nie ma. Pytanie „czy build działa” to szansa w drugą stronę: założenia przy danych. To ta sama pomyłka co w lekcji 2.7, gdzie „szansa alarmu przy problemie” to nie „szansa problemu przy alarmie”. Żeby odwrócić kierunek, trzeba by wiedzieć, jak często buildy w ogóle coś poprawiają.\n\nWartość p nie mówi też, jak duża jest zmiana. Tym zajmie się następny krok.`;
    },
    formulas: (s) => {
      const p = shownValue(s.test!.pValue, 4);
      return [
        {
          result: { label: 'jak często sam przypadek daje taką różnicę', value: p, text: fmtPct(p, 2), tag: 'skrajne' },
          expr: [{ label: 'wartość p', value: p, text: fmtFixed(p, 4), tag: 'obserwowana' }, '×', '100%'],
          note: 'Procent światów bez efektu buildu (tasowań), w których różnica wyszła co najmniej tak skrajna jak prawdziwa.',
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'znaczenie' }),
  },
  {
    id: 'przedzial',
    title: 'Jak duża jest zmiana',
    what: (s) => {
      const ci = bootInterval(s.boot!);
      return `Obok wartości p stawiamy samą różnicę i jej przedział. Liczymy go metodą, która po polsku i po angielsku nazywa się tak samo: [[bootstrap]]. ${fmtInt(s.boot!.length)} razy losujemy ze zwracaniem ${fmtInt(s.sessions.perGroup)} sesji „przed” spośród naszych ${fmtInt(s.sessions.perGroup)} i tak samo ${fmtInt(s.sessions.values.length - s.sessions.perGroup)} sesji „po”, za każdym razem liczymy różnicę średnich. Środkowe ${fmtInt(CI_LEVEL)}% wyników to przedział: od ${msSigned(ci.lo)} do ${msSigned(ci.hi)}. Na scenie to gruby poziomy odcinek nad histogramem.`;
    },
    why: (s) => {
      const ci = bootInterval(s.boot!);
      const zeroInside = ci.lo <= 0 && ci.hi >= 0;
      const allBetter = ci.hi < 0;
      const range = allBetter
        ? `Z danymi zgodna jest poprawa od około ${ciMs(ci.hi)} do około ${ciMs(ci.lo)}${Math.abs(ci.hi) < 0.5 ? ' — czyli od prawie nic do sporo' : ''}.`
        : zeroInside
          ? `Przedział obejmuje zero: z danymi zgodna jest i poprawa, i brak zmiany.`
          : `Z danymi zgodne jest pogorszenie od około ${ciMs(ci.lo)} do około ${ciMs(ci.hi)}.`;
      const disagree =
        s.test!.pValue < ALPHA === zeroInside
          ? ` Wartość p (${fmtFixed(s.test!.pValue, 4)}) i przedział leżą tu tuż przy granicy i mówią co innego. Tasowanie i bootstrap to dwa różne przybliżenia, a przy wyniku tak blisko progu żadne z nich nie rozstrzyga sprawy.`
          : '';
      return `Wartość p odpowiada na pytanie „czy sam przypadek to tłumaczy”, a nie „ile zyskaliśmy”. Przedział mówi, jakie różnice są zgodne z danymi. ${range}${disagree}\n\nZwróć uwagę na dwa różne obrazy na jednej osi: histogram tasowań stoi wokół zera (świat bez efektu), przedział — wokół naszej różnicy (świat, który mamy). Co dokładnie znaczy [[przedział ufności]] (confidence interval), wyjaśni lekcja 6.5, a jak mówić o wielkości zmiany — lekcja 7.5.`;
    },
    formulas: (s) => {
      const ci = bootInterval(s.boot!);
      const hi = shownValue(ci.hi, 2);
      const lo = shownValue(ci.lo, 2);
      const tail = (100 - CI_LEVEL) / 2;
      return [
        diffFormula(s.sessions.values, labelsTrue(s), 'mean', 'różnica (ms)'),
        {
          result: { label: `szerokość przedziału ${fmtInt(CI_LEVEL)}% (ms)`, value: shownValue(hi - lo, 2), text: fmtFixed(hi - lo, 2), tag: 'przedzial' },
          expr: minus(
            { label: `górna granica: ${fmtNum(100 - tail, 1)}. percentyl wyników bootstrapu`, value: hi, text: fmtFixed(hi, 2), tag: 'przedzial' },
            { label: `dolna granica: ${fmtNum(tail, 1)}. percentyl wyników bootstrapu`, value: lo, text: fmtFixed(lo, 2), tag: 'przedzial' },
          ),
          note: `Szerokość przedziału mówi, jak dokładnie znamy zmianę. Węższy przedział można dostać tylko z większej liczby sesji.`,
        },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 'przedzial', boot: bootstrapDiffs(beforeOf(s.sessions), afterOf(s.sessions), env.rng(STREAM_BOOT), BOOT_DRAWS) }),
  },
  {
    id: 'miara',
    title: 'Inna miara, ten sam algorytm',
    what: (s) => {
      const t = s.measureTest!;
      const name = MEASURE_TEXT[t.measure];
      return `Przełącz miarę: średnia, [[mediana]] (median) albo [[percentyl|${P_NAME}]] (${fmtInt(PERCENTILE)}th percentile). Algorytm się nie zmienia: te same ${tasowan(t.diffs.length)} (ten sam los), tylko w każdej grupie liczymy inną miarę. Teraz miara to ${name.name}: różnica ${msSigned(realShown(s, t.measure))}, wartość p ${fmtFixed(t.pValue, 4)}.`;
    },
    why: (s) => {
      const t = s.measureTest!;
      const name = MEASURE_TEXT[t.measure];
      const sameShift =
        t.measure === 'mean'
          ? ''
          : `\n\nW tym świecie build skraca klatkę każdej sesji o tyle samo, więc prawdziwa zmiana mediany i ${MEASURE_TEXT.p95.gen} jest taka sama jak średniej. Inna różnica i inna wartość p biorą się tu z losu: ${name.name} z ${sesji(s.sessions.perGroup)} skacze między powtórzeniami bardziej niż średnia, więc ten sam efekt łatwiej ginie w przypadku. ${higherLowerP(t.measure, t.pValue > s.test!.pValue)}`;
      return `Test permutacyjny nie potrzebuje gotowego wzoru dla miary — wystarczy umieć ją policzyć w każdej grupie. Dlatego działa tak samo dla mediany — wartości środkowej — i dla ${MEASURE_TEXT.p95.gen} — czasu klatki, którego nie przekracza ${fmtInt(PERCENTILE)}% sesji. Dla takich miar gotowe wzory są trudne albo ich nie ma.\n\nRóżne miary pytają o różne rzeczy. Średnia — o wszystkie sesje razem, także te bardzo wolne. Mediana — o typową sesję. ${P_NAME} — o najwolniejsze sesje, które użytkownicy czują najbardziej. Miarę wybiera się przed testem, według pytania. Przełączanie, aż któraś da p poniżej ${fmtNum(ALPHA)}, to ta sama sztuczka co wybór strony po fakcie.${sameShift}`;
    },
    formulas: (s) => {
      const t = s.measureTest!;
      const name = MEASURE_TEXT[t.measure];
      return [
        diffFormula(s.sessions.values, labelsTrue(s), t.measure, `różnica (${name.name}, ms)`),
        pFormula(t.extreme, t.diffs.length, `wartość p (${name.name})`, 'liczba tasowań co najmniej tak skrajnych', 'skrajne'),
      ];
    },
    controls: ['measure'],
    apply: (s, env) => ({ ...s, phase: 'miara', measureTest: runTest(s.sessions.values, s.sessions.perGroup, measureParam(env), env.rng(STREAM_SHUFFLE), RESAMPLES) }),
  },
];

// Teksty liczą numery kroków z STEP_ORDER (model.ts) — kolejność musi się zgadzać z listą kroków.
if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 7.1: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane tak, żeby przebieg domyślny był zgodny z pytaniem i typowy (tests/lessons/7.1.test.ts: „przebieg domyślny”). */
export const DEFAULT_SEED_7_1 = 2148;

const lesson: Lesson<State> = {
  id: '7.1',
  title: 'Czy po zmianie jest naprawdę inaczej?',
  part: 7,
  level: 'rdzeń',
  requires: ['2.7'],
  defaultSeed: DEFAULT_SEED_7_1,
  question: (s) => {
    const d = shownDiff(s.sessions.values, labelsTrue(s), 'mean');
    return `Po wdrożeniu buildu ${BUILDS[1]} [[średnia|średni]] czas klatki w Arenie ${changeWords(d)} (${sesji(s.sessions.perGroup)} przed, ${fmtInt(s.sessions.values.length - s.sessions.perGroup)} po). Ktoś z zespołu pisze: „${d < 0 ? 'jest szybciej' : 'jest wolniej'}”. ${d < 0 ? 'Poprawa' : 'Zmiana'} czy przypadek?`;
  },
  params: [
    {
      id: 'measure',
      label: 'Miara',
      kind: 'choice',
      default: 'median',
      options: [
        { value: 'mean', label: 'średnia' },
        { value: 'median', label: 'mediana' },
        { value: 'p95', label: P_NAME },
      ],
      help: 'Miara liczona w każdej grupie; tasowania zostają te same.',
    },
  ],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
