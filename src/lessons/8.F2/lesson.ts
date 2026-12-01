/**
 * LEKCJA 8.F2 „Testy korelacji Spearmana i Kendalla” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.F2.md. Ten plik: kroki karty, wiersze nakładki, predykcje w krokach; obraz — scene.ts.
 */
import { ease } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import { buildTestCard, drawPerData, formula, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { ActorSpec, Color, LiveFormula, PredictTask } from '../../engine/types';
import { percentile, sd } from '../../stats/describe';
import type { TestResult } from '../../stats/htest';
import {
  ALPHA, LEVEL, N, ODD, RESAMPLES, STREAM_S, VSYNC_MS, kendallOf, lessonData, movedData, pOfZ, pairCount, pairsOf, pearsonOf, rankDiffs, rankShuffle,
  sShuffles, sSpread, sSpreadSquared, spearmanOf, withoutOdd, MOVED_TO, type Data,
} from './model';
import { cardActors, pText, rhoNull, type CardSceneOptions } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { discordPredict, extraTasks, fixedTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

export interface Extra {
  /** Krok 5: S Kendalla z tasowań — counts[D] = ile tasowań dało D par niezgodnych. */
  s: { counts: number[]; extreme: number; total: number };
}
type C = CardCtx<Data, Extra>;

export const PREDICT_RANGE = '8.F2-p-zakres';
export const PREDICT_DISCORD = '8.F2-p-niezgodne';
export const PREDICT_WHICH = '8.F2-p-ktory';

const r3 = (v: number): string => fmtFixed(v, 3);
const ms1 = (v: number): string => `${fmtFixed(v, 1)} ms`;
/** Liczba ujemna w iloczynie w nawiasie: „(−7) × (−7)”. */
const par = (v: number): string => (v < 0 ? `(${fmtNum(v)})` : fmtNum(v));

/** Wszystkie liczby kroków z danych (stałe) — liczone raz na obiekt danych. */
function numbersOf(d: Data, spear: TestResult) {
  const n = d.x.length;
  const rd = rankDiffs(d);
  const rho = spear.statistic;
  const rho3 = Number(rho.toFixed(3));
  const rho2 = Number((rho3 * rho3).toFixed(3));
  const q = Number((1 - rho2).toFixed(3));
  const root = Number(Math.sqrt((n - 2) / q).toFixed(2));
  const pear = pearsonOf(d);
  const pear11 = pearsonOf(withoutOdd(d));
  const kend = kendallOf(d);
  const pr = pairsOf(d.x, d.y);
  const total = pairCount(n);
  const v = sSpreadSquared(n);
  const vShown = Number(v.toFixed(2));
  const spread = Number(Math.sqrt(vShown).toFixed(2));
  const z = Number((pr.S / spread).toFixed(2));
  const oddDisc = pr.pairs.filter((p) => p.sign < 0 && (p.i === ODD || p.j === ODD)).length;
  const swaps = pr.pairs.filter((p) => p.sign < 0 && p.i !== ODD && p.j !== ODD);
  const others = d.y.filter((_, i) => i !== ODD);
  const neighbors = (d.y[ODD - 1] + d.y[ODD + 1]) / 2;
  return {
    n, rd, rho, rho3, rho2, q, root, tShown: rho3 * root, p: spear.pValue, pear, pear11, kend, pr, total, v, vShown, spread, z, pz: pOfZ(z),
    oddDisc, swaps, maxOther: Math.max(...others), neighbors, nn1: n * n - 1, six: 6 * rd.sumD2, den: n * (n * n - 1),
  };
}
const MEMO = new WeakMap<Data, ReturnType<typeof numbersOf>>();
function nums(c: { data: Data; result: TestResult }): ReturnType<typeof numbersOf> {
  let k = MEMO.get(c.data);
  if (!k) {
    k = numbersOf(c.data, c.result);
    MEMO.set(c.data, k);
  }
  return k;
}

const MOVED = movedData();
const MOVED_S = spearmanOf(MOVED);
const MOVED_K = kendallOf(MOVED);
const MOVED_RD = rankDiffs(MOVED);
const MOVED_PAIRS = pairsOf(MOVED.x, MOVED.y);
const MOVED_ODD_DISC = MOVED_PAIRS.pairs.filter((p) => p.sign < 0 && (p.i === MOVED_TO || p.j === MOVED_TO)).length;
const LESSON = lessonData();
const K_LESSON = kendallOf(LESSON);
const S_LESSON = spearmanOf(LESSON);
const LESSON_ODD_DISC = pairsOf(LESSON.x, LESSON.y).pairs.filter((p) => p.sign < 0 && (p.i === ODD || p.j === ODD)).length;

// ───────────────────────────── scena autora ─────────────────────────────

const hideOdd = (c: C): boolean => c.stepId === 'dane' && c.env.params.bez5 === true;

function sceneOptions(c: C): CardSceneOptions {
  const k = nums(c);
  const hide = hideOdd(c);
  const afterK = c.reached('kendall');
  const result = afterK ? `rho ${r3(k.rho)} · tau ${r3(k.kend.statistic)}` : c.reached('tasowania') ? `rho = ${r3(k.rho)}` : '';
  const rows: Array<[string, Color]> = [
    [`Pearson ${r3(k.pear.statistic)}, p ${pText(k.pear.pValue)}`, 'neutral'],
    [`Spearman ${r3(k.rho)}, p ${pText(k.p)}`, 'blue'],
    [`Kendall ${r3(k.kend.statistic)}, p ${pText(k.kend.pValue)}`, 'blue'],
  ];
  return {
    x: c.data.x,
    y: c.data.y,
    pearsonText: hide ? `bez sesji 5: r = ${r3(k.pear11.statistic)}` : `Pearson: r = ${r3(k.pear.statistic)}, p = ${r3(k.pear.pValue)}`,
    hideOdd: hide,
    valuesOp: afterK ? 0 : 1,
    rankMove: c.reached('rangi') ? 1 : null,
    ranksOp: c.reached('rangi') ? 1 : 0,
    pairsShown: afterK ? k.total : 0,
    result,
    sHist: c.extra ? { ...c.extra.s, counts: c.extra.s.counts, spread: sSpread(k.n), observed: k.pr.S, op: c.reached('trzy-testy') ? 0 : 1 } : null,
    table: c.reached('trzy-testy') ? { rows, op: 1 } : null,
  };
}

const authorScene = (c: C): ActorSpec[] => cardActors(sceneOptions(c));

// ───────────────────────────── predykcje w krokach ─────────────────────────────

const simQuantiles = (state: unknown): [number, number] | null => {
  const sim = (state as { sim: { values: Float64Array } | null }).sim;
  if (!sim) return null;
  return [percentile(sim.values, (100 * (1 - LEVEL)) / 2), percentile(sim.values, (100 * (1 + LEVEL)) / 2)];
};
const SPREAD = 1 / Math.sqrt(N - 1);
const SPREAD2 = Number(SPREAD.toFixed(2));
const Z95 = 1.96;

const predictRange: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_RANGE,
  title: 'Co potrafi sam przypadek na rangach?',
  prompt: `Tasujemy rangi czasu klatki wiele razy i za każdym razem liczymy korelację rang na ${fmtInt(N)} sesjach. **W jakim zakresie zmieści się środkowe ${fmtPct(LEVEL)} wyników z tasowań?** Zaznacz przedział na osi od −1 do 1.`,
  input: { type: 'range', min: -1, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2) },
  hints: [
    'Rangi 1…12 to też zwykłe liczby — tasowanie robi z nimi to samo, co z wartościami w 8.F1.',
    'Rozrzut korelacji z tasowań to ok. 1 / pierwiastek z (liczba sesji − 1).',
    `1 / pierwiastek z ${fmtInt(N - 1)} = ${fmtFixed(SPREAD2, 2)}; środkowe ${fmtPct(LEVEL)} to ok. ${fmtNum(Z95)} takiego rozrzutu w każdą stronę: ${fmtNum(Z95)} × ${fmtFixed(SPREAD2, 2)} = ${fmtFixed(Z95 * SPREAD2, 2)}.`,
  ],
  explanation: 'Na rangach przypadek ma tyle samo swobody co na wartościach: przy kilkunastu sesjach korelacja rang z samych tasowań sięga daleko od zera.',
  reveal: (answer, state) => {
    const q = simQuantiles(state);
    const [qlo, qhi] = q ?? [-Z95 * SPREAD, Z95 * SPREAD];
    const [lo, hi] = Array.isArray(answer) ? [Math.min(answer[0], answer[1]), Math.max(answer[0], answer[1])] : [NaN, NaN];
    const truthText = `od ${fmtFixed(qlo, 2)} do ${fmtFixed(qhi, 2)}`;
    if (!(hi - lo > 0.4)) return { truthText, verdict: 'daleko', comment: 'Za wąsko. „Rangi to coś innego niż wartości” — ale rangi 1…12 to zwykłe liczby i przypadek tasuje je tak samo swobodnie jak wartości.' };
    const d = Math.max(Math.abs(lo - qlo), Math.abs(hi - qhi));
    if (d <= 0.1) return { truthText, verdict: 'trafione', comment: 'Tak: tyle samo co dla korelacji wartości w 8.F1, bo tasowanie nie wie, że to rangi.' };
    return { truthText, verdict: d <= 0.2 ? 'blisko' : 'daleko', comment: 'Środkowe 95% tasowań leży mniej więcej ±2 rozrzuty od zera, a rozrzut to ok. 1 / pierwiastek z (liczba sesji − 1).' };
  },
  samples: { correct: [-0.6, 0.6], wrong: [-0.2, 0.2] },
};

