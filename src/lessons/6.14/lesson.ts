/**
 * LEKCJA 6.14 „Jaką liczbę wpisać w wymaganie «czas klatki poniżej X»?” — przedział ufności, predykcji i tolerancji.
 *
 * Układ plików lekcji:
 *   model.ts   — populacja 600 sesji mocnego sprzętu, próba 40 sesji, trzy granice z pokazanych liczb, mnożnik k,
 *                granica z pozycji, pokaz „100 prób”,
 *   scene.ts   — populacja, kropki próby, flagi granic, stos „100 prób”,
 *   lesson.ts  — stan, siedem kroków, obraz i animacja kroku 4 (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — przedział predykcji, przedział tolerancji, przedział jednostronny, granica tolerancji z pozycji.
 *
 * Stan = faza + surowe losowania (populacja, próba, wyniki „100 prób”) + liczebność z suwaka (kroki 3 i 5)
 * i liczebność z przełącznika (krok 6). Średnia, odchylenie i granice liczone przy rysowaniu.
 */
import { ease, lerp, phase } from '../../engine/anim';
import { fmtCountCase, fmtFixed, fmtInt, krotnie, verbFor } from '../../engine/format';
import type { Env, LiveFormula, Lesson, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import { binomialAtMost } from '../../stats/prob';
import {
  ABOVE_SHARE,
  AXIS_MS,
  BIN_MS,
  COV,
  DEFAULT_SEED_6_14,
  K_TABLE_N,
  LEVEL,
  N,
  N_BIG,
  POS_N_VALUES,
  REQ_MS,
  STEP_N_VALUES,
  STEP_ORDER,
  TRIALS,
  Z95,
  aboveCount,
  allBelow,
  boundsOf,
  draws,
  kOf,
  minPosN,
  population,
  posRank,
  roundTo,
  sampleStats,
  shareBelow,
  smallestN,
  stepNo,
  tOne,
  tolFine,
  trialBounds,
  type Bounds,
  type Draws,
  type Population,
  type StepId,
} from './model';
import { L_STEPS, f1, f2, f3, ms, ofHundred, pct0, pct1, prob, scene, sesjach, sesji, sesjiGen, term, type Flag, type Look, type StackRow } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  pop: Population;
  d: Draws;
  /** Liczebność z suwaka (kroki 3 i 5; średnia i odchylenie zostają z próby). */
  n: number;
  /** Liczebność z przełącznika kroku 6. */
  nPos: number;
}

export const PREDICT_NARROW = '6.14-p-zwezenie';
export const PREDICT_HUNDRED = '6.14-p-sto';

function setup(env: Env): State {
  return { phase: 'pytanie', pop: population(env), d: draws(env), n: N, nPos: POS_N_VALUES[1] };
}

const krok = (id: StepId): string => fmtInt(stepNo(id));
/** „w 1 próbie”, „w 62 próbach” (bez przyimka). */
const probach = (k: number): string => fmtCountCase(k, 'próbie', 'próbach');
const POP_SIZE = (s: State): number => s.pop.values.length;

// ───────────────────────────── liczby pokazywane ─────────────────────────────

export const statsOf = (s: State) => sampleStats(s.d.raw, N);
/** Granice z próby kroków przy liczebności n (domyślnie 40). */
export const boundsAt = (s: State, n = N): Bounds => {
  const st = statsOf(s);
  return boundsOf(st.mean, st.sd, n);
};
const countsMemo = new WeakMap<State, { ci: number; naive: number; pred: number; tol: number }>();
export const counts = (s: State): { ci: number; naive: number; pred: number; tol: number } => {
  let hit = countsMemo.get(s);
  if (!hit) {
    hit = { ci: aboveCount(s.d, s.pop.p95, 'ci'), naive: aboveCount(s.d, s.pop.p95, 'naive'), pred: aboveCount(s.d, s.pop.p95, 'pred'), tol: aboveCount(s.d, s.pop.p95, 'tol') };
    countsMemo.set(s, hit);
  }
  return hit;
};
const below = (s: State, b: number): string => `poniżej: ${pct0(shareBelow(s.pop, b))} sesji`;

/** Granica z pozycji dla pierwszych n sesji próby: numer w szeregu, wartość, numer sesji (do lampki), ufność. */
export function posOf(s: State, n: number): { rank: number; value: number; index: number; conf: number; usesMax: boolean } {
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => s.d.raw[a] - s.d.raw[b] || a - b);
  const r = posRank(n);
  const rank = Number.isNaN(r.rank) ? n : r.rank;
  return { rank, value: s.d.raw[idx[rank - 1]], index: idx[rank - 1], conf: Number.isNaN(r.rank) ? 1 - allBelow(n) : r.conf, usesMax: Number.isNaN(r.rank) };
}

/** Zakres „zwykle od … do …” liczby prób z granicą predykcji nad p95 (5% i 95% rozkładu dwumianowego). */
export function usualRange(share: number, n = TRIALS): [number, number] {
  let a = 0;
  while (binomialAtMost(a, n, share) < 0.05) a++;
  let b = a;
  while (binomialAtMost(b, n, share) < 0.95) b++;
  return [a, b];
}
const PRED_RANGE = usualRange(ABOVE_SHARE.pred);

