/**
 * Lekcja 4.14 — Tasowanie. Fisher–Yates krok po kroku, liczenie ścieżek, macierz częstości,
 * tasowanie naiwne, błąd o jeden (Sattolo), sortowanie po losowym kluczu.
 */
import { ease, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ARENA, CHECKPOINTS, DEFAULT_SEED_X, DIGITS, GALERIA, HOL, INPUT, KEY_BITS, N, PCT_DIGITS, STREAM_BUG, STREAM_FY, STREAM_NAIVE,
  STREAM_SIM_KEY, STREAM_SIM_NAIVE, type Swap, TOY_N, TRIALS, applySwaps, exactMatrix, factorial, freqOf, maxDeviation, maxDiff,
  nameOf, naivePathRange, partTrials, pathCount, simulateCached, stepNo, toyLabel, toyTree, traceOf,
} from './model';
import { sandbox } from './sandbox';
import { MATRIX_TOP_ALONE, MATRIX_TOP_UNDER_ROW, type MatrixSpec, type RowSpec, sceneOf } from './scene';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export type Bound = 'i' | 'i-1';
export interface State {
  phase: number;
  fy: readonly Swap[];
  naive: readonly Swap[];
  bug: { bound: Bound; swaps: readonly Swap[] } | null;
  /** Skumulowane zliczenia (strefa × miejsce) po kolejnych porcjach przebiegów. */
  naiveSim: readonly (readonly number[])[];
  keySim: readonly (readonly number[])[];
}

export const NAIVE_EXACT = exactMatrix('naive', N);
export const UNIFORM = exactMatrix('fy', N);
const cell = (m: readonly number[], e: number, p: number): number => m[e * N + p];
const f4 = (v: number): string => fmtFixed(v, DIGITS);
const r4 = (v: number): number => Math.round(v * 10 ** DIGITS) / 10 ** DIGITS;
const pct = (v: number): string => fmtPct(v, PCT_DIGITS);
const PATHS_FY = pathCount('fy', N)!, PATHS_NAIVE = pathCount('naive', N)!, PATHS_BUG = pathCount('sattolo', N)!, PERMS = factorial(N);
export const prodText = (from: number, to: number): string => Array.from({ length: from - to + 1 }, (_, s) => fmtInt(from - s)).join(' × ');
const powText = (base: number, times: number): string => Array(times).fill(fmtInt(base)).join(' × ');
const lastFreq = (sim: State['naiveSim']): number[] => freqOf(sim[sim.length - 1], TRIALS);

const setup = (_env: Env): State => ({ phase: 0, fy: [], naive: [], bug: null, naiveSim: [], keySim: [] });

// ───────── obrazy ─────────

const allDone = Array<boolean>(N).fill(true);
const row = (order: readonly number[], extra: Partial<RowSpec> = {}): RowSpec => ({ order, showIndex: true, ...extra });
const twoGrids = (a: { title: string; m: readonly number[]; exact?: boolean }, b: { title: string; m: readonly number[]; exact?: boolean }, top = MATRIX_TOP_ALONE, opacity = 1): MatrixSpec =>
  ({ n: N, grids: [a, b], top, opacity });
const simTitle = (trials: number): string => `symulacja: ${fmtInt(trials)} przebiegów`;
const bugMatrix = (bound: Bound, opacity = 1): MatrixSpec =>
  ({ n: N, top: MATRIX_TOP_UNDER_ROW, opacity, grids: [{ title: bound === 'i' ? 'Fisher–Yates: rachunek dokładny' : 'błąd o jeden: rachunek dokładny', m: exactMatrix(bound === 'i' ? 'fy' : 'sattolo', N), exact: true }] });
const naiveMatrix = (sim: State['naiveSim'], s = sim.length - 1, opacity = 1): MatrixSpec =>
  twoGrids({ title: simTitle(partTrials(TRIALS, CHECKPOINTS, s)), m: freqOf(sim[s], partTrials(TRIALS, CHECKPOINTS, s)) }, { title: 'rachunek dokładny', m: NAIVE_EXACT, exact: true }, MATRIX_TOP_ALONE, opacity);
const keyMatrix = (sim: State['keySim'], s = sim.length - 1): MatrixSpec =>
  twoGrids({ title: simTitle(partTrials(TRIALS, CHECKPOINTS, s)), m: freqOf(sim[s], partTrials(TRIALS, CHECKPOINTS, s)) }, { title: `ideał: 1/${N} wszędzie`, m: UNIFORM, exact: true });

