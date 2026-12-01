/**
 * LEKCJA 6.9 „Co losować, gdy wiersze nie są niezależne?” — bootstrap grupowy i blokowy (docs/specs/6.9.md).
 *
 * Układ plików: model.ts (stałe, dane, bootstrapy, rachunki), scene.ts (obraz), lesson.ts (stan, kroki,
 * animacje — ten plik), sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe dane i wyniki losowań: część A (20 sesji × 50 próbek, rozkłady bootstrapu po wierszach
 * i po sesjach, średnie z nowych badań generatora), część B (szereg 480 minut, bootstrap po minutach i blokowy,
 * początki bloków pierwszego losowania), część C (maksimum z 30 sesji, 100 małych prób). Odchylenia, przedziały,
 * ilorazy i podpisy liczone są z tych tablic.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { variance } from '../../stats/describe';
import type { BootstrapResult } from '../../stats/estimate';
import {
  ANCHOR,
  B,
  BLOCKS,
  BLOCK_DEFAULT,
  CALC_A,
  CALC_B,
  G,
  LEVEL,
  M,
  MAX_N,
  MINUTES,
  ROWS,
  SERIES_LEVEL,
  SMALL_BIG_N,
  SMALL_N,
  STEP_ORDER,
  STREAM_BLOCK,
  STREAM_DATA,
  STREAM_MAX,
  STREAM_MIN,
  STREAM_ROWS,
  STREAM_SERIES,
  STREAM_SESS,
  STREAM_SMALL,
  STREAM_TRUTH,
  TRIES,
  TRUE_MEAN,
  TRUTH_REPS,
  blockBoot,
  blocksPerDraw,
  containChance,
  drawMinutes,
  drawStudy,
  firstBlockStarts,
  firstDraws,
  groupBoot,
  hitsOf,
  maxCase,
  rowBoot,
  sessionMeans,
  shown,
  smallCase,
  stepNo,
  truthMeans,
  type Interval,
  type MaxCase,
  type StepId,
  type StudyA,
} from './model';
import {
  A_BIN,
  A_DOMAIN,
  B_BIN,
  B_DOMAIN,
  blokow,
  columns,
  compose,
  histPair,
  ivText,
  maxScene,
  minut,
  ms,
  probek,
  prob,
  seriesParts,
  sesji,
  smallScene,
  zLosowan,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;
export type CaseC = 'max' | 'small';

/** Wynik bootstrapu w stanie: rozkład i granice przedziału percentylowego. */
export interface Boot {
  dist: Float64Array;
  lo: number;
  hi: number;
}

export interface State {
  phase: Phase;
  /** Część A: 20 sesji po 50 próbek. */
  study: StudyA;
  /** Bootstrap po wierszach (od kroku 2) i po sesjach (od kroku 5). */
  rows: Boot | null;
  sess: Boot | null;
  /** Średnie z TRUTH_REPS nowych badań generatora (od kroku 3). */
  truth: Float64Array | null;
  /** Część B: szereg minut, bootstrap po minutach i blokowy, długość bloku, początki bloków pierwszego losowania. */
  series: Float64Array | null;
  minute: Boot | null;
  block: Boot | null;
  L: number;
  starts: Uint16Array | null;
  /** Część C: przypadek pokazany w kroku 7 i dane obu przypadków. */
  caseC: CaseC;
  max: MaxCase | null;
  small: Interval[] | null;
}

export const PREDICT_RATIO = '6.9-p-iloraz';

const toBoot = (r: BootstrapResult): Boot => ({ dist: r.distribution, lo: r.lower, hi: r.upper });

function memo<V>(cache: Map<string, V>, key: string, make: () => V): V {
  let v = cache.get(key);
  if (v === undefined) {
    v = make();
    if (cache.size > 24) cache.clear();
    cache.set(key, v);
  }
  return v;
}

const cache = {
  study: new Map<string, StudyA>(),
  rows: new Map<string, Boot>(),
  sess: new Map<string, Boot>(),
  truth: new Map<string, Float64Array>(),
  series: new Map<string, Float64Array>(),
  block: new Map<string, Boot>(),
  max: new Map<string, MaxCase>(),
  small: new Map<string, Interval[]>(),
};

export const studyOf = (env: Env): StudyA => memo(cache.study, String(env.seed), () => drawStudy(env.rng(STREAM_DATA)));
export const rowsOf = (env: Env): Boot => memo(cache.rows, String(env.seed), () => toBoot(rowBoot(studyOf(env).values, env.rng(STREAM_ROWS))));
export const sessOf = (env: Env): Boot => memo(cache.sess, String(env.seed), () => toBoot(groupBoot(studyOf(env).values, studyOf(env).session, env.rng(STREAM_SESS))));
const truthOf = (env: Env): Float64Array => memo(cache.truth, String(env.seed), () => truthMeansOf(env));
const seriesOf = (env: Env): Float64Array => memo(cache.series, String(env.seed), () => drawMinutes(env.rng(STREAM_SERIES)));
/** Bootstrap blokowy szeregu; blok 1 minuty = bootstrap po minutach (strumień STREAM_MIN). */
export const blockOf = (env: Env, L: number): Boot =>
  memo(cache.block, `${env.seed}|${L}`, () => toBoot(blockBoot(seriesOf(env), L, env.rng(L === 1 ? STREAM_MIN : STREAM_BLOCK))));
const startsOf = (env: Env, L: number): Uint16Array => firstBlockStarts(env.rng(L === 1 ? STREAM_MIN : STREAM_BLOCK), L);

const truthMeansOf = (env: Env): Float64Array => truthMeans(env.rng(STREAM_TRUTH));

function setup(env: Env): State {
  return {
    phase: 'pytanie',
    study: studyOf(env),
    rows: null,
    sess: null,
    truth: null,
    series: null,
    minute: null,
    block: null,
    L: BLOCK_DEFAULT,
    starts: null,
    caseC: 'max',
    max: null,
    small: null,
  };
}

// ───────────────────────────── wartości pochodne ─────────────────────────────