const MIN59 = minPosN();
const T2 = roundTo(tOne(N, 1 - (1 - LEVEL) / 2), 3);

// ───────────────────────────── obraz ─────────────────────────────

const flagCi = (s: State, b: Bounds, op = 1): Flag => ({ kind: 'ci', value: b.ci, text: `ufność: ${ms(b.ci)}`, counter: below(s, b.ci), labelOpacity: op });
const flagPred = (s: State, b: Bounds, op = 1): Flag => ({ kind: 'pred', value: b.pred, text: `predykcja: ${ms(b.pred)}`, counter: below(s, b.pred), labelOpacity: op });
const flagTol = (s: State, b: Bounds, op = 1): Flag => ({ kind: 'tol', value: b.tol, text: `tolerancja (95% sesji): ${ms(b.tol)}`, counter: below(s, b.tol), labelOpacity: op });

function kTable(): OverlaySpec {
  return {
    kind: 'table',
    id: 'tabela',
    title: 'mnożnik k (95% sesji, ufność 95%)',
    placement: 'corner',
    columns: ['k'],
    rows: K_TABLE_N.map((n) => ({ header: sesji(n), cells: [{ text: f3(kOf(n)), strong: n === N }] })),
  };
}

function questionsTable(): OverlaySpec {
  return {
    kind: 'table',
    id: 'tabela',
    title: 'Trzy pytania do jednej próby',
    placement: 'bottom',
    columns: ['pytanie', 'dotyczy'],
    rows: [
      { header: '(a)', cells: [{ text: 'jaki jest średni czas klatki na mocnym sprzęcie?' }, { text: 'średniej' }] },
      { header: '(b)', cells: [{ text: 'ile pokaże następna pojedyncza sesja?' }, { text: 'jednej sesji' }] },
      { header: '(c)', cells: [{ text: 'poniżej jakiego czasu jest 95% wszystkich sesji?' }, { text: 'wszystkich sesji' }] },
    ],
  };
}

function answersTable(b: Bounds): OverlaySpec {
  return {
    kind: 'table',
    id: 'tabela',
    title: 'Odpowiedzi',
    placement: 'bottom',
    columns: ['granica', 'przedział'],
    rows: [
      { header: '(a) średnia', cells: [{ text: ms(b.ci) }, { text: 'ufności' }] },
      { header: '(b) następna sesja', cells: [{ text: ms(b.pred) }, { text: 'predykcji' }] },
      { header: '(c) 95% sesji', cells: [{ text: ms(b.tol), strong: true }, { text: 'tolerancji', strong: true }] },
    ],
  };
}

/** Kreski „100 prób”: koniec kreski = granica (pośrodku animacji — między predykcją a tolerancją). */
function stackRows(s: State, p: number, k = TRIALS): StackRow[] {
  const rows: StackRow[] = [];
  for (let j = 0; j < k; j++) {
    const tb = trialBounds(s.d.tm[j], s.d.ts[j]);
    const hi = lerp(tb.pred, tb.tol, p);
    rows.push({ hi, hit: hi >= s.pop.p95 });
  }
  return rows;
}

function baseLook(s: State, caption: string): Look {
  const st = statsOf(s);
  return {
    domain: AXIS_MS,
    tick: 1,
    labelEvery: 2,
    axisTitle: 'czas klatki sesji (ms)',
    popValues: s.pop.values,
    popBin: BIN_MS,
    popOpacity: 0.5,
    truth: { value: s.pop.p95, text: `prawdziwe p95: ${ms(s.pop.p95)}` },
    dots: { values: s.d.raw.subarray(0, N), mean: st.mean, lamps: [] },
    flags: [],
    stack: null,
    caption,
  };
}

function caption(s: State): string {
  switch (s.phase) {
    case 'pytanie':
    case 'pytania':
      return `Szare klocki (przygaszone): ${sesji(POP_SIZE(s))} mocnego sprzętu — tego analityk nie zna. Niebieskie kropki: ${sesji(N)} próby, niebieska kreska pod nimi: średnia.`;
    case 'srednia':
      return 'Wąska pomarańczowa flaga: górna granica dla średniej. Cienka linia w górę pokazuje, gdzie wypada wśród sesji populacji.';
    case 'nastepna':
      return `Flagi: wąska — ufność, średnia — predykcja; suwak zmienia liczebność (teraz ${sesji(s.n)}), średnia i odchylenie zostają z próby.`;
    case 'populacja':
      return `Każda kreska to jedna ze ${fmtInt(TRIALS)} nowych prób; koniec kreski = granica tolerancji. Cienka: nad prawdziwym p95, gruba z lampką: pod nim.`;
    case 'liczebnosc':
      return `Trzy flagi przy ${sesjach(s.n)}: wąska — ufność, średnia — predykcja, szeroka — tolerancja.`;
    case 'pozycja':
      return `Kropki: ${sesji(s.nPos)} próby. Lampka: pomiar, który jest granicą z pozycji (półprzezroczysta flaga); szeroka flaga — granica z dzwonu.`;
    default:
      return `Pionowa linia w kolorze akcentu: wymaganie ${fmtInt(REQ_MS)} ms. Przerywana: prawdziwe p95 (znane tylko w świecie z generatora).`;
  }
}

