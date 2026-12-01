/**
 * LEKCJA 6.8 „Jak zrobić tysiąc prób, mając jedną?” — bootstrap (docs/specs/6.8.md).
 *
 * Układ plików: model.ts (stałe, losowanie, miary, przedział), scene.ts (trzy warstwy w głąb), lesson.ts (stan,
 * kroki, animacje — ten plik), sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe dane: próba (40 długości sesji), numery sesji we wszystkich B losowaniach bootstrapu
 * (B × 40) i — od kroku 7 — mediany z B nowych prób z prawdziwego rozkładu (maszyna z lekcji 6.1).
 * Mediany losowań, odchylenia, granice i podpisy liczone są z tych tablic.
 */
import { mixBlocks } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { BlockItem, Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { mean, sortedCopy, variance } from '../../stats/describe';
import { normalQuantile } from '../../stats/dist';
import { Rng } from '../../stats/rng';
import { quantileCI } from '../../stats/estimate';
import {
  B,
  LEVEL,
  LONG_MIN,
  N,
  PCT,
  RATIO_TYPICAL,
  SLOW,
  STEP_MEASURES,
  STEP_ORDER,
  STREAM_BOOT,
  STREAM_SAMPLE,
  STREAM_TRUTH,
  TRUE_MEDIAN,
  cutRanks,
  distinctIn,
  drawIndices,
  drawSample,
  drawValues,
  expectedDistinct,
  hitsIn,
  measureOf,
  memo,
  missChance,
  percentileInterval,
  resultsFromIndices,
  shown,
  stepNo,
  truthMachine,
  type Measure,
  type StepId,
} from './model';
import {
  MEASURE_TEXT,
  DRAW_RISE,
  drawBlocks,
  drawSpot,
  dotLayout,
  losowan,
  mainScene,
  minutes,
  numText,
  sampleBlocks,
  rozneSesje,
  sesji,
  unitFor,
  wynikow,
  unitOf,
  valText,
  type MainOptions,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Nasza próba: N długości sesji (min, 0,1). */
  sample: Float64Array;
  /**
   * Ziarno przebiegu. Numery sesji we wszystkich B losowaniach (B × N, ok. 0,8 MB) są surowymi danymi stanu,
   * ale trzymamy je poza nim (idxOf: pamięć podręczna po ziarnie) — porównywanie stanów nie przegląda wtedy 400 000 liczb.
   */
  seed: number;
  /** Ile wyników leży z tyłu. */
  drawn: number;
  /** Które losowanie stoi na środku (−1 — żadne). */
  current: number;
  /** Liczona miara (przełącznik w kroku 8, inaczej mediana). */
  measure: Measure;
  /** Mediany z B nowych prób z prawdziwego rozkładu (od kroku 7), inaczej null. */
  machine: Float64Array | null;
}

export const PREDICT_DISTINCT = '6.8-p-rozne';

const sampleCache = new Map<string, Float64Array>();
const idxCache = new Map<string, Uint16Array>();
const machineCache = new Map<string, Float64Array>();

/** Numery sesji (0…N−1) we wszystkich B losowaniach, po N na losowanie: env.rng(STREAM_BOOT), porcje z potomków. */
export function idxOf(s: Pick<State, 'seed'>): Uint16Array {
  return memo(idxCache, String(s.seed), () => drawIndices(N, B, new Rng(s.seed, STREAM_BOOT)));
}

function setup(env: Env): State {
  const sample = memo(sampleCache, String(env.seed), () => drawSample(N, env.rng(STREAM_SAMPLE)));
  return { phase: 'pytanie', sample, seed: env.seed, drawn: 0, current: -1, measure: 'median', machine: null };
}

// ───────────────────────────── wartości pochodne ─────────────────────────────

const resCache = new WeakMap<Uint16Array, Map<Measure, Float64Array>>();

/** Wyniki miary ze wszystkich B losowań (pamięć podręczna na tablicę numerów). */
export function resultsFor(s: Pick<State, 'sample' | 'seed'>, m: Measure): Float64Array {
  const idx = idxOf(s);
  let byM = resCache.get(idx);
  if (!byM) {
    byM = new Map();
    resCache.set(idx, byM);
  }
  let r = byM.get(m);
  if (!r) {
    r = resultsFromIndices(s.sample, idx, m);
    byM.set(m, r);
  }
  return r;
}

const intCache = new WeakMap<Float64Array, ReturnType<typeof percentileInterval>>();
/** Przedział percentylowy z B wyników (pamięć podręczna). */
export function intervalOf(s: Pick<State, 'sample' | 'seed'>, m: Measure): ReturnType<typeof percentileInterval> {
  const r = resultsFor(s, m);
  let v = intCache.get(r);
  if (!v) {
    v = percentileInterval(r, LEVEL);
    intCache.set(r, v);
  }
  return v;
}

const sdCache = new WeakMap<ArrayLike<number>, { variance: number; sd: number }>();
/** Odchylenie wyników pokazywane na ekranie: pierwiastek z wariancji zaokrąglonej do 3 miejsc. */
export function spreadShown(xs: Float64Array): { variance: number; sd: number } {
  let v = sdCache.get(xs);
  if (!v) {
    const va = shown(variance(xs, 1), 3);
    v = { variance: va, sd: Math.sqrt(va) };
    sdCache.set(xs, v);
  }
  return v;
}

/** Mediana (albo inna miara) całej próby. */
export const estimateOf = (s: Pick<State, 'sample'>, m: Measure = 'median'): number => measureOf(s.sample, m);

/** Dwie środkowe wartości (od 1: N/2 i N/2 + 1) w szeregu i ich średnia. */
export function middlePair(values: ArrayLike<number>): { a: number; b: number; median: number } {
  const srt = sortedCopy(values);
  const a = srt[values.length / 2 - 1];
  const b = srt[values.length / 2];
  return { a, b, median: (a + b) / 2 };
}

const drawMedian = (s: State, j: number): ReturnType<typeof middlePair> => middlePair(drawValues(s.sample, idxOf(s), j));

const unitCache = new WeakMap<Float64Array, number>();
function unitOfResults(s: State, m: Measure): number {
  const r = resultsFor(s, m);
  let u = unitCache.get(r);
  if (u === undefined) {
    u = unitFor(r, m);
    unitCache.set(r, u);
  }
  return u;
}

const after = (s: State, id: StepId): boolean => s.phase !== 'pytanie' && stepNo(s.phase) >= stepNo(id);
const POS = N / 2;
const ord = (k: number): string => `${fmtInt(k)}.`;
const TAIL = (100 - LEVEL) / 200;
const Z95 = normalQuantile(1 - TAIL);
/** Dopełniacz: „z 1 losowania”, „z 3 losowań”. */
const zLosowan = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'losowania' : 'losowań'}`;

// ───────────────────────────── obraz ─────────────────────────────

function sampleTitle(s: State): string {
  return after(s, 'pomysl') ? `nasza próba (${sesji(N)}) gra rolę populacji` : `nasza próba: ${sesji(N)} Tarasu`;
}

function drawTitle(j: number, s: State): string {
  if (j < 0) return 'losowanie: jeszcze żadnego';
  return `losowanie nr ${fmtInt(j + 1)}: ${rozneSesje(distinctIn(idxOf(s), N, j))}`;
}

function resultsTitle(s: State, count: number): string {
  if (count === 0) return 'wyniki losowań: jeszcze brak';
  return `${MEASURE_TEXT[s.measure].plural} z ${zLosowan(count)} (${unitOf(s.measure)})`;
}

function options(s: State, override: Partial<MainOptions> = {}): MainOptions {
  const m = s.measure;
  const j = s.current;
  const res = resultsFor(s, m);
  const est = estimateOf(s, m);
  const mt = MEASURE_TEXT[m];
  const iv = intervalOf(s, m);
  const sp = spreadShown(res);
  return {
    sample: s.sample,
    sampleTitle: sampleTitle(s),
    sampleMedian: s.phase === 'pytanie' ? null : { value: est, text: `${mt.short} próby: ${valText(m, est)}`, back: after(s, 'tysiace') },
    draw: {
      hits: j >= 0 ? hitsIn(idxOf(s), N, j) : null,
      title: drawTitle(j, s),
      mark: j >= 0 && after(s, 'odloz') ? { value: measureOf(drawValues(s.sample, idxOf(s), j), m), text: `${mt.short} losowania: ${valText(m, measureOf(drawValues(s.sample, idxOf(s), j), m))}` } : null,
    },
    results: { values: res, count: s.drawn, measure: m, title: resultsTitle(s, s.drawn), unit: unitOfResults(s, m) },
    interval: after(s, 'przedzial') ? { lo: iv.lo, hi: iv.hi, text: `${fmtInt(LEVEL)}%: ${numText(m, iv.lo)}–${valText(m, iv.hi)}` } : null,
    spread: s.phase === 'tysiace' ? { center: mean(res), half: sp.sd, text: `odchylenie: ${minutes(sp.sd)}` } : null,
    machine: s.phase === 'prawda' && s.machine ? { values: s.machine, truth: TRUE_MEDIAN, truthText: `prawdziwa mediana: ${minutes(TRUE_MEDIAN, 1)}` } : null,
    caption: captionOf(s),
    ...override,
  };
}

function captionOf(s: State): string {
  switch (s.phase) {
    case 'pytanie':
    case 'proba':
      return `Z przodu nasza próba: ${sesji(N)} Tarasu, każdy szary klocek nad swoją długością. Środek i tył sceny czekają na losowania.`;
    case 'pomysl':
      return 'Próba zajmuje miejsce populacji: z niej będziemy losować. Puste ślady na środku to miejsca na wylosowane sesje.';
    case 'jedno':
      return 'Na środku jedno losowanie: słupek to sesja wylosowana kilka razy, pusty ślad — sesja, która nie trafiła.';
    case 'odloz':
      return 'Pomarańczowa kreska na środku: mediana bieżącego losowania. Z tyłu po jednym pomarańczowym klocku na losowanie.';
    case 'tysiace':
      return `Z tyłu mediany z ${zLosowan(s.drawn)}. Przerywana kreska z tyłu: mediana całej próby. Klamra: odchylenie wyników.`;
    case 'przedzial':
      return `Przygaszone klocki z tyłu: odcięte po ${fmtPct(TAIL, 1)} najmniejszych i największych wyników. Pomarańczowa klamra: przedział.`;
    case 'prawda':
      return 'Szary półprzezroczysty histogram: mediany z nowych prób z prawdziwego Tarasu (zna je tylko generator). Szara przerywana kreska: prawdziwa mediana.';
    case 'miara':
      return `Z każdego losowania liczymy: ${MEASURE_TEXT[s.measure].name}. Oś z tyłu dopasowana do tej miary.`;
    case 'odpowiedz':
      return 'Mediana próby (przerywana kreska) i przedział percentylowy (pomarańczowa klamra) — gotowe do raportu.';
  }
}

function view(s: State): SceneSpec {
  return mainScene(options(s));
}

// ───────────────────────────── animacje ─────────────────────────────

interface JumpPlan {
  /** Dla k-tego losowania: numer sesji i numer kopii (który raz trafia). */
  session: Uint16Array;
  copy: Uint8Array;
}
const jumpCache = new WeakMap<Uint16Array, JumpPlan>();

function jumpPlan(s: State): JumpPlan {
  let p = jumpCache.get(idxOf(s));
  if (!p) {
    const seen = new Uint8Array(N);
    const session = new Uint16Array(N);
    const copy = new Uint8Array(N);
    for (let k = 0; k < N; k++) {
      const i = idxOf(s)[k];
      session[k] = i;
      copy[k] = seen[i]++;
    }
    p = { session, copy };
    jumpCache.set(idxOf(s), p);
  }
  return p;
}

/** Krok 3: klocki przeskakują z przodu na środek jeden po drugim; powtórki rosną w słupki. */
function jumpFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const p = jumpPlan(next);
  const L = dotLayout(next.sample);
  const front = sampleBlocks(next.sample);
  const base = drawBlocks(next.sample, null);
  const pos = t * N;
  const done = Math.min(N, Math.floor(pos));
  const hits = new Uint16Array(N);
  const flying: BlockItem[] = [];
  for (let k = 0; k < done; k++) hits[p.session[k]]++;
  const placed = drawBlocks(next.sample, hits).slice(base.length);
  if (done < N) {
    const i = p.session[done];
    const [x, , z] = drawSpot(next.sample, i);
    const to: BlockItem = { key: `d${i}-${p.copy[done]}`, pos: [x, L.size / 2 + p.copy[done] * DRAW_RISE, z], size: L.size, color: 'blue', tags: ['losowanie'] };
    const from: BlockItem = { ...to, pos: [front[i].pos[0], front[i].pos[1] + 0.6, front[i].pos[2]] };
    const f = pos - done;
    const mid = mixBlocks([from], [to], f)[0];
    flying.push({ ...mid, pos: [mid.pos[0], mid.pos[1] + Math.sin(Math.PI * f) * 1.2, mid.pos[2]] });
  }
  const o = options(next, {
    draw: { hits: null, blocks: [...base, ...placed, ...flying], title: `losowanie: ${fmtInt(done)} z ${fmtInt(N)} numerów`, mark: null },
    caption: 'Generator losuje numer sesji, sesja przeskakuje na środek i wraca do puli.',
  });
  return mainScene(o);
}

/** Krok 5: liczba losowań rośnie — pierwsze SLOW powoli, potem porcjami. */
export function drawnAt(prevDrawn: number, t: number): number {
  const mid = 0.45;
  if (t <= mid) return Math.min(SLOW, prevDrawn + Math.floor(((SLOW - prevDrawn) * t) / mid));
  return Math.min(B, SLOW + Math.floor((B - SLOW) * ((t - mid) / (1 - mid)) ** 2));
}

function manyFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const drawn = Math.max(prev.drawn, drawnAt(prev.drawn, t));
  const s: State = { ...next, phase: 'odloz', drawn, current: drawn - 1 };
  return mainScene(options(s, { caption: `Losowanie ${fmtInt(drawn)} z ${fmtInt(B)}: losuj ${fmtInt(N)} ze zwracaniem, policz medianę, odłóż klocek.` }));
}

// ───────────────────────────── wzory ─────────────────────────────

function medianFormula(label: string, pair: { a: number; b: number; median: number }, tagAB: string, what: string): LiveFormula {
  return {
    result: { label, value: pair.median, text: fmtFixed(pair.median, 2), tag: tagAB },
    expr: [
      '(',
      { label: `${ord(POS)} ${what} w szeregu`, value: pair.a, text: fmtFixed(pair.a, 1), tag: tagAB },
      '+',
      { label: `${ord(POS + 1)} ${what} w szeregu`, value: pair.b, text: fmtFixed(pair.b, 1), tag: tagAB },
      ')',
      '/',
      { label: 'dwie wartości', value: 2, text: '2' },
    ],
  };
}

function widthFormula(m: Measure, lo: number, hi: number, label = `szerokość przedziału (${m === 'share' ? 'punkty procentowe' : 'min'})`): LiveFormula {
  const d = m === 'share' ? 1 : 2;
  const a = shown(lo, d);
  const b = shown(hi, d);
  return {
    result: { label, value: b - a, text: fmtFixed(b - a, d), tag: 'granice' },
    expr: [{ label: 'górna granica', value: b, text: fmtFixed(b, d), tag: 'granice' }, '−', { label: 'dolna granica', value: a, text: fmtFixed(a, d), tag: 'granice' }],
  };
}

// ───────────────────────────── predykcja ─────────────────────────────

const predictDistinct: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_DISTINCT,
  title: 'ile różnych sesji',
  prompt: `Generator losuje ${fmtInt(N)} razy numer sesji od 1 do ${fmtInt(N)}, ze zwracaniem: wylosowana sesja wraca do puli.\n\n**Ile RÓŻNYCH sesji trafi do takiego losowania?**`,
  input: { type: 'number', min: 1, max: N, step: 1, format: (v) => sesji(v) },
  hints: [
    'Czy przy losowaniu ze zwracaniem ta sama sesja może trafić dwa razy? Co wtedy dzieje się z liczbą różnych sesji?',
    `Policz szansę, że jedna konkretna sesja nie trafi ani razu: w każdym losowaniu omija ją ${fmtInt(N - 1)} z ${fmtInt(N)} numerów, a losowań jest ${fmtInt(N)}.`,
    `Szansa ominięcia w jednym losowaniu = ${fmtInt(N - 1)} / ${fmtInt(N)} = ${fmtFixed((N - 1) / N, 3)}. Ominięcie we wszystkich ${fmtInt(N)}: ${fmtFixed((N - 1) / N, 3)} do potęgi ${fmtInt(N)} ≈ ${fmtFixed(missChance(N), 3)}. Trafia więc średnio ${fmtFixed(1 - missChance(N), 3)} wszystkich sesji, czyli ${fmtInt(N)} × ${fmtFixed(1 - missChance(N), 3)} ≈ ${fmtNum(expectedDistinct(N), 1)} różnych.`,
  ],
  explanation: `Średnio trafia ok. ${fmtNum(expectedDistinct(N), 1)} różnych sesji: każda z szansą ${fmtFixed(missChance(N), 3)} nie trafia ani razu, a reszta miejsc to powtórki. „${fmtInt(N)}” to myślenie bez zwracania.`,
  reveal(answer, state) {
    const s = state as State;
    const k = distinctIn(idxOf(s), N, 0);
    const v = Number(answer);
    const e = expectedDistinct(N);
    const verdict = Math.abs(v - e) <= 3 ? 'trafione' : v >= N - 3 || v <= e / 2 ? 'daleko' : 'blisko';
    const note =
      v >= N - 3
        ? ` ${sesji(Math.round(v))} to prawie bez powtórek — tak byłoby bez zwracania. Ze zwracaniem co trzecia sesja wypada.`
        : verdict === 'trafione' && Math.abs(v - k) > 3
          ? ' Typ zgodny z rachunkiem: to losowanie wypadło dalej od średniej, ale kolejne będą się wahać wokół niej.'
          : '';
    return {
      truthText: `${sesji(k)} w tym losowaniu (średnio ok. ${fmtNum(e, 1)})`,
      verdict,
      comment: `W tym losowaniu ${verbFor(k, 'trafiła', 'trafiły', 'trafiło')} ${sesji(k)}, a ${fmtInt(N - k)} miejsc zajęły powtórki. Rachunek: każda sesja z szansą ${fmtFixed(missChance(N), 3)} nie trafia ani razu, więc średnio trafia ${fmtNum(e, 1)}.${note}`,
    };
  },
  samples: { correct: 25, wrong: 40 },
};

// ───────────────────────────── kroki ─────────────────────────────

const krok = (id: StepId): string => fmtInt(stepNo(id));
const measureParam = (env: Env): Measure => {
  const v = env.params.measure;
  return typeof v === 'string' && (STEP_MEASURES as readonly string[]).includes(v) ? (v as Measure) : 'p90';
};

/** Ile sesji trafiło więcej niż raz i ile razy trafiła najczęstsza. */
function repeatsOf(s: State, j: number): { multi: number; max: number } {
  const h = hitsIn(idxOf(s), N, j);
  let multi = 0;
  let max = 0;
  for (const c of h) {
    if (c > 1) multi++;
    max = Math.max(max, c);
  }
  return { multi, max };
}

const steps: Array<Step<State>> = [
  {
    id: 'proba',
    title: 'Jedna próba, brak wzoru',
    what: (s) =>
      `Z przodu sceny stoi nasza próba: ${sesji(N)} z przebudowanego Tarasu. Każdy szary klocek to jedna sesja nad swoją długością. Przerywana kreska to [[mediana]] próby: ${minutes(estimateOf(s))}. Przy parzystej liczbie sesji mediana to średnia z dwóch środkowych: ${ord(POS)} i ${ord(POS + 1)} w szeregu od najkrótszej.`,
    why: () =>
      `Do raportu potrzebujemy wiedzieć, jak bardzo ta mediana skakałaby przy innej próbie — czyli [[rozkład z prób]]. Maszyna z lekcji 6.1 losowała nowe próby z populacji, a tu populacji nie mamy: wczorajsze sesje się nie powtórzą. Wzór na [[błąd standardowy]] z lekcji 6.2 działa dla średniej i odsetka, nie dla mediany. Następny krok szuka populacji zastępczej.`,
    formulas: (s) => [medianFormula('mediana próby (min)', middlePair(s.sample), 'proba', 'sesja')],
    apply: (s) => ({ ...s, phase: 'proba' }),
  },
  {
    id: 'pomysl',
    title: 'Pomysł: próba zamiast populacji',
    what: () =>
      `Najlepszy obraz Tarasu, jaki mamy, to nasze ${sesji(N)}. Udajemy więc, że cała populacja to bardzo wiele kopii tych sesji, po równo z każdej. Losowanie z takiej populacji to [[losowanie ze zwracaniem]] (sampling with replacement, lekcja 5.3) z naszych ${sesji(N)}: wylosowana sesja wraca do puli i może trafić jeszcze raz. Podpis z przodu mówi teraz, że próba gra rolę populacji.`,
    why: () =>
      `Maszyna z lekcji 6.1 potrzebuje populacji, z której losuje — teraz ma zastępczą. W lekcji 6.1 z przodu stała prawdziwa populacja; tu jej miejsce zajmuje próba. Losowanie ze zwracaniem pilnuje, żeby każda sesja miała w każdym losowaniu tę samą szansę, jak przy kopiach. W następnym kroku maszyna rusza pierwszy raz.`,
    formulas: () => [
      {
        result: { label: 'szansa wylosowania danej sesji w jednym losowaniu', value: 1 / N, text: fmtPct(1 / N, 1) },
        expr: [{ label: 'jedna sesja', value: 1, text: '1' }, '/', { label: 'liczba sesji w próbie', value: N, text: fmtInt(N), tag: 'proba' }],
        note: 'Szansa jest taka sama w każdym losowaniu, bo wylosowana sesja wraca do puli.',
      },
    ],
    apply: (s) => ({ ...s, phase: 'pomysl' }),
  },
  {
    id: 'jedno',
    title: 'Jedno losowanie',
    what: (s) => {
      const k = distinctIn(idxOf(s), N, 0);
      const r = repeatsOf(s, 0);
      return `Generator losuje ${fmtInt(N)} razy numer sesji od 1 do ${fmtInt(N)}, za każdym razem z pełnej puli. Wylosowana sesja przeskakuje na środek sceny; sesja wylosowana kilka razy tworzy słupek, niewylosowana zostawia pusty ślad. W tym losowaniu ${verbFor(k, 'trafiła', 'trafiły', 'trafiło')} ${sesji(k)}; ${fmtInt(r.multi)} z nich ${verbFor(r.multi, 'trafiła', 'trafiły', 'trafiło')} więcej niż raz, najczęstsza — ${krotnie(r.max)}. Taki zestaw to [[próba bootstrapowa]] (bootstrap resample): tyle sesji, ile jest w danych, wylosowanych z nich ze zwracaniem.`;
    },
    why: () =>
      `Losowanie ze zwracaniem daje próbę trochę inną niż oryginał: część sesji wypada, inne się powtarzają. Tak samo inna próba z prawdziwego Tarasu miałaby inne sesje. Liczba różnych sesji zmienia się między losowaniami, ale średnio wynosi ok. ${fmtNum(expectedDistinct(N), 1)} (wzory obok). W następnym kroku liczymy na tej próbie medianę.`,
    formulas: (s) => {
      const k = distinctIn(idxOf(s), N, 0);
      const miss = shown(missChance(N), 3);
      return [
        {
          result: { label: 'szansa, że sesja nie trafi ani razu', value: missChance(N), text: fmtFixed(missChance(N), 3) },
          expr: [{ label: `szansa ominięcia w jednym losowaniu (${fmtInt(N - 1)} z ${fmtInt(N)} numerów)`, value: (N - 1) / N, text: fmtFixed((N - 1) / N, 3) }, 'do potęgi', { label: 'liczba losowań', value: N, text: fmtInt(N) }],
        },
        {
          result: { label: 'średnia liczba różnych sesji', value: N * (1 - miss), text: fmtNum(N * (1 - miss), 1) },
          expr: [{ label: 'liczba losowań', value: N, text: fmtInt(N) }, '×', '(', { label: 'pewność', value: 1, text: '1' }, '−', { label: 'szansa, że sesja nie trafi', value: miss, text: fmtFixed(miss, 3) }, ')'],
        },
        {
          result: { label: 'różne sesje w tym losowaniu', value: k, text: fmtInt(k), tag: 'losowanie' },
          expr: [{ label: 'liczba losowań', value: N, text: fmtInt(N) }, '−', { label: 'losowania, które trafiły w już wylosowaną sesję', value: N - k, text: fmtInt(N - k), tag: 'losowanie' }],
        },
      ];
    },
    predict: predictDistinct,
    apply: (s) => ({ ...s, phase: 'jedno', current: 0 }),
    animate: { duration: 7, frame: (p, n, t) => jumpFrame(p, n, t), lead: `Generator losuje ${fmtInt(N)} numerów ze zwracaniem; patrz na środek sceny.` },
  },
  {
    id: 'odloz',
    title: 'Policz i odłóż',
    what: (s) => {
      const meds = [0, 1, 2].map((j) => minutes(drawMedian(s, j).median));
      return `Na próbie bootstrapowej liczymy to samo co na danych: medianę. Sortujemy ${fmtInt(N)} wylosowanych długości (powtórka liczy się tyle razy, ile trafiła) i bierzemy średnią z ${ord(POS)} i ${ord(POS + 1)} wartości. Wynik odkładamy z tyłu jako pomarańczowy klocek. Potem drugie i trzecie losowanie, każde od nowa z pełnej puli. Mediany trzech losowań: ${fmtList(meds)}; na środku stoi trzecie losowanie.`;
    },
    why: (s) => {
      const meds = [0, 1, 2].map((j) => shown(drawMedian(s, j).median, 2));
      const range = Math.max(...meds) - Math.min(...meds);
      const spread = range < 0.005 ? 'Tu trzy klocki wypadły w jednym miejscu — przypadek; kolejne losowania się rozejdą.' : `Trzy klocki różnią się już o ${minutes(range)}.`;
      return `Każde losowanie daje jeden klocek „wyniku z próby” — dokładnie jak maszyna z lekcji 6.1, tylko zamiast nowych sesji z Tarasu bierzemy powtórki naszych. ${spread} Żeby zobaczyć kształt tego rozrzutu, potrzeba tysięcy losowań.`;
    },
    formulas: (s) => {
      const meds = [0, 1, 2].map((j) => shown(drawMedian(s, j).median, 2));
      const hi = Math.max(...meds);
      const lo = Math.min(...meds);
      return [
        medianFormula('mediana trzeciego losowania (min)', drawMedian(s, 2), 'losowanie', 'wartość'),
        {
          result: { label: 'rozstęp trzech median (min)', value: hi - lo, text: fmtFixed(hi - lo, 2), tag: 'wyniki' },
          expr: [{ label: 'największa mediana', value: hi, text: fmtFixed(hi, 2), tag: 'wyniki' }, '−', { label: 'najmniejsza mediana', value: lo, text: fmtFixed(lo, 2), tag: 'wyniki' }],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odloz', drawn: 3, current: 2 }),
  },
  {
    id: 'tysiace',
    title: 'Tysiące razy',
    what: (s) => {
      const sp = spreadShown(resultsFor(s, 'median'));
      return `Powtarzamy: wylosuj ${fmtInt(N)} ze zwracaniem, policz medianę, odłóż klocek. Pierwsze ${losowan(SLOW)} szło powoli, potem porcjami do ${fmtInt(B)}. Z tyłu stoi histogram ${fmtInt(B)} median; klocek oznacza teraz kilka wyników (podpis nad histogramem). Ten histogram to [[rozkład bootstrapowy]] (bootstrap distribution), a cała procedura — losuj z własnych danych, policz, odłóż, powtórz — to [[bootstrap]] (bootstrap). Klamra pokazuje odchylenie wyników: ${minutes(sp.sd)}.`;
    },
    why: (s) => {
      const sp = spreadShown(resultsFor(s, 'median'));
      return `Odchylenie rozkładu z prób to błąd standardowy: typowa odległość wyniku z próby od prawdy. Dla mediany nie mieliśmy wzoru, a odchylenie ${fmtInt(B)} median z losowań jest jego szacunkiem: mediana z ${sesji(N)} chybia typowo o ok. ${minutes(sp.sd, 1)}. Szerokość rozkładu z prób odczytaliśmy z jednej próby. Następny krok zamienia histogram w przedział.`;
    },
    formulas: (s) => {
      const sp = spreadShown(resultsFor(s, 'median'));
      return [
        {
          result: { label: 'odchylenie wyników (min)', value: sp.sd, text: fmtFixed(sp.sd, 2), tag: 'odchylenie' },
          expr: ['pierwiastek z (', { label: `średni kwadrat odległości ${fmtInt(B)} median od ich średniej (min²)`, value: sp.variance, text: fmtFixed(sp.variance, 3), tag: 'wyniki' }, ')'],
          note: `Średni kwadrat liczymy z dzieleniem przez liczbę wyników − 1, czyli przez ${fmtInt(B - 1)}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'tysiace', drawn: B, current: B - 1 }),
    animate: { duration: 9, frame: manyFrame, lead: `Maszyna powtarza to samo: wylosuj ${fmtInt(N)} ze zwracaniem, policz medianę, odłóż klocek. Najpierw powoli, potem porcjami.` },
  },
  {
    id: 'przedzial',
    title: 'Przedział z percentyli',
    what: (s) => {
      const iv = intervalOf(s, 'median');
      const r = cutRanks(B, LEVEL);
      return `Sortujemy ${fmtInt(B)} median od najmniejszej i odcinamy po ok. ${fmtPct(TAIL, 1)} z każdej strony. Granice to wynik nr ${fmtInt(r.lo)} i wynik nr ${fmtInt(r.hi)} w szeregu: ${minutes(iv.lo)} i ${minutes(iv.hi)}; pod dolną zostaje ${wynikow(r.lo - 1)}, nad górną — ${wynikow(B - r.hi)}. Odcięte klocki z tyłu są przygaszone. Ten zakres to [[przedział percentylowy]] (percentile interval): środkowe ${fmtInt(LEVEL)}% wyników bootstrapu.`;
    },
    why: (s) => {
      const iv = intervalOf(s, 'median');
      const est = shown(estimateOf(s), 2);
      const down = est - shown(iv.lo, 2);
      const up = shown(iv.hi, 2) - est;
      const shape =
        Math.abs(up - down) < 0.3
          ? 'tu przedział wyszedł prawie symetryczny'
          : `dolna granica leży ${minutes(down)} pod medianą próby, a górna ${minutes(up)} nad nią — przedział nie musi być symetryczny`;
      return `To odpowiedź na pytanie z początku lekcji, bez żadnego wzoru: mediana ${minutes(est)}, ${fmtInt(LEVEL)}% [[przedział ufności]] od ${minutes(iv.lo)} do ${minutes(iv.hi)}. Nie zakładaliśmy też kształtu dzwonu: granice wzięliśmy prosto z histogramu, więc ${shape}. Następny krok sprawdza, czy ta szerokość zgadza się z prawdą.`;
    },
    formulas: (s) => {
      const iv = intervalOf(s, 'median');
      const r = cutRanks(B, LEVEL);
      return [
        { result: { label: 'numer dolnej granicy w szeregu', value: r.lo, text: fmtInt(r.lo), tag: 'granice' }, expr: [{ label: 'odcinana część z dołu', value: TAIL, text: fmtFixed(TAIL, 3) }, '×', { label: 'liczba losowań', value: B, text: fmtInt(B) }] },
        { result: { label: 'numer górnej granicy w szeregu', value: r.hi, text: fmtInt(r.hi), tag: 'granice' }, expr: [{ label: 'część do górnej granicy', value: 1 - TAIL, text: fmtFixed(1 - TAIL, 3) }, '×', { label: 'liczba losowań', value: B, text: fmtInt(B) }] },
        widthFormula('median', iv.lo, iv.hi),
      ];
    },
    apply: (s) => ({ ...s, phase: 'przedzial' }),
  },
  {
    id: 'prawda',
    title: 'Sprawdzian z prawdą',
    what: (s) => {
      const t = spreadShown(s.machine!);
      const b = spreadShown(resultsFor(s, 'median'));
      return `Tego w pracy zrobić się nie da: generator zna prawdziwy rozkład długości sesji, więc maszyna z lekcji 6.1 losuje ${fmtInt(B)} nowych prób po ${sesji(N)} z prawdziwego Tarasu. Ich mediany tworzą szary półprzezroczysty histogram za pomarańczowym; szara przerywana kreska to prawdziwa mediana, ${minutes(TRUE_MEDIAN, 1)}. Odchylenie median z nowych prób: ${minutes(t.sd)}, z bootstrapu: ${minutes(b.sd)}.`;
    },
    why: (s) => {
      const t = shown(spreadShown(s.machine!).sd, 2);
      const b = shown(spreadShown(resultsFor(s, 'median')).sd, 2);
      const q = quantileCI(s.sample, 0.5, LEVEL / 100);
      const iv = intervalOf(s, 'median');
      const wb = iv.hi - iv.lo;
      const wq = q.upper - q.lower;
      const like = wq / wb >= 0.75 && wq / wb <= 1.33 ? 'podobny zakres, policzony inną drogą' : `tu wyraźnie ${wq > wb ? 'szerszy' : 'węższy'}, bo miejsca w szeregu są całkowite`;
      const miss = Math.abs(b / t - 1) < 0.005 ? 'trafił w prawdziwe odchylenie co do procenta' : b / t >= 1 ? `przeszacował prawdziwe odchylenie o ${fmtPct(b / t - 1)}` : `niedoszacował prawdziwego odchylenia o ${fmtPct(1 - b / t)}`;
      const typical = b / t >= RATIO_TYPICAL[0] && b / t <= RATIO_TYPICAL[1];
      const end = typical
        ? 'Metoda trafia w szerokość, choć nie zna populacji.'
        : 'Ta próba wypadła nietypowo, a bootstrap zna tylko próbę — dlatego tym razem chybił szerokości. Przy większości prób trafia blisko, choć populacji nie zna.';
      return `W tym losowaniu bootstrap ${miss}; między próbami ten iloraz waha się zwykle od ok. ${fmtNum(RATIO_TYPICAL[0], 1)} do ${fmtNum(RATIO_TYPICAL[1], 1)}. Środek pomarańczowego histogramu leży przy medianie PRÓBY (${minutes(estimateOf(s))}), nie przy prawdzie: bootstrap mierzy szerokość, nie poprawia oszacowania. Przedział z pozycji z lekcji 6.7 (sesje nr ${fmtInt(q.lowerRank)} i ${fmtInt(q.upperRank)} w szeregu próby) daje od ${minutes(q.lower, 1)} do ${minutes(q.upper, 1)} — ${like}. ${end}`;
    },
    formulas: (s) => {
      const t = shown(spreadShown(s.machine!).sd, 2);
      const b = shown(spreadShown(resultsFor(s, 'median')).sd, 2);
      return [
        {
          result: { label: 'odchylenie z bootstrapu / prawdziwe odchylenie', value: b / t, text: fmtFixed(b / t, 2) },
          expr: [{ label: 'odchylenie wyników bootstrapu (min)', value: b, text: fmtFixed(b, 2), tag: 'wyniki' }, '/', { label: 'odchylenie median z nowych prób (min)', value: t, text: fmtFixed(t, 2), tag: 'maszyna' }],
          note: 'Iloraz 1 znaczy: bootstrap trafił w szerokość dokładnie. W pracy tego sprawdzianu nie ma — dlatego warto zobaczyć go raz tutaj.',
        },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 'prawda', machine: memo(machineCache, String(env.seed), () => truthMachine(N, 'median', B, env.rng(STREAM_TRUTH))) }),
  },
  {
    id: 'miara',
    title: 'Inna miara, ten sam algorytm',
    what: (s) => {
      const m = s.measure;
      const iv = intervalOf(s, m);
      return `Przełącznikiem pod kartą wybierasz, co liczymy na każdej próbie bootstrapowej: medianę, ${ord(PCT)} [[percentyl]], odsetek sesji dłuższych niż ${fmtInt(LONG_MIN)} min albo średnią. Zmienia się tylko jedna linijka algorytmu — „policz”; losowanie, odkładanie i odcinanie po ${fmtPct(TAIL, 1)} zostają te same. Teraz: ${MEASURE_TEXT[m].name}. Na całej próbie ${valText(m, estimateOf(s, m))}; ${fmtInt(LEVEL)}% przedział percentylowy od ${valText(m, iv.lo)} do ${valText(m, iv.hi)}.`;
    },
    why: (s) => {
      const m = s.measure;
      const iv = intervalOf(s, m);
      const ivMed = intervalOf(s, 'median');
      const w = iv.hi - iv.lo;
      const wMed = ivMed.hi - ivMed.lo;
      let first: string;
      if (m === 'median') first = `To przedział z kroku ${krok('przedzial')}. Przełącz na ${MEASURE_TEXT.p90.short} albo odsetek.`;
      else if (m === 'p90') {
        const cmp = w >= wMed ? `${krotnie(w / wMed)} szerszy` : `${krotnie(wMed / w)} węższy`;
        first =
          w >= 1.5 * wMed
            ? `${ord(PCT)} percentyl z ${sesji(N)} opiera się na kilku najdłuższych sesjach, więc skacze mocno: przedział jest ${cmp} niż dla mediany.`
            : `${ord(PCT)} percentyl z ${sesji(N)} opiera się na kilku najdłuższych sesjach. Tu przedział jest tylko ${cmp} niż dla mediany, bo w tej próbie już mediana skacze wyjątkowo mocno (szerokość ${minutes(wMed)}).`;
      }
      else if (m === 'share') {
        const e = shown(estimateOf(s, m), 1);
        first = `Odsetek ma wzór z lekcji 6.2, ale bootstrap go nie potrzebuje: przedział sięga ${fmtFixed(e - shown(iv.lo, 1), 1)} punktu procentowego pod odsetek z próby i ${fmtFixed(shown(iv.hi, 1) - e, 1)} punktu nad niego.`;
      }
      else {
        const se = Math.sqrt(variance(s.sample, 1) / N);
        first = `Dla średniej wzór z lekcji 6.5 (średnia ± ${fmtFixed(Z95, 2)} × błąd standardowy) daje szerokość ${minutes(2 * Z95 * se)}, bootstrap — ${minutes(w)}. Tu da się porównać, przy medianie i ${MEASURE_TEXT.p90.short} wzoru brak.`;
      }
      return `${first} Jeden przepis zastępuje osobny wzór dla każdej miary.`;
    },
    formulas: (s) => {
      const iv = intervalOf(s, s.measure);
      return [widthFormula(s.measure, iv.lo, iv.hi)];
    },
    controls: ['measure'],
    apply: (s, env) => ({ ...s, phase: 'miara', measure: measureParam(env) }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const iv = intervalOf(s, 'median');
      return `Wracamy do pytania. Mediana długości sesji na przebudowanym Tarasie: ${minutes(estimateOf(s))}; ${fmtInt(LEVEL)}% przedział percentylowy z bootstrapu: od ${minutes(iv.lo)} do ${minutes(iv.hi)}. Do raportu: „mediana ${fmtFixed(estimateOf(s), 2)} min, ${fmtInt(LEVEL)}% przedział bootstrapowy ${fmtFixed(iv.lo, 2)}–${minutes(iv.hi)} (${sesji(N)}, ${losowan(B)})”.`;
    },
    why: () =>
      `Jutro dla ${MEASURE_TEXT.p90.short} albo odsetka sesji dłuższych niż ${fmtInt(LONG_MIN)} min — ten sam kod ze zmienioną jedną linijką „policz” (ściąga). Bootstrap nie dodaje danych: szerokość ustala ${sesji(N)} w próbie, a nie liczba losowań. Zakłada też, że sesje są od siebie niezależne — co robić, gdy nie są, pokaże lekcja 6.9.`,
    formulas: (s) => {
      const iv = intervalOf(s, 'median');
      return [medianFormula('mediana próby (min)', middlePair(s.sample), 'proba', 'sesja'), widthFormula('median', iv.lo, iv.hi)];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz', measure: 'median', machine: null }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 6.8: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane skryptem (tests/lessons/6.8.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_6_8 = 7;

const lesson: Lesson<State> = {
  id: '6.8',
  title: 'Jak zrobić tysiąc prób, mając jedną?',
  part: 6,
  level: 'rdzeń',
  requires: ['6.1'],
  defaultSeed: DEFAULT_SEED_6_8,
  question: (s) =>
    `Przebudowany Taras działa od wczoraj: **${sesji(N)}**, mediana długości sesji **${minutes(estimateOf(s))}**. Do raportu potrzebny jest przedział dla mediany, a lekcja 6.2 dała wzór na błąd standardowy tylko dla średniej i odsetka. Nowych prób, jak w maszynie z lekcji 6.1, nie mamy — Taras jest jeden. Jak policzyć niepewność mediany, a jutro tym samym sposobem — ${ord(PCT)} percentyla czy odsetka sesji dłuższych niż ${fmtInt(LONG_MIN)} min?`,
  params: [
    {
      id: 'measure',
      label: 'Co liczymy na każdym losowaniu',
      kind: 'choice',
      default: 'p90',
      options: STEP_MEASURES.map((m) => ({ value: m, label: MEASURE_TEXT[m].name })),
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
export const _test = { drawnAt, middlePair };
