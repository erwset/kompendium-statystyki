/**
 * LEKCJA 3.4 „Hipergeometryczny" — losowanie bez zwracania z małej puli i różnica względem dwumianowego.
 *
 * Układ plików: model.ts (stałe, losowanie, rachunki), scene.ts (obraz), lesson.ts (stan, kroki, animacje),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe dane: pula (flagi awarii 60 sesji), kolejność losowania z kroku 1 (pełne tasowanie puli),
 * liczby awarii w 1000 przeglądów bez zwracania, ustawienia kroku 5. Wszystko inne liczone z tych danych.
 */
import { ease, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  DEFAULT_SEED,
  FIRST_CRASHES,
  K0,
  K_BAR,
  K_TAIL,
  N0,
  N_BIG,
  P0,
  REPS,
  STEP_ORDER,
  STREAM_ORDER,
  STREAM_REPS,
  binAtLeast,
  binPmf,
  binSd,
  binTotals,
  comb,
  dataStats,
  factor,
  hyperAtLeast,
  hyperPmf,
  hyperSd,
  lessonPool,
  meanOf,
  n0,
  nextChance,
  porzadkowa,
  round,
  runReviews,
  shuffledOrder,
  sumDigits,
  type StepId,
} from './model';
import { awariami, awariiD, histTop, przegladow, scene, sdFormulas, sesji, term, type HistLook, type Look } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Flagi awarii sesji puli (1 = awaria), dokładnie K0 jedynek. */
  pool: Uint8Array;
  /** Kolejność losowania z kroku 1: pełne tasowanie numerów puli (próba = pierwsze n0). */
  order: number[];
  /** Liczba awarii w każdym z REPS przeglądów po n0 sesji bez zwracania. */
  counts: number[];
  /** Krok 5: wielkość próby i duża pula. */
  n: number;
  big: boolean;
}

export const PREDICT_SIXTH = '3.4-p-szosta';
export const PREDICT_ALL = '3.4-p-cala-pula';