function sceneOf(s: State): SceneSpec {
  const look = baseLook(s, caption(s));
  const b = boundsAt(s);
  switch (s.phase) {
    case 'pytanie':
      break;
    case 'pytania':
      look.overlays = [questionsTable()];
      break;
    case 'srednia':
      look.flags = [flagCi(s, b)];
      break;
    case 'nastepna': {
      const bn = boundsAt(s, s.n);
      look.flags = [flagCi(s, bn), flagPred(s, bn)];
      break;
    }
    case 'populacja': {
      const c = counts(s);
      look.stack = { rows: stackRows(s, 1), trail: 2, counters: [`tolerancja nad p95: ${ofHundred(c.tol, TRIALS)}`, `predykcja nad p95: ${ofHundred(c.pred, TRIALS)}`, `średnia + ${fmtFixed(Z95, 3)} × odchylenie: ${ofHundred(c.naive, TRIALS)}`] };
      look.overlays = [kTable()];
      break;
    }
    case 'liczebnosc': {
      const bn = boundsAt(s, s.n);
      look.flags = [flagCi(s, bn), flagPred(s, bn), flagTol(s, bn)];
      break;
    }
    case 'pozycja': {
      const p = posOf(s, s.nPos);
      look.dots = { values: s.d.raw.subarray(0, s.nPos), mean: null, lamps: [p.index] };
      look.flags = [flagTol(s, b), { kind: 'pos', value: p.value, text: `${p.usesMax ? 'największa' : `pomiar nr ${fmtInt(p.rank)}`}: ${ms(p.value, 1)} (ufność ${pct0(p.conf)})`, counter: below(s, p.value) }];
      break;
    }
    case 'odpowiedz':
      look.flags = [flagCi(s, b, 0), flagPred(s, b, 0), flagTol(s, b, 0)];
      look.req = { value: REQ_MS, text: `wymaganie ${fmtInt(REQ_MS)} ms` };
      look.overlays = [answersTable(b)];
      break;
  }
  return scene(L_STEPS, look);
}

const memo = new WeakMap<State, SceneSpec>();
function view(s: State): SceneSpec {
  let hit = memo.get(s);
  if (!hit) memo.set(s, (hit = sceneOf(s)));
  return hit;
}

/** Krok 4: kreski predykcji pojawiają się po kolei, potem przesuwają się do granicy tolerancji. */
function hundredFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const look = baseLook(next, caption(next));
  const c = counts(next);
  if (t < 0.45) {
    const k = Math.max(1, Math.ceil((TRIALS * t) / 0.45));
    const rows = stackRows(next, 0, k);
    const hits = rows.filter((r) => r.hit).length;
    look.stack = { rows, trail: 2, counters: [`predykcja nad p95: ${ofHundred(hits, k)}`] };
  } else {
    const p = ease(phase(t, 0.55, 1));
    const rows = stackRows(next, p);
    const hits = rows.filter((r) => r.hit).length;
    look.stack = { rows, trail: 2, counters: p === 0 ? [`predykcja nad p95: ${ofHundred(c.pred, TRIALS)}`] : [`granica przesuwa się do tolerancji: nad p95 ${ofHundred(hits, TRIALS)}`, `predykcja nad p95: ${ofHundred(c.pred, TRIALS)}`] };
  }
  return scene(L_STEPS, look);
}

// ───────────────────────────── wzory ─────────────────────────────

const meanTerm = (b: Bounds): ReturnType<typeof term> => term('średnia', b.m, f1(b.m), 'srednia');
const sdTerm = (b: Bounds): ReturnType<typeof term> => term('odchylenie', b.s, f1(b.s), 'proba');
const nTerm = (n: number): ReturnType<typeof term> => term('liczebność', n, fmtInt(n));

function seFormula(b: Bounds): LiveFormula {
  return { result: term('błąd standardowy (ms)', b.se, f3(b.se)), expr: [sdTerm(b), '/', term('pierwiastek z liczebności', b.sqrtN, f3(b.sqrtN))] };
}
function ciFormula(b: Bounds): LiveFormula {
  return { result: term('górna granica dla średniej (ms)', b.ci, f2(b.ci), 'flaga-ci'), expr: [meanTerm(b), '+', term('mnożnik t', b.t, f3(b.t)), '×', term('błąd standardowy', b.se, f3(b.se))] };
}
function spreadFormula(b: Bounds): LiveFormula {
  return {
    result: term('rozrzut następnej sesji (ms)', b.spread, f3(b.spread)),
    expr: ['pierwiastek z (', term('odchylenie²', b.sd2, f3(b.sd2)), '+', term('odchylenie² / liczebność', b.sd2n, f3(b.sd2n)), ')'],
    note: `Druga liczba to odchylenie² / liczebność = ${f3(b.sd2)} / ${fmtInt(b.n)}.`,
  };
}
function predFormula(b: Bounds): LiveFormula {
  return { result: term('granica predykcji (ms)', b.pred, f2(b.pred), 'flaga-pred'), expr: [meanTerm(b), '+', term('mnożnik t', b.t, f3(b.t)), '×', term('rozrzut następnej sesji', b.spread, f3(b.spread))] };
}
function naiveFormula(b: Bounds): LiveFormula {
  return { result: term('szacunek p95 (ms)', b.naive, f2(b.naive)), expr: [meanTerm(b), '+', term('mnożnik dzwonu', Z95, f3(Z95)), '×', sdTerm(b)] };
}
function tolFormula(b: Bounds): LiveFormula {
  return { result: term('granica tolerancji (ms)', b.tol, f2(b.tol), 'flaga-tol'), expr: [meanTerm(b), '+', term('mnożnik k', b.k, f3(b.k)), '×', sdTerm(b)] };
}

