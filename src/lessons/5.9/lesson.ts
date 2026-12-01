/**
 * Lekcja 5.9 — „Ile zdarzeń było naprawdę, skoro błędy zapisujemy wszystkie?”.
 * Tabela zdarzeń z nierównymi szansami: zwykłe 10%, błędy 100%. Waga = 1 / szansa; suma, odsetek i średnia z wag;
 * warstwy z lekcji 5.7 jako ten sam przepis; cena nierównych wag (Kish).
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtPct, krotnie } from '../../engine/format';
import type { Env, Lesson, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BLOCK, CHANCE_STEPS, DEFAULT_SEED_59, ERROR_COUNT, MEAN_ERROR, MEAN_NORMAL, MS_DIGITS, NORMAL_COUNT, PCT_DIGITS, P_ERROR, P_NORMAL, STRATA, STRATA_SAMPLE, STRATA_TOTAL,
  STREAM_DAY, type Day, dayOf, drawDay, estimates, expectedDay, meanVerdict, stepNo, strataNaiveMean, strataWeightedMean, truthOf,
} from './model';
import { TABLE, sceneOf, wierszy } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; day: Day | null; kishDay: Day | null; pN: number }

const setup = (_env: Env): State => ({ phase: 0, day: null, kishDay: null, pN: 100 * P_NORMAL });
const pctP = (p: number): string => fmtPct(p, p * 100 < 1 ? 1 : 0);
const share = (x: number): string => fmtPct(x, PCT_DIGITS);
const ms = (x: number): string => `${fmtFixed(x, MS_DIGITS)} ms`;
const TRUTH = truthOf();
const EXP = estimates(expectedDay());
const EXP1 = estimates(expectedDay(0.01));

const CAPTIONS: Record<number, string> = {
  0: `Niebieski pas to cała Stacja: każdy klocek to ${fmtInt(BLOCK)} zdarzeń, wyższe klocki to błędy.`,
  1: 'Pomarańczowy pas to wiersze tabeli: zwykłych mało, błędy wszystkie.',
  2: 'Raport liczy wiersze, jakby każdy był jednym zdarzeniem.',
  3: 'Szerokość klocka tabeli = liczba wierszy × waga.',
  4: 'Suma wag sięga kreski prawdy; liczba wierszy zostaje daleko.',
  5: 'Ta sama tabela, te same wagi — teraz dla średniej czasu klatki.',
  6: 'Warstwy z lekcji 5.7: ten sam przepis, waga = liczba sesji w warstwie / liczba w próbie.',
  7: 'Górny pasek: wiersze tabeli; dolny: ilu wierszom o równych wagach odpowiada próba.',
  8: 'Wiersze zamieniamy na wagi w każdym zapytaniu.',
};

function view(s: State): SceneSpec {
  const caption = CAPTIONS[s.phase];
  if (s.phase === 7) return sceneOf({ day: s.kishDay, stretch: 1, weighted: 0, mode: 'kish', caption });
  if (s.phase === 6) return sceneOf({ day: s.day, stretch: 1, weighted: 0, mode: 'warstwy', caption });
  const spec = sceneOf({ day: s.day, stretch: s.phase >= 3 ? 1 : 0, weighted: s.phase >= 4 ? 1 : 0, mode: 'pasy', caption });
  if (s.phase === 2) spec.emphasize = ['blad'];
  return spec;
}

const est = (s: State) => estimates(s.day!);
const T = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });

// ─────────────── predykcje ───────────────

export const PREDICT_SHARE = '5.9-p-odsetek';
const predictShare: PredictTask = {
  kind: 'predykcja', id: PREDICT_SHARE, title: 'odsetek błędów naprawdę',
  prompt: `Z wierszy tabeli wychodzi ok. ${fmtPct(EXP.naiveShare, 1)} błędów. **Prawdziwy odsetek błędów w Stacji jest większy, mniejszy czy taki sam?**`,
  input: { type: 'choice', options: [{ id: 'wiekszy', text: 'większy' }, { id: 'mniejszy', text: 'mniejszy' }, { id: 'taki', text: 'taki sam — próba jest losowa' }] },
  hints: [
    'Pomyśl, którym zdarzeniom sampler łatwiej otwiera drzwi do tabeli.',
    `Błędy trafiają do tabeli wszystkie, zwykłe zdarzenia tylko w ${pctP(P_NORMAL)}.`,
    `Na jeden zwykły wiersz tabeli przypada w Stacji ${fmtInt(1 / P_NORMAL)} zwykłych zdarzeń, na wiersz błędu jeden błąd. Mianownik w Stacji jest więc dużo większy niż w tabeli, a licznik ten sam.`,
  ],
  explanation: 'Błędy są w tabeli nadreprezentowane, bo trafiają tam wszystkie. Odsetek z samych wierszy jest więc za duży.',
  revealAt: 'suma',
  reveal: (answer, state) => {
    const e = est(state as State), truthText = `mniejszy (${share(e.weightedShare)} zamiast ${share(e.naiveShare)})`;
    if (answer === 'mniejszy') return { truthText, verdict: 'trafione', comment: 'Tak. Błędy weszły do tabeli wszystkie, zwykłe zdarzenia tylko w części, więc wiersze przesadzają z błędami.' };
    if (answer === 'taki') return { truthText, verdict: 'daleko', comment: 'Próba jest losowa, ale szanse są nierówne. Losowość chroni przed obciążeniem tylko wtedy, gdy każdy wiersz miał tę samą szansę albo gdy nierówne szanse uwzględnimy w rachunku.' };
    return { truthText, verdict: 'daleko', comment: 'Odwrotnie: to błędy są w tabeli nadreprezentowane, bo zapisujemy wszystkie. W Stacji giną wśród zwykłych zdarzeń.' };
  },
  samples: { correct: 'mniejszy', wrong: 'taki' },
};

export const PREDICT_MEAN = '5.9-p-srednia';
const predictMean: PredictTask = {
  kind: 'predykcja', id: PREDICT_MEAN, title: 'średnia z wagami',
  prompt: `Bez wag średni czas klatki w chwili zdarzenia wychodzi ok. ${ms(EXP.naiveMean)} (na liczbach oczekiwanych). **Ile wyjdzie z wagami?**`,
  input: { type: 'number', min: 0, max: 60, step: 0.01, unit: 'ms', format: (v) => ms(v) },
  hints: [
    'Pomyśl, w którą stronę ciągną średnią wiersze błędów, które mają długie klatki.',
    `Z wagami zwykły wiersz liczy się ${krotnie(1 / P_NORMAL, 0)}, wiersz błędu raz — błędy to wtedy niecałe ${pctP(0.01)} wszystkich zdarzeń.`,
    `(${fmtInt(EXP.rows - ERROR_COUNT)} × ${fmtInt(EXP.wN)} × ${fmtInt(MEAN_NORMAL)} + ${fmtInt(ERROR_COUNT)} × 1 × ${fmtInt(MEAN_ERROR)}) / ${fmtInt(EXP.weightSum)} = ${fmtInt(EXP.weightedMean * EXP.weightSum)} / ${fmtInt(EXP.weightSum)} = ${ms(EXP.weightedMean)}`,
  ],
  explanation: '[[średnia ważona|Średnia ważona]]: suma (waga × wartość) / suma wag. Błędy przestają ważyć dziesięć razy za dużo, więc średnia schodzi prawie do średniej zwykłych zdarzeń.',
  reveal: (answer, state) => {
    const e = est(state as State), g = Number(answer), verdict = meanVerdict(g, e.weightedMean, e.naiveMean);
    const truthText = ms(e.weightedMean);
    if (verdict === 'trafione') return { truthText, verdict, comment: 'Dobrze. Wagi zmniejszają wpływ błędów do ich prawdziwego udziału w Stacji.' };
    if (Math.abs(g - e.naiveMean) <= Math.abs(g - e.weightedMean)) return { truthText, verdict, comment: `To prawie średnia bez wag (${ms(e.naiveMean)}). Wagi zmieniają średnią, bo zwykłe wiersze liczą się ${krotnie(e.wN, 0)} bardziej niż wiersze błędów.` };
    return { truthText, verdict, comment: g < e.weightedMean ? 'Za nisko: błędy nie znikają, tylko ważą tyle, ile ich jest w Stacji, więc średnia jest trochę powyżej średniej zwykłych zdarzeń.' : 'Kierunek dobry, ale za mało: z wagami błędy to tylko ok. pół procenta zdarzeń.' };
  },
  samples: { correct: Math.round(TRUTH.mean * 100) / 100, wrong: Math.round(EXP.naiveMean * 100) / 100 },
};

// ─────────────── kroki ───────────────

const idx = (id: string): number => steps.findIndex((st) => st.id === id);
const steps: Array<Step<State>> = [
  {
    id: 'szanse', title: 'Dwie szanse',
    what: (s) => {
      const d = s.day!, e = est(s);
      return `Stacja miała wczoraj ${fmtInt(TRUTH.total)} zdarzeń: ${fmtInt(NORMAL_COUNT)} zwykłych i ${fmtInt(ERROR_COUNT)} błędów (niebieski pas). Sampler zapisuje zwykłe zdarzenie z szansą ${pctP(P_NORMAL)}, a błąd zawsze (${pctP(P_ERROR)}). W tym losowaniu do tabeli \`${TABLE}\` trafiło: zwykłych zdarzeń ${fmtInt(d.kN)}, błędów ${fmtInt(d.kE)}, razem ${wierszy(e.rows)} (pomarańczowy pas). Oczekiwanie bez losowania: ${fmtInt(EXP.rows - ERROR_COUNT)} + ${fmtInt(ERROR_COUNT)} = ${fmtInt(EXP.rows)}.`;
    },
    why: 'Różne wiersze miały różną szansę trafienia do tabeli. Ta liczba to [[szansa wylosowania]] (inclusion probability); sampler zapisuje ją w kolumnie `szansa` przy każdym wierszu. Bez niej nie da się wrócić od tabeli do Stacji.',
    formulas: (s) => {
      const d = s.day!;
      return [{ result: T('wierszy w tabeli', d.kN + d.kE, fmtInt(d.kN + d.kE), 'proba'), expr: [T('zwykłych w tabeli', d.kN, fmtInt(d.kN), 'zwykle'), '+', T('błędów w tabeli', d.kE, fmtInt(d.kE), 'blad')] }];
    },
    apply: (s, env) => ({ ...s, phase: 1, day: dayOf(env) }),
  },
  {
    id: 'raport', title: 'Liczymy jak raport', predict: predictShare,
    what: (s) => {
      const d = s.day!, e = est(s);
      return `Raport traktuje każdy wiersz tak samo: \`COUNT(*)\` daje ${wierszy(e.rows)}, a błędy to ${fmtInt(d.kE)} z nich. Odsetek naiwny: ${fmtInt(d.kE)} / ${fmtInt(e.rows)} = ${share(e.naiveShare)}.`;
    },
    why: `Błędów jest w tabeli tyle samo co w Stacji, a zwykłych zdarzeń tylko ${pctP(P_NORMAL)}. Błędy są więc w tabeli nadreprezentowane ${krotnie(1 / P_NORMAL, 0)}: wiersz błędu i wiersz zwykły nie znaczą tego samego.`,
    formulas: (s) => {
      const d = s.day!, e = est(s);
      return [{ result: T('odsetek naiwny', e.naiveShare, share(e.naiveShare)), expr: [T('błędów w tabeli', d.kE, fmtInt(d.kE), 'blad'), '/', T('wierszy w tabeli', e.rows, fmtInt(e.rows), 'proba')] }];
    },
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'waga', title: 'Waga = 1 / szansa',
    what: (s) => {
      const e = est(s);
      return `Każdy wiersz dostaje [[waga|wagę]] (weight) = 1 / szansa wylosowania. Wiersz zwykły: 1 / ${fmtFixed(P_NORMAL, 2)} = ${fmtInt(e.wN)}, więc zastępuje ${fmtInt(e.wN)} zdarzeń Stacji. Wiersz błędu: 1 / ${fmtInt(P_ERROR)} = ${fmtInt(e.wE)}, zastępuje tylko siebie. Klocki tabeli rozciągają się do szerokości wiersze × waga.`;
    },
    why: `Waga z lekcji 1.13 dostaje tu znaczenie próbkowe: ile zdarzeń całości reprezentuje wiersz próby. Po rozciągnięciu pas tabeli ma prawie tę samą długość co pas Stacji. W kroku ${stepNo('suma')} zamienimy to na liczby.`,
    formulas: (s) => {
      const e = est(s);
      return [
        { result: T('waga zwykłego wiersza', e.wN, fmtInt(e.wN), 'zwykle'), expr: ['1', '/', T('szansa zwykłego', P_NORMAL, fmtFixed(P_NORMAL, 2))] },
        { result: T('waga wiersza błędu', e.wE, fmtInt(e.wE), 'blad'), expr: ['1', '/', T('szansa błędu', P_ERROR, fmtInt(P_ERROR))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 3 }),
    animate: {
      duration: 2, lead: 'Każdy klocek tabeli rozciąga się do szerokości: liczba wierszy × waga.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : sceneOf({ day: next.day, stretch: ease(t), weighted: 0, mode: 'pasy', caption: CAPTIONS[3] })),
    },
  },
  {
    id: 'suma', title: 'Suma z wagami',
    what: (s) => {
      const d = s.day!, e = est(s);
      return `Zamiast liczyć wiersze, dodajemy wagi. Liczba zdarzeń = ${fmtInt(d.kN)} × ${fmtInt(e.wN)} + ${fmtInt(d.kE)} × ${fmtInt(e.wE)} = ${fmtInt(e.weightSum)}. Liczba błędów = ${fmtInt(d.kE)} × ${fmtInt(e.wE)} = ${fmtInt(e.errorsWeighted)}. Odsetek błędów = ${fmtInt(e.errorsWeighted)} / ${fmtInt(e.weightSum)} = ${share(e.weightedShare)}. To [[oszacowanie Horvitza–Thompsona]] (Horvitz–Thompson estimator): każdą wartość z próby dzielimy przez jej szansę wylosowania i dodajemy.`;
    },
    why: (s) => {
      const e = est(s), diff = Math.abs(e.weightSum - TRUTH.total);
      const off = diff === 0 ? 'W tym losowaniu trafia dokładnie w prawdę.' : `W tym losowaniu różni się od prawdy o ${fmtCount(diff, 'zdarzenie', 'zdarzenia', 'zdarzeń')}, bo liczba zwykłych wierszy w tabeli jest losowa.`;
      return `To odpowiedź na pierwszą część pytania. Kotwica bez losowania: ${fmtInt(EXP.rows - ERROR_COUNT)} × ${fmtInt(EXP.wN)} + ${fmtInt(ERROR_COUNT)} × 1 = ${fmtInt(EXP.weightSum)}, dokładnie tyle, ile było zdarzeń. ${off} Odsetek błędów jest ${krotnie(e.naiveShare / e.weightedShare)} mniejszy, niż liczył raport.`;
    },
    formulas: (s) => {
      const d = s.day!, e = est(s);
      return [
        { result: T('liczba zdarzeń', e.weightSum, fmtInt(e.weightSum), 'wagi'), expr: [T('zwykłych w tabeli', d.kN, fmtInt(d.kN), 'zwykle'), '×', T('waga zwykłego', e.wN, fmtInt(e.wN)), '+', T('błędów w tabeli', d.kE, fmtInt(d.kE), 'blad'), '×', T('waga błędu', e.wE, fmtInt(e.wE))] },
        { result: T('odsetek błędów', e.weightedShare, share(e.weightedShare)), expr: [T('błędów z wagami', e.errorsWeighted, fmtInt(e.errorsWeighted), 'blad'), '/', T('liczba zdarzeń', e.weightSum, fmtInt(e.weightSum), 'wagi')] },
      ];
    },
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'srednia', title: 'Średnia z wagami', predict: predictMean,
    what: (s) => {
      const d = s.day!, e = est(s);
      return `Czas klatki w chwili zdarzenia: w tym losowaniu zwykłe wiersze mają średnio ${ms(d.meanN)}, wiersze błędów ${ms(d.meanE)}. Bez wag: (${fmtInt(d.kN)} × ${fmtFixed(d.meanN, MS_DIGITS)} + ${fmtInt(d.kE)} × ${fmtFixed(d.meanE, MS_DIGITS)}) / ${fmtInt(e.rows)} = ${ms(e.naiveMean)}. Z wagami każdy wiersz liczy się tyle razy, ile wynosi jego waga: [[średnia ważona]] = suma (waga × wartość) / suma wag = (${fmtInt(d.kN)} × ${fmtInt(e.wN)} × ${fmtFixed(d.meanN, MS_DIGITS)} + ${fmtInt(d.kE)} × ${fmtInt(e.wE)} × ${fmtFixed(d.meanE, MS_DIGITS)}) / ${fmtInt(e.weightSum)} = ${ms(e.weightedMean)}. Prawda w Stacji: ${ms(TRUTH.mean)}.`;
    },
    why: (s) => {
      const e = est(s);
      return `Wagi naprawiają każdą miarę liczoną z próby, nie tylko liczenie: sumę, odsetek i średnią. Bez wag błędy, które mają długie klatki, ważą ${krotnie(e.wN / e.wE, 0)} za dużo i podnoszą średnią o ${ms(e.naiveMean - e.weightedMean)}.`;
    },
    formulas: (s) => {
      const d = s.day!, e = est(s);
      return [
        { result: T('średnia bez wag', e.naiveMean, ms(e.naiveMean)), expr: ['(', T('zwykłych', d.kN, fmtInt(d.kN), 'zwykle'), '×', T('średnia zwykłych', d.meanN, fmtFixed(d.meanN, MS_DIGITS)), '+', T('błędów', d.kE, fmtInt(d.kE), 'blad'), '×', T('średnia błędów', d.meanE, fmtFixed(d.meanE, MS_DIGITS)), ')', '/', T('wierszy', e.rows, fmtInt(e.rows), 'proba')] },
        { result: T('średnia z wagami', e.weightedMean, ms(e.weightedMean), 'wagi'), expr: ['(', T('zwykłych', d.kN, fmtInt(d.kN), 'zwykle'), '×', T('waga', e.wN, fmtInt(e.wN)), '×', T('średnia zwykłych', d.meanN, fmtFixed(d.meanN, MS_DIGITS)), '+', T('błędów', d.kE, fmtInt(d.kE), 'blad'), '×', T('waga', e.wE, fmtInt(e.wE)), '×', T('średnia błędów', d.meanE, fmtFixed(d.meanE, MS_DIGITS)), ')', '/', T('suma wag', e.weightSum, fmtInt(e.weightSum), 'wagi')] },
      ];
    },
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'warstwy', title: 'To już znasz: warstwy z lekcji 5.7',
    what: () => {
      const [a, b, c] = STRATA, w = (x: (typeof STRATA)[number]): string => `${fmtInt(x.size)} / ${fmtInt(x.n)} = ${fmtFixed(x.size / x.n, 1)}`;
      return `W lekcji 5.7 próba ${fmtInt(STRATA_SAMPLE)} sesji Areny miała przydział ${fmtInt(a.n)} / ${fmtInt(b.n)} / ${fmtInt(c.n)} przy ${fmtInt(a.size)} / ${fmtInt(b.size)} / ${fmtInt(c.size)} sesjach w warstwach (tabela pod sceną). Szansa sesji ze słabym sprzętem to ${fmtInt(a.n)} na ${fmtInt(a.size)}, więc jej waga = ${w(a)}. Średni sprzęt: ${w(b)}. Mocny: ${w(c)}. Waga razy liczba w próbie daje liczbę sesji w warstwie, więc średnia ważona (na prawdziwych średnich warstw, bez losowania) = (${STRATA.map((x) => `${fmtInt(x.size)} × ${fmtInt(x.meanMs)}`).join(' + ')}) / ${fmtInt(STRATA_TOTAL)} = ${ms(strataWeightedMean())}. Bez wag: (${STRATA.map((x) => `${fmtInt(x.n)} × ${fmtInt(x.meanMs)}`).join(' + ')}) / ${fmtInt(STRATA_SAMPLE)} = ${ms(strataNaiveMean())}.`;
    },
    why: 'Średnia ważona tymi wagami to dokładnie „udział warstwy × średnia w warstwie” z lekcji 5.7. Jeden przepis działa dla każdego schematu z nierównymi szansami: waga = 1 / szansa, potem suma (waga × wartość) / suma wag.',
    formulas: () => STRATA.map((x) => ({ result: T(`waga: ${x.name} sprzęt`, x.size / x.n, fmtFixed(x.size / x.n, 1)), expr: [T('sesji w warstwie', x.size, fmtInt(x.size)), '/', T('sesji w próbie', x.n, fmtInt(x.n))] })),
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'kish', title: 'Cena nierównych wag', controls: ['pN'],
    what: (s) => {
      const d = s.kishDay!, e = estimates(d);
      return `Suwak „Szansa dla zwykłych” ustawia, jaką część zwykłych zdarzeń zapisuje sampler (teraz ${pctP(d.pN)}). W tym losowaniu tabela ma ${wierszy(e.rows)}, a waga zwykłego wiersza to ${fmtInt(e.wN)}. [[efektywna liczebność Kisha|Efektywna liczebność Kisha]] (Kish effective sample size) = (suma wag)² / suma kwadratów wag = ${fmtInt(e.weightSum)} × ${fmtInt(e.weightSum)} / (${fmtInt(d.kN)} × ${fmtInt(e.wN)}² + ${fmtInt(d.kE)} × ${fmtInt(e.wE)}²) = ${fmtInt(e.kish)}. Na jeden efektywny wiersz przypada ${fmtFixed(e.rows / Math.round(e.kish), 2)} wiersza tabeli.`;
    },
    why: `Kotwice bez losowania: przy ${pctP(P_NORMAL)} zwykłych ${fmtInt(EXP.kish)} efektywnych z ${wierszy(EXP.rows)}, przy ${pctP(0.01)} — ${fmtInt(EXP1.kish)} z ${wierszy(EXP1.rows)}. Kish opisuje cenę wag tylko dla wielkości niezwiązanych z typem zdarzenia, np. udziału strefy wśród wszystkich zdarzeń, gdy błędy rozkładają się po strefach jak zwykłe zdarzenia. Dla takich wielkości wiersze z małą wagą (tu: błędy, zapisywane wszystkie) mało dokładają: płacimy za nie miejscem w tabeli. Przy ${pctP(0.01)} to tak, jakby ok. ${fmtPct(1 - EXP1.kish / EXP1.rows)} miejsca w tabeli nic nie wnosiło do takich średnich. Odsetek błędów i czas klatki to wyjątek: tam waga wynika z mierzonej wielkości (typu zdarzenia), więc tej efektywnej liczebności do nich nie stosuj. Przy odsetku błędów zapis wszystkich błędów wręcz mocno zmniejsza błąd szacunku. Tak samo warstwy z lekcji 5.7: tam nierówne wagi są celowe i zmniejszają błąd.`,
    formulas: (s) => {
      const d = s.kishDay!, e = estimates(d), k = Math.round(e.kish);
      return [
        { result: T('efektywna liczebność Kisha', e.kish, fmtInt(e.kish), 'kish'), expr: ['(', T('suma wag', e.weightSum, fmtInt(e.weightSum)), ')²', '/', '(', T('zwykłych', d.kN, fmtInt(d.kN), 'zwykle'), '×', T('waga zwykłego', e.wN, fmtInt(e.wN)), '²', '+', T('błędów', d.kE, fmtInt(d.kE), 'blad'), '×', T('waga błędu', e.wE, fmtInt(e.wE)), '²', ')'] },
        { result: T('wierszy na jeden efektywny', e.rows / k, fmtFixed(e.rows / k, 2)), expr: [T('wierszy w tabeli', e.rows, fmtInt(e.rows), 'wiersze'), '/', T('efektywna liczebność', k, fmtInt(k), 'kish')] },
      ];
    },
    apply: (s, env) => {
      const pN = Number(env.params.pN ?? 100 * P_NORMAL);
      return { ...s, phase: 7, pN, kishDay: drawDay(env.rng(STREAM_DAY), pN / 100) };
    },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const e = est(s);
      return `W tym losowaniu: ${fmtInt(e.weightSum)} zdarzeń z wag (prawda ${fmtInt(TRUTH.total)}) zamiast ${fmtInt(e.rows)} wierszy; błędy to ${share(e.weightedShare)} zdarzeń zamiast ${share(e.naiveShare)}. W każdym zapytaniu \`COUNT(*)\` zamieniamy na \`SUM(1 / szansa)\`, a \`AVG(x)\` na \`SUM(x / szansa) / SUM(1 / szansa)\`.`;
    },
    formulas: (s, env) => steps[idx('suma')].formulas!(s, env),
    why: `Odpowiedź na pytanie: wczoraj było ok. ${fmtInt(TRUTH.total)} zdarzeń (nie ${fmtInt(EXP.rows)}), a błędy to ok. ${share(TRUTH.share)} (nie ${fmtPct(EXP.naiveShare, 1)}). Przepis do raportu działa, póki szansa jest zapisana przy każdym wierszu.`,
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '5.9', title: 'Ile zdarzeń było naprawdę, skoro błędy zapisujemy wszystkie?', part: 5, level: 'rdzeń', requires: ['5.7'], defaultSeed: DEFAULT_SEED_59,
  question: `Tabela \`${TABLE}\` trzyma ${pctP(P_NORMAL)} zwykłych zdarzeń (interakcje, wejścia do stref) i ${pctP(P_ERROR)} błędów: błędy są rzadkie i chcemy mieć każdy. Wczoraj w tabeli było ${wierszy(EXP.rows)}, z czego ${fmtInt(ERROR_COUNT)} to błędy. Raport liczy: „${fmtInt(EXP.rows)} zdarzeń, błędy to ${fmtPct(EXP.naiveShare, 1)} zdarzeń”. **Ile zdarzeń było naprawdę i jaki naprawdę jest odsetek błędów?**`,
  params: [{ id: 'pN', label: 'Szansa dla zwykłych', help: 'Jaki procent zwykłych zdarzeń zapisuje sampler. Błędy zawsze trafiają do tabeli.', kind: 'slider', default: 100 * P_NORMAL, values: [...CHANCE_STEPS], format: (v) => `${fmtInt(v)}%` }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