function setup(env: Env): State {
  const pool = lessonPool(env);
  return {
    phase: 'pytanie',
    pool,
    order: shuffledOrder(N0, env.rng(STREAM_ORDER)),
    counts: runReviews(pool, n0, REPS, false, env.rng(STREAM_REPS)).counts,
    n: n0,
    big: false,
  };
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const sliderN = (env: Env): number => Math.round(Math.min(N0, Math.max(1, num(env.params.n, n0))));
const bigParam = (env: Env): boolean => env.params.duza === true;
const P_TEXT = fmtNum(P0);

/** Awarie w pierwszych j losowaniach kroku 1. */
export function crashesIn(s: State, j: number = n0): number {
  let c = 0;
  for (let i = 0; i < j; i++) c += s.pool[s.order[i]];
  return c;
}
const tailCount = (s: State): number => s.counts.filter((c) => c >= K_TAIL).length;

// ───────────────────────────── stałe rachunki ─────────────────────────────

const MEAN0 = meanOf(N0, K0, n0);
const SDB0 = binSd(N0, K0, n0);
const F0 = factor(N0, n0);
const SDH0 = hyperSd(N0, K0, n0);
const TAIL_H = hyperAtLeast(K_TAIL, N0, K0, n0);
const TAIL_B = binAtLeast(K_TAIL, n0, P0);
const SIXTH = nextChance(FIRST_CRASHES, FIRST_CRASHES);

/** Ogon „co najmniej k": słupki k, k+1 osobno, reszta razem; liczba miejsc dobrana tak, żeby suma się zgadzała. */
function tailParts(pmf: (k: number) => number, maxK: number): { parts: number[]; labels: string[]; digits: number } {
  const all = Array.from({ length: maxK - K_TAIL + 1 }, (_, i) => pmf(K_TAIL + i));
  const parts = [all[0], all[1], all.slice(2).reduce((a, b) => a + b, 0)];
  const labels = [`słupek ${fmtInt(K_TAIL)}`, `słupek ${fmtInt(K_TAIL + 1)}`, `słupki od ${fmtInt(K_TAIL + 2)} do ${fmtInt(maxK)} razem`];
  return { parts, labels, digits: sumDigits(parts, 3) };
}
const TH = tailParts((k) => hyperPmf(k, N0, K0, n0), K0);
const TB = tailParts((k) => binPmf(k, n0, P0), n0);
const tailFormula = (t: typeof TH, name: string, tag: string): LiveFormula => {
  const expr: LiveFormula['expr'] = [];
  t.parts.forEach((x, i) => {
    if (i > 0) expr.push('+');
    expr.push(term(t.labels[i], x, fmtFixed(x, t.digits), tag));
  });
  const sum = t.parts.reduce((a, b) => a + b, 0);
  return { result: term(name, sum, fmtFixed(sum, t.digits), tag), expr };
};

// ───────────────────────────── obraz ─────────────────────────────

const histBase = (s: State): HistLook => ({ N: N0, K: K0, n: n0, kMax: n0, reps: REPS, totals: binTotals(s.counts, n0), outlines: 1, legend: true });

/** Odczyty nad pulą i tacką po j losowaniach kroku 1. */
function drawLabels(s: State, j: number): Pick<Look, 'poolReading' | 'trayReading' | 'trayNote'> {
  const c = crashesIn(s, j);
  const a = K0 - c;
  const b = N0 - j;
  return {
    poolReading: `w puli: ${fmtInt(a)} z awarią na ${fmtInt(b)}`,
    trayReading: `szansa, że następna z awarią: ${fmtInt(a)} / ${fmtInt(b)} = ${fmtFixed(a / b, 3)}`,
    ...(j > 0 ? { trayNote: `na tacce: ${fmtInt(c)} z awarią na ${fmtInt(j)}` } : {}),
  };
}

function look(s: State): Look {
  const poolTitle = 'pula: sesje z Warsztatu';
  const trayTitle = `próba: ${sesji(n0)} bez powtórzeń`;
  const drawn = { pool: s.pool, tray: s.order.slice(0, n0), poolTitle, trayTitle, ...drawLabels(s, n0) };
  const sdSide = (sdH: number, sdB: number): Look['side'] => [
    { text: `średnia: ${fmtNum(MEAN0, 2)}`, tag: 'srednia' },
    { text: `odchylenie bez zwracania: ${fmtFixed(sdH, 2)}`, tag: 'rozrzut-h' },
    { text: `odchylenie ze zwracaniem: ${fmtFixed(sdB, 2)}`, tag: 'rozrzut-b' },
  ];
  const tailSide: Look['side'] = [
    { text: `bez zwracania: ${fmtFixed(TAIL_H, 3)}`, tag: 'ogon' },
    { text: `ze zwracaniem: ${fmtFixed(TAIL_B, 3)}`, tag: 'dwum' },
    { text: `w danych: ${fmtFixed(tailCount(s) / REPS, 3)}`, tag: 'ogon' },
  ];
  switch (s.phase) {
    case 'pytanie':
      return { pool: s.pool, tray: [], poolTitle, trayTitle, ...drawLabels(s, 0), hist: { N: N0, K: K0, n: n0, kMax: n0, reps: REPS, outlines: 0, top: 300 }, caption: `Pula: ${sesji(N0)}, pomarańczowe miały awarię. Do przeglądu trafi ${sesji(n0)}, każda najwyżej raz.` };
    case 'losowanie':
      return { ...drawn, hist: { N: N0, K: K0, n: n0, kMax: n0, reps: REPS, outlines: 0, top: 300 }, caption: 'Wylosowane sesje leżą na tacce, w puli zostały po nich puste miejsca.' };
    case 'tysiac':
      return { ...drawn, hist: histBase(s), caption: `Słupki: ${przegladow(REPS)} po ${sesji(n0)}. Ciągły obrys: rachunek bez zwracania. Przerywany: dwumianowy.` };
    case 'rozrzut':
      return { ...drawn, hist: { ...histBase(s), marks: { sdH: SDH0, sdB: SDB0 } }, side: sdSide(SDH0, SDB0), caption: 'Pionowa kreska: średnia. Odcinek ciągły: ± odchylenie bez zwracania, przerywany: ± odchylenie dwumianowe.' };
    case 'czesc': {
      const N = s.big ? N_BIG : N0;
      const K = Math.round(N * P0);
      const share = s.n / N;
      return {
        pool: s.pool,
        tray: [],
        out: s.big ? [] : s.order.slice(0, s.n),
        poolOpacity: s.big ? 0.15 : 1,
        poolTitle: s.big ? `pula: ${sesji(N)}` : poolTitle,
        poolReading: `w puli: ${fmtInt(K)} z awarią na ${fmtInt(N)}`,
        trayTitle: `próba: ${fmtInt(s.n)} z ${fmtInt(N)} = ${fmtPct(share, 1)} puli`,
        hist: { N, K, n: s.n, kMax: Math.max(n0, s.n), reps: REPS, theoryBars: true, outlines: 1, legend: true },
        side: [
          { text: `czynnik części puli: ${fmtFixed(factor(N, s.n), 3)}`, tag: 'czynnik' },
          { text: `odchylenie bez zwracania: ${fmtFixed(hyperSd(N, K, s.n), 2)}`, tag: 'hiper' },
          { text: `odchylenie ze zwracaniem: ${fmtFixed(binSd(N, K, s.n), 2)}`, tag: 'dwum' },
        ],
        caption: s.big
          ? `Duża pula: rysunek siatki tylko dla porządku. Słupki ze wzoru na ${przegladow(REPS)}; obrysy: oba modele.`
          : `Puste miejsca w puli: ${sesji(s.n)} w próbie. Słupki ze wzoru na ${przegladow(REPS)}; obrysy: oba modele.`,
      };
    }
    default:
      return { ...drawn, hist: { ...histBase(s), tailFrom: K_TAIL }, side: tailSide, caption: `Pomarańczowe słupki: przeglądy z co najmniej ${awariami(K_TAIL)}.` };
  }
}

function view(s: State): SceneSpec {
  return scene(look(s));
}

// ───────────────────────────── animacje ─────────────────────────────

function drawFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const L = look(next);
  const u = t * n0;
  const i = Math.min(n0 - 1, Math.floor(u));
  return scene({ ...L, tray: next.order.slice(0, i), flying: { idx: next.order[i], slot: i, s: ease(u - i) }, ...drawLabels(next, i) });
}

