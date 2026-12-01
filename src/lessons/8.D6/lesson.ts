/**
 * LEKCJA 8.D6 „Powtarzane pomiary i test Friedmana” — karta testu na wspólnym szablonie (src/engine/testCard).
 * Specyfikacja: docs/specs/8.D6.md. Ten plik: dane, test, kroki karty i wiersze nakładki; obraz — scene.ts.
 * Test karty: analiza wariancji z powtarzanymi pomiarami; Friedman i analiza wariancji „dla grup” (8.D1) to jej towarzysze.
 */
import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import { buildTestCard, drawPerData, fNull, formula, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import { fSf } from '../../stats/dist';
import {
  ALPHA, BUILDS, K, N, RESAMPLES, TIMES, critF, flat, friedman, friedmanQFromSums, groupsF, lessonData, pairVariances, partsOfRows, rankMatrix, rankSums, rmTest, rowShuffleF,
  type Data,
} from './model';
import { HIDDEN, buildLabel, fmtPx, stepActors, type Look } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const WORD_N = ['', 'Jeden', 'Dwóch', 'Trzech', 'Czterech', 'Pięciu', 'Sześciu', 'Siedmiu', 'Ośmiu', 'Dziewięciu', 'Dziesięciu'];
const WORD_K = ['', 'jeden', 'dwa', 'trzy', 'cztery', 'pięć'];
const WORD_K_LOC = ['', 'jednym', 'dwóch', 'trzech', 'czterech', 'pięciu'];
const BUILD_LABELS = BUILDS.map((_, j) => buildLabel(j));
const testers = (n: number): string => fmtCount(n, 'tester', 'testerzy', 'testerów');
const list = (xs: readonly (string | number)[], sep = ' / '): string => xs.join(sep);
const parts = (c: C) => partsOfRows(c.data.rows);
const T = (i: number): string => `T${i + 1}`;
const ms2 = (v: number): string => fmtFixed(v, 2);

/** Ile testerów ma każdy kolejny build szybszy od poprzedniego. */
const strictlyFaster = (rows: number[][]): number => rows.filter((r) => r.every((v, j) => j === 0 || v < r[j - 1])).length;
/** Ilu testerów ma krótszy czas na ostatnim buildzie niż na pierwszym. */
const allDown = (rows: number[][]): number => rows.filter((r) => r[r.length - 1] < r[0]).length;

function rankPatterns(rows: number[][]): { major: [string, number[]]; others: Array<[string, number[]]> } {
  const by = new Map<string, number[]>();
  rankMatrix(rows).forEach((r, i) => {
    const key = list(r.map((v) => fmtNum(v, 1)));
    by.set(key, [...(by.get(key) ?? []), i]);
  });
  const sorted = [...by].sort((a, b) => b[1].length - a[1].length);
  return { major: sorted[0], others: sorted.slice(1) };
}

// ───────────────────────────── wzory ─────────────────────────────

function partsFormulas(c: C): LiveFormula[] {
  const p = parts(c);
  return [
    formula(term('całkowita suma kwadratów', p.ssTotal, 2), [term('suma po wszystkich pomiarach (czas − średnia ogólna)²', p.ssTotal, 2)]),
    formula(term('suma kwadratów testerów', p.ssSubj, 2, 'testerzy'), [term('liczba buildów', K, 0), '×', term('suma po testerach (średnia testera − średnia ogólna)²', p.ssSubj / K, 2)]),
    formula(term('suma kwadratów buildów', p.ssCond, 2, 'buildy'), [term('liczba testerów', N, 0), '×', term('suma po buildach (średnia buildu − średnia ogólna)²', p.ssCond / N, 2)]),
    formula(term('reszta', p.ssErr, 2, 'reszta'), [term('całkowita suma kwadratów', p.ssTotal, 2), '−', term('suma kwadratów testerów', p.ssSubj, 2, 'testerzy'), '−', term('suma kwadratów buildów', p.ssCond, 2, 'buildy')], 'Reszta to to, czego nie tłumaczy ani tester, ani build.'),
  ];
}

const fFormulas = (c: C): LiveFormula[] => {
  const p = parts(c);
  const msC = p.ssCond / p.dfCond;
  const msE = p.ssErr / p.dfErr;
  return [
    formula(term('średni kwadrat buildów', msC, 2, 'buildy'), [term('suma kwadratów buildów', p.ssCond, 2), '/', term('stopnie swobody buildów', p.dfCond, 0)]),
    formula(term('średni kwadrat reszty', msE, 4, 'reszta'), [term('reszta', p.ssErr, 2), '/', term('stopnie swobody reszty', p.dfErr, 0)]),
    formula(term('F', p.F, 1, 'F'), [term('średni kwadrat buildów', msC, 2, 'buildy'), '/', term('średni kwadrat reszty', msE, 4, 'reszta')]),
    formula(term('cząstkowe eta kwadrat', p.ssCond / (p.ssCond + p.ssErr), 2), [term('suma kwadratów buildów', p.ssCond, 2, 'buildy'), '/', '(', term('suma kwadratów buildów', p.ssCond, 2, 'buildy'), '+', term('reszta', p.ssErr, 2, 'reszta'), ')']),
  ];
};

function rankFormulas(c: C): LiveFormula[] {
  const sums = rankSums(c.data.rows);
  const sq = sums.reduce((a, s) => a + s * s, 0);
  const q = friedmanQFromSums(sums, N);
  return [
    formula(term('suma kwadratów sum rang', sq, 0), sums.flatMap((s, j) => [...(j > 0 ? ['+'] : []), term(`suma rang buildu ${BUILDS[j]} do kwadratu`, s * s, 0, 'rangi')])),
    formula(term('współczynnik', 12 / (N * K * (K + 1)), 3), ['12', '/', '(', term('liczba testerów', N, 0), '×', term('liczba buildów', K, 0), '×', '(', term('liczba buildów', K, 0), '+', '1', ')', ')']),
    formula(term('wyraz wyrównujący', 3 * N * (K + 1), 0), ['3', '×', term('liczba testerów', N, 0), '×', '(', term('liczba buildów', K, 0), '+', '1', ')']),
    formula(term('Q', q, 2, 'Q'), [term('współczynnik', 12 / (N * K * (K + 1)), 3), '×', term('suma kwadratów sum rang', sq, 0), '−', term('wyraz wyrównujący', 3 * N * (K + 1), 0)]),
    formula(term('wartość p Friedmana', friedman(c.data).pValue, 4, 'p'), [term('pole rozkładu chi-kwadrat (2 stopnie) za Q', friedman(c.data).pValue, 4)]),
  ];
}

// ───────────────────────────── predykcja przed krokiem 2 ─────────────────────────────

const D0 = partsOfRows(TIMES);
const predictNoise: PredictTask = {
  kind: 'predykcja',
  id: '8.D6-p-szum',
  title: 'Która część rozrzutu zostanie szumem',
  prompt: 'Rozrzut wszystkich pomiarów da się rozciąć na trzy części: różnice między testerami (każdy ma inny sprzęt), różnice między buildami i resztę, czyli to, o ile nitki nie są równoległe. **Z którą częścią porównamy różnice między buildami, żeby ocenić, czy są prawdziwe?**',
  input: {
    type: 'choice',
    options: [
      { id: 'A', text: 'z testerami i resztą razem' },
      { id: 'B', text: 'tylko z resztą' },
      { id: 'C', text: 'tylko z testerami' },
    ],
  },
  hints: ['Zastanów się, co w tych danych jest za każdym razem takie samo u tego samego testera.', 'Tester porównywany z samym sobą nie zmienia sprzętu. Czy jego sprzęt nadal tworzy szum?', `Różnice sprzętu między testerami są stałe w każdym buildzie, więc nie mówią nic o buildach. Zostaje to, o ile nitki nie są równoległe.`],
  explanation: 'Gdy wiemy, który pomiar należy do którego testera, jego stały poziom można wyciąć. Szumem zostaje niezgodność: o ile różnie testerzy reagują na te same buildy.',
  reveal: (answer) => {
    const a = String(answer);
    const truthText = `tylko reszta (${ms2(D0.ssErr)} z ${ms2(D0.ssTotal)})`;
    if (a === 'B') return { truthText, verdict: 'trafione', comment: `Dobrze: test porównuje różnice buildów (${ms2(D0.ssCond)}) z samą resztą (${ms2(D0.ssErr)}); różnice między testerami (${ms2(D0.ssSubj)}) znikają z szumu.` };
    if (a === 'A') return { truthText, verdict: 'daleko', comment: `Tak liczy analiza wariancji z 8.D1: nie zna testerów, więc ich różnice (${ms2(D0.ssSubj)}) wpadają do szumu (${ms2(D0.ssSubj + D0.ssErr)} razem) i przykrywają buildy.` };
    return { truthText, verdict: 'daleko', comment: `Różnice między testerami są największą częścią rozrzutu (${ms2(D0.ssSubj)}), ale nie mówią nic o buildach. Gdy się je wytnie, zostaje reszta (${ms2(D0.ssErr)}); to ona jest szumem.` };
  },
  samples: { correct: 'B', wrong: 'A' },
};

// ───────────────────────────── obraz kroków ─────────────────────────────

const lookOf = (c: C): Look => {
  const center = c.reached('odjecie') && !c.reached('friedman') ? 1 : 0;
  const ranked = c.reached('friedman') ? 1 : 0;
  return {
    gray: c.reached('dane') && !c.reached('odjecie') ? 1 : 0,
    ss: c.reached('czesci') && !c.reached('swiat') ? 1 : 0,
    center: { move: 1, opacity: center, avg: center },
    rank: { perTester: c.data.rows.map(() => ranked), sums: ranked },
  };
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const p = parts(c);
      const g = groupsF(p);
      return `Nitki: każdy z ${testers(N)} zagrał w Arenie na buildach: ${fmtList(BUILD_LABELS)}. Jego trzy czasy klatki są połączone linią. Pomarańczowa łamana łączy średnie buildów: ${list(p.condMeans.map(ms2), ' → ')} ms. Analiza wariancji z 8.D1 traktuje buildy jak osobne grupy i daje F = ${fmtFixed(g.F, 2)}, p = ${fmtPx(fSf(g.F, p.dfCond, g.df2))}. Jej szum wewnątrz grup (${ms2(g.within)}) składa się prawie w całości z różnic między testerami: nitki leżą jedna nad drugą, każdy tester ma własny sprzęt, ale ${allDown(c.data.rows) === N ? 'wszystkie nitki opadają' : `${fmtInt(allDown(c.data.rows))} z ${fmtInt(N)} nitek opada`} od buildu ${BUILDS[0]} do buildu ${BUILDS[K - 1]}, a u ${fmtInt(strictlyFaster(c.data.rows))} z ${fmtInt(N)} testerów każdy kolejny build jest szybszy. Nazwa: [[powtarzane pomiary]] (repeated measures) — te same jednostki zmierzone w więcej niż dwóch warunkach, czyli [[dane sparowane]] z 8.C0 dla wielu warunków.`;
    },
    why: () => `Tak jak w 8.C0 test grup topi zmianę w różnicach sprzętu: liczy ${fmtCount(N * K, 'czas', 'czasy', 'czasów')} tak, jakby każdy pochodził od innej osoby, choć to wciąż ci sami testerzy.`,
    formulas: (c) => {
      const p = parts(c);
      const g = groupsF(p);
      const msC = p.ssCond / p.dfCond;
      const msW = g.within / g.df2;
      return [formula(term('F z 8.D1', g.F, 2), [term('średni kwadrat między buildami', msC, 2, 'buildy'), '/', term('średni kwadrat wewnątrz grup', msW, 2)], 'Grupy bez wiedzy o testerach: w mianowniku siedzą także ich różnice.')];
    },
  },
  {
    id: 'czesci',
    stage: 'miara',
    title: 'Trzy części rozrzutu',
    predict: predictNoise,
    what: (c) => {
      const p = parts(c);
      return `Rozrzut wszystkich czasów wokół średniej ogólnej (${ms2(p.grand)} ms) to [[suma kwadratów]] całkowita ${ms2(p.ssTotal)}. Dzielimy ją na trzy części: ${ms2(p.ssSubj)} + ${ms2(p.ssCond)} + ${ms2(p.ssErr)} = ${ms2(p.ssTotal)}. Testerzy to to, jak bardzo różnią się ich średnie ([[zmienność między jednostkami]] z 8.C0). Buildy to różnice średnich buildów, jak w 8.D1. Reszta to to, o ile nitki nie są równoległe.`;
    },
    why: (c) => `Tester porównywany sam ze sobą odpada z szumu: ${fmtPct(parts(c).ssSubj / parts(c).ssTotal, 1)} całego rozrzutu to różnice między ludźmi, na które build nie ma żadnego wpływu. Do szumu zostaje reszta; w następnych krokach porównamy z nią buildy.`,
    formulas: partsFormulas,
    emphasize: () => ['testerzy', 'buildy', 'reszta'],
  },
  {
    id: 'odjecie',
    stage: 'miara',
    title: 'Odjęcie średniej testera',
    what: (c) => {
      const p = parts(c);
      const row = c.data.rows[0];
      const drop = p.condMeans[K - 1] - p.condMeans[0];
      return `Każdemu testerowi odejmujemy jego własną średnią (${T(0)}: ${fmtFixed(p.subjMeans[0], 1)} ms, ${T(N - 1)}: ${fmtFixed(p.subjMeans[N - 1], 1)} ms). Na przykład ${T(0)} w buildzie ${BUILDS[0]}: ${fmtFixed(row[0], 1)} − ${fmtFixed(p.subjMeans[0], 1)} = ${fmtFixed(row[0] - p.subjMeans[0], 1)} ms. Nitki zjeżdżają do wspólnej osi. Zostaje wspólny spadek (pomarańczowy): od ${ms2(p.condMeans[0] - p.grand)} przez ${ms2(p.condMeans[1] - p.grand)} do ${ms2(p.condMeans[K - 1] - p.grand)} ms względem średniej ogólnej, czyli ${ms2(drop)} ms między skrajnymi buildami. I zostaje rozejście nitek wokół niego (niebieskie).`;
    },
    why: 'Po odjęciu zmienność między testerami znika z obrazu, bo wszyscy zaczynają od zera. To, co zostaje, to dokładnie dwie ostatnie części rozrzutu: wspólny spadek (buildy) i rozejście wokół niego (reszta). W następnym kroku porównamy spadek z rozejściem.',
    formulas: (c) => {
      const p = parts(c);
      const row = c.data.rows[0];
      return [
        formula(term(`odchylenie ${T(0)} w buildzie ${BUILDS[0]}`, row[0] - p.subjMeans[0], 1, 'reszta'), [term(`czas ${T(0)} w buildzie ${BUILDS[0]}`, row[0], 1), '−', term(`średnia ${T(0)}`, p.subjMeans[0], 1)]),
        formula(term(`spadek od build ${BUILDS[0]} do build ${BUILDS[K - 1]}`, p.condMeans[K - 1] - p.condMeans[0], 2, 'buildy'), [term(`średnia buildu ${BUILDS[K - 1]}`, p.condMeans[K - 1], 2), '−', term(`średnia buildu ${BUILDS[0]}`, p.condMeans[0], 2)]),
      ];
    },
    animate: {
      duration: 4,
      lead: 'Od każdej nitki odejmujemy jej średnią, więc nitki zjeżdżają na wspólną oś.',
      frame: (_prev, next, t) => {
        const look: Look = { gray: 1 - phase(t, 0, 0.15), ss: 1, center: { move: ease(phase(t, 0.15, 0.8)), opacity: phase(t, 0.05, 0.2), avg: phase(t, 0.8, 1) }, rank: HIDDEN.rank };
        return stepActors(next.data.rows, look);
      },
    },
    emphasize: () => ['buildy', 'reszta'],
  },
  {
    id: 'miara-f',
    stage: 'miara',
    title: 'Miara testowa F',
    what: (c) => {
      const p = parts(c);
      const msC = p.ssCond / p.dfCond;
      const msE = p.ssErr / p.dfErr;
      return `Porównujemy przeciętny rozrzut buildów z przeciętnym rozrzutem reszty. Przeciętny rozrzut to suma kwadratów podzielona przez [[stopnie swobody]]: buildy ${ms2(p.ssCond)} / ${fmtInt(p.dfCond)} = ${ms2(msC)}, reszta ${ms2(p.ssErr)} / ${fmtInt(p.dfErr)} = ${fmtFixed(msE, 4)} (stopnie reszty to (liczba buildów − 1) × (liczba testerów − 1) = (${fmtInt(K)} − 1) × (${fmtInt(N)} − 1) = ${fmtInt(p.dfErr)}). [[Statystyka F]] = ${ms2(msC)} / ${fmtFixed(msE, 4)} = ${fmtFixed(p.F, 1)}, p = ${fmtPx(c.result.pValue)}. To [[analiza wariancji z powtarzanymi pomiarami]] (repeated-measures ANOVA): analiza wariancji, w której rozrzut między jednostkami jest wycięty, a szumem jest niezgodność reakcji jednostek na warunki. Cząstkowe eta kwadrat (partial eta squared) = ${ms2(p.ssCond)} / (${ms2(p.ssCond)} + ${ms2(p.ssErr)}) = ${fmtFixed(p.ssCond / (p.ssCond + p.ssErr), 2)}.`;
    },
    why: (c) => {
      const p = parts(c);
      return `Dla dwóch buildów to dokładnie test t dla par z 8.C1 (F = t²). Cząstkowe eta kwadrat liczy udział buildów w tym, co zostaje po wycięciu testerów; w [[eta kwadrat]] z 8.D1 mianownikiem jest cały rozrzut i wyszłoby tylko ${ms2(p.ssCond)} / ${ms2(p.ssTotal)} = ${ms2(p.ssCond / p.ssTotal)}.`;
    },
    formulas: fFormulas,
    emphasize: () => ['buildy', 'reszta', 'F'],
  },
  {
    id: 'friedman',
    stage: 'miara',
    title: 'Wersja na rangach: Friedman',
    what: (c) => {
      const sums = rankSums(c.data.rows);
      const sq = sums.reduce((a, s) => a + s * s, 0);
      const q = friedmanQFromSums(sums, N);
      const { major, others } = rankPatterns(c.data.rows);
      const exceptions = others.map(([pat, ids]) => `${ids.map(T).join(', ')} ma ${pat}`).join('; ');
      const k2 = (K + 1) / 2;
      const factor = 12 / (N * K * (K + 1));
      return `W każdym wierszu osobno nadajemy buildom [[ranga|rangi]]: 1 = najkrótszy czas, ${fmtInt(K)} = najdłuższy. Rangi ${major[0]} ma ${testers(major[1].length)}${exceptions ? `, ${exceptions}` : ''}. Sumy rang w kolumnach (${list(BUILD_LABELS)}): ${list(sums)}. Bez efektu każda suma byłaby bliska ${fmtInt(N)} × ${fmtNum(k2, 1)} = ${fmtNum(N * k2, 1)}. Q = współczynnik × suma kwadratów sum rang − wyraz wyrównujący, gdzie współczynnik = 12 / (liczba testerów × liczba buildów × (liczba buildów + 1)) = 12 / (${fmtInt(N)} × ${fmtInt(K)} × (${fmtInt(K)} + 1)) = ${fmtNum(factor, 3)}, a wyraz wyrównujący = 3 × liczba testerów × (liczba buildów + 1) = 3 × ${fmtInt(N)} × (${fmtInt(K)} + 1) = ${fmtInt(3 * N * (K + 1))}. Stąd Q = ${fmtNum(factor, 3)} × ${fmtInt(sq)} − ${fmtInt(3 * N * (K + 1))} = ${fmtFixed(q, 2)}. Przy ${fmtCount(K - 1, 'stopniu', 'stopniach', 'stopniach')} swobody ([[rozkład chi-kwadrat]]) p = ${fmtPx(friedman(c.data).pValue)}. To [[test Friedmana]] (Friedman test): test dla powtarzanych pomiarów na rangach liczonych osobno w każdej jednostce.`;
    },
    why: 'Rangi liczone w obrębie jednego testera znowu zostawiają różnice sprzętu poza rachunkiem. Liczą się tylko miejsca, więc jeden skrajny pomiar nie ma większej wagi niż inne, a nierówne rozrzuty różnic między buildami szkodzą mu dużo mniej niż F.',
    formulas: rankFormulas,
    animate: {
      duration: 4.5,
      lead: 'W każdym wierszu nadajemy buildom miejsca od najszybszego.',
      frame: (_prev, next, t) => {
        const fade = 1 - phase(t, 0, 0.2);
        const look: Look = {
          gray: 0,
          ss: 1,
          center: { move: 1, opacity: fade, avg: fade },
          rank: { perTester: next.data.rows.map((_, i) => phase(t, 0.15 + i * 0.07, 0.27 + i * 0.07)), sums: phase(t, 0.85, 1) },
        };
        return stepActors(next.data.rows, look);
      },
    },
    emphasize: () => ['rangi', 'Q'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu',
    what: (c) => {
      const p = parts(c);
      return `Gdyby buildy nie miały efektu, F skakałby według rozkładu F o ${fmtInt(p.dfCond)} i ${fmtInt(p.dfErr)} stopniach swobody ([[rozkład F]]): zwykle blisko jedności, rzadko powyżej ${fmtFixed(critF(p.dfCond, p.dfErr), 2)} (to granica ${fmtPct(ALPHA)}). Nasz wynik ${fmtFixed(p.F, 1)} leży na samym końcu osi, daleko od miejsca, w którym F zwykle ląduje, więc pole ogona, czyli [[wartość p]], to ${fmtPx(c.result.pValue)}.`;
    },
    formulas: (c) => [
      formula({ label: 'wartość p', value: c.result.pValue, text: fmtPx(c.result.pValue), tag: 'p' }, [{ label: 'pole rozkładu F za wynikiem (ogon)', value: c.result.pValue, text: fmtPx(c.result.pValue), tag: 'ogon' }]),
    ],
    why: (c) => `Wartość p mówi, jak często świat bez efektu dawałby F tak duże jak nasze. Friedman na rozkładzie chi-kwadrat daje p = ${fmtPx(friedman(c.data).pValue)}; oba testy zgodnie odrzucają „buildy są takie same”.`,
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    formulas: (c) =>
      pairVariances(flat(c.data.rows), N, K).map((q) =>
        formula(term(`wariancja różnic ${BUILD_LABELS[q.a]} − ${BUILD_LABELS[q.b]}`, q.variance, 3), [term('suma kwadratów odchyleń różnic od ich średniej', q.variance * (N - 1), 3), '/', term('(liczba testerów − 1)', N - 1, 0)]),
      ),
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const p = parts(c);
      const eta = p.ssCond / (p.ssCond + p.ssErr);
      const drop = (p.condMeans[0] - p.condMeans[K - 1]) / (K - 1);
      const w = friedman(c.data).effects[0].value;
      return `Cząstkowe eta kwadrat = ${ms2(p.ssCond)} / (${ms2(p.ssCond)} + ${ms2(p.ssErr)}) = ${fmtFixed(eta, 2)}: buildy tłumaczą ${fmtPct(eta)} rozrzutu, który zostaje po wycięciu testerów. W jednostkach danych średnia spada ${list(p.condMeans.map(ms2), ' → ')} ms, czyli o ${ms2(drop)} ms na każdy kolejny build. Friedman ma własną miarę, W Kendalla (zgodność testerów co do kolejności buildów): ${fmtFixed(friedman(c.data).statistic, 2)} / (${fmtInt(N)} × (${fmtInt(K)} − 1)) = ${fmtFixed(w, 2)}.`;
    },
    why: (c) => `Wartość p odpowiada na pytanie, czy buildy się różnią, nie na pytanie, o ile. Spadek o ${ms2((parts(c).condMeans[0] - parts(c).condMeans[K - 1]) / (K - 1))} ms na build przy czasie klatki około ${fmtInt(parts(c).grand)} ms to ${fmtPct((parts(c).condMeans[0] - parts(c).condMeans[K - 1]) / (K - 1) / parts(c).grand)}; czy to dużo, rozstrzyga ocena produktu, nie test.`,
    formulas: (c) => {
      const p = parts(c);
      return [
        formula(term('cząstkowe eta kwadrat', p.ssCond / (p.ssCond + p.ssErr), 2), [term('suma kwadratów buildów', p.ssCond, 2, 'buildy'), '/', '(', term('suma kwadratów buildów', p.ssCond, 2, 'buildy'), '+', term('reszta', p.ssErr, 2, 'reszta'), ')']),
        formula(term('średni spadek na build', (p.condMeans[0] - p.condMeans[K - 1]) / (K - 1), 2, 'buildy'), [term(`różnica średnich ${BUILD_LABELS[0]} i ${BUILD_LABELS[K - 1]}`, p.condMeans[0] - p.condMeans[K - 1], 2), '/', term('liczba kroków między buildami', K - 1, 0)]),
      ];
    },
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      return `W każdym wierszu tasujemy czasy między buildami, jakby build nie miał znaczenia, i liczymy F od nowa, czyli robimy [[test permutacyjny]] (zob. 7.1). Powtarzamy to ${fmtInt(sim.values.length)} razy. Wyników co najmniej tak dużych jak ${fmtFixed(sim.observed, 1)} było ${fmtInt(sim.extreme)}, więc p z symulacji to ok. ${fmtPx(sim.pValue)} (wzór: ${fmtPx(c.result.pValue)}).`;
    },
    why: () => `Symulacja nie potrzebuje wzoru na rozkład F i daje ten sam wniosek. Przy ${fmtInt(RESAMPLES)} tasowań nie zejdzie poniżej p = (0 + 1) / (${fmtInt(RESAMPLES)} + 1), czyli ${fmtPx(1 / (RESAMPLES + 1))}; mniejsze p, jak tu, pokazuje tylko wzór.`,
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const p = parts(c);
      const drop = (p.condMeans[0] - p.condMeans[K - 1]) / (K - 1);
      return `Buildy się różnią: F = ${fmtFixed(p.F, 1)}, p = ${fmtPx(c.result.pValue)} (powtarzane pomiary), p = ${fmtPx(friedman(c.data).pValue)} (Friedman). Każdy kolejny build skraca czas klatki średnio o ${ms2(drop)} ms. Które pary się różnią, pokazują porównania po fakcie dla par (8.D4, wersja z testem t dla par i poprawką Holma).`;
    },
    why: (c) => `Test z 8.D1 dał p = ${fmtPx(fSf(groupsF(parts(c)).F, parts(c).dfCond, groupsF(parts(c)).df2))} i przeoczyłby efekt, bo mierzył go na tle różnic między testerami. Zasada jest ta sama co w 8.C0: porównuj każdego z samym sobą. Dwie rzeczy mogą ją jeszcze zepsuć: kolejność buildów (pułapka 1) i brakujące pomiary (pułapka 2).`,
    formulas: (c) => [formula(term('F', parts(c).F, 1, 'F'), [term('średni kwadrat buildów', parts(c).ssCond / parts(c).dfCond, 2, 'buildy'), '/', term('średni kwadrat reszty', parts(c).ssErr / parts(c).dfErr, 4, 'reszta')])],
  },
];