const meansCache = new WeakMap<Float64Array, Float64Array>();
export function meansOf(st: StudyA): Float64Array {
  let v = meansCache.get(st.values);
  if (!v) {
    v = sessionMeans(st.values, G);
    meansCache.set(st.values, v);
  }
  return v;
}

/** Suma wszystkich próbek (próbki mają jedno miejsce po przecinku — liczymy na dziesiątych części, bez błędu). */
export function sumOf(st: StudyA): number {
  let t = 0;
  for (const v of st.values) t += Math.round(v * 10);
  return t / 10;
}

const spreadCache = new WeakMap<ArrayLike<number>, { variance: number; sd: number }>();
/** Odchylenie pokazywane na ekranie: pierwiastek z wariancji zaokrąglonej do 4 miejsc. */
export function spreadShown(xs: Float64Array): { variance: number; sd: number } {
  let v = spreadCache.get(xs);
  if (!v) {
    const va = shown(variance(xs, 1), 4);
    v = { variance: va, sd: Math.sqrt(va) };
    spreadCache.set(xs, v);
  }
  return v;
}
/** Odchylenie zaokrąglone do 3 miejsc — liczba „z ekranu”. */
export const sd3 = (xs: Float64Array): number => shown(spreadShown(xs).sd, 3);

const krok = (id: StepId): string => fmtInt(stepNo(id));
const LEVEL_PCT = `${fmtInt(LEVEL)}%`;
const HOURS = MINUTES / 60;
const godzin = (n: number): string => fmtCount(n, 'godzina', 'godziny', 'godzin');
const ivMs = (b: Boot): string => ivText(b.lo, b.hi);
/** „od 19,14 do 22,98 ms”. */
const odDo = (b: Boot): string => `od ${fmtFixed(b.lo, 2)} do ${ms(b.hi)}`;
const width = (b: Boot): number => shown(b.hi, 2) - shown(b.lo, 2);

// ───────────────────────────── obraz ─────────────────────────────

interface AOverride {
  rowCount?: number;
  sessCount?: number;
  picked?: ArrayLike<number> | null;
  colHits?: ArrayLike<number> | null;
  caption?: string;
}

function captionA(s: State): string {
  switch (s.phase) {
    case 'pytanie':
    case 'tysiac':
      return `Na górze ${sesji(G)}: w każdej kolumnie ${probek(M)} (niebieskie kropki) i pozioma kreska na wysokości średniej sesji. Dolne pasy czekają na bootstrap.`;
    case 'wiersze':
      return `Szary histogram: średnie z ${zLosowan(B)} pojedynczych wierszy. Klamra nad nim: przedział ${LEVEL_PCT}.`;
    case 'prawda':
    case 'dlaczego':
      return 'Półprzezroczysty histogram w szarym pasie: średnie z nowych badań generatora (prawda). Przerywana kreska: prawdziwa średnia Areny.';
    case 'grupowy':
      return 'Pomarańczowy histogram: średnie z losowań całych sesji. Za nim półprzezroczysta prawda z generatora; szary pas zostaje dla porównania.';
    default:
      return `Dwa przedziały z tych samych ${fmtInt(ROWS)} wierszy: szary z losowania wierszy, pomarańczowy z losowania sesji.`;
  }
}

function viewA(s: State, o: AOverride = {}): SceneSpec {
  const st = s.study;
  const col = columns({ values: st.values, g: G, means: meansOf(st), picked: o.picked ?? null, colHits: o.colHits ?? null });
  const ghost = s.truth && (s.phase === 'prawda' || s.phase === 'dlaczego' || s.phase === 'grupowy') ? s.truth : null;
  const ghostOrange = s.phase === 'grupowy';
  const rowCount = o.rowCount ?? (s.rows ? B : 0);
  const sessCount = o.sessCount ?? (s.sess ? B : 0);
  const hp = histPair({
    domain: A_DOMAIN,
    bin: A_BIN,
    grey: {
      values: s.rows?.dist ?? null,
      count: rowCount,
      title: rowCount > 0 ? `po wierszach: średnie z ${zLosowan(rowCount)}` : 'po wierszach: jeszcze nie liczony',
      iv: s.rows && rowCount === B ? s.rows : null,
      ghost: ghostOrange ? null : ghost,
      color: 'neutral',
      tag: 'wiersze',
    },
    orange: {
      values: s.sess?.dist ?? null,
      count: sessCount,
      title: sessCount > 0 ? `po sesjach: średnie z ${zLosowan(sessCount)}` : 'po sesjach: jeszcze nie liczony',
      iv: s.sess && sessCount === B ? s.sess : null,
      ghost: ghostOrange ? ghost : null,
      color: 'orange',
      tag: 'sesje',
    },
    truth: s.truth ? { value: TRUE_MEAN, text: `prawdziwa średnia Areny ${ms(TRUE_MEAN)}` } : null,
    axisTitle: 'średnia z losowania (ms)',
    digits: 2,
  });
  return compose({
    tlo: col.tlo,
    kropki: col.kropki,
    histTlo: hp.histTlo,
    szary: hp.szary,
    pom: hp.pom,
    osPion: col.osPion,
    osGora: col.osGora,
    osDol: hp.osDol,
    lines: [...col.lines, ...(hp.lines ?? [])],
    labels: [...col.labels, ...(hp.labels ?? [])],
    caption: o.caption ?? captionA(s),
  });
}

interface BOverride {
  pasted?: number;
  minuteCount?: number;
  blockCount?: number;
  caption?: string;
}