const predictWhich: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_WHICH,
  title: 'Który test straci więcej?',
  prompt: `Gdyby doczytywanie trafiło na sesję z ${fmtInt(MOVED.x[MOVED_TO])} graczami (${ms1(MOVED.y[MOVED_TO])} przy ${fmtInt(MOVED.x[MOVED_TO])} graczach), a sesja z ${fmtInt(MOVED.x[ODD])} graczami miała zwykłe ${ms1(MOVED.y[ODD])}, **który test straci więcej?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'spearman', text: 'Spearman' },
      { id: 'kendall', text: 'Kendall' },
      { id: 'zaden', text: 'żaden — rangi są odporne' },
    ],
  },
  hints: [
    'Gdzie w szeregu rang wyląduje sesja z doczytywaniem i jak daleko od swojego miejsca?',
    'Spearman sumuje kwadraty różnic rang, Kendall liczy zepsute pary.',
    `Różnica rang wyniesie ${fmtInt(1)} − ${fmtInt(N)} = ${fmtSigned(1 - N, 0)}, a jej kwadrat ${fmtInt((N - 1) ** 2)}; sama sesja z doczytywaniem zepsuje ${fmtInt(MOVED_ODD_DISC)} par (wcześniej ${fmtInt(LESSON_ODD_DISC)}).`,
  ],
  explanation: 'Kwadrat różnicy rang rośnie szybko z odległością w szeregu, a liczba zepsutych par — tylko liniowo. Dlatego Spearman jest wrażliwszy na jedną skrajną sesję na złym końcu.',
  reveal: (answer) => {
    const truthText = `Spearman: p z ${pText(S_LESSON.pValue)} na ${pText(MOVED_S.pValue)}; Kendall: z ${pText(K_LESSON.pValue)} na ${pText(MOVED_K.pValue)}`;
    if (answer === 'spearman') return { truthText, verdict: 'trafione', comment: `Tak: suma kwadratów różnic rang skacze do ${fmtInt(MOVED_RD.sumD2)}, rho spada do ${r3(MOVED_S.statistic)}.` };
    if (answer === 'zaden') return { truthText, verdict: 'daleko', comment: '„Odporny” znaczy „jedna wartość nie dominuje”, a nie „nic go nie rusza”: sesja na złym końcu szeregu psuje oba wyniki.' };
    return { truthText, verdict: 'daleko', comment: `Sesja z doczytywaniem psuje u Kendalla ${fmtInt(MOVED_ODD_DISC)} par z ${fmtInt(pairCount(N))} zamiast ${fmtInt(LESSON_ODD_DISC)}, a Spearmanowi dokłada kwadrat ${fmtInt((N - 1) ** 2)} do sumy kwadratów różnic rang.` };
  },
  samples: { correct: 'spearman', wrong: 'zaden' },
};

// ───────────────────────────── wzory ─────────────────────────────

function rhoFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  const out = [
    formula(term('suma kwadratów różnic rang', k.rd.sumD2, 0), k.rd.diff.flatMap((v, i) => [...(i > 0 ? ['+'] : []), term(`kwadrat różnicy rang sesji ${i + 1}`, v * v, 0)])),
    formula(term('licznik', k.six, 0), ['6 ×', term('suma kwadratów różnic rang', k.rd.sumD2, 0)]),
    formula(term('mianownik', k.den, 0), [term('liczba sesji', k.n, 0), '×', term('(liczba² − 1)', k.nn1, 0)]),
    formula(term('rho', k.rho, 3, 'wynik'), ['1 −', term('6 × suma kwadratów różnic rang', k.six, 0), '/', term('(liczba × (liczba² − 1))', k.den, 0)]),
  ];
  if (c.sim) out.push(formula(term('wartość p z tasowań', c.sim.pValue, 4, 'symulacja'), [term('(skrajne tasowania + 1)', c.sim.extreme + 1, 0), '/', term('(wszystkie tasowania + 1)', c.sim.values.length + 1, 0)]));
  return out;
}

function tFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  return [
    formula(term('rho²', k.rho2, 3), [term('rho', k.rho3, 3, 'wynik'), '×', term('rho', k.rho3, 3, 'wynik')]),
    formula(term('część rozrzutu poza prostą', k.q, 3), ['1 −', term('rho²', k.rho2, 3)]),
    formula(term('mnożnik', k.root, 2), ['pierwiastek z (', term('(liczba − 2)', k.n - 2, 0), '/', term('(1 − rho²)', k.q, 3), ')']),
    formula(term('t', k.tShown, 2, 't'), [term('rho', k.rho3, 3, 'wynik'), '×', term('mnożnik', k.root, 2)]),
    formula(term('wartość p', k.p, 4, 'p'), [term(`pole obu ogonów rozkładu t (${fmtInt(k.n - 2)} stopni swobody) za t`, k.p, 4, 'ogon')]),
  ];
}

function kendallFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  return [
    formula(term('liczba par', k.total, 0), [term('liczba sesji', k.n, 0), '×', term('(liczba sesji − 1)', k.n - 1, 0), '/ 2']),
    formula(term('S', k.pr.S, 0, 'wynik'), [term('pary zgodne', k.pr.C, 0, 'zgodne'), '−', term('pary niezgodne', k.pr.D, 0, 'niezgodne')]),
    formula(term('tau', k.pr.S / k.total, 3), [term('S', k.pr.S, 0, 'wynik'), '/', term('liczba par', k.total, 0)]),
    formula(term('rozrzut S do kwadratu', k.vShown, 2), [term('liczba', k.n, 0), '×', term('(liczba − 1)', k.n - 1, 0), '×', term('(2 × liczba + 5)', 2 * k.n + 5, 0), '/ 18']),
    formula(term('rozrzut S', k.spread, 2), ['pierwiastek z (', term('rozrzutu S do kwadratu', k.vShown, 2), ')']),
    formula(term('z', k.z, 2), [term('S', k.pr.S, 0, 'wynik'), '/', term('rozrzut S', k.spread, 2)]),
  ];
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data, Extra>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    controls: ['bez5'],
    what: (c) => {
      const k = nums(c);
      const now = hideOdd(c) ? ` Teraz, bez sesji 5: r = ${r3(k.pear11.statistic)}.` : '';
      return `Każda kulka to jedna sesja Holu. Szary odczyt to [[test korelacji pearsona|test korelacji Pearsona]] z 8.F1: r = ${r3(k.pear.statistic)}, p = ${r3(k.pear.pValue)} — „nic”. Przełącznik „bez sesji 5” usuwa jedną kulkę: wtedy r = ${r3(k.pear11.statistic)}.${now} Sesja 5 (${fmtInt(c.data.x[ODD])} graczy, ${ms1(c.data.y[ODD])}) leży wyżej niż średnia jej dwóch sąsiadek o ${fmtFixed(c.data.y[ODD], 1)} − ${fmtFixed(k.neighbors, 1)} = ${ms1(c.data.y[ODD] - k.neighbors)}.`;
    },
    why: (c) => `Jedna sesja potrafi schować silny wzrost. Potrzebujemy miary, dla której ${fmtFixed(c.data.y[ODD], 1)} ms to po prostu „największa wartość”, a nie „o ${fmtFixed(c.data.y[ODD] - nums(c).neighbors, 1)} ms za dużo”.`,
    formulas: (c) => {
      const k = nums(c);
      return [
        formula(term('średnia sąsiadek sesji 5 (ms)', k.neighbors, 1), ['(', term('sesja 4', c.data.y[ODD - 1], 1), '+', term('sesja 6', c.data.y[ODD + 1], 1), ') / 2']),
        formula(term('nadwyżka sesji 5 (ms)', c.data.y[ODD] - k.neighbors, 1, 'sesja5'), [term('sesja 5', c.data.y[ODD], 1, 'sesja5'), '−', term('średnia sąsiadek sesji 5 (ms)', k.neighbors, 1)]),
      ];
    },
    emphasize: () => ['pearson', 'sesja5'],
    caption: 'Każda kulka to jedna sesja Holu; pomarańczowa — sesja 5 z doczytywaniem tekstur.',
  },
  {
    id: 'rangi',
    stage: 'miara',
    title: 'Rangi',
    what: (c) => {
      const k = nums(c);
      return `Zamieniamy każdą wartość na jej miejsce w szeregu — [[ranga|rangę]] (rank), jak w lekcji o korelacji rang (zob. 1.11). Najkrótszy czas klatki dostaje rangę 1, najdłuższy ${fmtInt(k.n)}. Liczba graczy rośnie z sesji na sesję, więc rangi graczy to po prostu 1…${fmtInt(k.n)}. Kulki przeskakują na wykres rang po prawej. Sesja 5 dostaje rangę ${fmtInt(k.rd.ry[ODD])} — tę samą, którą dostałaby z ${ms1(k.maxOther + 0.1)}: wystarczy, że jest największa. Różnice rang (ranga graczy − ranga czasu klatki): ${k.rd.diff.map((v) => fmtNum(v)).join('; ')}.`;
    },
    why: (c) => `Rangi pamiętają tylko kolejność, więc jedna skrajna wartość waży tyle, ile jedno miejsce w szeregu. Na wykresie rang sesja 5 odstaje o ${fmtInt(Math.abs(nums(c).rd.diff[ODD]))} miejsc, a nie o kilkanaście milisekund.`,
    formulas: (c) => {
      const k = nums(c);
      return [formula(term('różnica rang sesji 5', k.rd.diff[ODD], 0, 'sesja5'), [term('ranga graczy', k.rd.rx[ODD], 0), '−', term('ranga czasu klatki', k.rd.ry[ODD], 0)])];
    },
    animate: {
      duration: 2.5,
      lead: 'Kulki przeskakują z wartości na miejsca w szeregu: ranga graczy w poziomie, ranga czasu klatki w pionie.',
      frame: (_prev, next, t) => cardActors({ ...sceneOptions(next), rankMove: ease(t), ranksOp: t }),
    },
    emphasize: () => ['rangi', 'sesja5'],
    caption: 'Po lewej wartości, po prawej rangi; przerywana przekątna — idealnie zgodne rangi.',
  },
  {
    id: 'tasowania',
    stage: 'symulacja',
    title: 'Spearman i tasowanie rang',
    predict: predictRange,
    what: (c) => {
      const k = nums(c);
      const sq = k.rd.diff.map((v) => fmtInt(v * v)).join(' + ');
      const sim = c.sim;
      const head = `[[korelacja Spearmana|Korelacja Spearmana]] (Spearman's rho) to zwykła korelacja (zob. 1.10) policzona na rangach. Bez remisów jest skrót: rho = 1 − 6 × suma kwadratów różnic rang / (liczba × (liczba² − 1)). Suma kwadratów różnic: ${sq} = ${fmtInt(k.rd.sumD2)}. Dalej ${fmtInt(k.n)} × ${fmtInt(k.n)} − 1 = ${fmtInt(k.nn1)}; 6 × ${fmtInt(k.rd.sumD2)} = ${fmtInt(k.six)}; ${fmtInt(k.n)} × ${fmtInt(k.nn1)} = ${fmtInt(k.den)}; rho = 1 − ${fmtInt(k.six)} / ${fmtInt(k.den)} = ${r3(k.rho)}.`;
      if (!sim) return head;
      const [qlo, qhi] = simQuantiles(c) ?? [0, 0];
      return `${head} Teraz świat bez związku: tasujemy rangi czasu klatki — tak jak w 8.F1 tasowaliśmy wartości — i za każdym razem liczymy rho. W ${fmtInt(sim.values.length)} tasowaniach środkowe ${fmtPct(LEVEL)} wyników leży od ${fmtFixed(qlo, 2)} do ${fmtFixed(qhi, 2)}, a ich rozrzut to ${fmtFixed(sd(sim.values, 0), 2)}. Wyników co najmniej tak skrajnych jak ${r3(k.rho)} (w obie strony) było ${fmtInt(sim.extreme)}: [[wartość p]] z tasowań = (${fmtInt(sim.extreme)} + 1) / (${fmtInt(sim.values.length)} + 1) ≈ ${fmtFixed(sim.pValue, 4)}.`;
    },
    why: 'To ta sama maszyna tasowań co w 8.F1, tylko na rangach. Zakres tasowań wychodzi taki sam jak dla korelacji wartości, bo rangi 1…12 to też zwykłe liczby, a tasowanie nie zmienia żadnej kolumny.',
    formulas: rhoFormulas,
    emphasize: () => ['wynik', 'symulacja'],
    caption: 'Na dole histogram rho z tasowań rang; kolorowe słupki — co najmniej tak skrajne jak wynik.',
  },
  {
    id: 'miara-t',
    stage: 'swiat',
    title: 'Skrót: miara t na rangach',
    what: (c) => {
      const k = nums(c);
      return `Skrót bez tasowania — ten sam wzór co w 8.F1, tylko na rangach: t = rho × pierwiastek z ((liczba − 2) / (1 − rho²)). rho² = ${r3(k.rho3)} × ${r3(k.rho3)} = ${r3(k.rho2)}, więc 1 − ${r3(k.rho2)} = ${r3(k.q)}. Podstawiamy: t = ${r3(k.rho3)} × pierwiastek z (${fmtInt(k.n - 2)} / ${r3(k.q)}) = ${r3(k.rho3)} × ${fmtFixed(k.root, 2)} = ${fmtFixed(k.tShown, 2)}. W świecie bez związku t ma [[rozkład t]] (t distribution) o ${fmtInt(k.n)} − 2 = ${fmtInt(k.n - 2)} [[stopnie swobody|stopniach swobody]] (zob. 3.16): p = ${fmtFixed(k.p, 4)}. Krzywa na dole to ten sam rozkład przeniesiony na skalę rho — kładzie się na histogramie tasowań. Cała ta procedura to [[test Spearmana]] (Spearman rank correlation test).`;
    },
    why: (c) => {
      const sim = c.sim;
      const head = `Wzór i tasowanie dają ten sam wniosek (${fmtFixed(nums(c).p, 4)} wobec ${sim ? fmtFixed(sim.pValue, 4) : '…'}, oba daleko poniżej ${fmtPct(ALPHA)}).`;
      const spread = sim ? ` Przy tak małych p tasowanie ma duży rozrzut: skrajnych było tylko ${fmtInt(sim.extreme)} na ${fmtInt(sim.values.length)}.` : '';
      return `${head}${spread} Przy małej liczbie sesji (poniżej ok. 10) pewniejsze jest tasowanie, dlatego w karcie stoją obie liczby.`;
    },
    formulas: tFormulas,
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'kendall',
    stage: 'miara',
    title: 'Kendall: pary zgodne i niezgodne',
    predict: discordPredict(PREDICT_DISCORD),
    what: (c) => {
      const k = nums(c);
      const swaps = fmtList(k.swaps.map((p) => `${fmtFixed(c.data.y[p.i], 1)} i ${ms1(c.data.y[p.j])}`), 'oraz');
      const sh = c.extra ? ` Histogram po lewej to S z ${fmtInt(c.extra.s.total)} tasowań: co najmniej tak skrajnych jak ${fmtInt(k.pr.S)} było ${fmtInt(c.extra.s.extreme)}.` : '';
      return `Druga miara „czy rośnie”: bierzemy każdą parę sesji — jest ich ${fmtInt(k.n)} × ${fmtInt(k.n - 1)} / 2 = ${fmtInt(k.total)} — i pytamy, czy sesja z większą liczbą graczy ma też dłuższy czas klatki. Tak — [[para zgodna]] (concordant pair, cienki odcinek); nie — para niezgodna (pomarańczowy odcinek). Zgodnych jest ${fmtInt(k.pr.C)}, niezgodnych ${fmtInt(k.pr.D)}: ${fmtInt(k.oddDisc)} z nich wychodzi z sesji 5, a ${fmtInt(k.swaps.length)} to drobne zamiany (${swaps}). [[S Kendalla]] (Kendall's S) = pary zgodne − pary niezgodne = ${fmtInt(k.pr.C)} − ${fmtInt(k.pr.D)} = ${fmtInt(k.pr.S)}; tau = S / liczba par = ${fmtInt(k.pr.S)} / ${fmtInt(k.total)} = ${r3(k.pr.S / k.total)} ([[korelacja Kendalla]]). Świat losowej kolejności: każda para jest „za” albo „przeciw” jak los pół na pół, ale pary dzielą sesje, więc rozrzut S to nie pierwiastek z ${fmtInt(k.total)}, tylko pierwiastek z (liczba × (liczba − 1) × (2 × liczba + 5) / 18): ${fmtInt(k.n)} × ${fmtInt(k.n - 1)} × ${fmtInt(2 * k.n + 5)} / 18 = ${fmtFixed(k.vShown, 2)}, a pierwiastek z tego to ${fmtFixed(k.spread, 2)}. z = ${fmtInt(k.pr.S)} / ${fmtFixed(k.spread, 2)} = ${fmtFixed(k.z, 2)}, więc p ≈ ${pText(k.pz)}; dokładnie, z rozkładu wszystkich ułożeń, p = ${pText(k.kend.pValue)}. Tak działa [[test Kendalla]] (Kendall tau test).${sh}`;
    },
    why: (c) => `Druga, równie prosta miara „czy rośnie”, którą da się policzyć ołówkiem. Sesja 5 psuje tylko ${fmtInt(nums(c).oddDisc)} par z ${fmtInt(nums(c).total)} — jej ${fmtFixed(c.data.y[ODD], 1)} ms liczy się tak samo, jak liczyłoby się ${ms1(nums(c).maxOther + 0.1)}.`,
    formulas: kendallFormulas,
    apply: (c) => ({ s: sShuffles(c.data, c.env.rng(STREAM_S)) }),
    animate: {
      duration: 3,
      lead: 'Rysujemy odcinki wszystkich par sesji na wykresie rang; po lewej rośnie histogram S z tasowań.',
      frame: (_prev, next, t) => {
        const o = sceneOptions(next);
        // wykres wartości gaśnie w pierwszej połowie, histogram S pojawia się w drugiej (osie w tym samym miejscu)
        return cardActors({ ...o, valuesOp: Math.max(0, 1 - 2 * t), pairsShown: Math.floor(nums(next).total * t), sHist: o.sHist ? { ...o.sHist, op: Math.max(0, 2 * t - 1) } : null });
      },
    },
    emphasize: () => ['niezgodne', 'wynik'],
    caption: 'Odcinki par na wykresie rang: cienkie — zgodne, pomarańczowe — niezgodne. Po lewej S z tasowań i dzwon.',
  },
  {
    id: 'trzy-testy',
    stage: 'efekt',
    title: 'Dlaczego trzy testy mówią co innego',
    predict: predictWhich,
    what: (c) => {
      const k = nums(c);
      const d5 = k.rd.diff[ODD];
      const md = MOVED_RD.diff[MOVED_TO];
      return `Zestawienie po lewej: Pearson r = ${r3(k.pear.statistic)} (p = ${pText(k.pear.pValue)}), Spearman rho = ${r3(k.rho)} (p = ${pText(k.p)}), Kendall tau = ${r3(k.kend.statistic)} (p = ${pText(k.kend.pValue)}). Spearman karze sesję 5 kwadratem przesunięcia: ${par(d5)} × ${par(d5)} = ${fmtInt(d5 * d5)} z ${fmtInt(k.rd.sumD2)} w sumie kwadratów różnic rang. Kendall — tylko ${fmtInt(k.oddDisc)} parami z ${fmtInt(k.total)}. Gdyby doczytywanie trafiło na sesję z ${fmtInt(MOVED.x[MOVED_TO])} graczami, jej różnica rang wyniosłaby ${fmtNum(md)}, a kwadrat ${par(md)} × ${par(md)} = ${fmtInt(md * md)}: rho spada do ${r3(MOVED_S.statistic)} (p = ${pText(MOVED_S.pValue)}). Kendall: sesja z doczytywaniem psuje teraz ${fmtInt(MOVED_ODD_DISC)} par z ${fmtInt(k.total)} (wcześniej ${fmtInt(k.oddDisc)}), więc niezgodnych jest razem ${fmtInt(MOVED_PAIRS.D)} i tau = (${fmtInt(MOVED_PAIRS.C)} − ${fmtInt(MOVED_PAIRS.D)}) / ${fmtInt(k.total)} = ${r3(MOVED_K.statistic)} (p = ${pText(MOVED_K.pValue)}).`;
    },
    why: '„Odporny” znaczy „jedna wartość nie dominuje”, a nie „nic go nie rusza”. Spearman liczy kwadraty odległości w rangach, więc skrajna sesja na złym końcu szeregu boli go bardziej niż Kendalla, który tylko liczy zepsute pary.',
    formulas: (c) => {
      const k = nums(c);
      return [
        formula(term('rho po przeniesieniu doczytywania', MOVED_S.statistic, 3), ['1 −', term('6 × suma kwadratów różnic rang', 6 * MOVED_RD.sumD2, 0), '/', term('(liczba × (liczba² − 1))', k.den, 0)]),
        formula(term('tau po przeniesieniu doczytywania', MOVED_K.statistic, 3), ['(', term('pary zgodne', MOVED_PAIRS.C, 0), '−', term('pary niezgodne', MOVED_PAIRS.D, 0), ') /', term('liczba par', k.total, 0)]),
      ];
    },
    emphasize: () => ['zestawienie', 'wynik'],
    caption: 'Po lewej trzy testy na tych samych danych; szary — test, który tu nie pasuje.',
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'Założenie (b) łamie się w telemetrii częściej niż w podręczniku: garby wzdłuż Tunelu (pułapka 2) i spadki czasu klatki po włączeniu trybu uproszczonego (zadanie 3).',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Wielkość efektu i odpowiedź',
    what: (c) => {
      const k = nums(c);
      const last = c.data.x.length - 1;
      return `[[wielkość efektu|Wielkość efektu]]: rho = ${fmtFixed(k.rho, 2)}, tau = ${fmtFixed(k.kend.statistic, 2)} — ${fmtInt(k.pr.C)} / ${fmtInt(k.total)} = ${fmtPct(k.pr.C / k.total)} par idzie w tę samą stronę. W milisekundach: bez sesji 5 czas klatki rośnie od ${ms1(c.data.y[0])} przy ${fmtInt(c.data.x[0])} graczach do ${ms1(c.data.y[last])} przy ${fmtInt(c.data.x[last])}. Odpowiedź: zależność rosnąca jest różna od zera (p = ${pText(k.p)} i ${pText(k.kend.pValue)}). Raport „brak związku” był błędem odczytu: Pearson pytał o prostą i dał się zdominować jednej sesji, a brak dowodu to nie dowód braku (zob. 7.12). Obok trzeba napisać, że sesja 5 to osobna historia — doczytywanie tekstur. Testy rangowe jej nie wyjaśniają, tylko przestają się nią sugerować.`;
    },
    why: 'Raport podaje kierunek, pewność (p) i siłę w skali, którą da się porównać, oraz to, czego test nie mówi: skąd wzięła się sesja 5.',
    formulas: (c) => {
      const k = nums(c);
      return [formula(term('udział par zgodnych', k.pr.C / k.total, 3), [term('pary zgodne', k.pr.C, 0, 'zgodne'), '/', term('liczba par', k.total, 0)])];
    },
    emphasize: () => ['zestawienie', 'wynik'],
  },
];

