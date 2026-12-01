import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { ChoiceTask, FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { CRASH, LOAD_E, LOAD_MEDIAN, LOAD_SD, N_NOW, QS, RATE_NOW, TARGET, WEEK_N, Z, fpcRate, marginProp, n0Mean, n0Prop, n0Quantile, roundN, seProp } from './model';
import { chartScene, pct1, pm } from './scene';

const P = (x: number): string => fmtNum(x, 4);
const sec = (x: number): string => fmtFixed(x, 2);

// ───────────── 1. frakcja próbkowania ─────────────

/** Frakcja próbkowania w procentach dla dokładności E: z poprawką albo bez (= liczebność / tydzień). */
export function ratePct(E: number, fpc: boolean): number {
  const n0 = roundN(n0Prop(CRASH, E));
  return 100 * (fpc ? fpcRate(n0, WEEK_N) : n0 / WEEK_N);
}
const N0 = roundN(n0Prop(CRASH, TARGET));
const z1: NumericTask = {
  kind: 'liczbowe', id: '5.20-z1', title: `Frakcja próbkowania dla ±${fmtNum(TARGET * 100, 1)} punktu procentowego`, unit: '%',
  prompt: `Tydzień ma ${fmtInt(WEEK_N)} sesji, odsetek awarii wynosi ok. ${fmtNum(CRASH * 100, 2)}%. **Jaką część sesji tygodnia trzeba losować, żeby dokładność odsetka (±2 błędy standardowe) wynosiła ${pm(TARGET)}?** Podaj w procentach z jednym miejscem po przecinku.`,
  answer: ratePct(TARGET, true), tolerance: 0.3, answerText: pct1(ratePct(TARGET, true) / 100),
  mistakes: [
    { value: ratePct(TARGET, false), tolerance: 0.3, message: `To liczebność bez poprawki na skończoną populację podzielona przez tydzień. Wynik bezpieczny, ale ok. ${fmtInt(Math.round((N0 - roundN(N0 / (1 + N0 / WEEK_N))) / 100) * 100)} sesji za dużo: przy takiej części tygodnia poprawka ma znaczenie.` },
    // ten sam wynik daje wzór bez czwórki: odsetek × (1 − odsetek) / 0,005² = 4 × odsetek × (1 − odsetek) / 0,01²
    { value: ratePct(2 * TARGET, false), tolerance: 0.2, message: `Taki wynik daje wzór bez czwórki (dokładność to 2 błędy standardowe, więc w liczniku stoi 2² = 4) albo dokładność ${fmtNum(200 * TARGET, 1)} punktu procentowego (${fmtNum(2 * TARGET, 3)}) zamiast ${fmtNum(TARGET * 100, 1)} (${fmtNum(TARGET, 3)}). Obie pomyłki dają tę samą liczbę. Brakuje też poprawki na skończoną populację.` },
    { value: ratePct(2 * TARGET, true), tolerance: 0.2, message: `Poprawka jest, ale zabrakło czwórki albo do wzoru trafiła dokładność ${fmtNum(2 * TARGET, 3)} zamiast ${fmtNum(TARGET, 3)}.` },
  ],
  hints: [
    `Zacznij od wzoru na błąd standardowy odsetka i zażądaj, żeby 2 błędy standardowe były równe ${fmtNum(TARGET, 3)}.`,
    `Bez poprawki wychodzi ${fmtInt(N0)} sesji, czyli blisko ${fmtNum(Math.round(N0 / WEEK_N * 10) * 10)}% tygodnia. Przy tak dużej części tygodnia zastosuj poprawkę na skończoną populację.`,
    `potrzebna liczebność = ${Z * Z} × ${P(CRASH)} × ${P(1 - CRASH)} / ${fmtNum(TARGET, 3)}² = ${fmtInt(N0)}; frakcja = 1 / (1 + ${fmtInt(WEEK_N)} / ${fmtInt(N0)}) = ${pct1(ratePct(TARGET, true) / 100)}`,
  ],
  solution: [
    `potrzebna liczebność bez poprawki = ${Z * Z} × odsetek × (1 − odsetek) / dokładność² = ${Z * Z} × ${P(CRASH)} × ${P(1 - CRASH)} / ${fmtNum(TARGET, 3)}² = ${fmtInt(N0)}`,
    `frakcja próbkowania = 1 / (1 + sesji w tygodniu / potrzebna liczebność) = 1 / (1 + ${fmtInt(WEEK_N)} / ${fmtInt(N0)}) = ${pct1(ratePct(TARGET, true) / 100)}`,
  ],
  explanation: `Bez poprawki trzeba by ${pct1(ratePct(TARGET, false) / 100)} tygodnia. Poprawka uwzględnia, że próba wyczerpuje spory kawałek tygodnia, i obniża frakcję do ${pct1(ratePct(TARGET, true) / 100)}.`,
  samples: { correct: fmtNum(ratePct(TARGET, true), 1), wrong: fmtNum(ratePct(TARGET, false), 1) },
};

// ───────────── 2. predykcja: prawo pierwiastka ─────────────

const N_SMALL = 500, GAIN = 4, M_SMALL = marginProp(CRASH, N_SMALL), M_GOAL = M_SMALL / GAIN;
export const Z2_TRUTH = N_SMALL * GAIN ** 2;
export function z2Verdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(g - 4 * N_SMALL) <= N_SMALL * 0.4) return 'daleko'; // „4 razy dokładniej = 4 razy więcej”
  const r = g / Z2_TRUTH;
  return r >= 0.95 && r <= 1.05 ? 'trafione' : r >= 0.7 && r <= 1.4 ? 'blisko' : 'daleko';
}
const z2: PredictTask = {
  kind: 'predykcja', id: '5.20-z2', title: 'Ile sesji do czterech razy lepszej dokładności',
  prompt: `Próba ${fmtInt(N_SMALL)} sesji daje dokładność odsetka awarii ${pm(M_SMALL)} (znacznik na scenie). **Ile sesji potrzeba, żeby dokładność była ${GAIN} razy lepsza, czyli ok. ${pm(M_GOAL)}** (pozioma kreska)? Wpisz liczbę.`,
  input: { type: 'number', min: 0, max: 100_000, step: 1, unit: 'sesji', format: (v) => fmtInt(v) },
  hints: [
    'Porównaj, ile razy lepsza ma być dokładność.',
    'Liczba sesji stoi we wzorze pod pierwiastkiem. Odwróć to: jak musi urosnąć liczba sesji, żeby pierwiastek z niej urósł tyle razy, ile ma się poprawić dokładność?',
    `${GAIN} razy lepsza dokładność → ${GAIN}² = ${GAIN ** 2} razy więcej sesji: ${fmtInt(N_SMALL)} × ${GAIN ** 2} = ${fmtInt(Z2_TRUTH)}`,
  ],
  explanation: `${GAIN} razy lepsza dokładność wymaga ${GAIN}² = ${GAIN ** 2} razy więcej sesji: ${fmtInt(N_SMALL)} × ${GAIN ** 2} = ${fmtInt(Z2_TRUTH)}.`,
  demo: {
    params: [],
    init: () => ({}),
    view: () => chartScene({ curves: 1, target: M_GOAL, marks: [{ key: 'm500', n: N_SMALL, margin: M_SMALL, text: `${fmtInt(N_SMALL)}: ${pm(M_SMALL)}` }], caption: 'Krzywa przerywana: dokładność bez poprawki. Kreska: dokładność, do której chcemy dojść.' }),
  },
  reveal: (answer) => {
    const g = Number(answer), verdict = z2Verdict(g);
    const comment = verdict === 'trafione' ? 'Tak: dokładność 4 razy lepsza to 4² = 16 razy więcej sesji.'
      : Math.abs(g - 4 * N_SMALL) <= N_SMALL * 0.4 ? 'Kusi „4 razy dokładniej = 4 razy więcej sesji”. Ale liczba sesji stoi pod pierwiastkiem: 4 razy więcej daje tylko 2 razy lepszą dokładność.'
        : verdict === 'blisko' ? 'Blisko. Policz dokładnie: ile razy lepsza dokładność, do kwadratu.'
          : 'Daleko. Dokładność rośnie jak pierwiastek z liczby sesji, więc liczba sesji rośnie jak kwadrat poprawy dokładności.';
    return { truthText: fmtInt(Z2_TRUTH), verdict, comment };
  },
  samples: { correct: Z2_TRUTH, wrong: 4 * N_SMALL },
};