const totalsCache = new WeakMap<number[], number[][]>();
/** Koszyki po m pierwszych przeglądach (m = 0…REPS, co 10) — liczone raz na tablicę wyników. */
function totalsAfter(counts: number[], m: number): number[] {
  let list = totalsCache.get(counts);
  if (!list) {
    list = [];
    const run: number[] = new Array(n0 + 1).fill(0);
    for (let r = 0; r <= counts.length; r++) {
      if (r % 10 === 0) list.push([...run]);
      if (r < counts.length && counts[r] <= n0) run[counts[r]] += 1;
    }
    totalsCache.set(counts, list);
  }
  return list[Math.min(list.length - 1, Math.floor(m / 10))];
}

function manyFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const L = look(next);
  const m = Math.round(REPS * phase(t, 0, 0.7));
  return scene({ ...L, hist: { ...L.hist, totals: totalsAfter(next.counts, m), outlines: phase(t, 0.6, 0.9), top: histTop(L.hist) } });
}

// ───────────────────────────── predykcje ─────────────────────────────

const pctText = (x: number): string => fmtPct(x, 1);

const predictSixth: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SIXTH,
  title: 'szósta sesja',
  prompt: `W puli jest ${sesji(N0)}, w tym ${fmtInt(K0)} z awarią. Losujemy bez powtórzeń. Pierwsze ${fmtInt(FIRST_CRASHES)} wylosowanych sesji miało awarię.\n\n**Jaka jest szansa, że ${porzadkowa(FIRST_CRASHES + 1)} też będzie z awarią?**`,
  input: { type: 'slider', min: 0, max: 40, step: 1, format: (v) => `${fmtInt(v)}%` },
  hints: [
    'Wylosowane sesje nie wracają do puli. Co zostało w puli po tych losowaniach?',
    `Z puli wyjęto ${sesji(FIRST_CRASHES)}, wszystkie z awarią. Policz, ile sesji z awarią i ile sesji w ogóle zostało.`,
    `szansa = pozostałe z awarią / pozostałe wszystkie = (${fmtInt(K0)} − ${fmtInt(FIRST_CRASHES)}) / (${fmtInt(N0)} − ${fmtInt(FIRST_CRASHES)}) = ${fmtInt(K0 - FIRST_CRASHES)} / ${fmtInt(N0 - FIRST_CRASHES)} ≈ ${fmtFixed(SIXTH, 3)}.`,
  ],
  explanation: `Po wyjęciu ${awariiD(FIRST_CRASHES)} w puli zostało ${fmtInt(K0 - FIRST_CRASHES)} z awarią na ${fmtInt(N0 - FIRST_CRASHES)}: szansa ${fmtInt(K0 - FIRST_CRASHES)} / ${fmtInt(N0 - FIRST_CRASHES)} ≈ ${pctText(SIXTH)}, a nie ${fmtPct(P0)} jak na początku.`,
  reveal(answer) {
    const g = Number(answer);
    const truthText = `${fmtInt(K0 - FIRST_CRASHES)} / ${fmtInt(N0 - FIRST_CRASHES)} ≈ ${pctText(SIXTH)}`;
    const why = `W puli zostało ${fmtInt(K0 - FIRST_CRASHES)} z awarią na ${fmtInt(N0 - FIRST_CRASHES)}.`;
    if (Math.abs(g - SIXTH * 100) <= 1.5) return { truthText, verdict: 'trafione', comment: `Trafione. ${why} Każda wyjęta awaria obniża szansę następnej.` };
    if (Math.round(g) === Math.round(P0 * 100)) {
      return { truthText, verdict: 'daleko', comment: `${fmtPct(P0)} to szansa przy pierwszym losowaniu, kiedy pula była pełna. ${why} Sesje nie wracają, więc skład puli się zmienił. Szansa zostałaby ta sama tylko wtedy, gdyby wylosowane sesje wracały do puli.` };
    }
    const verdict = Math.abs(g - SIXTH * 100) <= 4 ? 'blisko' : 'daleko';
    return { truthText, verdict, comment: `Typ ${g > SIXTH * 100 ? 'za wysoki' : 'za niski'}. ${why} Szansa = pozostałe z awarią / pozostałe wszystkie.` };
  },
  samples: { correct: Math.round(SIXTH * 100), wrong: Math.round(P0 * 100) },
};

