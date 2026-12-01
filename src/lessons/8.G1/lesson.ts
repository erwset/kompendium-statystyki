/**
 * LEKCJA 8.G1 „Test serii (Walda–Wolfowitza)” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.G1.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie, verbFor } from '../../engine/format';
import { buildTestCard, formula, term, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import {
  ALPHA,
  N_CLIP,
  N_SMOOTH,
  P_USUAL,
  RESAMPLES,
  bellRuns,
  countRuns,
  exactRuns,
  lessonData,
  medianSplit,
  runMoments,
  runs01,
  runsOf,
  runsRange,
  seqText,
  shuffledRuns,
  upperTail,
  type Data,
} from './model';
import { keyImage, nullDist, type C } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

/** Liczby kroków z danych karty (żadnych wpisanych wyników). */
export function nums(c: C) {
  const seq = c.data.seq;
  const a = seq.reduce((s, v) => s + v, 0);
  const b = seq.length - a;
  const R = c.result.statistic;
  const mom = runMoments(a, b);
  const ex = exactRuns(R, a, b);
  const bell = bellRuns(R, a, b);
  const runs = runsOf(seq);
  const clipRuns = runs.filter((r) => r.value === 1).length;
  const expClipRuns = (a * (b + 1)) / (a + b);
  const mirror = 2 * mom.mean - R;
  return { n: seq.length, a, b, R, changes: R - 1, smoothRuns: runs.length - clipRuns, clipRuns, expClipRuns, mirror, mirrorTail: upperTail(mirror, a, b), ...mom, ex, bell, range: runsRange(a, b, 1 - ALPHA) };
}

/** Krok „liczby”: podział czasów klatki na medianę i ten sam rachunek. */
export function frameNums(frames: readonly number[]) {
  const ms = medianSplit(frames);
  const R = countRuns(ms.kept);
  const mom = runMoments(ms.above, ms.below);
  const mean2 = Math.round(mom.mean * 100) / 100;
  const sd2 = Math.round(mom.sd * 100) / 100;
  return { ...ms, R, mom, mean2, sd2, z: (R - mean2) / sd2, ex: exactRuns(R, ms.above, ms.below) };
}

const r1 = (x: number): number => Math.round(x * 10) / 10;

// ───────────────────────────── wzory ─────────────────────────────

const meanFormula = (c: C): LiveFormula => {
  const k = nums(c);
  return formula(term('średnia liczba serii', k.mean, 1, 'dzwon'), ['2 ×', term('przycięcia', k.a, 0), '×', term('gładkie', k.b, 0), '/', term('wszystkie', k.n, 0), '+ 1']);
};

const varianceFormula = (c: C): LiveFormula => {
  const k = nums(c);
  const P = term('przycięcia', k.a, 0);
  const G = term('gładkie', k.b, 0);
  const W = term('wszystkie', k.n, 0);
  return formula(term('wariancja liczby serii', k.variance, 2), ['2 ×', P, '×', G, '× (2 ×', P, '×', G, '−', W, ') / (', W, '×', W, '× (', W, '− 1))']);
};

const sdFormula = (c: C): LiveFormula => {
  const k = nums(c);
  return formula(term('rozrzut liczby serii', k.sd, 2, 'dzwon'), ['pierwiastek z', term('wariancji', k.variance, 2)]);
};

const zFormula = (c: C): LiveFormula => {
  const k = nums(c);
  return formula(term('z', k.bell.z, 2, 'wynik'), ['(', term('serie', k.R, 0, 'serie'), '−', term('średnia', k.mean, 1, 'dzwon'), ')', '/', term('rozrzut', k.sd, 2, 'dzwon')]);
};

// ───────────────────────────── predykcja w kroku 3 ─────────────────────────────

const [RANGE_LO, RANGE_HI] = runsRange(N_CLIP, N_SMOOTH, 1 - ALPHA);
const MEAN_RUNS = runMoments(N_CLIP, N_SMOOTH).mean;
const SD_RUNS = runMoments(N_CLIP, N_SMOOTH).sd;