// ───────────── 3. średni czas ładowania ─────────────

export const Z3 = { answer: roundN(n0Mean(LOAD_SD, LOAD_E)), noFour: LOAD_SD ** 2 / LOAD_E ** 2, noSquares: (Z * Z * LOAD_SD) / LOAD_E };
const z3: NumericTask = {
  kind: 'liczbowe', id: '5.20-z3', title: 'Ile sesji dla średniego czasu ładowania', unit: 'sesji',
  prompt: `Czas ładowania strefy ma odchylenie ${fmtFixed(LOAD_SD, 3)} s. **Ile sesji trzeba, żeby średni czas ładowania znać z dokładnością ±${sec(LOAD_E)} s (±2 błędy standardowe)?**`,
  answer: Z3.answer, tolerance: 5, answerText: fmtCount(Z3.answer, 'sesja', 'sesje', 'sesji'),
  mistakes: [
    { value: Z3.noFour, tolerance: 5, message: 'Brakuje czwórki: tak wychodzi, gdy dokładność to 1 błąd standardowy, a ma być 2 (2² = 4).' },
    { value: Z3.noSquares, tolerance: 5, message: 'Odchylenie i dokładność trzeba podnieść do kwadratu: błąd standardowy ma liczbę sesji pod pierwiastkiem.' },
  ],
  hints: [
    'Błąd standardowy średniej to odchylenie / pierwiastek z liczby sesji, a dokładność to 2 takie błędy.',
    `Z równania 2 × ${fmtFixed(LOAD_SD, 3)} / √liczebność = ${sec(LOAD_E)} wyznacz liczebność: podnieś obie strony do kwadratu.`,
    `liczebność = 4 × ${fmtFixed(LOAD_SD, 3)}² / ${sec(LOAD_E)}² = 4 × ${fmtFixed(LOAD_SD ** 2, 4)} / ${fmtFixed(LOAD_E ** 2, 4)} = ${fmtInt(Z3.answer)}`,
  ],
  solution: [`potrzebna liczebność = 4 × odchylenie² / dokładność² = 4 × ${fmtFixed(LOAD_SD, 3)}² / ${sec(LOAD_E)}² = 4 × ${fmtFixed(LOAD_SD ** 2, 4)} / ${fmtFixed(LOAD_E ** 2, 4)} = ${fmtInt(Z3.answer)}`],
  explanation: `Kilkaset sesji wystarcza dla średniej. Dla p99 przy tej samej dokładności trzeba kilkadziesiąt razy więcej.`,
  samples: { correct: fmtInt(Z3.answer), wrong: fmtInt(Math.round(Z3.noFour)) },
};

