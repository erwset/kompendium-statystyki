/**
 * LEKCJA 8.F1 „Test korelacji Pearsona” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.F1.md. Ten plik: kroki karty, wiersze nakładki, predykcje w krokach; obraz — scene.ts.
 */
import { ease, lerp, phase } from '../../engine/anim';
import { fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { buildTestCard, formula, stepOf, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { ActorSpec, LiveFormula, PredictTask } from '../../engine/types';
import { percentile, sd } from '../../stats/describe';
import { ALPHA, LEVEL, N, RESAMPLES, STREAM_PERM, Z95, fisherOf, lessonData, pOfR, pearsonOf, permutation, rCrit, shuffleDraw, shuffleSpread, sumsOf, tCrit, tOfR, type Data } from './model';
import { columnHistograms, rNull, ruler, scatter, simMarker } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { extraTasks, fixedTasks, spreadPredict, TASK_ORDER } from './tasks';
import { traps } from './traps';

export interface Extra {
  /** Krok 2: perm[i] = numer sesji, której czas klatki trafia do sesji i. */
  perm: number[];
}
type C = CardCtx<Data, Extra>;

/** Liczba sesji na suwaku kroku 5 (wartości z listy). */
export const N_VALUES = [6, 8, 12, 20, 30, 50, 100, 200, 500, 1000, 2000, 5000];
/** Punkty odniesienia w kroku 5 (jak w specyfikacji). */
export const ANCHOR_N = [6, 12, 50, 5000];
/** Mała korelacja, która przy 5 000 sesjach przekracza granicę 5%. */
export const R_SMALL = 0.03;
/** Próg „korelacje ±0,5 są zwyczajne” w kroku 3. */
export const R_HALF = 0.5;
export const PREDICT_RANGE = '8.F1-p-zakres';
export const R_DATA = pearsonOf(lessonData()).statistic;

const sessions = (n: number): string => fmtCountCase(n, 'sesji', 'sesjach');
const pairs = (n: number): string => fmtCountCase(n, 'parze', 'parach');
const r3 = (v: number): string => fmtFixed(v, 3);
const critText = (v: number): string => fmtFixed(v, v < 0.1 ? 3 : 2);

/** Liczby kroków z danych (sumy) i wyniku testu. */
export function nums(c: { data: Data; result: import('../../stats/htest').TestResult }) {
  const s = sumsOf(c.data.x, c.data.y);
  const r = c.result.statistic;
  const n = s.n;
  const root = Math.sqrt(s.sxx * s.syy);
  const rootShown = Number(root.toFixed(2));
  return { ...s, r, root, rootShown, t: stepOf(c.result, 't'), df: n - 2, p: c.result.pValue, crit: rCrit(n), tc: tCrit(n), fisher: fisherOf(r, n) };
}

/** Krok 2: czasy klatki po tasowaniu i korelacja liczona z pokazanych liczb (suma iloczynów / pokazany pierwiastek). */
export function shuffled(c: C): { y: number[]; sxy: number; r: number } | null {
  if (!c.extra) return null;
  const y = c.extra.perm.map((j) => c.data.y[j]);
  const s = sumsOf(c.data.x, y);
  return { y, sxy: s.sxy, r: s.sxy / nums(c).rootShown };
}

// ───────────────────────────── scena autora ─────────────────────────────

function authorScene(c: C, move = 1): ActorSpec[] {
  const k = nums(c);
  const sh = shuffled(c);
  const inShuffle = c.stepId === 'tasowanie' && sh !== null;
  const ys = sh ? c.data.y.map((v, i) => lerp(v, sh.y[i], ease(move))) : c.data.y;
  const label = c.index <= 1
    ? { text: `r = ${fmtFixed(k.r, 2)} — silna?`, color: 'neutral' as const, style: 'muted' as const }
    : inShuffle
      ? { text: `tasowanie: r = ${r3(sh.r)}`, color: 'blue' as const, style: 'value' as const }
      : { text: `r = ${r3(k.r)}`, color: 'accent' as const, style: 'value' as const };
  const actors = scatter({ x: c.data.x, y: inShuffle ? ys : c.data.y, color: inShuffle && move >= 1 ? 'blueSoft' : 'blue', ghostY: c.data.y, ghost: inShuffle ? 0.3 * move : 0, label });
  if (!c.reached('liczba-sesji')) actors.push(...columnHistograms(c.data.x, c.data.y));
  else if (c.stepId === 'liczba-sesji') {
    const n = nSlider(c);
    actors.push(...ruler({ r: k.r, crit: { value: rCrit(n), text: `${fmtPct(LEVEL)} tasowań: |r| < ${critText(rCrit(n))} (${fmtInt(n)} sesji)` }, interval: null }));
  } else {
    actors.push(...ruler({ r: k.r, crit: null, interval: { lo: k.fisher.lo, hi: k.fisher.hi, text: `przedział ${fmtPct(LEVEL)}: ${fmtFixed(k.fisher.lo, 2)} … ${fmtFixed(k.fisher.hi, 2)}` } }));
  }
  if (c.stepId === 'tasowania') actors.push(...simMarker(c.result));
  return actors;
}

const nSlider = (c: C): number => {
  const v = Number(c.env.params.n);
  return N_VALUES.includes(v) ? v : N;
};

// ───────────────────────────── predykcja w kroku 2 ─────────────────────────────

const simQuantiles = (state: unknown): [number, number] => {
  const sim = (state as { sim: { values: Float64Array } | null }).sim;
  if (!sim) return [-rCrit(N), rCrit(N)];
  return [percentile(sim.values, (100 * (1 - LEVEL)) / 2), percentile(sim.values, (100 * (1 + LEVEL)) / 2)];
};

const predictRange: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_RANGE,
  title: 'Co potrafi sam przypadek?',
  prompt: `Tasujemy kolumnę czasów klatki wiele razy i za każdym razem liczymy korelację na ${pairs(N)}. **W jakim zakresie zmieści się środkowe ${fmtPct(LEVEL)} korelacji z tasowań?** Zaznacz przedział na osi od −1 do 1.`,
  input: { type: 'range', min: -1, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2) },
  hints: [
    `Przy ${pairs(N)} przypadek ma mało danych, żeby się „uśrednić” do zera.`,
    'Rozrzut korelacji z tasowań to mniej więcej 1 / pierwiastek z (liczba sesji − 1).',
    `1 / pierwiastek z ${fmtInt(N - 1)} = ${fmtFixed(shuffleSpread(N), 2)}; środkowe ${fmtPct(LEVEL)} to ok. ${fmtFixed(Z95, 2)} takiego rozrzutu w każdą stronę: ${fmtFixed(Z95, 2)} × ${fmtFixed(shuffleSpread(N), 2)} = ${fmtFixed(Z95 * Number(shuffleSpread(N).toFixed(2)), 2)}.`,
  ],
  explanation: `Przy ${pairs(N)} korelacje z samych tasowań sięgają daleko od zera: rozrzut ok. 1 / pierwiastek z (liczba sesji − 1). „Bez związku” znaczy „r skacze wokół zera”, nie „r = 0”.`,
  revealAt: 'tasowania',
  reveal: (answer, state) => {
    const [qlo, qhi] = simQuantiles(state);
    const [lo, hi] = Array.isArray(answer) ? [Math.min(answer[0], answer[1]), Math.max(answer[0], answer[1])] : [NaN, NaN];
    const truthText = `od ${fmtFixed(qlo, 2)} do ${fmtFixed(qhi, 2)}`;
    if (hi - lo <= 0.4) return { truthText, verdict: 'daleko', comment: `Za wąsko. „Bez związku” nie znaczy „korelacja zero”: przy kilkunastu parach przypadek łatwo daje ±${fmtNum(R_HALF, 1)}.` };
    const d = Math.max(Math.abs(lo - qlo), Math.abs(hi - qhi));
    if (d <= 0.1) return { truthText, verdict: 'trafione', comment: 'Dobre wyczucie: przy tak małej liczbie par sam przypadek daje korelacje daleko od zera.' };
    return { truthText, verdict: d <= 0.2 ? 'blisko' : 'daleko', comment: `Środkowe ${fmtPct(LEVEL)} tasowań leży mniej więcej ±2 rozrzuty od zera, a rozrzut to ok. 1 / pierwiastek z (liczba sesji − 1).` };
  },
  samples: { correct: [-0.6, 0.6], wrong: [-0.1, 0.1] },
};