export const PREDICT_RANGE = '8.G1-p-zakres';
const predictRange: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_RANGE,
  title: 'Ile serii daje losowa kolejność?',
  prompt: `Tasujemy te same ${fmtInt(N_CLIP)} przycięć i ${fmtCount(N_SMOOTH, 'gładkie wejście', 'gładkie wejścia', 'gładkich wejść')} i za każdym razem liczymy serie. **W jakim zakresie zmieści się ${fmtPct(1 - ALPHA)} liczb serii z tasowań?** Zaznacz przedział na osi.`,
  input: { type: 'range', min: 2, max: N_CLIP + N_SMOOTH, step: 1, format: (v) => fmtInt(v) },
  hints: [
    'Losowa kolejność nie znaczy „zmiana koloru przy każdym wejściu”.',
    'Przycięć jest mniej niż gładkich, więc nie każde gładkie wejście może sąsiadować z przycięciem. Ile serii przycięć zmieści się najwyżej?',
    `Średnio losowa kolejność daje 2 × ${fmtInt(N_CLIP)} × ${fmtInt(N_SMOOTH)} / ${fmtInt(N_CLIP + N_SMOOTH)} + 1 = ${fmtNum(MEAN_RUNS, 1)} serii, a typowy rozrzut to ${fmtFixed(SD_RUNS, 2)}; ${fmtPct(1 - ALPHA)} wyników mieści się w mniej więcej dwóch rozrzutach (ok. ${fmtCount(Math.round(2 * SD_RUNS), 'seria', 'serie', 'serii')}) w każdą stronę od średniej.`,
  ],
  explanation: `Przy losowej kolejności środkowe ${fmtPct(1 - ALPHA)} ułożeń ma od ${fmtInt(RANGE_LO)} do ${fmtInt(RANGE_HI)} serii — grupki po dwa, trzy przycięcia pojawiają się same.`,
  reveal: (answer) => {
    const [lo, hi] = Array.isArray(answer) ? answer : [NaN, NaN];
    const truthText = `od ${fmtInt(RANGE_LO)} do ${fmtInt(RANGE_HI)} serii`;
    if (lo > RANGE_HI) {
      return { truthText, verdict: 'daleko', comment: `„Losowo” nie znaczy „ciągle się zmienia”. Przy ${fmtInt(N_CLIP)} przycięciach i ${fmtInt(N_SMOOTH)} gładkich wejściach losowa kolejność daje średnio ${fmtNum(MEAN_RUNS, 1)} serii, a sąsiednie wejścia często mają ten sam kolor.` };
    }
    const off = Math.max(Math.abs(lo - RANGE_LO), Math.abs(hi - RANGE_HI));
    if (off <= 2) return { truthText, verdict: 'trafione', comment: 'Dobre wyczucie: losowa kolejność sama tworzy grupki, więc serii jest dużo mniej niż wejść.' };
    return { truthText, verdict: off <= 5 ? 'blisko' : 'daleko', comment: `Środek leży przy ${fmtNum(MEAN_RUNS, 1)} serii, a typowy rozrzut to ${fmtFixed(SD_RUNS, 2)} — ${fmtPct(1 - ALPHA)} wyników mieści się w ok. dwóch rozrzutach od środka.` };
  },
  samples: { correct: [RANGE_LO, RANGE_HI], wrong: [30, 40] },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const k = nums(c);
      return `Rząd ${fmtInt(k.n)} klocków to kolejne wejścia do Tunelu jednego wieczoru: ${fmtInt(k.a)} przycięć (pomarańczowe) i ${fmtCount(k.b, 'gładkie wejście', 'gładkie wejścia', 'gładkich wejść')} (niebieskie). Szary odczyt w środku to test chi-kwadrat zgodności (zob. 8.E1): odsetek przycięć = ${fmtInt(k.a)} / ${fmtInt(k.n)} = ${fmtFixed(k.a / k.n, 2)}, czyli ${fmtPct(k.a / k.n)} — tyle co zwykle (${fmtPct(P_USUAL)}), więc ten test nic nie znajdzie.`;
    },
    why: (c) => `Liczebności niczego nie mówią o kolejności. Te same ${fmtInt(nums(c).a)} przycięć można ułożyć na bardzo różne sposoby: wszystkie na początku, na przemian z gładkimi albo w kilku grupkach. Programista mówi właśnie o kolejności, więc potrzebna jest miara kolejności.`,
    formulas: (c) => {
      const k = nums(c);
      return [formula(term('odsetek przycięć', k.a / k.n, 2), [term('przycięcia', k.a, 0), '/', term('wszystkie wejścia', k.n, 0)])];
    },
  },
  {
    id: 'serie',
    stage: 'miara',
    title: 'Serie',
    what: (c) => {
      const k = nums(c);
      return `Idziemy od lewej i stawiamy klamrę pod każdym ciągiem jednakowych klocków. Taki ciąg to [[seria]] (run): kolejne jednakowe wyniki. [[Test serii]] z lekcji o generatorze liczył je na bitach (zob. 4.19); tu nazwa staje się terminem. Nowa seria zaczyna się przy każdej zmianie koloru: liczba serii = liczba zmian + 1 = ${fmtInt(k.changes)} + 1 = ${fmtInt(k.R)}. Serii gładkich jest ${fmtInt(k.smoothRuns)}, serii przycięć ${fmtInt(k.clipRuns)}.`;
    },
    why: 'Skupianie znaczy, że przycięcia trzymają się razem: serie są długie, a długich serii mieści się w tych samych wejściach mało. Za mało serii to ślad skupiania. Ile to „mało”, powie dopiero porównanie z losową kolejnością.',
    formulas: (c) => {
      const k = nums(c);
      return [formula(term('liczba serii', k.R, 0, 'serie'), [term('liczba zmian koloru', k.changes, 0), '+', term('pierwsza seria', 1, 0)])];
    },
    animate: {
      duration: 3,
      lead: 'Klamry wędrują od lewej: każda zmiana koloru otwiera nowy ciąg jednakowych klocków.',
      frame: (_prev, next, t) => keyImage(next, t * next.data.seq.length),
    },
    emphasize: () => ['serie'],
  },
  {
    id: 'tasowanie',
    stage: 'symulacja',
    title: 'Świat losowej kolejności',
    predict: predictRange,
    what: (c) => {
      const k = nums(c);
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const n = sim.values.length;
      return `Tasujemy te same ${fmtInt(k.a)} przycięć i ${fmtCount(k.b, 'gładkie wejście', 'gładkie wejścia', 'gładkich wejść')}: liczebności zostają, zmienia się tylko kolejność. Po każdym tasowaniu liczymy serie. To [[test permutacyjny]] na kolejności (zob. 7.1). Po ${fmtInt(n)} tasowaniach słupki pokazują, ile serii daje przypadek. Dokładny rachunek: środkowe ${fmtPct(1 - ALPHA)} ułożeń leży od ${fmtInt(k.range[0])} do ${fmtInt(k.range[1])} serii. W tym losowaniu ułożeń z co najwyżej ${fmtInt(k.R)} seriami było ${fmtInt(sim.extreme)} na ${fmtInt(n)}.`;
    },
    why: (c) => {
      const k = nums(c);
      return `Przy ${fmtPct(k.a / k.n)} przycięć losowa kolejność daje około ${fmtInt(Math.round(k.mean))} serii, a nie ${fmtInt(k.n)}: grupki po dwa, trzy przycięcia pojawiają się same, bez żadnego zarażania. Nasze ${fmtInt(k.R)} leży na lewym skraju słupków.`;
    },
    formulas: (c) => (c.sim ? [formula(term(`ułamek tasowań z co najwyżej ${fmtInt(c.result.statistic)} seriami`, c.sim.extreme / c.sim.values.length, 4, 'symulacja'), [term('takie tasowania', c.sim.extreme, 0), '/', term('wszystkie tasowania', c.sim.values.length, 0)])] : []),
  },
  {
    id: 'srednia',
    stage: 'swiat',
    title: 'Średnia i rozrzut bez tasowania',
    what: (c) => {
      const k = nums(c);
      const ab2 = 2 * k.a * k.b;
      return `Tasowanie nie jest konieczne: dla losowej kolejności są gotowe wzory. Średnia liczba serii = 2 × przycięcia × gładkie / wszystkie + 1 = 2 × ${fmtInt(k.a)} × ${fmtInt(k.b)} / ${fmtInt(k.n)} + 1 = ${fmtNum(k.mean, 1)}. Wariancja = 2 × ${fmtInt(k.a)} × ${fmtInt(k.b)} × (2 × ${fmtInt(k.a)} × ${fmtInt(k.b)} − ${fmtInt(k.n)}) / (${fmtInt(k.n)} × ${fmtInt(k.n)} × ${fmtInt(k.n - 1)}) = ${fmtInt(ab2)} × ${fmtInt(ab2 - k.n)} / ${fmtInt(k.n * k.n * (k.n - 1))} = ${fmtFixed(k.variance, 2)}, więc rozrzut = pierwiastek z ${fmtFixed(k.variance, 2)} = ${fmtFixed(k.sd, 2)}. Nasz wynik: z = (${fmtInt(k.R)} − ${fmtNum(k.mean, 1)}) / ${fmtFixed(k.sd, 2)} = ${fmtFixed(k.bell.z, 2)}. To [[test serii Walda–Wolfowitza]] (Wald–Wolfowitz runs test): test serii dla dowolnych liczebności obu rodzajów.`;
    },
    why: (c) => {
      const k = nums(c);
      const half = runMoments(k.n / 2, k.n / 2).mean;
      const tenth = Math.round(k.n / 10);
      return `Wzór pokazuje, że oczekiwana liczba serii zależy od proporcji: przy połowie przycięć (${fmtInt(k.n / 2)} z ${fmtInt(k.n)}) byłoby ${fmtNum(half, 1)}, przy co dziesiątym (${fmtInt(tenth)} z ${fmtInt(k.n)}) — ${fmtNum(runMoments(tenth, k.n - tenth).mean, 1)}. Krzywa dzwonu o tej średniej i tym rozrzucie kładzie się na słupkach z tasowań.`;
    },
    formulas: (c) => [meanFormula(c), varianceFormula(c), sdFormula(c), zFormula(c)],
    emphasize: () => ['dzwon', 'wynik'],
  },
  {
    id: 'pwartosc',
    stage: 'swiat',
    title: 'Wartość p i dwie strony',
    what: (c) => {
      const k = nums(c);
      return `Dokładnie, ze wszystkich ułożeń ${fmtInt(k.a)} przycięć i ${fmtInt(k.b)} gładkich: szansa co najwyżej ${fmtInt(k.R)} serii = ${fmtFixed(k.ex.lower, 4)}. Pytanie „czy kolejność wygląda na losową?” ma dwie strony: za mało serii (skupianie) i za dużo (naprzemienność). Dlatego to [[test dwustronny]]: [[wartość p]] = 2 × ${fmtFixed(k.ex.lower, 4)} = ${fmtP(k.ex.two)}. Dzwon daje podobnie: ${fmtP(k.bell.p)}. Rozkład nie jest symetryczny: po drugiej stronie, za lustrem wyniku (2 × ${fmtNum(k.mean, 1)} − ${fmtInt(k.R)} = ${fmtNum(k.mirror, 1)}, czyli od ${fmtInt(Math.ceil(k.mirror))} serii), leży ${fmtFixed(k.mirrorTail, 4)}, a po naszej stronie ${fmtFixed(k.ex.lower, 4)}. Przyjmujemy zwykłą umowę: dwustronna wartość p to podwojony ogon po stronie wyniku, 2 × ${fmtFixed(k.ex.lower, 4)} = ${fmtP(k.ex.two)}. Dodanie pól obu ogonów dałoby ${fmtFixed(k.ex.lower + k.mirrorTail, 4)}.`;
    },
    why: 'Nie wiedząc z góry, w którą stronę kolejność może odbiegać od losowej, liczymy obie strony (zob. 7.4). Programista podejrzewał skupianie, ale naprzemienność, np. dwóch serwerów obsługujących wejścia na zmianę, też byłaby wiadomością.',
    formulas: (c) => {
      const k = nums(c);
      return [formula(term('wartość p (dwustronnie)', k.ex.two, 3, 'p'), ['2 ×', term(`szansa co najwyżej ${fmtInt(k.R)} serii`, k.ex.lower, 4, 'ogon')])];
    },
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'liczby',
    stage: 'swiat',
    title: 'Liczby zamiast tak/nie',
    controls: ['kolumna'],
    what: (c) => {
      const f = frameNums(c.data.frames);
      const ties = f.ties > 0 ? `; ${fmtCount(f.ties, 'wartość równa medianie odpada', 'wartości równe medianie odpadają', 'wartości równych medianie odpada')}` : '';
      const verdict = f.ex.two < ALPHA ? 'Tu kolejność też wygląda na nielosową.' : 'Tu test nie widzi skupiania: wolne i szybkie wejścia przeplatają się tak, jak przy tasowaniu.';
      return `Ten sam rachunek działa dla liczb. Przełącznik pokazuje czas klatki w tych samych ${fmtInt(c.data.frames.length)} wejściach. Mediana to ${fmtNum(f.median, 2)} ms; wartość powyżej mediany dostaje kolor pomarańczowy, poniżej niebieski${ties}. Powyżej: ${fmtInt(f.above)}, poniżej: ${fmtInt(f.below)}, serii: ${fmtInt(f.R)}. Średnia = 2 × ${fmtInt(f.above)} × ${fmtInt(f.below)} / ${fmtInt(f.above + f.below)} + 1 = ${fmtNum(f.mean2, 2)}, rozrzut ${fmtFixed(f.sd2, 2)}, z = (${fmtInt(f.R)} − ${fmtNum(f.mean2, 2)}) / ${fmtFixed(f.sd2, 2)} = ${fmtFixed(f.z, 2)}, dokładnie p = ${fmtP(f.ex.two)}. ${verdict}`;
    },
    why: 'Test serii działa dla każdej kolumny, w której istnieje kolejność (czas wejścia, numer próbki). Płacimy za to informacją: zostaje tylko „powyżej / poniżej mediany”, a o ile powyżej, przepada.',
    formulas: (c) => {
      const f = frameNums(c.data.frames);
      const A = term('powyżej', f.above, 0);
      const B = term('poniżej', f.below, 0);
      return [
        formula(term('średnia liczba serii (czasy klatki)', f.mean2, 2), ['2 ×', A, '×', B, '/ (', A, '+', B, ') + 1']),
        formula(term('z (czasy klatki)', f.z, 2), ['(', term('serie', f.R, 0), '−', term('średnia', f.mean2, 2), ') /', term('rozrzut', f.sd2, 2)]),
      ];
    },
    emphasize: () => ['serie'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia i co test widzi',
    why: 'Wynik „za mało serii” to pytanie do danych, a nie dowód na strumieniowanie: test mówi, że kolejność nie wygląda na losową, ale nie mówi dlaczego.',
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const k = nums(c);
      const len = k.a / k.clipRuns;
      const expLen = k.a / k.expClipRuns;
      return `Sama wartość p nie mówi, jak mocno przycięcia się skupiają. Serii jest ${fmtInt(k.R)} zamiast ${fmtNum(k.mean, 1)} oczekiwanych: 1 − ${fmtInt(k.R)} / ${fmtNum(k.mean, 1)} = ${fmtFixed(1 - k.R / k.mean, 2)}, czyli o ${fmtPct(1 - k.R / k.mean)} mniej. Przycięcia tworzą ${fmtInt(k.clipRuns)} serii o średniej długości ${fmtInt(k.a)} / ${fmtInt(k.clipRuns)} = ${fmtNum(len, 1)} wejścia. Przy losowej kolejności serii przycięć byłoby średnio przycięcia × (gładkie + 1) / wszystkie = ${fmtInt(k.a)} × (${fmtInt(k.b)} + 1) / ${fmtInt(k.n)} = ${fmtNum(k.expClipRuns, 1)}, po ${fmtInt(k.a)} / ${fmtNum(k.expClipRuns, 1)} = ${fmtNum(expLen, 1)} wejścia.`;
    },
    why: (c) => {
      const k = nums(c);
      return `Wartość p mówi, że takie skupienie rzadko zdarza się przypadkiem; długość serii mówi, jak duże jest: przycięcia trzymają się razem ${fmtNum(r1(k.a / k.clipRuns), 1)} / ${fmtNum(r1(k.a / k.expClipRuns), 1)}, czyli ${krotnie(r1(k.a / k.clipRuns) / r1(k.a / k.expClipRuns))} dłużej niż przy losowej kolejności.`;
    },
    formulas: (c) => {
      const k = nums(c);
      return [
        formula(term('średnia długość serii przycięć', k.a / k.clipRuns, 1, 'efekt'), [term('przycięcia', k.a, 0), '/', term('serie przycięć', k.clipRuns, 0)]),
        formula(term('oczekiwane serie przycięć', k.expClipRuns, 1), [term('przycięcia', k.a, 0), '×', '(', term('gładkie', k.b, 0), '+ 1', ')', '/', term('wszystkie', k.n, 0)]),
      ];
    },
    emphasize: () => ['efekt'],
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const k = nums(c);
      return `Taka kolejność jest mało prawdopodobna przy losowym ułożeniu: ${fmtInt(k.R)} serii zamiast ${fmtNum(k.mean, 1)}, p = ${fmtP(k.ex.two)} (dokładnie, dwustronnie). Przycięcia skupiają się w czasie: ich serie mają średnio ${fmtNum(k.a / k.clipRuns, 1)} wejścia zamiast ${fmtNum(k.a / k.expClipRuns, 1)}. Czy winne jest strumieniowanie zasobów, czy zmiana warunków w ciągu wieczoru (np. więcej słabego sprzętu), trzeba sprawdzić osobno: w obrębie jednej sesji, przy stałym sprzęcie.`;
    },
    formulas: (c) => {
      const k = nums(c);
      return [formula(term('wartość p (dwustronnie)', k.ex.two, 3, 'p'), ['2 ×', term(`szansa co najwyżej ${fmtInt(k.R)} serii`, k.ex.lower, 4, 'ogon')]), zFormula(c)];
    },
    why: 'Test serii odpowiada na pytanie „czy kolejność jest losowa”. Na pytanie „dlaczego nie jest” odpowiada dopiero porównanie w stałych warunkach; pamięć szeregu liczb mierzy autokorelacja (zob. 8.G2).',
    emphasize: () => ['wynik', 'efekt'],
  },
];