// ───────────────────────────── predykcje ─────────────────────────────

const B_HINT = boundsOf(16, 2, N);
const B_HINT_BIG = boundsOf(16, 2, N_BIG);

const predictNarrow: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_NARROW,
  title: 'Czy więcej danych zwęzi odstęp dla następnej sesji',
  prompt: `Gdy zamiast ${sesjiGen(N)} weźmiemy ${fmtInt(N_BIG)}, **ile razy zwęzi się odstęp** od średniej do górnej granicy, pod którą z szansą 95% zmieści się następna pojedyncza sesja?`,
  input: {
    type: 'choice',
    options: [
      { id: 'dziesiec', text: `około ${fmtInt(Math.round(Math.sqrt(N_BIG / N)))} razy` },
      { id: 'trzy', text: 'około 3 razy' },
      { id: 'wcale', text: 'prawie wcale' },
    ],
  },
  hints: [
    'Granica dla następnej sesji uwzględnia dwie niepewności: wahania samej sesji i niedokładność średniej z próby. Która z nich zależy od liczby sesji w próbie?',
    'Wahania samych sesji (odchylenie) nie zależą od liczby sesji w próbie. Maleje tylko niepewność średniej.',
    `Przy odchyleniu 2 ms i ${sesjach(N)}: pierwiastek z (${f3(B_HINT.sd2)} + ${f3(B_HINT.sd2n)}) = ${f3(B_HINT.spread)}, przy ${fmtInt(N_BIG)} — pierwiastek z (${f3(B_HINT_BIG.sd2)} + ${f3(B_HINT_BIG.sd2n)}) = ${f3(B_HINT_BIG.spread)}. Mnożnik t spada z ${f3(B_HINT.t)} do ${f3(B_HINT_BIG.t)}. Odstęp: ${f2(B_HINT.predGap)} → ${f2(B_HINT_BIG.predGap)} ms.`,
  ],
  explanation: `Prawie wcale: [[przedział predykcji]] (prediction interval) dolicza rozrzut samej sesji, a tego żadna liczba danych nie usunie. ${fmtInt(Math.round(Math.sqrt(N_BIG / N)))} razy zwęża się przedział ufności średniej (pierwiastek z ${fmtInt(N_BIG / N)}).`,
  reveal(answer, state) {
    const s = state as State;
    const a = boundsAt(s, N);
    const z = boundsAt(s, N_BIG);
    const ratio = a.predGap / z.predGap;
    const truthText = `odstęp ${ms(a.predGap)} → ${ms(z.predGap)}, czyli ${krotnie(ratio, 2)} węższy`;
    const facts = `W tej próbie odstęp od średniej do granicy predykcji to ${ms(a.predGap)} przy ${sesjach(N)} i ${ms(z.predGap)} przy ${fmtInt(N_BIG)}.`;
    if (answer === 'wcale') return { truthText, verdict: 'trafione', comment: `Tak. ${facts} Maleje tylko niepewność średniej; rozrzut sesji zostaje.` };
    if (answer === 'dziesiec')
      return { truthText, verdict: 'daleko', comment: `Tak zachowuje się przedział ufności średniej: pierwiastek z (${fmtInt(N_BIG)} / ${fmtInt(N)}) = ${fmtInt(Math.round(Math.sqrt(N_BIG / N)))}. Przedział predykcji dolicza rozrzut samej sesji, który nie zależy od liczebności. ${facts}` };
    return { truthText, verdict: 'daleko', comment: `Zwęża się tylko część „niepewność średniej”, a ta i tak jest mała obok rozrzutu sesji. ${facts}` };
  },
  samples: { correct: 'wcale', wrong: 'dziesiec' },
};