const SD_FULL_BIN = binSd(N0, K0, N0);

const predictAll: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_ALL,
  title: 'cała pula',
  prompt: `Przy próbie ${fmtInt(n0)} z ${fmtInt(N0)} odchylenie liczby awarii bez zwracania wynosi ok. ${fmtFixed(SDH0, 2)}. Teraz bierzemy do przeglądu wszystkie ${sesji(N0)} z puli.\n\n**Ile wynosi odchylenie liczby awarii w próbie?**`,
  input: { type: 'number', min: 0, max: 20, step: 0.01, format: (v) => fmtNum(v, 2) },
  hints: [
    'Wyobraź sobie, że powtarzasz taki przegląd wiele razy. Czy wynik może się zmieniać między powtórzeniami?',
    `Przegląd całej puli obejmuje każdą sesję dokładnie raz. Ile sesji z awarią znajdziesz?`,
    `Zawsze dokładnie ${fmtInt(K0)}, więc rozrzutu nie ma. Ze wzoru: czynnik części puli = pierwiastek z ((${fmtInt(N0)} − ${fmtInt(N0)}) / (${fmtInt(N0)} − 1)) = 0, a odchylenie = ${fmtFixed(SD_FULL_BIN, 2)} × 0 = 0.`,
  ],
  explanation: `Przeglądając całą pulę, zawsze znajdziemy dokładnie ${fmtInt(K0)} sesji z awarią: odchylenie wynosi 0. Dwumianowy dałby ${fmtFixed(SD_FULL_BIN, 2)}, bo losując ze zwracaniem, część sesji wybralibyśmy dwa razy, a część wcale.`,
  reveal(answer) {
    const g = Number(answer);
    const truthText = `0 — zawsze ${fmtInt(K0)} z awarią`;
    if (g <= 0.05) return { truthText, verdict: 'trafione', comment: `Trafione. Każdy przegląd całej puli znajduje te same ${fmtInt(K0)} awarii. Czynnik części puli = 0.` };
    if (Math.abs(g - SD_FULL_BIN) <= 0.5) {
      return { truthText, verdict: 'daleko', comment: `${fmtFixed(SD_FULL_BIN, 2)} to odchylenie dwumianowe: pierwiastek z (${fmtInt(N0)} × ${P_TEXT} × ${fmtNum(1 - P0)}). Ono rośnie z n, ale tu sesje się nie powtarzają: przegląd całej puli zawsze daje ${fmtInt(K0)}.` };
    }
    return { truthText, verdict: g <= 1 ? 'blisko' : 'daleko', comment: `Bez zwracania próba ${fmtInt(N0)} z ${fmtInt(N0)} to cała pula, więc wynik jest zawsze ten sam: ${fmtInt(K0)}. Rozrzut maleje do zera, gdy próba obejmuje coraz większą część puli.` };
  },
  samples: { correct: 0, wrong: round(SD_FULL_BIN, 1) },
};

// ───────────────────────────── wzory ─────────────────────────────