function viewB(s: State, o: BOverride = {}): SceneSpec {
  const series = s.series!;
  const L = s.L;
  const k = blocksPerDraw(L);
  const sp = seriesParts({
    series,
    L,
    starts: s.starts!,
    pasted: o.pasted,
    title: `średni czas klatki Areny, minuta po minucie (${minut(MINUTES)})`,
    midTitle: `pierwsze losowanie: ${blokow(k)} po ${fmtInt(L)} min, sklejone`,
  });
  const mc = o.minuteCount ?? B;
  const bc = o.blockCount ?? B;
  const hp = histPair({
    domain: B_DOMAIN,
    bin: B_BIN,
    grey: { values: s.minute!.dist, count: mc, title: `po minutach: średnie z ${zLosowan(mc)}`, iv: mc === B ? s.minute : null, color: 'neutral', tag: 'minuty' },
    orange: { values: s.block!.dist, count: bc, title: `bloki po ${fmtInt(L)} min: średnie z ${zLosowan(bc)}`, iv: bc === B ? s.block : null, color: 'orange', tag: 'bloki' },
    truth: { value: SERIES_LEVEL, text: `prawdziwy poziom szeregu ${ms(SERIES_LEVEL)}` },
    axisTitle: 'średnia z losowania (ms)',
    digits: 2,
  });
  return compose({
    tlo: sp.tlo,
    histTlo: hp.histTlo,
    szary: hp.szary,
    pom: hp.pom,
    osPion: sp.osPion,
    osGora: sp.osGora,
    osDol: hp.osDol,
    lines: [...(sp.lines ?? []), ...(hp.lines ?? [])],
    labels: [...(sp.labels ?? []), ...(hp.labels ?? [])],
    caption:
      o.caption ??
      `Na górze szereg minut; półprzezroczyste prostokąty to bloki pierwszego losowania. W środkowym pasku te bloki sklejone w nowy szereg ${minut(MINUTES)}. Na dole średnie z losowań.`,
  });
}

function viewC(s: State): SceneSpec {
  if (s.caseC === 'max') {
    const c = s.max!;
    return maxScene({
      sample: c.sample,
      sampleMax: c.sampleMax,
      weekMax: c.weekMax,
      maxima: c.maxima,
      count: c.maxima.length,
      iv: { lo: c.lo, hi: c.hi },
      title: `próba: ${sesji(MAX_N)} z tygodnia (długości w min)`,
      histTitle: `maksima z ${zLosowan(c.maxima.length)}`,
      caption: 'Niebieskie kropki: długości sesji w próbie. Pomarańczowy histogram: maksimum z każdego losowania. Przerywana kreska: najdłuższa sesja całego tygodnia.',
    });
  }
  const iv = s.small!;
  return smallScene(
    iv,
    TRUE_MEAN,
    `${prob(TRIES)} po ${sesji(SMALL_N)}: objęło prawdę ${fmtInt(hitsOf(iv))} z ${fmtInt(TRIES)}`,
    `prawda: ${ms(TRUE_MEAN)}`,
    `Każda pozioma kreska to przedział z jednej nowej próby ${sesji(SMALL_N)}. Cienkie objęły prawdziwą średnią, grube z lampką — chybiły.`,
  );
}

function view(s: State): SceneSpec {
  if (s.phase === 'blokowy') return viewB(s);
  if (s.phase === 'porazki') return viewC(s);
  return viewA(s);
}

// ───────────────────────────── animacje ─────────────────────────────

/** Ile wyników widać w chwili t: najpierw powoli, potem coraz szybciej. */
const grow = (t: number): number => Math.min(B, Math.floor(B * t * t));
const ROW_WINDOW = 40;
const SESS_DRAWS = 8;

const pickCache = new Map<string, Uint16Array>();
/** Numery wierszy pierwszego losowania po wierszach (ten sam ciąg co bootstrap). */
const rowPicks = (env: Env): Uint16Array => memo(pickCache, `w${env.seed}`, () => firstDraws(env.rng(STREAM_ROWS), ROWS, ROWS, 1));
/** Numery sesji pierwszych SESS_DRAWS losowań po sesjach. */
const sessPicks = (env: Env): Uint16Array => memo(pickCache, `s${env.seed}`, () => firstDraws(env.rng(STREAM_SESS), G, G, SESS_DRAWS));

function rowsFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return viewA(prev);
  if (t >= 1) return viewA(next);
  const picks = rowPicks(env);
  const i0 = Math.min(ROWS - ROW_WINDOW, Math.floor(t * (ROWS - ROW_WINDOW)));
  return viewA(next, {
    rowCount: grow(t),
    picked: picks.subarray(i0, i0 + ROW_WINDOW),
    caption: 'Pomarańczowe kropki: wiersze właśnie wylosowane. Trafiają do różnych kolumn, bo losowanie nie wie o sesjach.',
  });
}

function sessFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return viewA(prev);
  if (t >= 1) return viewA(next);
  const picks = sessPicks(env);
  const j = Math.min(SESS_DRAWS - 1, Math.floor(t * SESS_DRAWS));
  const hits = new Uint8Array(G);
  for (let k = 0; k < G; k++) hits[picks[j * G + k]]++;
  return viewA(next, {
    sessCount: grow(t),
    colHits: hits,
    caption: `Losowanie nr ${fmtInt(j + 1)}: podświetlone kolumny weszły do losowania razem ze wszystkimi próbkami; licznik nad kolumną — sesja wylosowana kilka razy.`,
  });
}

function blockFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const k = blocksPerDraw(next.L);
  const pasted = Math.min(k, Math.floor((t / 0.6) * k) + 1);
  return viewB(next, {
    pasted,
    minuteCount: grow(t),
    blockCount: grow(t),
    caption: `Wycinamy blok ${fmtInt(Math.min(pasted, k))} z ${fmtInt(k)} (pomarańczowy prostokąt na górze) i doklejamy go w środkowym pasku.`,
  });
}

// ───────────────────────────── wzory ─────────────────────────────

function spreadFormula(label: string, xs: Float64Array, tag: string, what: string): LiveFormula {
  const sp = spreadShown(xs);
  return {
    result: { label, value: sp.sd, text: fmtFixed(sp.sd, 3), tag },
    expr: ['pierwiastek z (', { label: `średni kwadrat odległości ${what} od ich średniej (ms²)`, value: sp.variance, text: fmtFixed(sp.variance, 4), tag }, ')'],
  };
}

function widthFormula(label: string, b: Boot, tag: string): LiveFormula {
  const lo = shown(b.lo, 2);
  const hi = shown(b.hi, 2);
  return {
    result: { label, value: hi - lo, text: fmtFixed(hi - lo, 2), tag },
    expr: [{ label: 'górna granica', value: hi, text: fmtFixed(hi, 2), tag }, '−', { label: 'dolna granica', value: lo, text: fmtFixed(lo, 2), tag }],
  };
}