const predictHundred: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_HUNDRED,
  title: 'Jak często granica predykcji stoi nad p95',
  prompt: `Wylosujemy ${fmtInt(TRIALS)} nowych prób po ${sesji(N)} i z każdej policzymy granicę predykcji jak w kroku ${krok('nastepna')}. **W ilu z ${fmtInt(TRIALS)} prób ta granica stanie nad prawdziwym p95?**`,
  input: { type: 'number', min: 0, max: TRIALS, step: 1, format: (v) => prob(v) },
  hints: [
    'Granica predykcji obejmuje 95% sesji średnio po wielu próbach. Co to mówi o jednej konkretnej próbie?',
    'W jednej próbie średnia i odchylenie mogą wyjść za nisko — wtedy granica ląduje pod prawdziwym p95. Za wysoko wychodzą mniej więcej tak samo często.',
    `Granica predykcji leży tuż nad wartością średnia + ${fmtFixed(Z95, 3)} × odchylenie (to p95 dzwonu), a ta jest za niska mniej więcej w połowie prób. Więc nad p95 stanie w trochę więcej niż połowie: zwykle ${fmtInt(PRED_RANGE[0])}–${fmtInt(PRED_RANGE[1])} razy na ${fmtInt(TRIALS)}.`,
  ],
  explanation: `Zwykle ${fmtInt(PRED_RANGE[0])}–${fmtInt(PRED_RANGE[1])} razy na ${fmtInt(TRIALS)}, nie 95: „95%” w przedziale predykcji to średnia po próbach, a nie gwarancja dla każdej próby.`,
  reveal(answer, state) {
    const s = state as State;
    const c = counts(s).pred;
    const a = Number(answer);
    const truthText = `${prob(c)} na ${fmtInt(TRIALS)}`;
    const facts = `W tym pokazie granica predykcji stanęła nad prawdziwym p95 w ${probach(c)} na ${fmtInt(TRIALS)}; zwykle wychodzi ${fmtInt(PRED_RANGE[0])}–${fmtInt(PRED_RANGE[1])}.`;
    const inUsual = a >= PRED_RANGE[0] && a <= PRED_RANGE[1];
    if (Math.abs(a - c) <= 8 || inUsual) return { truthText, verdict: 'trafione', comment: `Tak. ${facts} Granica obejmuje 95% sesji tylko średnio.` };
    if (a >= 90) return { truthText, verdict: 'daleko', comment: `„95%” w przedziale predykcji to szansa dla jednej następnej sesji, uśredniona po wielu próbach. Jako granica dla 95% wszystkich sesji jest za nisko w ok. ${fmtInt(Math.round(10 * (1 - ABOVE_SHARE.pred)))} próbach na 10. ${facts}` };
    return { truthText, verdict: Math.abs(a - c) <= 15 ? 'blisko' : 'daleko', comment: `Granica predykcji leży tuż nad szacunkiem p95, a ten wychodzi za nisko mniej więcej w połowie prób. ${facts}` };
  },
  samples: { correct: 57, wrong: 95 },
};

// ───────────────────────────── kroki ─────────────────────────────

const nOf = (v: unknown): number => (STEP_N_VALUES.includes(Number(v)) ? Number(v) : N);
const nPosOf = (v: unknown): number => (POS_N_VALUES.includes(Number(v)) ? Number(v) : POS_N_VALUES[1]);