function view(s: State): SceneSpec {
  switch (s.phase) {
    case 0: return sceneOf({ row: row(INPUT), caption: 'Lista wejściowa bota: sześć stref na miejscach 1–6. Pod numerem miejsca — jego numer w kodzie (od zera).' });
    case 1: return sceneOf({ row: row(INPUT), caption: `Dobre tasowanie: każde z ${fmtInt(PERMS)} ułożeń tego rzędu równie często.` });
    case 2: return sceneOf({ row: row(applySwaps(INPUT, s.fy), { done: allDone }), tree: toyTree('fy'), caption: `Fisher–Yates. Na dole drzewo ścieżek dla ${TOY_N} stref (H — Hol, G — Galeria, W — Warsztat): każde ułożenie ma jedną ścieżkę.` });
    case 3: return sceneOf({ row: row(applySwaps(INPUT, s.naive)), tree: toyTree('naive'), caption: 'Tasowanie naiwne. Drzewo dla 3 stref: pomarańczowe ułożenia mają więcej ścieżek niż po równo, bladopomarańczowe — mniej.' });
    case 4: return sceneOf({ matrix: naiveMatrix(s.naiveSim), caption: `Wiersz = strefa, kolumna = miejsce na trasie. Kreska — poziom 1/${N}. Pomarańczowe: częściej niż 1/${N} o ponad 2 punkty procentowe, bladopomarańczowe: rzadziej.` });
    case 5: {
      const bug = s.bug!;
      return sceneOf({ row: row(applySwaps(INPUT, bug.swaps), { done: allDone }), matrix: bugMatrix(bug.bound), caption: bug.bound === 'i-1' ? 'Losowanie z 0 … i − 1: przekątna macierzy pusta — żadna strefa nie zostaje na swoim miejscu.' : 'Losowanie z 0 … i: zwykły Fisher–Yates, macierz równa.' });
    }
    case 6: return sceneOf({ matrix: keyMatrix(s.keySim), caption: 'Sortowanie po losowym kluczu 32-bitowym: macierz z symulacji leży przy ideale.' });
    default: return sceneOf({ matrix: twoGrids({ title: 'naiwne (obraz z pytania)', m: NAIVE_EXACT, exact: true }, { title: 'Fisher–Yates', m: UNIFORM, exact: true }), caption: 'Rachunek dokładny: tasowanie naiwne i Fisher–Yates obok siebie.' });
  }
}

/** Zamiany po kolei w ułamku `p` animacji: rząd w trakcie bieżącej zamiany. */
function swapRow(start: readonly number[], swaps: readonly Swap[], p: number, fromEnd: boolean, opacity = 1): RowSpec {
  const q = Math.min(swaps.length - 1e-9, p * swaps.length), k = Math.floor(q);
  const done = Array.from({ length: N }, (_, pl) => fromEnd && swaps.slice(0, k).some((sw) => sw.i === pl));
  return row(applySwaps(start, swaps, k), { moving: { swap: swaps[k], f: ease(q - k) }, done, opacity });
}

// ───────── teksty ─────────

const verb = (sw: Swap, order: readonly number[]): string =>
  sw.i === sw.j ? `${nameOf(order[sw.i])} zostaje na miejscu ${sw.i + 1}` : `na miejsce ${sw.i + 1} trafia ${nameOf(order[sw.j])} z miejsca ${sw.j + 1}`;
function swapStory(swaps: readonly Swap[]): string {
  return fmtList(swaps.map((sw, k) => verb(sw, applySwaps(INPUT, swaps, k))));
}
const naiveStory = (swaps: readonly Swap[]): string =>
  fmtList(swaps.map((sw) => (sw.i === sw.j ? `miejsce ${sw.i + 1} zostaje (wylosowało samo siebie)` : `miejsce ${sw.i + 1} ↔ ${sw.j + 1}`)));