function ratioFormula(label: string, a: { label: string; value: number; tag?: string }, b: { label: string; value: number; tag?: string }, digits = 2): LiveFormula {
  return {
    result: { label, value: a.value / b.value, text: fmtFixed(a.value / b.value, digits) },
    expr: [{ ...a, text: fmtFixed(a.value, 3) }, '/', { ...b, text: fmtFixed(b.value, 3) }],
  };
}

const C = CALC_A;

// ───────────────────────────── predykcja ─────────────────────────────

const ratioOf = (s: State): { t: number; r: number; q: number } => {
  const t = sd3(s.truth!);
  const r = sd3(s.rows!.dist);
  return { t, r, q: t / r };
};

const predictRatio: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_RATIO,
  title: 'ile razy szerszy',
  prompt: `Generator zna całą Arenę. Zrobi ${fmtInt(TRUTH_REPS)} nowych badań: w każdym ${sesji(G)}, z każdej sesji ${probek(M)}, i policzy średnią. Rozrzut tych średnich to prawdziwa niepewność wyniku.\n\n**Ile razy większe będzie odchylenie tych średnich niż odchylenie z bootstrapu po wierszach?**`,
  input: { type: 'number', min: 0.5, max: 30, step: 0.5, format: (v) => krotnie(v) },
  hints: [
    'Bootstrap po wierszach losuje próbki tak, jakby każda pochodziła z innej sesji. Czy w prawdziwym badaniu tak było?',
    `Nowe badanie to ${sesji(G)} na nowo: każda sesja przesuwa całe swoje ${probek(M)} w górę albo w dół. Na scenie widać, jak daleko od siebie stoją kreski sesji, a jak blisko kreski leżą kropki.`,
    `Rachunek z lekcji 5.8: część wariancji przypadająca na sesje = ${fmtFixed(C.between, 2)} / ${fmtFixed(C.total, 2)} = ${fmtFixed(C.icc, 3)}; efekt schematu = 1 + (${fmtInt(M)} − 1) × ${fmtFixed(C.icc, 3)} = ${fmtFixed(C.deff, 1)}; odchylenie rośnie jak pierwiastek z wariancji, więc pierwiastek z ${fmtFixed(C.deff, 1)} ≈ ${fmtFixed(C.sqrtDeff, 2)}.`,
  ],
  explanation: `Prawdziwe odchylenie jest ok. ${krotnie(C.sqrtDeff, 0)} większe: ${fmtInt(ROWS)} wierszy z ${sesji(G)} niesie tyle informacji, co ok. ${fmtInt(Math.round(C.neff))} niezależnych pomiarów, a bootstrap po wierszach liczy je jak ${fmtInt(ROWS)}. Odpowiedź „1” to wiara, że bootstrap sam wie, jak powstały dane.`,
  reveal(answer, state) {
    const s = state as State;
    const { t, r, q } = ratioOf(s);
    const v = Number(answer);
    const verdict = Math.abs(v - q) <= 1 || Math.abs(v - C.sqrtDeff) <= 1 ? 'trafione' : Math.abs(v - q) <= 2.5 ? 'blisko' : 'daleko';
    const note =
      v <= 1.5
        ? ' Typowa odpowiedź „tyle samo” zakłada, że bootstrap sam odgadnie schemat losowania. Nie odgadnie: powtarza ten, który dostał.'
        : verdict === 'trafione' && Math.abs(v - q) > 1
          ? ` Typ zgodny z rachunkiem; symulacja w tym przebiegu wypadła trochę dalej, bo ${fmtInt(TRUTH_REPS)} badań i ${fmtInt(B)} losowań też mają swój szum.`
          : '';
    return {
      truthText: `${krotnie(q, 2)} (${ms(t, 3)} wobec ${ms(r, 3)})`,
      verdict,
      comment: `Odchylenie średnich z ${fmtInt(TRUTH_REPS)} nowych badań: ${ms(t, 3)}; bootstrap po wierszach: ${ms(r, 3)}. Rachunek z lekcji 5.8 przewiduje ok. ${krotnie(C.sqrtDeff, 2)}.${note}`,
    };
  },
  samples: { correct: 5, wrong: 1 },
};

// ───────────────────────────── kroki ─────────────────────────────

const blockParam = (env: Env): number => {
  const v = env.params.block;
  return typeof v === 'number' && BLOCKS.includes(v) ? v : BLOCK_DEFAULT;
};
const caseParam = (env: Env): CaseC => (env.params.caseC === 'small' ? 'small' : 'max');

function levelsRange(st: StudyA): { lo: number; hi: number } {
  const m = meansOf(st);
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of m) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return { lo, hi };
}

/** Zdanie o zgodności bootstrapu grupowego z prawdą (zależne od losowania). */
function sessVsTruth(s: State): string {
  const a = sd3(s.sess!.dist);
  const t = sd3(s.truth!);
  const q = a / t;
  if (q >= 0.85 && q <= 1.18) return `Pomarańczowy histogram ma prawie tę samą szerokość co półprzezroczysta prawda z generatora: odchylenie ${ms(a, 3)} wobec ${ms(t, 3)}.`;
  return `Pomarańczowy histogram jest ${q < 1 ? 'węższy' : 'szerszy'} niż półprzezroczysta prawda z generatora (odchylenie ${ms(a, 3)} wobec ${ms(t, 3)}): przy ${fmtCountCase(G, 'sesji', 'sesjach')} sam bootstrap grupowy też się chwieje, ale skala jest już właściwa — to nie jest różnica ${krotnie(C.sqrtDeff, 0)}.`;
}

function blockSentence(s: State): string {
  const b = sd3(s.block!.dist);
  const share = b / CALC_B.trueSe;
  if (s.L === 1) return `Blok ${fmtInt(1)} minuty to zwykły bootstrap po minutach: oba histogramy pokazują to samo.`;
  const luck = share >= 0.95 ? ' — tym razem prawie całe, ale to los jednego szeregu' : '';
  return `Przy blokach po ${fmtInt(s.L)} min bootstrap widzi tu ${fmtPct(share)} prawdziwego odchylenia${luck} (bootstrap po minutach: ${fmtPct(sd3(s.minute!.dist) / CALC_B.trueSe)}).`;
}