function drawFormulas(s: State): LiveFormula[] {
  const c = crashesIn(s);
  const a = K0 - c;
  const b = N0 - n0;
  return [
    { result: term('szansa awarii przy pierwszym losowaniu', K0 / N0, fmtFixed(K0 / N0, 3), 'szansa'), expr: [term('sesje z awarią w puli', K0, fmtInt(K0), 'awaria'), '/', term('sesje w puli', N0, fmtInt(N0))] },
    {
      result: term(`szansa po ${fmtInt(FIRST_CRASHES)} awariach z rzędu`, SIXTH, fmtFixed(SIXTH, 3)),
      expr: ['(', term('sesje z awarią w puli', K0, fmtInt(K0)), '−', term('wyjęte z awarią', FIRST_CRASHES, fmtInt(FIRST_CRASHES)), ')', '/', '(', term('sesje w puli', N0, fmtInt(N0)), '−', term('wyjęte', FIRST_CRASHES, fmtInt(FIRST_CRASHES)), ')'],
    },
    {
      result: term(`szansa awarii w losowaniu ${fmtInt(n0 + 1)}.`, a / b, fmtFixed(a / b, 3), 'szansa'),
      expr: ['(', term('sesje z awarią w puli', K0, fmtInt(K0)), '−', term('awarie na tacce', c, fmtInt(c), 'tacka'), ')', '/', '(', term('sesje w puli', N0, fmtInt(N0)), '−', term('sesje na tacce', n0, fmtInt(n0), 'tacka'), ')'],
    },
  ];
}

const C_K = comb(K0, K_BAR);
const C_REST = comb(N0 - K0, n0 - K_BAR);
const C_ALL = comb(N0, n0);
const C_BIN = comb(n0, K_BAR);
const PK = round(P0 ** K_BAR, 4);
const QK = round((1 - P0) ** (n0 - K_BAR), 6);

function barFormulas(s: State): LiveFormula[] {
  const x = s.counts.filter((c) => c === K_BAR).length;
  const h = (C_K * C_REST) / C_ALL;
  const b = C_BIN * PK * QK;
  return [
    {
      result: term(`szansa dokładnie ${fmtInt(K_BAR)} z awarią`, h, fmtFixed(h, 3), 'hiper'),
      expr: ['(', term(`wybory ${fmtInt(K_BAR)} z ${fmtInt(K0)} z awarią`, C_K, fmtInt(C_K)), '×', term(`wybory ${fmtInt(n0 - K_BAR)} z ${fmtInt(N0 - K0)} bez awarii`, C_REST, fmtInt(C_REST)), ')', '/', term(`wybory ${fmtInt(n0)} z ${fmtInt(N0)}`, C_ALL, fmtInt(C_ALL))],
    },
    {
      result: term(`dwumianowy: dokładnie ${fmtInt(K_BAR)}`, b, fmtFixed(b, 3), 'dwum'),
      expr: [term(`wybory ${fmtInt(K_BAR)} z ${fmtInt(n0)}`, C_BIN, fmtInt(C_BIN)), '×', term(`${P_TEXT} do potęgi ${fmtInt(K_BAR)}`, PK, fmtNum(PK, 4)), '×', term(`${fmtNum(1 - P0)} do potęgi ${fmtInt(n0 - K_BAR)}`, QK, fmtFixed(QK, 6))],
    },
    { result: term(`odsetek przeglądów z ${awariami(K_BAR)}`, x / REPS, fmtFixed(x / REPS, 3), 'dane'), expr: [term(`przeglądy z ${awariami(K_BAR)}`, x, fmtInt(x), 'dane'), '/', term('wszystkie przeglądy', REPS, fmtInt(REPS))] },
  ];
}

function meanFormula(): LiveFormula {
  return { result: term('średnia liczba awarii w próbie', MEAN0, fmtNum(MEAN0, 2), 'srednia'), expr: [term('wielkość próby n', n0, fmtInt(n0)), '×', term('awarie w puli K', K0, fmtInt(K0)), '/', term('wielkość puli N', N0, fmtInt(N0))] };
}