const term = (label: string, value: number, text = fmtInt(value), tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const product = (from: number, to: number, label: (k: number) => string): Array<string | FormulaTerm> =>
  Array.from({ length: from - to + 1 }, (_, s) => from - s).flatMap((k, s) => (s === 0 ? [term(label(s), k)] : ['×', term(label(s), k)]));

const NAIVE_TOY = toyTree('naive');
const toyGroups = (): { more: string[]; less: string[]; hi: number; lo: number } => {
  const entries = [...NAIVE_TOY.counts.entries()].map(([k, c]) => ({ label: toyLabel(k.split('').map(Number)), c }));
  const hi = Math.max(...entries.map((x) => x.c)), lo = Math.min(...entries.map((x) => x.c));
  return { more: entries.filter((x) => x.c === hi).map((x) => x.label), less: entries.filter((x) => x.c === lo).map((x) => x.label), hi, lo };
};

// ───────── predykcje ─────────

export const PREDICT_PATHS = 'x414-sciezki';
export const PREDICT_SPLIT = 'x414-podzial';
const predictPaths: PredictTask = {
  kind: 'predykcja', id: PREDICT_PATHS, title: 'ile ścieżek ma Fisher–Yates',
  prompt: 'Algorytm idzie od końca: na miejsce 6 losuje jedną z 6 stref, na miejsce 5 jedną z 5, które jeszcze nie są ustawione, i tak dalej, aż do miejsca 2 (na miejsce 1 zostaje ostatnia strefa). **Ile różnych ciągów losowań (ścieżek) ma ten algorytm dla 6 stref?**',
  input: { type: 'number', min: 1, step: 1, format: (v) => fmtInt(v) },
  hints: [
    'Każde losowanie mnoży liczbę ścieżek przez liczbę swoich możliwych wyników.',
    'Losowań jest pięć: na miejsca 6, 5, 4, 3 i 2. Pierwsze ma 6 możliwych wyników, drugie 5.',
    'liczba ścieżek = 6 × 5 × 4 × 3 × 2 = 720',
  ],
  explanation: 'Ścieżek jest tyle, ile ułożeń, i każda daje inne ułożenie, więc każde ułożenie ma szansę 1 / 720.',
  reveal: (answer) => {
    const g = Number(answer);
    if (g === PATHS_FY) return { truthText: fmtInt(PATHS_FY), verdict: 'trafione', comment: `Tyle samo, ile ułożeń: ${fmtInt(PERMS)}. Każde ułożenie ma dokładnie jedną ścieżkę.` };
    const comment = g === N * N
      ? 'To 6 × 6 — policzone tylko dwa losowania zamiast pięciu i bez zmniejszania wyboru. Każde kolejne losowanie mnoży liczbę ścieżek, a wybór maleje: 6, potem 5, potem 4…'
      : g === PATHS_NAIVE
        ? `${fmtInt(PATHS_NAIVE)} to 6 × 6 × 6 × 6 × 6 × 6: tyle ścieżek ma przepis, w którym każde losowanie idzie spośród wszystkich sześciu miejsc — to tasowanie naiwne z kroku ${stepNo('naiwne')}. Tu wybór maleje.`
        : 'Pomnóż liczby możliwych wyników wszystkich pięciu losowań: 6, 5, 4, 3 i 2.';
    return { truthText: fmtInt(PATHS_FY), verdict: 'daleko', comment };
  },
  samples: { correct: 720, wrong: 36 },
};
const predictSplit: PredictTask = {
  kind: 'predykcja', id: PREDICT_SPLIT, title: 'czy 27 ścieżek dzieli się po równo',
  prompt: 'Przepis naiwny dla 3 stref: dla każdego miejsca od 1 do 3 zamień je z losowym miejscem spośród wszystkich trzech. To 3 × 3 × 3 = 27 równie prawdopodobnych ścieżek, a ułożeń 3 stref jest 6. **Czy 27 ścieżek da się rozdzielić po równo na 6 ułożeń?**',
  input: { type: 'choice', options: [{ id: 'tak', text: 'Tak — każde ułożenie dostanie tyle samo ścieżek' }, { id: 'nie', text: 'Nie — niektóre ułożenia muszą dostać więcej ścieżek' }] },
  hints: [
    'Po równo znaczy: tyle samo całych ścieżek dla każdego ułożenia.',
    'Podziel liczbę ścieżek przez liczbę ułożeń i sprawdź, czy wychodzi liczba całkowita.',
    '27 / 6 = 4,5 — pół ścieżki nie istnieje, więc po równo się nie da.',
  ],
  explanation: '27 / 6 = 4,5. Ścieżka jest cała albo jej nie ma, więc jedne ułożenia dostają 5 ścieżek, inne 4.',
  reveal: (answer) => {
    const { hi, lo } = toyGroups();
    return answer === 'nie'
      ? { truthText: 'nie', verdict: 'trafione', comment: `27 / 6 = 4,5. W drzewie trzy ułożenia mają po ${fmtInt(hi)} ścieżek, trzy po ${fmtInt(lo)}.` }
      : { truthText: 'nie', verdict: 'daleko', comment: `27 / 6 = 4,5 — nie jest liczbą całkowitą. W drzewie trzy ułożenia mają po ${fmtInt(hi)} ścieżek, trzy po ${fmtInt(lo)}: każdy krok był losowy, a wynik i tak nierówny.` };
  },
  samples: { correct: 'nie', wrong: 'tak' },
};

// ───────── kroki ─────────

const BOUND_PARAM: ParamDef = {
  id: 'granica', label: 'górna granica losowania', kind: 'choice', default: 'i-1',
  options: [{ value: 'i-1', label: 'i − 1 (błąd o jeden)' }, { value: 'i', label: 'i (Fisher–Yates)' }],
};
const boundOf = (env: Env): Bound => (env.params.granica === 'i' ? 'i' : 'i-1');

const steps: Array<Step<State>> = [
  {
    id: 'cel', title: `Cel: ${fmtInt(PERMS)} ułożeń po równo`,
    what: `Sześć stref można ułożyć w trasę na ${prodText(N, 1)} = ${fmtInt(PERMS)} sposobów: na miejsce 1 jedna z ${fmtInt(N)} stref, na miejsce 2 jedna z ${fmtInt(N - 1)} pozostałych i tak dalej. To [[silnia]] z lekcji 2.8. [[tasowanie|Tasowanie]] (shuffle) to losowe ułożenie listy, w którym każde z ${fmtInt(PERMS)} ułożeń ma tę samą szansę.

Jeśli ułożenia są równie częste, każda strefa stoi na każdym miejscu w 1/${N} przebiegów. Tabela „jak często strefa z wiersza stoi na miejscu z kolumny” to [[macierz częstości]] (position frequency matrix). Przy dobrym tasowaniu każda z jej ${fmtInt(N * N)} komórek to 1/${N} ≈ ${f4(1 / N)}.`,
    why: `Mamy kryterium, które da się zmierzyć na danych. U bota Galeria była pierwsza w ${pct(cell(NAIVE_EXACT, GALERIA, 0))} przebiegów, a powinna w ${pct(1 / N)}. Kolejne kroki sprawdzają tym kryterium przepisy tasowania.`,
    formulas: () => [{ result: term('liczba ułożeń', PERMS), expr: product(N, 1, (s) => `strefy do wyboru na miejsce ${s + 1}`) }],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'fy', title: 'Fisher–Yates krok po kroku', predict: predictPaths,
    what: (s) => `Idziemy od końca. Na miejsce ${N} losujemy jedną z ${N} stref (z miejsc 1–${N}, łącznie z samym miejscem ${N}) i zamieniamy ją z tą, która tam stała; miejsce ${N} jest gotowe (szare tło). Na miejsce ${N - 1} losujemy jedną z ${N - 1} stref z miejsc 1–${N - 1} i tak dalej, aż do miejsca 2. W tym losowaniu: ${swapStory(s.fy)}. To [[algorytm Fishera–Yatesa]] (Fisher–Yates shuffle). W kodzie miejsca liczy się od zera: miejsce 6 to i = 5, a losowanie to j = los(0, i).

Ścieżek (różnych ciągów losowań) jest ${prodText(N, 2)} = ${fmtInt(PATHS_FY)}, tyle co ułożeń. Strefa postawiona na gotowe miejsce już się nie rusza, więc różne ścieżki dają różne ułożenia: każde ułożenie ma dokładnie jedną ścieżkę. Drzewo na dole pokazuje to samo dla ${TOY_N} stref: ${prodText(TOY_N, 2)} = ${fmtInt(factorial(TOY_N))} ścieżek, po jednej na ułożenie.`,
    why: `Poprawność wynika z liczenia, nie z „wyglądu” wyniku. Każda ścieżka jest tak samo prawdopodobna, bo liczbę z zakresu losujemy bez obciążenia (lekcja 4.13), a każde ułożenie ma jedną ścieżkę — więc każde ma szansę 1/${fmtInt(PERMS)}. W kroku ${stepNo('naiwne')} tak samo policzymy przepis, który tylko wygląda podobnie.`,
    formulas: () => [{ result: term('liczba ścieżek', PATHS_FY), expr: product(N, 2, (s) => `strefy do wyboru na miejsce ${N - s}`), note: 'tyle samo co ułożeń: jedna ścieżka na ułożenie' }],
    apply: (s, env) => ({ ...s, phase: 2, fy: traceOf('fy', INPUT, env.rng(STREAM_FY)).swaps }),
    animate: {
      duration: 6, lead: 'Zamieniamy strefy od końca rzędu: najpierw miejsce 6, potem 5…',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next)
        : sceneOf({ row: t < 0.8 ? swapRow(INPUT, next.fy, t / 0.8, true) : row(applySwaps(INPUT, next.fy), { done: allDone }), tree: toyTree('fy'), treeOpacity: phase(t, 0.8, 1), caption: 'Fisher–Yates: miejsca od prawej stają się gotowe.' })),
    },
  },
  {
    id: 'naiwne', title: 'Tasowanie naiwne', predict: predictSplit,
    what: (s) => {
      const { min, max } = naivePathRange(), g = toyGroups();
      return `Przepis naiwny: dla każdego miejsca od 1 do ${N} zamieniamy je z losowym miejscem spośród wszystkich ${N} (j = los(0, ${N - 1})). W tym losowaniu: ${naiveStory(s.naive)}. Każde z ${N} losowań ma ${N} wyników, więc ścieżek jest ${powText(N, N)} = ${fmtInt(PATHS_NAIVE)}. Na jedno ułożenie przypada ${fmtInt(PATHS_NAIVE)} / ${fmtInt(PERMS)} = ${fmtNum(PATHS_NAIVE / PERMS, 1)} ścieżki. To nie jest liczba całkowita, więc ułożenia nie mogą dostać po tyle samo ścieżek; naprawdę dostają od ${fmtInt(min)} do ${fmtInt(max)}.

Drzewo dla 3 stref: 27 liści, pod każdym ułożenie (litery od góry: miejsca 1, 2, 3). ${fmtList(g.more)} mają po ${fmtInt(g.hi)} ścieżek (pomarańczowe), ${fmtList(g.less)} po ${fmtInt(g.lo)} (bladopomarańczowe).`;
    },
    why: `Wadę widać w samym liczeniu, zanim cokolwiek wylosujemy: ${fmtInt(PATHS_NAIVE)} równie prawdopodobnych ścieżek nie da się rozdzielić po równo na ${fmtInt(PERMS)} ułożeń. Które ułożenia wygrywają, pokaże macierz częstości w kroku ${stepNo('macierz')}.`,
    formulas: () => [
      { result: term('liczba ścieżek', PATHS_NAIVE), expr: product(N, 1, (s) => `wyniki losowania dla miejsca ${s + 1}`).map((x) => (typeof x === 'string' ? x : { ...x, value: N, text: fmtInt(N) })) },
      { result: term('ścieżek na ułożenie', PATHS_NAIVE / PERMS, fmtNum(PATHS_NAIVE / PERMS, 1), 'obciazenie'), expr: [term('liczba ścieżek', PATHS_NAIVE), '/', term('liczba ułożeń', PERMS)], note: 'nie jest liczbą całkowitą' },
    ],
    apply: (s, env) => ({ ...s, phase: 3, naive: traceOf('naive', INPUT, env.rng(STREAM_NAIVE)).swaps }),
    animate: {
      duration: 6, lead: 'Wracamy do listy wejściowej i tasujemy przepisem naiwnym.',
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const fyEnd = applySwaps(INPUT, prev.fy);
        const r = t < 0.12 ? row(INPUT, { shift: { from: fyEnd, f: ease(t / 0.12) } }) : t < 0.85 ? swapRow(INPUT, next.naive, (t - 0.12) / 0.73, false) : row(applySwaps(INPUT, next.naive));
        const tree = t < 0.12 ? toyTree('fy') : t > 0.85 ? NAIVE_TOY : null;
        return sceneOf({ row: r, tree, treeOpacity: t < 0.12 ? 1 - phase(t, 0, 0.12) : phase(t, 0.85, 1), caption: 'Tasowanie naiwne: każde miejsce zamieniane z losowym spośród wszystkich.' });
      },
    },
  },
  {
    id: 'macierz', title: 'Macierz naiwnego tasowania',
    what: (s) => {
      const m = lastFreq(s.naiveSim);
      return `Lewa macierz: ${fmtInt(TRIALS)} przebiegów tasowania naiwnego. W tym losowaniu Galeria była pierwsza w ${pct(cell(m, GALERIA, 0))} przebiegów, Arena w ${pct(cell(m, ARENA, 0))}. Prawa macierz: rachunek dokładny po wszystkich ${fmtInt(PATHS_NAIVE)} ścieżkach. Galeria na miejscu 1: ${f4(cell(NAIVE_EXACT, GALERIA, 0))}. Arena na miejscu 1: ${f4(cell(NAIVE_EXACT, ARENA, 0))}, a na miejscu 5: ${f4(cell(NAIVE_EXACT, ARENA, 4))}.

Wiersz Holu jest równy (${f4(cell(NAIVE_EXACT, HOL, 0))} wszędzie), ostatnia kolumna też. Pomarańczowy pas biegnie ukosem: każda strefa poza Holem najczęściej ląduje o jedno miejsce przed swoim miejscem na liście.`;
    },
    why: (s) => `To dokładnie obraz z pytania lekcji: Galeria ${pct(cell(NAIVE_EXACT, GALERIA, 0))}, Arena ${pct(cell(NAIVE_EXACT, ARENA, 0))}. Symulacja leży blisko rachunku (największa różnica komórek w tym losowaniu: ${f4(maxDiff(lastFreq(s.naiveSim), NAIVE_EXACT))}), więc to nie przypadek losowania. Wada siedzi w przepisie tasowania, nie w generatorze.`,
    formulas: (s) => {
      const counts = s.naiveSim[s.naiveSim.length - 1], c = counts[GALERIA * N], hi = cell(NAIVE_EXACT, GALERIA, 0), lo = cell(NAIVE_EXACT, ARENA, 0);
      return [
        { result: term('Galeria na miejscu 1 (symulacja)', c / TRIALS, f4(c / TRIALS), 'obciazenie'), expr: [term('przebiegi z Galerią na miejscu 1', c), '/', term('liczba przebiegów', TRIALS)] },
        { result: term('nadwyżka', hi - 1 / N, f4(hi - 1 / N), 'obciazenie'), expr: [term('częstość Galerii na miejscu 1 (dokładnie)', hi, f4(hi)), '−', term(`1/${N}`, 1 / N, f4(1 / N))], note: `ok. ${fmtNum((hi - 1 / N) * 100, 1)} punktu procentowego` },
        { result: term('najczęstsza / najrzadsza', r4(hi) / r4(lo), fmtFixed(r4(hi) / r4(lo), 2)), expr: [term('Galeria na miejscu 1', hi, f4(hi)), '/', term('Arena na miejscu 1', lo, f4(lo))] },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 4, naiveSim: simulateCached(env, STREAM_SIM_NAIVE, 'naive', N, TRIALS, CHECKPOINTS) }),
    animate: {
      duration: 4, lead: `Puszczamy ${fmtInt(TRIALS)} przebiegów tasowania naiwnego i zliczamy, gdzie stanęła każda strefa.`,
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const fade = 1 - phase(t, 0, 0.15), sIdx = Math.min(CHECKPOINTS - 1, Math.floor(phase(t, 0.15, 1) * CHECKPOINTS));
        return sceneOf({ row: fade > 0 ? row(applySwaps(INPUT, prev.naive), { opacity: fade }) : null, tree: fade > 0 ? NAIVE_TOY : null, treeOpacity: fade, matrix: naiveMatrix(next.naiveSim, sIdx, phase(t, 0, 0.15)), caption: 'Macierz wypełnia się przebiegami.' });
      },
    },
  },
  {
    id: 'bladojeden', title: 'Błąd o jeden', controls: ['granica'],
    what: (s) => {
      const b = s.bug!;
      if (b.bound === 'i') return `Przełącznik stoi na poprawnej granicy: na pozycję i losujemy z 0 … i. To zwykły Fisher–Yates: ${fmtInt(PATHS_FY)} ścieżek, macierz równa (${f4(1 / N)} wszędzie). W tym losowaniu: ${swapStory(b.swaps)}. Przełącz na „i − 1”, żeby zobaczyć błąd.`;
      return `Fisher–Yates z drobną zmianą w pętli: na pozycję i losujemy tylko z 0 … i − 1, bez samego i. W tym losowaniu: ${swapStory(b.swaps)}. Ścieżek jest ${prodText(N - 1, 1)} = ${fmtInt(PATHS_BUG)}. Na pozycję i zawsze trafia strefa z innej pozycji. Przejście wszystkich ${fmtInt(PATHS_BUG)} ścieżek pokazuje więcej: każda daje inne ułożenie i w żadnym żadna strefa nie stoi na swoim miejscu z listy. Macierz: zera na przekątnej (pomarańczowe pola), poza nią 1/${N - 1} = ${f4(1 / (N - 1))}.

Ten przepis ma własną nazwę: algorytm Sattolo (Sattolo's algorithm). Dla ${TOY_N} stref daje tylko ${fmtInt(toyTree('sattolo').leaves.length)} ułożenia: ${fmtList(toyTree('sattolo').leaves.map(toyLabel))}.`;
    },
    why: () => `Różnica jednego znaku w pętli (i − 1 zamiast i) wycina ${fmtInt(PERMS - PATHS_BUG)} z ${fmtInt(PERMS)} ułożeń. W [[test permutacyjny|teście permutacyjnym]] (lekcja 7.1) tasuje się etykiety grup — z takim błędem rozkład wyniku byłby zniekształcony. Przełącznik „górna granica losowania” pozwala porównać oba przepisy.`,
    formulas: (s) => (s.bug!.bound === 'i'
      ? [{ result: term('liczba ścieżek', PATHS_FY), expr: product(N, 2, (k) => `wyniki losowania ${k + 1}`) }]
      : [
          { result: term('liczba ścieżek', PATHS_BUG, fmtInt(PATHS_BUG), 'obciazenie'), expr: product(N - 1, 1, (k) => `wyniki losowania ${k + 1}`) },
          { result: term('wycięte ułożenia', PERMS - PATHS_BUG, fmtInt(PERMS - PATHS_BUG), 'obciazenie'), expr: [term('liczba ułożeń', PERMS), '−', term('osiągalne ułożenia', PATHS_BUG)] },
        ]),
    apply: (s, env) => {
      const bound = boundOf(env);
      return { ...s, phase: 5, bug: { bound, swaps: traceOf(bound === 'i' ? 'fy' : 'sattolo', INPUT, env.rng(STREAM_BUG)).swaps } };
    },
    animate: {
      duration: 5, lead: 'Tasujemy od końca, ale na pozycję i losujemy z innego zakresu.',
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const b = next.bug!, r = t < 0.85 ? swapRow(INPUT, b.swaps, phase(t, 0.1, 0.85), true, phase(t, 0, 0.1)) : row(applySwaps(INPUT, b.swaps), { done: allDone });
        return sceneOf({ row: r, matrix: t < 0.15 ? naiveMatrix(prev.naiveSim, undefined, 1 - phase(t, 0, 0.15)) : t > 0.85 ? bugMatrix(b.bound, phase(t, 0.85, 1)) : null, caption: 'Zamiany od końca rzędu.' });
      },
    },
  },
  {
    id: 'klucz', title: 'Sortowanie po losowym kluczu',
    what: (s) => {
      const m = lastFreq(s.keySim), pairs = (N * (N - 1)) / 2;
      return `Inny sposób: każda strefa dostaje losową liczbę ${KEY_BITS}-bitową (od 0 do ${fmtInt(2 ** KEY_BITS - 1)}), potem sortujemy strefy po tych liczbach. Remis jakichkolwiek dwóch z ${fmtInt(N)} kluczy (par kluczy jest ${fmtInt(pairs)}) ma szansę ok. ${fmtInt(pairs)} / ${fmtInt(2 ** KEY_BITS)}, czyli raz na ok. ${fmtInt(Math.round(2 ** KEY_BITS / pairs / 1e6))} mln przebiegów. Bez remisów każde ułożenie kluczy jest równie prawdopodobne, więc i ułożenie stref.

Lewa macierz: ${fmtInt(TRIALS)} przebiegów (w tym losowaniu największe odchylenie komórki od 1/${N}: ${f4(maxDeviation(m, N))}, Galeria pierwsza w ${pct(cell(m, GALERIA, 0))}). Prawa: ideał ${f4(1 / N)} w każdej komórce. Tak działa \`ORDER BY RAND()\` w SQL.`;
    },
    why: 'To drugi poprawny sposób, ale wolniejszy: sortowanie zamiast jednego przejścia po liście. Ma też warunek: klucze nie mogą się powtarzać. Z małego zakresu kluczy wychodzi obciążenie (pułapka 3).',
    formulas: (s) => {
      const c = s.keySim[s.keySim.length - 1][GALERIA * N];
      return [{ result: term('Galeria na miejscu 1 (symulacja)', c / TRIALS, f4(c / TRIALS)), expr: [term('przebiegi z Galerią na miejscu 1', c), '/', term('liczba przebiegów', TRIALS)] }];
    },
    apply: (s, env) => ({ ...s, phase: 6, keySim: simulateCached(env, STREAM_SIM_KEY, 'key32', N, TRIALS, CHECKPOINTS) }),
    animate: {
      duration: 4, lead: `Puszczamy ${fmtInt(TRIALS)} przebiegów sortowania po losowym kluczu.`,
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const fade = 1 - phase(t, 0, 0.15), sIdx = Math.min(CHECKPOINTS - 1, Math.floor(phase(t, 0.15, 1) * CHECKPOINTS)), b = prev.bug!;
        return sceneOf({ row: fade > 0 ? row(applySwaps(INPUT, b.swaps), { done: allDone, opacity: fade }) : null, matrix: t < 0.15 ? bugMatrix(b.bound, fade) : keyMatrix(next.keySim, sIdx), caption: 'Macierz wypełnia się przebiegami.' });
      },
    },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `Obraz „Galeria ${pct(cell(NAIVE_EXACT, GALERIA, 0))}, Arena ${pct(cell(NAIVE_EXACT, ARENA, 0))}” to podpis tasowania naiwnego: ${fmtInt(PATHS_NAIVE)} równie prawdopodobnych ścieżek nie dzieli się po równo na ${fmtInt(PERMS)} ułożeń. Poprawka to zmiana zakresu losowania: pętla od końca (dla i od ${N - 1} do 1) i j = los(0, i) zamiast j = los(0, ${N - 1}). To Fisher–Yates. Albo gotowa funkcja: \`rng.permutation\` w numpy, \`random.shuffle\` w Pythonie.

Po lewej macierz naiwna, po prawej Fisher–Yates: ${f4(1 / N)} w każdej komórce.`,
    why: 'Reguła na przyszłość: przy każdym przepisie losowego ułożenia policz ścieżki. Fisher–Yates ma ich dokładnie tyle, ile ułożeń, po jednej na ułożenie. Gdy liczba równie prawdopodobnych ścieżek nie dzieli się przez liczbę ułożeń, tasowanie na pewno jest obciążone.',
    formulas: () => [
      { result: term('ścieżek na ułożenie: naiwne', PATHS_NAIVE / PERMS, fmtNum(PATHS_NAIVE / PERMS, 1), 'obciazenie'), expr: [term('ścieżki tasowania naiwnego', PATHS_NAIVE), '/', term('liczba ułożeń', PERMS)], note: 'nie po równo' },
      { result: term('ścieżek na ułożenie: Fisher–Yates', PATHS_FY / PERMS), expr: [term('ścieżki Fishera–Yatesa', PATHS_FY), '/', term('liczba ułożeń', PERMS)], note: 'dokładnie jedna' },
    ],
    apply: (s) => ({ ...s, phase: 7 }),
  },
];

const lesson: Lesson<State> = {
  id: '4.14', title: 'Dlaczego Galeria wypada na początku trasy częściej niż Arena?', part: 4, level: 'rdzeń', requires: ['4.13'], defaultSeed: DEFAULT_SEED_X,
  question: `Bot pomiarowy objeżdża sześć stref w losowej kolejności, żeby czas klatki w strefie nie zależał od tego, czy była pierwsza na trasie (pamięć podręczna dopiero się rozgrzewa). Po ${fmtInt(TRIALS)} przebiegów Galeria była pierwsza w **${pct(cell(NAIVE_EXACT, GALERIA, 0))}** przebiegów, a Arena tylko w **${pct(cell(NAIVE_EXACT, ARENA, 0))}**. Uczciwie każda strefa powinna być pierwsza w 1/${N} ≈ ${pct(1 / N)} przebiegów. Generator jest dobry (PCG), liczby z zakresu losowane bez obciążenia. Kod [[tasowanie|tasowania]] (shuffle) ma cztery linijki. Gdzie jest błąd i jak tasować poprawnie?`,
  params: [BOUND_PARAM], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