// ───────────────────────────── wzory ─────────────────────────────

function rFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  return [
    formula(term('średnia obiektów (setki)', k.meanX, 1, 'srednie'), [term('suma obiektów', k.sumX, 0), '/', term('liczba sesji', k.n, 0)]),
    formula(term('średni czas klatki (ms)', k.meanY, 1, 'srednie'), [term('suma czasów', k.sumY, 0), '/', term('liczba sesji', k.n, 0)]),
    formula(term('mianownik r', k.rootShown, 2), ['pierwiastek z (', term('suma kwadratów odchyleń x', k.sxx, 0), '×', term('suma kwadratów odchyleń y', k.syy, 0), ')']),
    formula(term('r', k.r, 3, 'korelacja'), [term('suma iloczynów odchyleń', k.sxy, 0), '/', term('pierwiastek z (suma kwadratów x × suma kwadratów y)', k.rootShown, 2)]),
  ];
}

function tFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  const r2 = Number((k.r * k.r).toFixed(3));
  const q = Number((1 - r2).toFixed(3));
  const root = Math.sqrt(k.df / q);
  return [
    formula(term('część rozrzutu poza prostą', q, 3), ['1 −', term('r² (r do kwadratu)', r2, 3)]),
    formula(term('mnożnik', root, 3), ['pierwiastek z (', term('(liczba sesji − 2)', k.df, 0), '/', term('(1 − r²)', q, 3), ')']),
    formula(term('t', k.t, 2, 't'), [term('r', k.r, 3, 'korelacja'), '×', term('mnożnik', root, 3)]),
    formula(term('wartość p', k.p, 3, 'p'), [term(`pole obu ogonów rozkładu t (${fmtInt(k.df)} stopni swobody) za t`, k.p, 3, 'ogon')]),
    formula(term(`granica ${fmtPct(ALPHA)} dla |r|`, k.crit, 3), [term('graniczne t', k.tc, 3), '/', 'pierwiastek z (', term('graniczne t do kwadratu', k.tc * k.tc, 3), '+', term('stopnie swobody', k.df, 0), ')'], 'Granicę dla r dostajemy, odwracając wzór na t.'),
  ];
}

function nFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  const n = nSlider(c);
  const t = tOfR(k.r, n);
  return [
    formula(term('stopnie swobody', n - 2, 0), [term('liczba sesji', n, 0), '−', '2']),
    formula(term('t', t, 2, 't'), [term('r', k.r, 3, 'korelacja'), '×', 'pierwiastek z (', term('stopnie swobody', n - 2, 0), '/', term('(1 − r²)', 1 - k.r * k.r, 3), ')']),
    formula(term('wartość p', pOfR(k.r, n), 3, 'p'), [term('pole obu ogonów rozkładu t za t', pOfR(k.r, n), 3, 'ogon')]),
    formula(term(`granica ${fmtPct(ALPHA)} dla |r|`, rCrit(n), 3, 'granica'), [term('graniczne t', tCrit(n), 3), '/', 'pierwiastek z (', term('graniczne t do kwadratu', tCrit(n) ** 2, 3), '+', term('stopnie swobody', n - 2, 0), ')']),
    formula(term('rozrzut korelacji z tasowań', 1 / Number(Math.sqrt(n - 1).toFixed(4)), 3), ['1 /', term('pierwiastek z (liczba sesji − 1)', Math.sqrt(n - 1), 4)]),
  ];
}

/** Liczby przedziału Fishera tak, jak je pokazujemy: z i margines z 3 miejscami, granice z policzone z pokazanych. */
export function fisherShown(c: C) {
  const k = nums(c);
  const z = Number(k.fisher.z.toFixed(3));
  const se = Number(k.fisher.se.toFixed(3));
  const zq = Number(Z95.toFixed(2));
  const m = Number((zq * se).toFixed(3));
  return { z, se, zq, m, zLo: z - m, zHi: z + m, lo: k.fisher.lo, hi: k.fisher.hi, root: Math.sqrt(k.n - 3) };
}

function fisherFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  const f = fisherShown(c);
  return [
    formula(term('z', f.z, 3), ['atanh(', term('r', k.r, 3, 'korelacja'), ')']),
    formula(term('błąd w skali z', f.se, 3), ['1 /', term('pierwiastek z (liczba sesji − 3)', f.root, 0)]),
    formula(term('margines', f.m, 3), [term(`granica dzwonu dla ${fmtPct(LEVEL)}`, f.zq, 2), '×', term('błąd w skali z', f.se, 3)]),
    formula(term('dolna granica z', f.zLo, 3), [term('z', f.z, 3), '−', term('margines', f.m, 3)]),
    formula(term('górna granica z', f.zHi, 3), [term('z', f.z, 3), '+', term('margines', f.m, 3)]),
    formula(term('dolna granica r', f.lo, 2, 'przedzial'), ['tanh(', term('dolna granica z', f.zLo, 3), ')']),
    formula(term('górna granica r', f.hi, 2, 'przedzial'), ['tanh(', term('górna granica z', f.zHi, 3), ')']),
  ];
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data, Extra>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const k = nums(c);
      return `Każda kulka to jedna sesja: ile setek obiektów było w kadrze i jaki był średni czas klatki. [[korelacja|Korelacja]] (correlation) z lekcji 1.10 mówi, jak mocno chmura układa się wzdłuż prostej: r = suma iloczynów odchyleń / pierwiastek z (suma kwadratów odchyleń x × suma kwadratów odchyleń y) = ${fmtNum(k.sxy)} / pierwiastek z (${fmtNum(k.sxx)} × ${fmtNum(k.syy)}) = ${fmtNum(k.sxy)} / ${fmtFixed(k.rootShown, 2)} = ${r3(k.r)}. Szary odczyt nad wykresem pyta: „${fmtFixed(k.r, 2)} — silna?”.`;
    },
    why: (c) => `Mamy liczbę. Zanim nazwiemy ją „silną”, trzeba sprawdzić, czy sam przypadek — sesje połączone w pary na chybił trafił — potrafi dać tak dużą korelację przy ${pairs(nums(c).n)}.`,
    formulas: rFormulas,
    emphasize: () => ['korelacja', 'srednie'],
  },
  {
    id: 'tasowanie',
    stage: 'swiat',
    title: 'Świat bez związku: tasujemy jedną kolumnę',
    predict: predictRange,
    what: (c) => {
      const k = nums(c);
      const sh = shuffled(c);
      if (!sh) return 'Tasowanie jeszcze nie ruszyło.';
      return `Sceptyk mówi: „który czas klatki trafił do której sesji, jest przypadkowe”. Taki świat ([[hipoteza zerowa]]) budujemy, tasując jedną kolumnę: czasy klatki odrywają się od swoich sesji i trafiają do losowych innych. W tym tasowaniu suma iloczynów odchyleń wyszła ${fmtFixed(sh.sxy, 1)}, a mianownik się nie zmienił, więc r = ${fmtFixed(sh.sxy, 1)} / ${fmtFixed(k.rootShown, 2)} = ${r3(sh.r)}.`;
    },
    why: (c) => {
      const k = nums(c);
      return `Tasowanie zostawia obie kolumny takie same: te same wartości, te same sumy kwadratów (${fmtNum(k.sxx)} i ${fmtNum(k.syy)}), te same histogramy pod wykresem. Niszczy tylko pary — dokładnie to, co mówi sceptyk. To ta sama myśl co w [[test permutacyjny|teście permutacyjnym]] (zob. 7.1), tylko zamiast etykiet przed/po tasujemy jedną kolumnę.`;
    },
    formulas: (c) => {
      const k = nums(c);
      const sh = shuffled(c);
      if (!sh) return [];
      return [formula(term('r w tym tasowaniu', sh.r, 3, 'korelacja'), [term('suma iloczynów odchyleń po tasowaniu', sh.sxy, 1), '/', term('pierwiastek z (suma kwadratów x × suma kwadratów y)', k.rootShown, 2)], 'Mianownik jest ten sam co w danych: tasowanie nie zmienia żadnej kolumny.')];
    },
    apply: (c) => ({ perm: permutation(c.data.y.length, c.env.rng(STREAM_PERM)) }),
    animate: {
      duration: 3,
      lead: 'Czasy klatki odrywają się od swoich sesji i trafiają do losowych innych. Histogramy kolumn pod wykresem stoją w miejscu.',
      frame: (_prev, next, t) => authorScene(next, phase(t, 0.1, 0.9)),
    },
    emphasize: () => ['korelacja', 'kolumny'],
    caption: 'Kulki stoją przy swoich sesjach, ale z cudzymi czasami klatki; przygaszone kulki to prawdziwe pary. Histogramy kolumn się nie zmieniły.',
  },
  {
    id: 'tasowania',
    stage: 'symulacja',
    title: `${fmtInt(RESAMPLES)} tasowań`,
    what: (c) => {
      const k = nums(c);
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const [qlo, qhi] = simQuantiles(c);
      return `Powtarzamy tasowanie ${fmtInt(sim.values.length)} razy i za każdym razem liczymy r — histogram na dole pokazuje, co potrafi sam przypadek przy ${pairs(k.n)}. Rozrzut korelacji z tasowań w tym przebiegu: ${fmtFixed(sd(sim.values, 0), 3)} (wzór: 1 / pierwiastek z (liczba sesji − 1) = ${fmtFixed(shuffleSpread(k.n), 3)}); środkowe ${fmtPct(LEVEL)} leży od ${fmtFixed(qlo, 2)} do ${fmtFixed(qhi, 2)}. Korelacji co najmniej tak skrajnych jak nasze ${r3(k.r)} (w obie strony) było ${fmtInt(sim.extreme)}. To [[wartość p]] (p-value) z tasowań: (skrajne + 1) / (tasowania + 1) ≈ ${fmtP(sim.pValue)}.`;
    },
    why: (c) => {
      const sim = c.sim;
      const share = sim ? sim.values.reduce((a, v) => a + (Math.abs(v) >= R_HALF ? 1 : 0), 0) / sim.values.length : NaN;
      return `Tak wygląda świat bez związku przy ${pairs(nums(c).n)}: korelacja o sile co najmniej ${fmtNum(R_HALF, 1)} (w którąkolwiek stronę) wyszła w ${fmtPct(share)} tasowań. Nasza wartość leży w ogonie — rzadko, ale nie niemożliwie.`;
    },
    formulas: (c) => {
      const sim = c.sim;
      if (!sim) return [];
      const n = nums(c).n;
      return [
        formula(term('rozrzut korelacji z tasowań (wzór)', 1 / Number(Math.sqrt(n - 1).toFixed(4)), 3), ['1 /', term('pierwiastek z (liczba sesji − 1)', Math.sqrt(n - 1), 4)]),
        formula(term('wartość p z tasowań', sim.pValue, 4, 'symulacja'), [term('(skrajne tasowania + 1)', sim.extreme + 1, 0), '/', term('(wszystkie tasowania + 1)', sim.values.length + 1, 0)]),
      ];
    },
    emphasize: () => ['symulacja', 'wynik'],
    caption: 'Histogram korelacji z tasowań; pomarańczowe słupki — co najmniej tak skrajne jak wynik.',
  },
  {
    id: 'miara-t',
    stage: 'miara',
    title: 'Skrót bez tasowania: miara t',
    what: (c) => {
      const k = nums(c);
      const r2 = Number((k.r * k.r).toFixed(3));
      const q = Number((1 - r2).toFixed(3));
      return `Wzór pozwala ominąć tasowanie: t = r × pierwiastek z ((liczba sesji − 2) / (1 − r²)), gdzie r² to r do kwadratu (${r3(r2)}), więc 1 − ${r3(r2)} = ${r3(q)}. Podstawiamy: t = ${r3(k.r)} × pierwiastek z (${fmtInt(k.df)} / ${r3(q)}) = ${r3(k.r)} × ${fmtFixed(Math.sqrt(k.df / q), 3)} = ${fmtFixed(k.t, 2)}. W świecie bez związku t ma [[rozkład t]] (t distribution; lekcja 3.16) o ${fmtInt(k.n)} − 2 = ${fmtInt(k.df)} [[stopnie swobody|stopniach swobody]]: p = ${fmtP(k.p)}. Krzywa na dole to ten sam rozkład przeniesiony na skalę r — kładzie się na histogramie tasowań. Granica ${fmtPct(ALPHA)}: |r| ≥ ${r3(k.crit)}. To [[test korelacji pearsona|test korelacji Pearsona]] (Pearson correlation test).`;
    },
    why: (c) => {
      const k = nums(c);
      return `Wzór daje prawie to samo co ${fmtInt(RESAMPLES)} tasowań (${fmtP(k.p)} wobec ${c.sim ? fmtP(c.sim.pValue) : '…'}), a od razu pokazuje, od czego zależy wynik: od r i od liczby sesji.`;
    },
    formulas: tFormulas,
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'liczba-sesji',
    stage: 'swiat',
    title: 'Ta sama korelacja, inna liczba sesji',
    controls: ['n'],
    predict: spreadPredict('8.F1-p-rozrzut'),
    what: (c) => {
      const k = nums(c);
      const n = nSlider(c);
      return `Suwak „liczba sesji” zmienia liczbę sesji, a r trzymamy na ${r3(k.r)}. Przy ${sessions(n)}: t = ${fmtFixed(tOfR(k.r, n), 2)}, p = ${fmtP(pOfR(k.r, n))}, a granica ${fmtPct(ALPHA)} dla |r| to ${critText(rCrit(n))}. Rozrzut korelacji z tasowań = 1 / pierwiastek z (liczba sesji − 1) = ${fmtFixed(shuffleSpread(n), 3)}; granica to mniej więcej dwa takie rozrzuty. Dla porównania granica przy ${fmtList(ANCHOR_N.map((v) => fmtInt(v)))} sesjach: ${ANCHOR_N.map((v) => critText(rCrit(v))).join('; ')}.`;
    },
    why: () => `„Istotność” mówi o pewności, że r ≠ 0, a ta rośnie z liczbą sesji: przy ${sessions(ANCHOR_N[ANCHOR_N.length - 1])} granicę przekracza nawet r = ${fmtFixed(R_SMALL, 2)}. O sile związku mówi samo r — a ono tu stoi w miejscu.`,
    formulas: nFormulas,
    emphasize: () => ['granica', 'wynik'],
    caption: (c) => `Linijka korelacji: pas wokół zera to środkowe ${fmtPct(LEVEL)} tasowań przy ${sessions(nSlider(c))}.`,
  },
  {
    id: 'przedzial',
    stage: 'efekt',
    title: `Jak pewne jest ${fmtFixed(R_DATA, 2)}? Przedział`,
    what: (c) => {
      const k = nums(c);
      const f = fisherShown(c);
      return `Korelacja nie wyjdzie poza −1 i 1, więc jej niepewność nie jest symetryczna: od ${r3(k.r)} w górę jest mniej miejsca niż w dół. [[przekształcenie fishera|Przekształcenie Fishera]] (Fisher z-transformation) zamienia r na skalę, w której korelacja z prób rozkłada się w przybliżeniu jak dzwon o znanym rozrzucie: z = atanh(${r3(k.r)}) = ${r3(f.z)}, błąd = 1 / pierwiastek z (${fmtInt(k.n)} − 3) = 1 / ${fmtInt(f.root)} = ${r3(f.se)}. Margines: ${fmtFixed(f.zq, 2)} × ${r3(f.se)} = ${r3(f.m)}. Granice w skali z: ${r3(f.z)} − ${r3(f.m)} = ${r3(f.zLo)} i ${r3(f.z)} + ${r3(f.m)} = ${r3(f.zHi)}. Wracamy funkcją tanh: [[przedział ufności]] ${fmtPct(LEVEL)} dla korelacji to od ${fmtFixed(f.lo, 2)} do ${fmtFixed(f.hi, 2)}.`;
    },
    why: (c) => {
      const k = nums(c);
      return `Przedział mówi: związek jest raczej dodatni, ale może być prawie żaden albo bardzo silny. ${fmtInt(k.n)} sesji wystarcza na kierunek, nie na siłę.`;
    },
    formulas: fisherFormulas,
    emphasize: () => ['przedzial', 'wynik'],
    caption: 'Linijka korelacji: niebieski odcinek to przedział, pomarańczowa kreska — r z danych.',
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'Założenia (a)–(c) łamią się w telemetrii najczęściej: klatki liczone zamiast sesji, garby wzdłuż Tunelu i pojedyncze boty.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Wielkość efektu i odpowiedź',
    what: (c) => {
      const k = nums(c);
      const r2 = k.r * k.r;
      return `[[wielkość efektu|Wielkość efektu]]: r = ${fmtFixed(k.r, 2)} (przedział ${fmtFixed(k.fisher.lo, 2)} … ${fmtFixed(k.fisher.hi, 2)}). r do kwadratu = ${r3(k.r)} × ${r3(k.r)} = ${r3(r2)} — ok. ${fmtPct(r2)} rozrzutu czasu klatki „idzie w parze” z liczbą obiektów (rozwinie to lekcja 9.2). Odpowiedź: przypadek rzadko daje tak dużą korelację przy ${sessions(k.n)} (p = ${fmtP(k.p)}${c.sim ? `, tasowanie ok. ${fmtP(c.sim.pValue)}` : ''}), więc recenzent nie ma racji — zależność liniowa jest najpewniej dodatnia. Grafik też przesadza: siła jest bardzo niepewna, od prawie zera do bardzo silnej. Czy obiekty *powodują* wolniejszą klatkę, to osobne pytanie (zob. 11.1).`;
    },
    why: `Raport podaje trzy rzeczy: kierunek, pewność (p) i siłę z niepewnością (przedział). Samo „p < ${fmtNum(ALPHA)}” zgubiłoby najważniejsze: że tak mało sesji nie mówi, jak silny jest związek.`,
    formulas: (c) => {
      const k = nums(c);
      return [formula(term('r do kwadratu', k.r * k.r, 3), [term('r', k.r, 3, 'korelacja'), '×', term('r', k.r, 3, 'korelacja')], 'Część rozrzutu czasu klatki, która „idzie w parze” z liczbą obiektów — nie dowód przyczyny.')];
    },
    emphasize: () => ['przedzial', 'wynik'],
  },
];