function dataFormulas(s: State): LiveFormula[] {
  const st = dataStats(s.counts);
  const v = round(st.sd ** 2, 4);
  return [
    { result: term(`średnia z ${przegladow(REPS)}`, st.sum / REPS, fmtFixed(st.sum / REPS, 3), 'dane'), expr: [term('suma awarii ze wszystkich przeglądów', st.sum, fmtInt(st.sum)), '/', term('liczba przeglądów', REPS, fmtInt(REPS))] },
    { result: term('odchylenie z danych', Math.sqrt(v), fmtFixed(Math.sqrt(v), 3), 'dane'), expr: ['pierwiastek z (', term(`wariancja z ${przegladow(REPS)}`, v, fmtFixed(v, 4)), ')'] },
  ];
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'losowanie',
    title: 'Maszyna: losowanie bez zwracania',
    predict: predictSixth,
    what: (s) => {
      const c = crashesIn(s);
      const a = K0 - c;
      const b = N0 - n0;
      const cmp = a / b < P0 - 1e-12 ? `mniej niż ${P_TEXT} na początku` : a / b > P0 + 1e-12 ? `więcej niż ${P_TEXT} na początku` : `tyle samo co na początku`;
      return `Z puli ${sesji(N0)} (${fmtInt(K0)} z awarią, pomarańczowe) losujemy kolejno ${sesji(n0)}. Wylosowana sesja przelatuje na tackę, a w puli zostaje po niej puste miejsce: drugi raz jej nie wylosujemy. To [[losowanie bez zwracania]] (sampling without replacement). Gdyby sesja po każdym losowaniu wracała do puli, byłoby to [[losowanie ze zwracaniem]] (sampling with replacement) — tak liczy rozkład dwumianowy z lekcji 3.2.\n\nPrzed każdym losowaniem szansa awarii = pozostałe z awarią / pozostałe wszystkie. Na tacce: ${sesji(c)} z awarią na ${fmtInt(n0)}. W puli zostało ${fmtInt(a)} z awarią na ${fmtInt(b)}, więc następna miałaby szansę ${fmtInt(a)} / ${fmtInt(b)} = ${fmtFixed(a / b, 3)} — ${cmp}.`;
    },
    why: () =>
      `Każde losowanie zmienia skład tego, co zostało. Wyjęta awaria obniża szansę następnej, wyjęta sesja bez awarii ją podnosi. Losowania nie są więc niezależne, a niezależność to jeden z warunków rozkładu dwumianowego. Po ${awariach(FIRST_CRASHES)} z rzędu szansa spada z ${fmtFixed(P0, 3)} do ${fmtFixed(SIXTH, 3)}. W następnym kroku powtórzymy przegląd ${fmtInt(REPS)} razy i zobaczymy, ile awarii zwykle trafia do próby.`,
    formulas: drawFormulas,
    apply: (s) => ({ ...s, phase: 'losowanie', n: n0, big: false }),
    animate: { duration: 9, frame: drawFrame, lead: () => `Losujemy ${sesji(n0)}, jedną po drugiej. Patrz na odczyt szansy nad tacką.` },
  },
  {
    id: 'tysiac',
    title: 'Tysiąc przeglądów',
    what: (s) => {
      const x = s.counts.filter((c) => c === K_BAR).length;
      return `Powtarzamy cały przegląd ${fmtInt(REPS)} razy: za każdym razem tasujemy pulę od nowa i bierzemy ${sesji(n0)} z wierzchu. Słupek nad k to liczba przeglądów, w których trafiło się k sesji z awarią. Ciągły obrys to rachunek bez losowania, [[rozkład hipergeometryczny]] (hypergeometric distribution). Przerywany to rozkład dwumianowy z n = ${fmtInt(n0)} i p = ${P_TEXT}.\n\nszansa k z awarią = (liczba wyborów k z ${fmtInt(K0)} z awarią × liczba wyborów ${fmtInt(n0)} − k z ${fmtInt(N0 - K0)} bez awarii) / liczba wyborów ${fmtInt(n0)} z ${fmtInt(N0)}.\n\nDla k = ${fmtInt(K_BAR)} wychodzi ${fmtFixed(hyperPmf(K_BAR, N0, K0, n0), 3)}, a dwumianowy daje ${fmtFixed(binPmf(K_BAR, n0, P0), 3)}. W danych ${verbFor(x, 'był', 'były', 'było')} ${przegladow(x)} z ${awariami(K_BAR)} na ${fmtInt(REPS)}.`;
    },
    why: () =>
      `Każdy wybór ${sesji(n0)} z ${fmtInt(N0)} jest równie prawdopodobny, więc szansa = liczba wyborów z k awariami / liczba wszystkich wyborów. Wybory liczy [[liczba kombinacji]] z lekcji 2.8. Ten model pamięta, co już wyjęto: słupki skupiają się ciaśniej wokół środka niż przerywany obrys dwumianowy. W następnym kroku zmierzymy, o ile ciaśniej.`,
    formulas: barFormulas,
    apply: (s) => ({ ...s, phase: 'tysiac', n: n0, big: false }),
    animate: { duration: 7, frame: manyFrame, lead: () => `Powtarzamy przegląd ${fmtInt(REPS)} razy i zbieramy liczby awarii w słupki.` },
  },
  {
    id: 'rozrzut',
    title: 'Średnia ta sama, rozrzut mniejszy',
    what: (s) => {
      const st = dataStats(s.counts);
      return `Oznaczmy: N — wielkość puli (${fmtInt(N0)}), K — sesje z awarią w puli (${fmtInt(K0)}), n — wielkość próby (${fmtInt(n0)}).\n\nśrednia = n × K / N = ${fmtInt(n0)} × ${fmtInt(K0)} / ${fmtInt(N0)} = ${fmtNum(MEAN0, 2)}. Dokładnie tak jak w dwumianowym: n × p = ${fmtInt(n0)} × ${P_TEXT} = ${fmtNum(n0 * P0, 2)}.\n\nodchylenie = odchylenie dwumianowe × pierwiastek z ((N − n) / (N − 1)) = ${fmtFixed(SDB0, 3)} × pierwiastek z (${fmtInt(N0 - n0)} / ${fmtInt(N0 - 1)}) ≈ ${fmtFixed(SDB0, 3)} × ${fmtFixed(F0, 3)} ≈ ${fmtFixed(SDH0, 3)}. Drugi czynnik nazwiemy czynnikiem części puli. Słownie to w przybliżeniu pierwiastek z części puli, która została po losowaniu: ${fmtInt(N0 - n0)} z ${fmtInt(N0)}.\n\nW danych z ${przegladow(REPS)}: średnia ${fmtFixed(st.mean, 3)}, odchylenie ${fmtFixed(st.sd, 3)}.`;
    },
    why: () =>
      `Średnia się nie zmienia, bo każda pojedyncza wylosowana sesja ma szansę awarii ${fmtInt(K0)} / ${fmtInt(N0)}, czy wraca do puli, czy nie. Rozrzut maleje, bo losowania się równoważą: po wyjętej awarii następna jest mniej prawdopodobna, po wyjętej sesji bez awarii — bardziej. Czynnik części puli jest mniejszy od 1, gdy próba ma więcej niż jedną sesję, więc losowanie bez zwracania daje wtedy pewniejszy wynik niż ze zwracaniem. Przy jednej sesji obie metody to to samo. W następnym kroku zobaczymy, co to zmienia w odpowiedzi na pytanie.`,
    formulas: (s) => [meanFormula(), ...sdFormulas(N0, K0, n0), ...dataFormulas(s)],
    apply: (s) => ({ ...s, phase: 'rozrzut', n: n0, big: false }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź na pytanie',
    what: (s) => {
      const x = tailCount(s);
      return `Słupki od ${fmtInt(K_TAIL)} w górę są pomarańczowe. szansa co najmniej ${fmtInt(K_TAIL)} = suma słupków od ${fmtInt(K_TAIL)} do ${fmtInt(K0)} ≈ ${fmtFixed(TAIL_H, 3)} przy losowaniu bez zwracania. Dwumianowy daje ${fmtFixed(TAIL_B, 3)}. W danych ${verbFor(x, 'był', 'były', 'było')} ${przegladow(x)} z co najmniej ${awariami(K_TAIL)} na ${fmtInt(REPS)}, czyli ${fmtFixed(x / REPS, 3)}.\n\nOdpowiedź: szansa wynosi ok. ${pctText(TAIL_H)}, a nie ${pctText(TAIL_B)}. Dwumianowy zawyża ją ${krotnie(TAIL_B / TAIL_H)}, a odchylenie — ${krotnie(SDB0 / SDH0, 2)}.`;
    },
    why: () =>
      `Przegląd obejmuje ${fmtPct(n0 / N0)} puli i różnica jest wyraźna. Dwumianowy przesadza z niepewnością: ogon jest grubszy, bo model zapomina, co już wyjęto. Przy progach alarmowych i planowaniu, ile nagrań obejrzeć, to wprost przekłada się na zbyt ostrożne wnioski. W następnym kroku sprawdzimy, od czego ta różnica zależy.`,
    formulas: (s) => {
      const x = tailCount(s);
      return [
        tailFormula(TH, `szansa co najmniej ${awariiD(K_TAIL)} bez zwracania`, 'ogon'),
        tailFormula(TB, `szansa co najmniej ${awariiD(K_TAIL)} ze zwracaniem`, 'dwum'),
        { result: term(`odsetek przeglądów z co najmniej ${awariami(K_TAIL)}`, x / REPS, fmtFixed(x / REPS, 3), 'ogon'), expr: [term('takie przeglądy', x, fmtInt(x), 'ogon'), '/', term('wszystkie przeglądy', REPS, fmtInt(REPS))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz', n: n0, big: false }),
  },
  {
    id: 'czesc',
    title: 'Jaka część puli',
    predict: predictAll,
    controls: ['n', 'duza'],
    what: (s) => {
      const N = s.big ? N_BIG : N0;
      const K = Math.round(N * P0);
      const f = factor(N, s.n);
      const head = `Suwak n zmienia wielkość próby, przełącznik — pulę: ${fmtInt(N0)} albo ${sesji(N_BIG)}, w obu ${fmtPct(P0)} z awarią. Teraz próba to ${fmtInt(s.n)} z ${fmtInt(N)}, czyli ${fmtPct(s.n / N, 1)} puli.`;
      if (s.n === N) return `${head}\n\nPrzeglądamy całą pulę: zawsze znajdziemy dokładnie ${fmtInt(K)} z awarią. Czynnik części puli = 0, odchylenie = 0. Dwumianowy dałby ${fmtFixed(binSd(N, K, s.n), 2)}.`;
      return `${head}\n\nCzynnik części puli = ${fmtFixed(f, 3)}. Odchylenie bez zwracania ${fmtFixed(hyperSd(N, K, s.n), 2)}, ze zwracaniem ${fmtFixed(binSd(N, K, s.n), 2)}. Sprawdź n = ${fmtInt(N0)} w małej puli i n = ${fmtInt(n0)} w dużej.`;
    },
    why: () =>
      `Liczy się udział próby w puli, a nie wielkość puli. ${fmtInt(n0)} z ${fmtInt(N_BIG)} to ${fmtPct(n0 / N_BIG)} puli: czynnik ${fmtFixed(factor(N_BIG, n0), 3)} i obrysy się pokrywają. ${fmtInt(n0)} z ${fmtInt(N0)} to ${fmtPct(n0 / N0)} puli: czynnik ${fmtFixed(F0, 3)}. Ten czynnik ma własną nazwę, którą poznasz w lekcji 5.3 przy prostej próbie losowej. W następnym kroku: gdzie spotkasz ten rozkład w telemetrii.`,
    formulas: (s) => {
      const N = s.big ? N_BIG : N0;
      return [{ result: term('udział próby w puli', s.n / N, fmtFixed(s.n / N, 3), 'czynnik'), expr: [term('wielkość próby n', s.n, fmtInt(s.n)), '/', term('wielkość puli N', N, fmtInt(N))] }, ...sdFormulas(N, Math.round(N * P0), s.n)];
    },
    apply: (s, env) => ({ ...s, phase: 'czesc', n: sliderN(env), big: bigParam(env) }),
  },
  {
    id: 'gdzie',
    title: 'Gdzie, jak rozpoznać, pokrewne',
    what: () =>
      `Gdzie w telemetrii: sesje z jednego dnia losowane do ręcznego przeglądu nagrań; testerzy wybierani do wywiadu z małej grupy; strefy wybierane do rotacji z puli map; test permutacyjny z lekcji 7.1 — liczba sesji „po”, które po tasowaniu trafią do pierwszej połowy, ma rozkład hipergeometryczny.\n\nJak rozpoznać: pula jest skończona i znana, każdy element trafia do próby najwyżej raz, liczymy elementy wyróżnione (z awarią, ze słabym sprzętem, „po”).`,
    why: () =>
      `Pokrewne: dwumianowy (lekcja 3.2), gdy pula jest ogromna w porównaniu z próbą albo losujemy ze zwracaniem. Test dokładny Fishera (lekcja 8.B12) liczy szansę wszystkich tabel o tych samych sumach właśnie tym rozkładem. Czynnik części puli wraca jako poprawka w lekcji 5.3, a losowanie podpróbki z dużej bazy — w lekcji 5.21.`,
    formulas: () => [meanFormula(), ...sdFormulas(N0, K0, n0)],
    apply: (s) => ({ ...s, phase: 'gdzie', n: n0, big: false }),
  },
];

function awariach(n: number): string {
  return `${fmtInt(n)} ${n === 1 ? 'awarii' : 'awariach'}`;
}

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 3.4: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '3.4',
  title: 'Losujemy z małej puli — czy dwumianowy jeszcze działa?',
  part: 3,
  level: 'pogłębienie',
  requires: ['3.2'],
  defaultSeed: DEFAULT_SEED,
  question: () =>
    `Z wczorajszych ${sesji(N0)} w Warsztacie ${fmtInt(K0)} ${verbFor(K0, 'miała', 'miały', 'miało')} awarię. Do ręcznego przejrzenia nagrań losujemy ${fmtInt(n0)} **różnych** sesji. Jaka jest szansa, że trafimy co najmniej ${fmtInt(K_TAIL)} z awarią? Rozkład dwumianowy z p = ${fmtInt(K0)} / ${fmtInt(N0)} = ${P_TEXT} daje ${pctText(TAIL_B)}. **Czy to dobra odpowiedź?**`,
  params: [
    { id: 'n', label: 'Wielkość próby n', kind: 'slider', default: n0, min: 1, max: N0, step: 1, format: fmtInt },
    { id: 'duza', label: `Duża pula: ${sesji(N_BIG)}`, kind: 'toggle', default: false },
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