export default buildTestCard<Data>({
  id: '8.G1',
  title: 'Przycięcia chodzą stadami?',
  cardName: 'test serii',
  level: 'rdzeń',
  requires: [],
  defaultSeed: 1,
  question: (c) => {
    const k = nums(c);
    return `Jednego wieczoru zapisano ${fmtInt(k.n)} kolejnych wejść do Tunelu: **${fmtInt(k.a)}** ${verbFor(k.a, 'skończyło', 'skończyły', 'skończyło')} się przycięciem obrazu, **${fmtInt(k.b)}** ${verbFor(k.b, 'przeszło', 'przeszły', 'przeszło')} gładko. Ciąg (P = przycięcie, · = gładko): \`${seqText(c.data.seq)}\`. Programista silnika mówi: „przycięcia przychodzą stadami — po jednym zaraz następne, to wina strumieniowania zasobów”. Czy kolejność przycięć wygląda na losową, czy rzeczywiście się skupiają?`;
  },
  data: () => lessonData(),
  test: (d) => runs01(d.seq),
  card: {
    pytanie: 'losowa kolejność?',
    dane: (c) => `${fmtInt(nums(c).a)} P + ${fmtInt(nums(c).b)} ·`,
    miara: (c) => `R = ${fmtInt(c.result.statistic)} serii`,
    swiat: { value: (c) => `średnio ${fmtNum(nums(c).mean, 1)} ± ${fmtFixed(nums(c).sd, 2)}`, at: 'srednia' },
    p: { value: (c) => `p = ${fmtP(c.result.pValue)}`, at: 'pwartosc' },
    efekt: (c) => `${fmtInt(c.result.statistic)} zamiast ${fmtNum(nums(c).mean, 1)}`,
    symulacja: (c) => (c.sim ? `≤ ${fmtInt(c.result.statistic)} serii: ${fmtP(c.sim.extreme / c.sim.values.length)}` : '…'),
  },
  nullDist,
  simulation: {
    kind: 'permutation',
    name: 'tasowanie kolejności',
    resamples: RESAMPLES,
    draw: (d, rng) => shuffledRuns(d.seq, rng),
    axis: 'null',
    tails: 'less',
    lead: 'Tasujemy kolejność tych samych klocków i liczymy serie od nowa: najpierw powoli, potem tysiącami.',
  },
  assumptions: [
    { short: 'liczebności jak dane', text: 'sprawdzamy tylko kolejność: liczbę przycięć i gładkich wejść traktujemy jak daną (tasujemy je, nie losujemy od nowa);' },
    { short: 'przyczyny nie wskazuje', text: '„nielosowa kolejność” ma wiele przyczyn: zarażanie (po przycięciu następne), **zmiana w czasie** (wieczorem więcej słabego sprzętu, zadanie 3), naprzemienność dwóch serwerów; test nie mówi, która;' },
    { short: 'liczby: tylko znak', text: 'dla liczb podział na medianę gubi wielkości; trend albo zależność sąsiednich wartości lepiej widzą testy z lekcji o autokorelacji i o trendzie (zob. 8.G2 i 8.G4).' },
  ],
  steps,
  params: [{ id: 'kolumna', label: 'czas klatki w kolejnych wejściach (ms)', kind: 'toggle', default: true }],
  scene: (c) => keyImage(c),
  caption: (c) =>
    c.stepId === 'liczby' && c.env.params.kolumna !== false
      ? `Górny pas: czas klatki względem mediany; dolny nadal pokazuje przycięcia (R = ${fmtInt(c.result.statistic)}, p = ${fmtP(c.result.pValue)}), nie czasy klatki.`
      : c.reached('pwartosc')
      ? 'Górny pas: kolejność wejść; dolny: dokładny rozkład liczby serii przy losowej kolejności.'
      : c.reached('tasowanie')
        ? 'Górny pas: kolejność wejść; dolny: liczba serii w tasowaniach.'
        : 'Każdy klocek to jedno wejście; pomarańczowy = przycięcie, niebieski = gładko.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