export default buildTestCard<Data, Extra>({
  id: '8.F1',
  title: `${fmtInt(N)} sesji, korelacja ${fmtFixed(R_DATA, 2)} — związek czy przypadek?`,
  cardName: 'korelacja Pearsona',
  level: 'rdzeń',
  requires: ['1.10'],
  defaultSeed: 2,
  question: (c) => {
    const k = nums(c);
    return `Grafik Areny zebrał ${fmtInt(k.n)} sesji: średnią liczbę obiektów w kadrze (w setkach) i średni czas klatki (ms). Korelacja wyszła **${fmtFixed(k.r, 2)}**, więc grafik pisze: „więcej obiektów = wolniejsza klatka”. Recenzent odpowiada: „przy ${sessions(k.n)} korelację ${fmtFixed(k.r, 1)} da ci sam przypadek”. Kto ma rację? Czy zależność liniowa jest różna od zera — i jak bardzo jesteśmy pewni jej siły?`;
  },
  data: () => lessonData(),
  test: pearsonOf,
  card: {
    pytanie: 'związek ≠ 0?',
    dane: (c) => `${fmtInt(c.data.x.length)} sesji (x, y)`,
    miara: (c) => `r = ${fmtFixed(c.result.statistic, 2)}, t = ${fmtFixed(stepOf(c.result, 't'), 2)}`,
    swiat: { value: 'pary przypadkowe', at: 'tasowanie' },
    p: { value: (c) => `p = ${fmtP(c.result.pValue)}`, at: 'miara-t' },
    efekt: (c) => {
      const f = fisherOf(c.result.statistic, c.data.x.length);
      return `${fmtFixed(c.result.statistic, 2)} (${fmtFixed(f.lo, 2)}…${fmtFixed(f.hi, 2)})`;
    },
  },
  nullDist: rNull,
  simulation: {
    kind: 'permutation',
    name: 'tasowanie kolumny czasów klatki',
    resamples: RESAMPLES,
    draw: shuffleDraw,
    axis: 'null',
    lead: 'Tasujemy kolumnę czasów klatki i liczymy r od nowa — najpierw pojedyncze tasowania, potem całe porcje.',
  },
  assumptions: [
    { short: 'pary niezależne', text: 'pary są niezależne — jedna sesja to jeden punkt, nie klatki jednej sesji (zob. 12.1);' },
    { short: 'zależność liniowa', text: 'zależność jest **liniowa** — test pyta o prostą; zależność w kształcie U może dać r bliskie zera (pułapka 2);' },
    { short: 'bez odległych punktów', text: 'nie ma pojedynczych punktów daleko od chmury — jeden bot potrafi sam zrobić „istotność” (zadanie 3);' },
    { short: 'dzwon (tylko wzór t)', text: 'wzór t przy bardzo małej liczbie sesji zakłada wartości w przybliżeniu dzwonowe — tasowanie tego nie wymaga.' },
  ],
  steps,
  params: [{ id: 'n', label: 'liczba sesji', help: 'r trzymane na stałej wartości; zmienia się tylko liczba sesji', kind: 'slider', default: N, values: N_VALUES, format: (v) => fmtInt(v) }],
  scene: (c) => authorScene(c),
  caption: (c) => (c.reached('miara-t') ? 'Górny pas — sesje; środkowy — kolumny albo linijka korelacji; dolny — świat bez związku.' : 'Każda kulka to jedna sesja Areny; przerywane linie to średnie.'),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