// ───────────── 4. która metryka najdroższa ─────────────

const nQ = (q: number): number => roundN(n0Quantile(q, LOAD_E));
const z4: ChoiceTask = {
  kind: 'wybor', id: '5.20-z4', title: 'Najdroższa metryka raportu',
  prompt: `Czas ładowania strefy ma rozkład logarytmiczno-normalny (mediana ${fmtNum(LOAD_MEDIAN)} s, długi prawy ogon). **Która metryka wymaga najwięcej sesji przy dokładności ±${sec(LOAD_E)} s?**`,
  options: [
    { id: 'a', text: 'średnia', correct: false, why: `Kusi, bo średnia „czuje” każdą wartość, także długie ładowania. Ale uśrednianie tłumi przypadek: potrzeba tylko ${fmtInt(Z3.answer)} sesji.` },
    { id: 'b', text: 'mediana', correct: false, why: `Kusi, bo mediana bywa mniej stabilna niż średnia. I rzeczywiście trzeba jej trochę więcej (${fmtInt(nQ(QS[0]))} wobec ${fmtInt(Z3.answer)}), ale to ta sama skala.` },
    { id: 'c', text: 'p95', correct: false, why: `Kusi jako „skrajna” metryka i rzeczywiście jest droga: ${fmtCount(nQ(QS[1]), 'sesja', 'sesje', 'sesji')}. Ale jest jeszcze dalszy ogon.` },
    { id: 'd', text: 'p99', correct: true, why: `Tak: ${fmtCount(nQ(QS[2]), 'sesja', 'sesje', 'sesji')}. W ogonie wartości są rzadkie i rozstrzelone, więc percentyl skacze najbardziej.` },
  ],
  hints: [
    'Pomyśl, gdzie wartości leżą gęsto, a gdzie rzadko.',
    'Im rzadziej leżą wartości wokół miary, tym bardziej skacze ona między próbami.',
    `średnia ${fmtInt(Z3.answer)}, mediana ${fmtInt(nQ(QS[0]))}, p95 ${fmtInt(nQ(QS[1]))}, p99 ${fmtCount(nQ(QS[2]), 'sesja', 'sesje', 'sesji')}`,
  ],
  explanation: `p99 potrzebuje ${krotnie(nQ(QS[2]) / Z3.answer, 0)} więcej sesji niż średnia.`,
  samples: { correct: ['d'], wrong: ['c'] },
};