const steps: Array<Step<State>> = [
  {
    id: 'tysiac',
    title: `${fmtInt(ROWS)} wierszy, ${sesji(G)}`,
    what: (s) => {
      const r = levelsRange(s.study);
      return `Na górze sceny ${sesji(G)} testu wydajności Areny, każda w swojej kolumnie. Niebieskie kropki to ${probek(M)} czasu klatki z danej sesji, pozioma kreska — średnia tej sesji. Razem ${fmtInt(ROWS)} wierszy w tabeli, średnia wszystkich: ${ms(sumOf(s.study) / ROWS)}. Kropki jednej sesji trzymają się jej kreski, a kreski różnych sesji stoją na różnych wysokościach: od ${ms(r.lo, 1)} do ${ms(r.hi, 1)}.`;
    },
    why: () =>
      `Zanim policzymy niepewność, trzeba wiedzieć, co w badaniu było losowane. Losowaliśmy ${sesji(G)}, a [[próbka|próbki]] przyszły paczkami po ${fmtInt(M)} z każdej. Inna sesja dałaby kreskę na innej wysokości; inne próbki z tej samej sesji — prawie tę samą kreskę. Tę różnicę zobaczymy w następnym kroku, gdy bootstrap dostanie same wiersze.`,
    formulas: (s) => [
      {
        result: { label: 'średnia czasu klatki (ms)', value: sumOf(s.study) / ROWS, text: fmtFixed(sumOf(s.study) / ROWS, 2), tag: 'probki' },
        expr: [{ label: `suma ${fmtInt(ROWS)} próbek (ms)`, value: sumOf(s.study), text: fmtFixed(sumOf(s.study), 1), tag: 'probki' }, '/', { label: 'liczba próbek', value: ROWS, text: fmtInt(ROWS) }],
      },
    ],
    apply: (s) => ({ ...s, phase: 'tysiac' }),
  },
  {
    id: 'wiersze',
    title: 'Bootstrap po wierszach',
    what: (s) =>
      `Robimy dokładnie to, co w lekcji 6.8: losujemy ze zwracaniem ${fmtInt(ROWS)} wierszy z ${fmtInt(ROWS)}, liczymy średnią i odkładamy wynik — ${fmtInt(B)} razy. Losowanie nie patrzy na sesje, więc kropki migają w różnych kolumnach. Szary histogram to ${fmtInt(B)} średnich z losowań; ich odchylenie wynosi ${ms(sd3(s.rows!.dist), 3)}, a ${LEVEL_PCT} [[przedział percentylowy]] sięga ${odDo(s.rows!)}.`,
    why: (s) =>
      `Tak liczy każdy kod, który dostaje samą kolumnę liczb, np. \`scipy.stats.bootstrap\`. Przedział ma szerokość ${ms(width(s.rows!))} i wygląda solidnie, bo ${fmtInt(ROWS)} wierszy to dużo. Szary kolor zostaje w tej lekcji dla metody odradzanej. Czy ten rozrzut zgadza się z prawdą, sprawdzi następny krok.`,
    formulas: (s) => [spreadFormula('odchylenie wyników po wierszach (ms)', s.rows!.dist, 'wiersze', `${fmtInt(B)} średnich`), widthFormula('szerokość przedziału po wierszach (ms)', s.rows!, 'wiersze')],
    apply: (s, env) => ({ ...s, phase: 'wiersze', rows: rowsOf(env) }),
    animate: {
      duration: 7,
      frame: rowsFrame,
      lead: `Losujemy po jednym wierszu, ${fmtInt(ROWS)} razy na losowanie; patrz, z których kolumn pochodzą wylosowane kropki.`,
    },
  },
  {
    id: 'prawda',
    title: 'Predykcja i prawda',
    what: (s) => {
      const { t, r, q } = ratioOf(s);
      return `Generator robi ${fmtInt(TRUTH_REPS)} nowych badań: za każdym razem ${sesji(G)} z prawdziwej Areny, po ${probek(M)}. Średnie tych badań tworzą półprzezroczysty histogram w szarym pasie. Ich odchylenie to prawdziwy rozrzut średniej: ${ms(t, 3)}. Bootstrap po wierszach podał ${ms(r, 3)}, czyli ${krotnie(q, 1)} za mało.`;
    },
    why: () =>
      `Bootstrap nie jest magiczny: powtarza ten schemat losowania, który mu podamy. Losowanie wierszy odtwarza badanie, w którym każda z ${fmtInt(ROWS)} próbek pochodzi z innej, niezależnej sesji. Nasze badanie tak nie wyglądało, więc przedział z kroku ${krok('wiersze')} obejmuje za krótki kawałek osi. Skąd akurat taki iloraz, policzymy w następnym kroku bez losowania.`,
    formulas: (s) => {
      const { t, r } = ratioOf(s);
      return [
        ratioFormula(
          'ile razy prawdziwe odchylenie jest większe',
          { label: `odchylenie średnich z ${fmtInt(TRUTH_REPS)} nowych badań (ms)`, value: t, tag: 'prawda' },
          { label: 'odchylenie z bootstrapu po wierszach (ms)', value: r, tag: 'wiersze' },
        ),
      ];
    },
    predict: predictRatio,
    apply: (s, env) => ({ ...s, phase: 'prawda', truth: truthOf(env) }),
  },
  {
    id: 'dlaczego',
    title: `Dlaczego ok. ${krotnie(Math.round(CALC_A.sqrtDeff))}`,
    what: () =>
      `Rachunek z lekcji 5.8, bez losowania. Poziomy sesji różnią się między sobą z wariancją ${fmtFixed(C.between, 2)} ms², a próbki wokół poziomu swojej sesji — z wariancją ${fmtFixed(C.within, 2)} ms². Część całej wariancji przypadająca na różnice między sesjami to korelacja wewnątrzgrupowa (intraclass correlation): ${fmtFixed(C.icc, 3)}. Z niej efekt schematu (design effect): ${fmtFixed(C.deff, 1)} — tyle razy większa jest wariancja średniej niż przy niezależnych wierszach. Efektywna liczebność (effective sample size): ${fmtFixed(C.neff, 1)} — tyle niezależnych pomiarów dałoby tę samą dokładność średniej co nasze ${fmtInt(ROWS)} wierszy.`,
    why: (s) =>
      `Odchylenie to pierwiastek z wariancji, więc bootstrap po wierszach zaniża je ok. ${krotnie(C.sqrtDeff, 2)} — prawie tyle, ile w kroku ${krok('prawda')} dała symulacja (${krotnie(ratioOf(s).q, 2)}). Losowanie wierszy miesza próbki z różnych sesji i udaje, że każda z ${fmtInt(ROWS)} pochodzi z innej sesji. Liczby z lekcji 5.8 przewidują skalę błędu, zanim cokolwiek wylosujemy. Następny krok naprawia samo losowanie.`,
    formulas: () => [
      {
        result: { label: 'korelacja wewnątrzgrupowa', value: C.icc, text: fmtFixed(C.icc, 3) },
        expr: [{ label: 'wariancja poziomów sesji (ms²)', value: C.between, text: fmtFixed(C.between, 2), tag: 'poziom' }, '/', { label: 'wariancja wszystkich próbek (ms²)', value: C.total, text: fmtFixed(C.total, 2), tag: 'probki' }],
      },
      {
        result: { label: 'efekt schematu', value: C.deff, text: fmtFixed(C.deff, 1) },
        expr: [{ label: 'jeden', value: 1, text: '1' }, '+', '(', { label: 'próbki w sesji', value: M, text: fmtInt(M) }, '−', { label: 'jedna', value: 1, text: '1' }, ')', '×', { label: 'korelacja wewnątrzgrupowa', value: C.icc, text: fmtFixed(C.icc, 3) }],
      },
      {
        result: { label: 'efektywna liczebność', value: ROWS / C.deff, text: fmtFixed(ROWS / C.deff, 1) },
        expr: [{ label: 'liczba wierszy', value: ROWS, text: fmtInt(ROWS) }, '/', { label: 'efekt schematu', value: C.deff, text: fmtFixed(C.deff, 1) }],
      },
      {
        result: { label: 'ile razy bootstrap po wierszach zaniża odchylenie', value: C.sqrtDeff, text: fmtFixed(C.sqrtDeff, 2) },
        expr: ['pierwiastek z (', { label: 'efekt schematu', value: C.deff, text: fmtFixed(C.deff, 1) }, ')'],
      },
      {
        result: { label: 'prawdziwe odchylenie średniej, rachunek (ms)', value: C.trueSe, text: fmtFixed(C.trueSe, 3), tag: 'prawda' },
        expr: [
          'pierwiastek z (',
          { label: 'wariancja poziomów', value: C.between, text: fmtFixed(C.between, 2), tag: 'poziom' },
          '/',
          { label: 'liczba sesji', value: G, text: fmtInt(G) },
          '+',
          { label: 'wariancja próbek w sesji', value: C.within, text: fmtFixed(C.within, 2) },
          '/',
          { label: 'liczba wierszy', value: ROWS, text: fmtInt(ROWS) },
          ')',
        ],
      },
    ],
    apply: (s) => ({ ...s, phase: 'dlaczego' }),
  },
  {
    id: 'grupowy',
    title: 'Bootstrap grupowy',
    what: (s) =>
      `Zmieniamy jedno: zamiast wierszy losujemy ze zwracaniem ${fmtInt(G)} sesji z ${fmtInt(G)} i bierzemy wszystkie ich próbki. Podświetlona kolumna to sesja w losowaniu, licznik nad kolumną („×${fmtInt(2)}”) — sesja wylosowana kilka razy. Ze sklejonych próbek liczymy średnią i odkładamy ją w pomarańczowym histogramie. Po ${fmtInt(B)} losowaniach odchylenie wynosi ${ms(sd3(s.sess!.dist), 3)}, a przedział sięga ${odDo(s.sess!)}. To [[bootstrap grupowy]] (cluster bootstrap). Reguła: losuj to, co w badaniu było losowane niezależnie — sesje, użytkowników, dni. Gdy jeden użytkownik ma kilka sesji, losuj użytkowników.`,
    why: (s) =>
      `${sessVsTruth(s)} To odpowiedź na pierwszą część pytania: uczciwy jest przedział kolegi, z losowania sesji. Przy tylko ${fmtCountCase(G, 'sesji', 'sesjach')} bootstrap grupowy daje średnio trochę za wąsko (trafia ok. ${fmtInt(ANCHOR.sessCover)} razy na ${fmtInt(TRIES)}), do czego wrócimy w kroku ${krok('porazki')}. Następny krok: dane bez sesji, jeden ciąg minut.`,
    formulas: (s) => [
      spreadFormula('odchylenie wyników po sesjach (ms)', s.sess!.dist, 'sesje', `${fmtInt(B)} średnich`),
      ratioFormula(
        'ile razy szerzej niż po wierszach',
        { label: 'odchylenie po sesjach (ms)', value: sd3(s.sess!.dist), tag: 'sesje' },
        { label: 'odchylenie po wierszach (ms)', value: sd3(s.rows!.dist), tag: 'wiersze' },
      ),
    ],
    apply: (s, env) => ({ ...s, phase: 'grupowy', sess: sessOf(env) }),
    animate: {
      duration: 8,
      frame: sessFrame,
      lead: `Losujemy całe sesje: ${fmtInt(G)} numerów ze zwracaniem, każda wylosowana sesja wnosi wszystkie swoje próbki.`,
    },
  },
  {
    id: 'blokowy',
    title: 'Szereg czasu: bootstrap blokowy',
    what: (s) => {
      const k = blocksPerDraw(s.L);
      return `Nowe dane: średni czas klatki Areny w ${fmtInt(MINUTES)} kolejnych minutach, czyli ${godzin(HOURS)} monitoringu (niebieska linia na górze). Sąsiednie minuty są do siebie podobne: linia faluje powoli zamiast skakać (więcej w lekcji 10.2). Bootstrap po minutach (szary histogram) daje odchylenie ${ms(sd3(s.minute!.dist), 3)}, a prawdziwe odchylenie średniej z takiego szeregu to ${ms(CALC_B.trueSe, 3)} z rachunku. Naprawa: tniemy szereg na bloki po ${fmtInt(s.L)} min, losujemy ${blokow(k)} ze zwracaniem i sklejamy w nowy szereg ${minut(MINUTES)} (środkowy pasek); blok może zaczynać się w dowolnej minucie. Odchylenie z tych losowań: ${ms(sd3(s.block!.dist), 3)} (pomarańczowy histogram). To [[bootstrap blokowy]] (block bootstrap). Suwak pod kartą zmienia długość bloku.`;
    },
    why: (s) =>
      `Wewnątrz bloku podobieństwo sąsiednich minut zostaje zachowane; gubi się tylko na szwach. Reguła: blok ma być dużo dłuższy niż czas, przez który minuty są do siebie podobne. ${blockSentence(s)} Uczciwie: średnio nawet bloki po ${fmtInt(BLOCK_DEFAULT)} min dają nieco za wąsko — przedział trafia średnio ok. ${fmtInt(ANCHOR.block30Cover)} razy na ${fmtInt(TRIES)}, nie ${fmtInt(LEVEL)}; przy szeregach czasu pomagają metody z części 10. Następny krok: dwa przypadki, w których nie pomaga żadna jednostka.`,
    formulas: (s) => {
      const k = blocksPerDraw(s.L);
      return [
        {
          result: { label: 'bloków w jednym losowaniu', value: k, text: fmtInt(k), tag: 'bloki' },
          expr: [{ label: 'liczba minut', value: MINUTES, text: fmtInt(MINUTES) }, '/', { label: 'długość bloku (min)', value: s.L, text: fmtInt(s.L), tag: 'bloki' }],
        },
        ratioFormula(
          'jaka część prawdziwego odchylenia (bloki)',
          { label: `odchylenie z bloków po ${fmtInt(s.L)} min (ms)`, value: sd3(s.block!.dist), tag: 'bloki' },
          { label: 'prawdziwe odchylenie średniej, rachunek (ms)', value: CALC_B.trueSe, tag: 'prawda' },
        ),
        ratioFormula(
          'jaka część prawdziwego odchylenia (minuty)',
          { label: 'odchylenie z bootstrapu po minutach (ms)', value: sd3(s.minute!.dist), tag: 'minuty' },
          { label: 'prawdziwe odchylenie średniej, rachunek (ms)', value: CALC_B.trueSe, tag: 'prawda' },
        ),
      ];
    },
    controls: ['block'],
    apply: (s, env) => {
      const L = blockParam(env);
      return { ...s, phase: 'blokowy', series: seriesOf(env), minute: blockOf(env, 1), block: blockOf(env, L), L, starts: startsOf(env, L) };
    },
    animate: {
      duration: 8,
      frame: (p, n, t) => blockFrame(p, n, t),
      lead: `Przechodzimy do szeregu ${minut(MINUTES)}. Patrz, jak bloki z górnej linii są wycinane i doklejane w środkowym pasku w losowej kolejności.`,
    },
  },
  {
    id: 'porazki',
    title: 'Kiedy bootstrap zawodzi',
    what: (s) => {
      if (s.caseC === 'max') {
        const c = s.max!;
        const above =
          c.weekMax > c.sampleMax
            ? `a najdłuższa sesja całego tygodnia trwała ${fmtFixed(c.weekMax, 1)} min`
            : 'a tu wyjątkowo najdłuższa sesja tygodnia trafiła do próby — zwykle leży dużo dalej';
        return `Przypadek „maksimum”: ${sesji(MAX_N)} z tygodnia, pytamy o najdłuższą sesję. Niebieskie kropki na górze to długości sesji w próbie; najdłuższa trwa ${fmtFixed(c.sampleMax, 1)} min. Bootstrap losuje ${fmtInt(MAX_N)} z ${fmtInt(MAX_N)} ze zwracaniem i bierze maksimum. Najdłuższa sesja próby trafia do losowania z szansą ok. ${fmtFixed(containChance(MAX_N), 2)} (wzór obok); tu trafiła do ${zLosowan(c.withMax)} z ${fmtInt(c.maxima.length)}. Dlatego pomarańczowy histogram to jeden wysoki słupek przy maksimum próby. Górna granica przedziału (${fmtFixed(c.hi, 1)} min) nie może wyjść ponad największy pomiar, ${above}. Przełącznik pod kartą pokazuje drugi przypadek.`;
      }
      const iv = s.small!;
      const h = hitsOf(iv);
      return `Przypadek „mała próba”: średni czas klatki z ${sesji(SMALL_N)}. Generator robi ${prob(TRIES)} po ${sesji(SMALL_N)} z prawdziwej Areny i z każdej liczy ${LEVEL_PCT} przedział percentylowy z bootstrapu. Cienkie kreski objęły prawdziwą średnią, grube z lampką chybiły. Tu ${verbFor(h, 'trafił', 'trafiły', 'trafiło')} ${fmtInt(h)} z ${fmtInt(TRIES)}; średnio przy ${fmtCountCase(SMALL_N, 'sesji', 'sesjach')} trafia ok. ${fmtInt(ANCHOR.small5Cover)} na ${fmtInt(TRIES)}, przy ${fmtCountCase(SMALL_BIG_N, 'sesji', 'sesjach')} ok. ${fmtInt(ANCHOR.small10Cover)}, a obiecane jest ${fmtInt(LEVEL)}. Przełącznik pod kartą pokazuje drugi przypadek.`;
    },
    why: () =>
      `Bootstrap zakłada, że próba dobrze udaje populację. Przy maksimum tak nie jest: próba rzadko zawiera najdłuższe sesje populacji, a losowanie z próby nie wyjdzie ponad jej największą wartość. Przy ${fmtCountCase(SMALL_N, 'punkcie', 'punktach')} rozrzut próby bywa wyraźnie mniejszy niż w populacji, więc przedział wychodzi za wąski. Na skrajne percentyle służy przedział z pozycji (lekcja 6.7), i to przy dużej liczbie danych. Najdłuższej sesji całego tygodnia z małej próby nie da się uczciwie oszacować bez założeń o ogonie rozkładu, więc lepiej zmienić pytanie na wysoki percentyl. Na małą próbę — więcej sesji albo ostrożnego wniosku. Na koniec wracamy do pytania.`,
    formulas: (s) => {
      if (s.caseC === 'max') {
        const c = s.max!;
        return [
          {
            result: { label: 'szansa, że losowanie zawiera najdłuższą sesję próby', value: containChance(MAX_N), text: fmtFixed(containChance(MAX_N), 3) },
            expr: [
              { label: 'pewność', value: 1, text: '1' },
              '−',
              '(',
              { label: 'sesje poza najdłuższą', value: MAX_N - 1, text: fmtInt(MAX_N - 1) },
              '/',
              { label: 'sesje w próbie', value: MAX_N, text: fmtInt(MAX_N) },
              ')',
              'do potęgi',
              { label: 'liczba numerów w losowaniu', value: MAX_N, text: fmtInt(MAX_N) },
            ],
          },
          {
            result: { label: 'część losowań z najdłuższą sesją próby', value: c.withMax / c.maxima.length, text: fmtFixed(c.withMax / c.maxima.length, 2), tag: 'maksima' },
            expr: [{ label: 'losowania z najdłuższą sesją', value: c.withMax, text: fmtInt(c.withMax), tag: 'maksima' }, '/', { label: 'wszystkie losowania', value: c.maxima.length, text: fmtInt(c.maxima.length) }],
          },
        ];
      }
      const h = hitsOf(s.small!);
      return [
        {
          result: { label: 'pokrycie w tym pokazie', value: h / TRIES, text: fmtPct(h / TRIES), tag: 'trafienie' },
          expr: [{ label: 'przedziały, które objęły prawdę', value: h, text: fmtInt(h), tag: 'trafienie' }, '/', { label: 'wszystkie próby', value: TRIES, text: fmtInt(TRIES) }],
        },
      ];
    },
    controls: ['caseC'],
    apply: (s, env) => ({
      ...s,
      phase: 'porazki',
      caseC: caseParam(env),
      max: memo(cache.max, String(env.seed), () => maxCase(env.rng(STREAM_MAX))),
      small: memo(cache.small, String(env.seed), () => smallCase(env.rng(STREAM_SMALL))),
    }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) =>
      `Uczciwy jest przedział z losowania sesji: ${odDo(s.sess!)}, wokół średniej ${ms(sumOf(s.study) / ROWS)}. ${fmtInt(ROWS)} wierszy z ${sesji(G)} niesie informację z ok. ${fmtInt(Math.round(C.neff))} niezależnych pomiarów, a przedział po wierszach (${odDo(s.rows!)}) jest ${krotnie(width(s.sess!) / width(s.rows!), 1)} węższy, niż powinien. Dla ciągu minut: losuj bloki po ${fmtInt(BLOCK_DEFAULT)}–${fmtInt(2 * BLOCK_DEFAULT)} minut i pamiętaj, że to wciąż trochę za wąsko.`,
    why: () =>
      'Zasada na każdy raport: jednostka bootstrapu = jednostka losowania. Najpierw zapytaj, co w badaniu było naprawdę niezależne — sesje, użytkownicy, dni, kawałki czasu — i dopiero to losuj. Bootstrap nie poprawia danych: kopiuje schemat losowania, który mu podasz.',
    formulas: (s) => [
      widthFormula('szerokość przedziału po sesjach (ms)', s.sess!, 'sesje'),
      widthFormula('szerokość przedziału po wierszach (ms)', s.rows!, 'wiersze'),
      {
        result: { label: 'ile razy szerszy jest uczciwy przedział', value: width(s.sess!) / width(s.rows!), text: fmtFixed(width(s.sess!) / width(s.rows!), 1) },
        expr: [{ label: 'szerokość po sesjach (ms)', value: width(s.sess!), text: fmtFixed(width(s.sess!), 2), tag: 'sesje' }, '/', { label: 'szerokość po wierszach (ms)', value: width(s.rows!), text: fmtFixed(width(s.rows!), 2), tag: 'wiersze' }],
      },
    ],
    apply: (s) => ({ ...s, phase: 'odpowiedz', series: null, minute: null, block: null, starts: null, max: null, small: null }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 6.9: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane skryptem (tests/lessons/6.9.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_6_9 = 14;

const lesson: Lesson<State> = {
  id: '6.9',
  title: 'Co losować, gdy wiersze nie są niezależne?',
  part: 6,
  level: 'rdzeń',
  requires: ['6.8', '5.8'],
  defaultSeed: DEFAULT_SEED_6_9,
  question: (s, env) => {
    const r = rowsOf(env);
    const g = sessOf(env);
    return `Test wydajności Areny: **${sesji(G)}**, z każdej **${probek(M)}** czasu klatki — w tabeli ${fmtInt(ROWS)} wierszy, średnia **${ms(sumOf(s.study) / ROWS)}**. Analityk puścił bootstrap z lekcji 6.8 po wierszach i napisał „${LEVEL_PCT} przedział: ${ivMs(r)}”. Kolega losował całe sesje i wyszło mu **${ivMs(g)}**. Który przedział jest uczciwy? I jak losować, gdy danymi jest jeden ciąg minut z ${godzin(HOURS)} monitoringu?`;
  },
  params: [
    { id: 'block', label: 'Długość bloku', kind: 'slider', default: BLOCK_DEFAULT, values: [...BLOCKS], format: (v) => `${fmtInt(v)} min` },
    {
      id: 'caseC',
      label: 'Przypadek',
      kind: 'choice',
      default: 'max',
      options: [
        { value: 'max', label: `maksimum z ${sesji(MAX_N)}` },
        { value: 'small', label: `średnia z ${sesji(SMALL_N)}` },
      ],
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

/** Do testów. */
export const _test = { viewA, viewB, viewC };