export default buildTestCard<Data>({
  id: '8.D6',
  title: `${WORD_N[N]} testerów, ${WORD_K[K]} buildy — jak nie zgubić tego, że to ci sami ludzie?`,
  cardName: 'powtarzane pomiary',
  level: 'pogłębienie',
  requires: ['8.D1'],
  defaultSeed: 1,
  question: (c) => {
    const p = parts(c);
    const g = groupsF(p);
    const rows = c.data.rows.map((r, i) => `${T(i)} ${list(r.map((v) => fmtNum(v, 1)))}`).join(' · ');
    return `${WORD_N[N]} testerów zagrało w Arenie na ${WORD_K_LOC[K]} buildach: ${fmtList(BUILD_LABELS)}. Średni czas klatki każdego testera (ms): ${rows}.\n\nŚrednie buildów: **${list(p.condMeans.map(ms2))} ms**. Analiza wariancji z 8.D1 daje **p = ${fmtPx(fSf(g.F, p.dfCond, g.df2))}**. A przecież u ${fmtInt(strictlyFaster(c.data.rows))} z ${fmtInt(N)} testerów każdy kolejny build jest szybszy. Jak porównać więcej niż dwa warunki, gdy mierzymy te same jednostki?`;
  },
  data: () => lessonData(),
  test: rmTest,
  card: {
    pytanie: 'buildy różnią się?',
    dane: () => `${fmtInt(N)} osób × ${fmtInt(K)} buildy`,
    miara: { value: (c) => (c.reached('friedman') ? `F = ${fmtFixed(c.result.statistic, 1)}; Q = ${fmtFixed(friedman(c.data).statistic, 2)}` : `F = ${fmtFixed(c.result.statistic, 1)}`), at: 'miara-f' },
    p: (c) => `p = ${fmtPx(c.result.pValue)}`,
    efekt: (c) => `eta kw. = ${fmtFixed(parts(c).ssCond / (parts(c).ssCond + parts(c).ssErr), 2)}`,
    symulacja: (c) => (c.sim ? `p ≈ ${fmtPx(c.sim.pValue)}` : '…'),
  },
  nullDist: { ...fNull({ domain: () => [0, 48] }), digits: 1 },
  simulation: {
    kind: 'permutation',
    name: 'tasowanie buildów w wierszach',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => rowShuffleF(d.rows)),
    axis: 'null',
    tails: 'greater',
    lead: 'W każdym wierszu tasujemy czasy między buildami i liczymy F od nowa; histogram rośnie na tle krzywej rozkładu F.',
  },
  assumptions: [
    { short: 'testerzy niezależni', text: 'testerzy są niezależni od siebie, a jednostką jest tester, nie jego pojedyncza klatka;' },
    {
      short: 'sferyczność',
      text: (() => {
        const v = pairVariances(flat(TIMES), N, K).map((q) => fmtFixed(q.variance, 3));
        const pairNames = pairVariances(flat(TIMES), N, K).map((q) => `${BUILD_LABELS[q.a]} − ${BUILD_LABELS[q.b]}`);
        return `[[sferyczność]] (sphericity): rozrzut różnic jest podobny dla każdej pary buildów, tu wariancje różnic ${fmtList(pairNames)} wynoszą ${list(v)}, więc założenie stoi. Przy jego złamaniu F alarmuje za często (zadanie 3), a poprawka Greenhouse’a–Geissera zmniejsza stopnie swobody; Friedman jest na to dużo mniej wrażliwy (w zadaniu 3 przy największej niezgodności alarmuje tylko trochę częściej niż w ${fmtPct(ALPHA)} światów, a F — wyraźnie częściej);`;
      })(),
    },
    { short: 'losowa kolejność', text: 'kolejność buildów u każdego testera jest losowana, bo przy stałej kolejności uczenie się trasy udaje efekt buildu (8.C4, pułapka 1).' },
  ],
  steps,
  scene: (c) => stepActors(c.data.rows, lookOf(c)),
  caption: (c) => {
    if (c.reached('friedman')) return 'Góra: nitki testerów. Środek: miejsca buildów w każdym wierszu. Dół: rozrzut na części, potem świat bez efektu.';
    if (c.reached('odjecie')) return 'Góra: nitki testerów. Środek: te same nitki po odjęciu średniej testera. Dół: rozrzut na części.';
    return 'Każda nitka to jeden tester; pomarańczowa łamana to średnie buildów.';
  },
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