// ───────────── 5. znajdź błąd ─────────────

const SE_NOW = seProp(CRASH, N_NOW, WEEK_N), SE_10 = seProp(CRASH, 2 * N_NOW, WEEK_N);
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '5.20-z5', title: 'Dwa razy dokładniej',
  context: `Obecnie zapisujemy ${fmtPct(RATE_NOW)} sesji tygodnia (${fmtInt(N_NOW)}), błąd standardowy odsetka awarii to ok. ${fmtFixed(SE_NOW * 100, 1)} punktu procentowego.`,
  prompt: 'Wskaż błędne fragmenty rozumowania.',
  segments: [
    { id: 's1', text: 'Chcemy dwa razy dokładniejszego odsetka awarii,', isError: false, why: 'Cel jest w porządku: tak brzmi wymaganie.' },
    { id: 's2', text: `więc podwajamy frakcję próbkowania z ${fmtPct(RATE_NOW)} do ${fmtPct(2 * RATE_NOW)},`, isError: true, why: `Podwojenie danych zmniejsza błąd tylko √2 razy. Dwa razy mniejszy błąd wymaga 4 razy więcej sesji.` },
    { id: 's3', text: `co da błąd ${fmtFixed(SE_NOW * 50, 1)} punktu procentowego zamiast ${fmtFixed(SE_NOW * 100, 1)},`, isError: true, why: `Przy ${fmtPct(2 * RATE_NOW)} błąd spada z ${fmtFixed(SE_NOW * 100, 2)} do ok. ${fmtFixed(SE_10 * 100, 2)} punktu procentowego, a nie do połowy.` },
    { id: 's4', text: 'a przy okazji z tych samych danych podamy p99 czasu ładowania z tą samą dokładnością co średnią.', isError: true, why: `p99 potrzebuje ok. ${krotnie(nQ(QS[2]) / Z3.answer, 0)} więcej sesji niż średnia przy tej samej dokładności.` },
  ],
  correctReasoning: `Dwa razy dokładniej = 4 razy więcej sesji: z ${fmtPct(RATE_NOW)} do ${fmtPct(4 * RATE_NOW)} (z poprawką na tydzień wystarczy nieco mniej). p99 trzeba liczyć osobnym wzorem albo z pełnych danych.`,
  hints: [
    'Sprawdź, jak błąd standardowy zależy od liczby sesji.',
    'Liczba sesji stoi pod pierwiastkiem. A percentyle mają własny wzór na liczebność.',
    `${fmtPct(2 * RATE_NOW)} tygodnia: błąd ${fmtFixed(SE_10 * 100, 2)} punktu procentowego, nie ${fmtFixed(SE_NOW * 50, 2)}; p99 wymaga ${fmtInt(nQ(QS[2]))} sesji wobec ${fmtInt(Z3.answer)} dla średniej.`,
  ],
  explanation: 'Dwa błędy: liniowe myślenie o liczbie sesji i przenoszenie dokładności średniej na percentyl.',
  samples: { correct: ['s2', 's3', 's4'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