export default buildTestCard<Data, Extra>({
  id: '8.F2',
  title: 'Pearson mówi „nic”, wykres mówi „rośnie” — kto ma rację?',
  cardName: 'Spearman i Kendall',
  level: 'rdzeń',
  requires: ['8.F1'],
  defaultSeed: 1,
  question: (c) => {
    const k = nums(c);
    return `W Holu zebrano ${fmtInt(k.n)} sesji: liczbę graczy w strefie (od ${fmtInt(c.data.x[0])} do ${fmtInt(c.data.x[k.n - 1])}) i średni czas klatki (ms). Test Pearsona daje r = **${fmtFixed(k.pear.statistic, 2)}**, p = **${fmtFixed(k.pear.pValue, 2)}**, i ktoś pisze w raporcie: „liczba graczy nie ma związku z czasem klatki”. Na wykresie ${fmtInt(k.n - 1)} z ${fmtInt(k.n)} sesji rośnie równiutko, a jedna — sesja 5 (${fmtInt(c.data.x[ODD])} graczy) — miała doczytywanie tekstur i średnio ${ms1(c.data.y[ODD])}. Czy zależność rosnąca (niekoniecznie liniowa) jest różna od zera?`;
  },
  data: () => lessonData(),
  test: spearmanOf,
  card: {
    pytanie: 'wzrost ≠ 0?',
    dane: (c) => `${fmtInt(c.data.x.length)} sesji (x, y)`,
    miara: { value: (c) => (c.reached('kendall') ? `rho ${r3(c.result.statistic)}, S = ${fmtInt(nums(c).pr.S)}` : `rho = ${r3(c.result.statistic)}`), at: 'tasowania' },
    efekt: (c) => `rho ${fmtFixed(c.result.statistic, 2)}, tau ${fmtFixed(nums(c).kend.statistic, 2)}`,
  },
  nullDist: rhoNull,
  simulation: {
    kind: 'permutation',
    name: 'tasowanie rang czasu klatki',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => rankShuffle(d)),
    axis: 'null',
    lead: 'Tasujemy rangi czasu klatki i liczymy rho od nowa — najpierw pojedyncze tasowania, potem całe porcje.',
  },
  assumptions: [
    { short: 'pary niezależne', text: 'pary są niezależne — jedna sesja to jeden punkt (zob. 12.1);' },
    { short: 'zależność monotoniczna', text: 'zależność jest [[zależność monotoniczna|monotoniczna]] (zob. 1.11) — gdy czas klatki rośnie, a potem spada, testy rangowe mogą nic nie widzieć (pułapka 2, zadanie 3);' },
    { short: 'remisy z poprawką', text: `remisy (np. czasy klatki zaokrąglone do odświeżania ${fmtFixed(VSYNC_MS, 1)} / ${fmtFixed(2 * VSYNC_MS, 1)} ms) wymagają poprawki — funkcje biorą średnie rangi i tau-b;` },
    { short: 'dowolny kształt rozkładu', text: 'nic o kształcie rozkładu wartości — liczą się tylko miejsca w szeregu.' },
  ],
  steps,
  params: [{ id: 'bez5', label: 'bez sesji 5', help: 'usuwa sesję z doczytywaniem tekstur (tylko w kroku 1)', kind: 'toggle', default: false }],
  scene: authorScene,
  caption: 'Lewa kolumna — sesje i ich rangi; dolny pas — świat bez związku.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