const steps: Array<Step<State>> = [
  {
    id: 'pytania',
    title: 'Trzy pytania, jedna próba',
    what: (s) => {
      const st = statsOf(s);
      return `Szare klocki u góry to ${sesji(POP_SIZE(s))} mocnego sprzętu z tygodnia w Arenie — całość, której analityk nie widzi. Niebieskie kropki to ${sesji(N)} wylosowanych do próby. Z tej samej próby można odpowiadać na trzy różne pytania (tabela): (a) o średni czas klatki, (b) o następną pojedynczą sesję, (c) o czas, poniżej którego leży 95% wszystkich sesji.\n\nNa początek dwie liczby z próby: średnia = suma / liczba = ${f1(st.sum)} / ${fmtInt(N)} = ${f1(st.mean)} ms i [[odchylenie standardowe]] ${f1(st.sd)} ms. Dalej liczymy z tych dwóch liczb, tak jak stoją na ekranie.`;
    },
    why: `Wymaganie „95% sesji poniżej X” to pytanie (c). Odruchowo liczymy odpowiedź na (a) — przedział ufności z lekcji 6.5. W kolejnych krokach policzymy z tych samych ${sesjiGen(N)} trzy granice, po jednej na pytanie, i sprawdzimy, która pasuje do wymagania.`,
    formulas: (s) => {
      const st = statsOf(s);
      return [{ result: term('średnia (ms)', st.mean, f1(st.mean), 'srednia'), expr: [term('suma czasów klatki', st.sum, f1(st.sum), 'proba'), '/', nTerm(N)] }];
    },
    apply: (s) => ({ ...s, phase: 'pytania' }),
  },
  {
    id: 'srednia',
    title: 'Gdzie leży średnia',
    what: (s) => {
      const b = boundsAt(s);
      return `Wymaganie mówi tylko „poniżej”, więc całe 5% ryzyka pomyłki kładziemy po jednej stronie. Przedział z jedną granicą to [[przedział jednostronny]] (one-sided interval). Mnożnik t (lekcja 6.6) dla ${fmtInt(N - 1)} stopni swobody jest wtedy jednostronny: ${f3(b.t)} zamiast dwustronnego ${f3(T2)}.\n\n[[błąd standardowy|Błąd standardowy]] = odchylenie / pierwiastek z liczebności = ${f1(b.s)} / ${f3(b.sqrtN)} = ${f3(b.se)} ms. Górna granica dla średniej = średnia + mnożnik × błąd standardowy = ${f1(b.m)} + ${f3(b.t)} × ${f3(b.se)} = ${f2(b.ci)} ms (wąska flaga). Poniżej niej leży ${pct0(shareBelow(s.pop, b.ci))} z ${sesjiGen(POP_SIZE(s))} populacji (licznik pod flagą).`;
    },
    why: (s) => {
      const b = boundsAt(s);
      return `[[przedział ufności|Przedział ufności]] opisuje średnią: w 95 próbach na 100 taka granica stoi nad prawdziwą średnią. O pojedynczych sesjach nie mówi — pod ${ms(b.ci)} leży tylko ${pct0(shareBelow(s.pop, b.ci))} sesji, a nie 95% (lekcja 6.5, pułapka 2). Następny krok pyta o jedną sesję.`;
    },
    formulas: (s) => {
      const b = boundsAt(s);
      return [seFormula(b), ciFormula(b)];
    },
    apply: (s) => ({ ...s, phase: 'srednia' }),
  },
  {
    id: 'nastepna',
    title: 'Gdzie wypadnie następna sesja',
    predict: predictNarrow,
    controls: ['n'],
    what: (s) => {
      const b = boundsAt(s, s.n);
      const slider = s.n === N ? `Suwak zmienia liczebność; średnia i odchylenie zostają z próby.` : `Suwak ustawia teraz ${sesji(s.n)}; średnia i odchylenie zostają z próby.`;
      return `Nowa sesja różni się od średniej z próby z dwóch powodów: sama sesja się waha (odchylenie ${f1(b.s)} ms) i średnią znamy niedokładnie (błąd standardowy ${f3(b.se)} ms). [[wariancja sumy|Wariancje niezależnych składników się dodają]] (lekcja 2.10), więc rozrzut następnej sesji = pierwiastek z (odchylenie² + odchylenie² / liczebność) = pierwiastek z (${f3(b.sd2)} + ${f3(b.sd2n)}) = ${f3(b.spread)} ms.\n\nGranica = średnia + mnożnik t × rozrzut = ${f1(b.m)} + ${f3(b.t)} × ${f3(b.spread)} = ${f2(b.pred)} ms (średnia flaga). To [[przedział predykcji]] (prediction interval): następna sesja wypada poniżej tej granicy z szansą 95%. ${slider}`;
    },
    why: (s) => {
      const a = boundsAt(s, N);
      const z = boundsAt(s, N_BIG);
      return `Rozrzutu samych sesji nie usunie żadna liczba danych; większa próba zmniejsza tylko niepewność średniej. Dlatego odstęp od średniej do granicy predykcji przy ${sesjach(N)} i przy ${fmtInt(N_BIG)} prawie się nie różni: ${ms(a.predGap)} wobec ${ms(z.predGap)}. Zostaje pytanie, czy „następna sesja z szansą 95%” to to samo co „95% wszystkich sesji”. Sprawdzi to krok ${krok('populacja')}.`;
    },
    formulas: (s) => {
      const b = boundsAt(s, s.n);
      return [seFormula(b), ciFormula(b), spreadFormula(b), predFormula(b)];
    },
    apply: (s, env) => ({ ...s, phase: 'nastepna', n: nOf(env.params.n) }),
  },
  {
    id: 'populacja',
    title: 'Gdzie leży 95% sesji',
    predict: predictHundred,
    what: (s) => {
      const b = boundsAt(s);
      const c = counts(s);
      const low = `${c.pred < 90 ? 'tylko ' : ''}w ${probach(c.pred)} na ${fmtInt(TRIALS)}`;
      return `Najprostszy pomysł na pytanie (c): szacunek p95 = średnia + ${f3(Z95)} × odchylenie = ${f1(b.m)} + ${f3(Z95)} × ${f1(b.s)} = ${f2(b.naive)} ms (lekcja 3.9 — tak liczy się p95 dzwonu). Granica predykcji z kroku ${krok('nastepna')} leży tuż nad nim.\n\nPokaz: ${fmtInt(TRIALS)} nowych prób po ${sesji(N)}, z każdej granica, kreska kończy się na granicy. Granica predykcji stanęła nad prawdziwym p95 (${ms(s.pop.p95)}) ${low}, szacunek p95 — w ${probach(c.naive)}. Granica predykcji obejmuje 95% sesji tylko średnio; zwykle w ok. ${fmtInt(Math.round(10 * (1 - ABOVE_SHARE.pred)))} próbach na 10 obejmuje mniej.\n\nRozwiązanie: [[przedział tolerancji]] (tolerance interval). Do szacunku p95 dokładamy zapas na jego niepewność, tak żeby granica stała nad prawdziwym p95 w 95 próbach na 100: granica tolerancji = średnia + k × odchylenie = ${f1(b.m)} + ${f3(b.k)} × ${f1(b.s)} = ${f2(b.tol)} ms, czyli szacunek p95 + zapas = ${f2(b.naive)} + ${f2(b.margin)} = ${f2(b.tol)}. Mnożnik k bierzemy z tabeli; przy „95% sesji, ufność 95%” zależy już tylko od liczebności. Kreski przesunęły się do granic tolerancji: nad p95 w ${probach(c.tol)} na ${fmtInt(TRIALS)}.`;
    },
    why: 'Wymaganie dla populacji ma dwa poziomy: „95% sesji” (jaki odsetek sesji leży pod granicą) i „w 95 próbach na 100” (jak często metoda trafia — ufność). Przedział predykcji pilnuje pierwszego i to tylko średnio; przedział tolerancji pilnuje obu. Następny krok porównuje trzy granice przy różnej liczebności.',
    formulas: (s) => {
      const b = boundsAt(s);
      const c = counts(s);
      return [
        naiveFormula(b),
        tolFormula(b),
        { result: term('zapas (ms)', b.margin, f2(b.margin)), expr: [term('granica tolerancji', b.tol, f2(b.tol), 'flaga-tol'), '−', term('szacunek p95', b.naive, f2(b.naive))] },
        { result: term('próby z granicą tolerancji nad p95', c.tol / TRIALS, pct0(c.tol / TRIALS), 'nad'), expr: [term('próby nad p95', c.tol, fmtInt(c.tol), 'nad'), '/', term('wszystkie próby', TRIALS, fmtInt(TRIALS))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'populacja' }),
    animate: { duration: 8, lead: `Losujemy ${fmtInt(TRIALS)} nowych prób po ${sesji(N)} i z każdej liczymy granicę predykcji.`, frame: hundredFrame },
  },
  {
    id: 'liczebnosc',
    title: 'Trzy granice i liczebność',
    controls: ['n'],
    what: (s) => {
      const b = boundsAt(s, s.n);
      return `Suwak zmienia liczebność; średnia ${f1(b.m)} i odchylenie ${f1(b.s)} zostają z próby. Przy ${sesjach(s.n)}: granica dla średniej ${ms(b.ci)}, predykcji ${ms(b.pred)}, tolerancji ${ms(b.tol)} (k = ${f3(b.k)}).\n\nReguła: przy rosnącej próbie granica ufności zbiega do średniej (${ms(b.m, 1)}), a granice predykcji i tolerancji — do szacunku p95 (${f1(b.m)} + ${f3(Z95)} × ${f1(b.s)} = ${f2(b.naive)} ms). Tolerancja zawsze stoi wyżej od predykcji, bo dokłada zapas na niepewność szacunku.`;
    },
    why: (s) => `To trzy odpowiedzi na trzy różne pytania, a nie trzy „dokładności” jednej liczby. Więcej danych przybliża granicę ufności do średniej, a granicę tolerancji do szacunku p95 (${ms(boundsAt(s, s.n).naive)}), ale nie zrobi z jednej drugiej. Został jeszcze jeden problem: mnożnik k zakłada, że czasy układają się w dzwon.`,
    formulas: (s) => {
      const b = boundsAt(s, s.n);
      return [ciFormula(b), predFormula(b), tolFormula(b)];
    },
    apply: (s, env) => ({ ...s, phase: 'liczebnosc', n: nOf(env.params.n) }),
  },
  {
    id: 'pozycja',
    title: 'Bez założenia dzwonu',
    controls: ['nPos'],
    what: (s) => {
      const p = posOf(s, s.nPos);
      const head = `Druga droga, jak w lekcji 6.7, nie zakłada kształtu danych. Szansa, że wszystkie sesje próby leżą poniżej prawdziwego p95, to ${share(COV)} do potęgi równej liczbie sesji (lekcja 2.6). ${share(COV)} do potęgi ${fmtInt(MIN59)} = ${f3(allBelow(MIN59))} — mniej niż ${share(1 - LEVEL)}, więc **największa z ${sesjiGen(MIN59)}** jest górną granicą „95% sesji z ufnością 95%”; przy ${sesjach(MIN59 - 1)} ta szansa to ${f3(allBelow(MIN59 - 1))}, za dużo. To [[granica tolerancji z pozycji]] (distribution-free tolerance bound).`;
      let tail: string;
      if (p.usesMax) tail = `Przełącznik: ${sesji(s.nPos)}. Największa z nich (lampka) to ${ms(p.value, 1)}, ale ufność wynosi tylko 1 − ${share(COV)} do potęgi ${fmtInt(s.nPos)} = 1 − ${f3(allBelow(s.nPos))} = ${pct0(1 - roundTo(allBelow(s.nPos), 3))}.`;
      else if (p.rank === s.nPos) tail = `Przełącznik: ${sesji(s.nPos)}. Granicą jest największa (lampka): ${ms(p.value, 1)}, ufność 1 − ${f3(allBelow(s.nPos))} = ${pct1(1 - roundTo(allBelow(s.nPos), 3))}.`;
      else {
        const dl = 1 - p.conf;
        tail = `Przełącznik: ${sesji(s.nPos)}. Wystarczy już ${s.nPos - p.rank + 1 === 2 ? 'druga' : `${fmtInt(s.nPos - p.rank + 1)}.`} największa sesja, pomiar nr ${fmtInt(p.rank)} w szeregu (lampka): ${ms(p.value, 1)}. Szansa, że pod prawdziwym p95 leży więcej niż ${fmtInt(p.rank - 1)} pomiarów, to ${f3(dl)}, więc ufność = 1 − ${f3(dl)} = ${pct1(1 - roundTo(dl, 3))}.`;
      }
      return `${head}\n\n${tail}`;
    },
    why: `Granica z pozycji działa dla każdego kształtu danych — czasu ładowania, sesji z długim ogonem — bo liczy tylko, ile pomiarów leży pod prawdziwym p95 (rozkład dwumianowy, lekcja 6.7). Płaci za to liczbą danych: poniżej ${sesjiGen(MIN59)} nie daje ufności 95%. Ostatni krok zbiera odpowiedzi.`,
    formulas: (s) => {
      const v = allBelow(s.nPos);
      return [{ result: term('szansa: wszystkie poniżej prawdziwego p95', v, f3(v), 'lampka'), expr: [term('ułamek sesji pod p95', COV, share(COV)), 'do potęgi', term('liczebność', s.nPos, fmtInt(s.nPos))] }];
    },
    apply: (s, env) => ({ ...s, phase: 'pozycja', nPos: nPosOf(env.params.nPos) }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const b = boundsAt(s);
      const need = smallestN(b.m, b.s, REQ_MS);
      const truthOk = s.pop.p95 <= REQ_MS;
      const truth = `prawdziwe p95 (${ms(s.pop.p95)}) ${truthOk ? 'je spełnia' : 'go nie spełnia'}`;
      let verdict: string;
      if (b.tol > REQ_MS) {
        const more = Number.isNaN(need)
          ? `Przy średniej ${f1(b.m)} i odchyleniu ${f1(b.s)} żadna liczba sesji tego nie zmieni: już sam szacunek p95 (${ms(b.naive)}) leży nad ${fmtInt(REQ_MS)} ms.`
          : `Przy średniej ${f1(b.m)} i odchyleniu ${f1(b.s)} granica tolerancji spada do ${fmtInt(REQ_MS)} ms dopiero przy ${sesjach(need)} (k = ${fmtFixed(tolFine(b.m, b.s, need).k, 4)})${need > s.pop.values.length ? ' — więcej, niż gra w jednym tygodniu, więc sesje trzeba zbierać przez kilka tygodni' : ''}.`;
        verdict = `${f2(b.tol)} > ${fmtInt(REQ_MS)}, więc ${sesji(N)} nie ${verbFor(N, 'potwierdza', 'potwierdzają', 'potwierdza')} wymagania, choć ${truth}. ${more}`;
      } else verdict = `${f2(b.tol)} ≤ ${fmtInt(REQ_MS)}, więc ${sesji(N)} już ${verbFor(N, 'potwierdza', 'potwierdzają', 'potwierdza')} wymaganie (${truth}).`;
      return `Odpowiedzi w tabeli: (a) średnia — ${ms(b.ci)} (przedział ufności); (b) następna sesja — ${ms(b.pred)} (przedział predykcji, np. próg alarmu dla jednej sesji testowej QA: fałszywy alarm średnio w 5% przebiegów); (c) „95% sesji poniżej X” — **${ms(b.tol)}** (przedział tolerancji).\n\nGdy produkt narzuca X = ${fmtInt(REQ_MS)} ms (linia w kolorze akcentu): ${verdict}`;
    },
    why: 'Gotowa reguła do wymagań: X dla populacji to granica tolerancji, nie ufności. Granica ufności mówi o średniej, predykcji — o jednej sesji, tolerancji — o odsetku wszystkich sesji. Gdy liczba z wymagania leży między szacunkiem p95 a granicą tolerancji, dane nie rozstrzygają: trzeba więcej sesji.',
    formulas: (s) => [tolFormula(boundsAt(s))],
    apply: (s) => ({ ...s, phase: 'odpowiedz', n: N }),
  },
];

function share(x: number): string {
  return fmtFixed(x, 2);
}

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 6.14: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '6.14',
  title: 'Jaką liczbę wpisać w wymaganie «czas klatki poniżej X»?',
  part: 6,
  level: 'pogłębienie',
  requires: ['6.5'],
  defaultSeed: DEFAULT_SEED_6_14,
  question: (s) => {
    const st = statsOf(s);
    const b = boundsAt(s);
    return `Zespół pisze wymaganie dla QA na mocny sprzęt: „czas klatki w Arenie poniżej X ms”. Dane: ${sesji(N)} obecnego buildu wylosowanych z tygodnia, średni czas klatki sesji ${ms(st.mean, 1)}, odchylenie ${ms(st.sd, 1)}. Trzy osoby proponują trzy liczby: ${ms(b.ci)} („górna granica [[przedział ufności|przedziału ufności]]”), ${ms(b.pred)} („tu wypadnie następna sesja”) i ${ms(b.tol)} („tu kończy się 95% sesji”).\n\nKtóra liczba odpowiada na które pytanie i którą wpisać, jeśli wymaganie brzmi „95% sesji poniżej X”? A gdy produkt narzuca X = ${fmtInt(REQ_MS)} ms — czy ${sesji(N)} wystarczy, żeby potwierdzić, że wymaganie jest spełnione?`;
  },
  params: [
    { id: 'n', label: 'Liczba sesji w próbie', kind: 'slider', default: N, values: [...STEP_N_VALUES], scale: 'log', format: (v) => sesji(v) },
    { id: 'nPos', label: 'Liczba sesji (granica z pozycji)', kind: 'choice', default: String(POS_N_VALUES[1]), options: POS_N_VALUES.map((n) => ({ value: String(n), label: sesji(n) })) },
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
