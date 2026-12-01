import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  ARPDAU, DEFAULT_SEED_X, EXTRA_DAYS, HORIZON, STEP_CFG, TODAY, YEAR, defaultRun, ltvInterval, ltvOf, naiveAverage, powerSum, widthRatio, worldFor,
} from './model';
import { LEG_DATA, sceneOf, zl } from './scene';

export const PREDICT_WIDTH = '14.8-z3';

// ───────────────────────────── zadanie 1: studium ─────────────────────────────

const S_A = 0.35, S_PRICE = 0.2, S_B = 0.5, S_LO = 0.45, S_HI = 0.55, LAST = HORIZON - 1;
const sumRounded = (b: number): number => Math.round(powerSum(b, LAST) * 100) / 100;
const daysAt = (b: number): number => 1 + S_A * sumRounded(b);
const ltvAt = (b: number): number => S_PRICE * daysAt(b);
const SUM_MID = sumRounded(S_B), DAYS_MID = daysAt(S_B), LTV_MID = ltvAt(S_B);

const z1a: NumericTask = {
  kind: 'liczbowe', id: '14.8-z1a', title: `Dni aktywne w dniach 0–${LAST}`, unit: 'dnia',
  prompt: `Krzywa retencji dopasowana do ${fmtCount(TODAY, 'dnia', 'dni', 'dni')} danych to **retencja dnia = ${fmtNum(S_A)} × dzień^(−${fmtNum(S_B)})** (dzień liczony od startu, dla dni od 1). Dzień 0 ma retencję 100%. Przychód aktywnego gracza to ${zl(S_PRICE)} dziennie. Suma wartości dzień^(−${fmtNum(S_B)}) po dniach 1–${LAST} wynosi ${fmtNum(SUM_MID)}. **Ile dni aktywnych ma średnio gracz w dniach 0–${LAST}?**`,
  answer: DAYS_MID, tolerance: 0.05, answerText: `${fmtFixed(DAYS_MID, 2)} dnia`,
  mistakes: [
    { value: S_A * SUM_MID, message: `Do rachunku weszły tylko dni 1–${LAST}. Dzień 0 to pierwsza sesja gracza i jest w nim aktywny na pewno, więc też jest dniem aktywnym.` },
    { value: 1 + SUM_MID, message: `Suma dzień^(−${fmtNum(S_B)}) opisuje tylko kształt krzywej. Retencja to ten kształt pomnożony przez poziom krzywej.` },
  ],
  hints: [
    `Dzień 0 liczy się osobno od dni 1–${LAST}.`,
    `W dniach 1–${LAST} retencję dostajesz, mnożąc sumę podaną w treści przez ${fmtNum(S_A)}. Do tego dochodzi dzień 0.`,
    `dni aktywne = 1 + ${fmtNum(S_A)} × ${fmtNum(SUM_MID)} = 1 + ${fmtFixed(S_A * SUM_MID, 3)} = ${fmtFixed(DAYS_MID, 3)}`,
  ],
  solution: [`dni aktywne = dzień 0 + poziom krzywej × suma = 1 + ${fmtNum(S_A)} × ${fmtNum(SUM_MID)} = 1 + ${fmtFixed(S_A * SUM_MID, 3)} = ${fmtFixed(DAYS_MID, 3)}`],
  explanation: `Dni aktywne to pole pod krzywą retencji: dzień 0 (szansa 1) plus suma szans dni 1–${LAST}.`,
  samples: { correct: fmtFixed(DAYS_MID, 2), wrong: fmtFixed(S_A * SUM_MID, 2) },
};

const z1b: NumericTask = {
  kind: 'liczbowe', id: '14.8-z1b', title: `LTV ${HORIZON} dni`, unit: 'zł',
  prompt: `Przychód aktywnego gracza to ${zl(S_PRICE)} dziennie, a z etapu 1 gracz ma średnio ${fmtFixed(DAYS_MID, 2)} dnia aktywnego w dniach 0–${LAST}. **Ile wynosi wartość gracza po ${HORIZON} dniach (LTV ${HORIZON} dni), w złotych?**`,
  answer: LTV_MID, tolerance: 0.025, answerText: zl(LTV_MID),
  mistakes: [
    { value: DAYS_MID, message: 'To liczba dni aktywnych. Pytanie dotyczy złotych, więc trzeba jeszcze uwzględnić przychód jednego aktywnego dnia.' },
    { value: S_PRICE * S_A * SUM_MID, message: 'Do dni aktywnych nie weszła pierwsza sesja gracza (dzień 0), choć w tym dniu gracz jest aktywny na pewno.' },
  ],
  hints: [
    'Wartość gracza to przychód razem z liczbą dni, w których gracz go przynosi.',
    `Przychód jednego aktywnego dnia to ${zl(S_PRICE)}, a dni aktywnych jest tyle, ile policzyłeś w etapie 1.`,
    `LTV = przychód aktywnego × dni aktywne = ${fmtFixed(S_PRICE, 2)} × ${fmtFixed(DAYS_MID, 2)} = ${fmtFixed(LTV_MID, 2)} zł`,
  ],
  solution: [`LTV ${HORIZON} dni = przychód aktywnego × dni aktywne = ${fmtFixed(S_PRICE, 2)} × ${fmtFixed(DAYS_MID, 2)} = ${fmtFixed(LTV_MID, 2)} zł`],
  explanation: `LTV to dni aktywne razy przychód jednego aktywnego dnia. To najlepsza liczba z krzywej o wykładniku ${fmtNum(S_B)}, ale jeszcze bez niepewności.`,
  samples: { correct: fmtFixed(LTV_MID, 2), wrong: fmtFixed(DAYS_MID, 2) },
};

const REPORT_OK = `LTV ${HORIZON} dni około ${fmtFixed(LTV_MID, 1)} zł, przedział z danych ${fmtFixed(ltvAt(S_HI), 2)}–${fmtFixed(ltvAt(S_LO), 2)} zł; zakłada kształt potęgowy, inny kształt może dać mniej`;
const z1c: ChoiceTask = {
  kind: 'wybor', id: '14.8-z1c', title: 'Co napisać w raporcie',
  prompt: `Bootstrap daje wykładnik w przedziale ${fmtNum(S_LO)}–${fmtNum(S_HI)}. Przy wykładniku ${fmtNum(S_LO)} LTV ${HORIZON} dni wynosi ${zl(ltvAt(S_LO))}, przy wykładniku ${fmtNum(S_HI)} wynosi ${zl(ltvAt(S_HI))} (sumy ${fmtNum(sumRounded(S_LO))} i ${fmtNum(sumRounded(S_HI))}). **Co napisać marketingowi?**`,
  options: [
    { id: 'ok', text: `„${REPORT_OK}”`, correct: true, why: 'Podaje liczbę, przedział z danych i zastrzeżenie, że przedział nie obejmuje niepewności kształtu krzywej.' },
    { id: 'punkt', text: `„LTV ${HORIZON} dni wynosi ${zl(LTV_MID)}”`, correct: false, why: 'Kusi, bo to wynik rachunku. Ale sam punkt nie mówi, jak bardzo możemy się mylić, a zapytano o to wprost.' },
    { id: 'zero', text: `„LTV ${HORIZON} dni jest od 0 do ${zl(ltvAt(S_LO))}”`, correct: false, why: 'Kusi, bo jest ostrożne: na pewno się zmieścimy. Ale nie korzysta z danych, a z danych wynika znacznie węższy przedział.' },
    { id: 'pewne', text: `„LTV ${HORIZON} dni jest na pewno między ${zl(ltvAt(S_HI))} a ${zl(ltvAt(S_LO))}”`, correct: false, why: 'Kusi, bo przedział pochodzi z danych. Ale „na pewno” zakłada, że kształt krzywej jest dobry, a tego bootstrap nie sprawdza.' },
  ],
  hints: [
    'Dobry raport podaje liczbę i mówi, na czym ta liczba się opiera.',
    'Przedział z danych opisuje szum w danych, a nie pewność wyboru krzywej.',
    `Zakres ${zl(ltvAt(S_HI))}–${zl(ltvAt(S_LO))} to skutek zmiany wykładnika w granicach z bootstrapu. Liczba pośrodku to ${zl(LTV_MID)}, ale raport ma pokazać też to zastrzeżenie.`,
  ],
  explanation: 'Wiarygodny raport podaje wartość, przedział z danych i założenie, na którym się opiera. Kształt krzywej to założenie, którego bootstrap nie sprawdza.',
  samples: { correct: ['ok'], wrong: ['punkt'] },
};

const study: Task = {
  kind: 'studium', id: '14.8-z1', title: `Wartość gracza po ${HORIZON} dniach z przedziałem`,
  prompt: `Policz wartość gracza po ${HORIZON} dniach i powiedz, jak bardzo można ją podważyć.`,
  intro: `Krzywa retencji dopasowana do ${fmtCount(TODAY, 'dnia', 'dni', 'dni')} danych to ${fmtNum(S_A)} × dzień^(−${fmtNum(S_B)}), a przychód aktywnego gracza to ${zl(S_PRICE)} dziennie. Bootstrap daje wykładnik w przedziale ${fmtNum(S_LO)}–${fmtNum(S_HI)}, przy czym poziom krzywej (${fmtNum(S_A)}) zostaje stały. Przejdź trzy etapy: dni aktywne, LTV, raport.`,
  hints: ['Idź etapami: najpierw dni aktywne, potem złotówki, na końcu uczciwy raport.', 'Każdy etap korzysta z wyniku poprzedniego.', `LTV = ${fmtFixed(S_PRICE, 2)} × (1 + ${fmtNum(S_A)} × suma) dla sum z etapów.`],
  explanation: 'LTV to przychód aktywnego razy dni aktywne. Zmiana wykładnika w granicach niepewności przesuwa wynik, a kształt krzywej to osobne założenie.',
  stages: [z1a, z1b, z1c],
};

// ───────────────────────────── zadanie 2: pięć sztuk ręcznie ─────────────────────────────

const Z2_RET = [1, 0.5, 0.3, 0.2] as const, Z2_PRICE = 0.3;
const Z2_SUM = Z2_RET.reduce((a, b) => a + b, 0), Z2_LTV = Z2_PRICE * Z2_SUM;
const z2Demo: Demo<null> = {
  params: [], init: () => null,
  view: () => sceneOf({ w: null, today: TODAY, xMax: Z2_RET.length, compact: true, centerTicks: true, area: { fn: (t) => Z2_RET[t] ?? 0, days: Z2_RET.length, opacity: 0.7, labels: true }, caption: 'Słupek to szansa gry w danym dniu od startu. Dzień 0 ma 100%, więc jego słupek jest ucięty u góry.' }),
};
const z2: NumericTask = {
  kind: 'liczbowe', id: '14.8-z2', title: 'LTV z czterech dni', unit: 'zł',
  prompt: `Retencja: ${Z2_RET.map((r, i) => `dzień ${i} to ${fmtPct(r)}`).join(', ')}, potem nikt nie gra. Przychód aktywnego gracza to ${zl(Z2_PRICE)} dziennie. **Ile wynosi wartość gracza (LTV)?**`,
  answer: Z2_LTV, tolerance: 0.005, answerText: zl(Z2_LTV),
  mistakes: [
    { value: Z2_PRICE * (Z2_SUM - Z2_RET[0]), message: 'Brakuje dnia 0. Pierwsza sesja gracza to dzień, w którym jest aktywny na pewno.' },
    { value: (Z2_PRICE * (Z2_SUM - Z2_RET[0])) / (Z2_RET.length - 1), message: `To średnia retencja dni 1–${Z2_RET.length - 1} razy przychód. LTV to suma po dniach, a nie średnia, i obejmuje też dzień 0.` },
    { value: Z2_SUM, message: 'To liczba dni aktywnych. Pytanie dotyczy złotych, więc trzeba jeszcze pomnożyć przez przychód aktywnego.' },
  ],
  hints: [
    'LTV to przychód aktywnego razy suma szans gry po wszystkich dniach.',
    `Dni z szansą większą od zera jest ${Z2_RET.length}, łącznie z dniem 0. Najpierw dodaj ich szanse.`,
    `LTV = przychód × suma retencji = ${fmtFixed(Z2_PRICE, 2)} × (${Z2_RET.map((r) => fmtNum(r)).join(' + ')}) = ${fmtFixed(Z2_PRICE, 2)} × ${fmtFixed(Z2_SUM, 1)} = ${fmtFixed(Z2_LTV, 2)} zł`,
  ],
  solution: [`LTV = przychód aktywnego × suma retencji = ${fmtFixed(Z2_PRICE, 2)} × (${Z2_RET.map((r) => fmtNum(r)).join(' + ')}) = ${fmtFixed(Z2_PRICE, 2)} × ${fmtFixed(Z2_SUM, 1)} = ${fmtFixed(Z2_LTV, 2)} zł`],
  explanation: 'Wartość gracza to pole pod krzywą retencji razy przychód jednego aktywnego dnia. Dzień 0 jest pełnym dniem pola.',
  demo: z2Demo,
  samples: { correct: fmtFixed(Z2_LTV, 2), wrong: fmtFixed(Z2_PRICE * (Z2_SUM - Z2_RET[0]), 2) },
};

// ───────────────────────────── zadanie 3: predykcja ─────────────────────────────

type RunState = ReturnType<typeof defaultRun>;
type WidthId = 'wcale' | 'wyraznie' | 'zero';
const WIDE = 0.8, NARROW = 0.3, DAY_CHECK = 25;
const classOf = (ratio: number): WidthId => (ratio > WIDE ? 'wcale' : ratio < NARROW ? 'zero' : 'wyraznie');
const FIRST_PREDICTED = TODAY, LATER_FIRST_PREDICTED = TODAY + EXTRA_DAYS;

const widthDemo: Demo<RunState> = {
  params: [],
  init: (env) => defaultRun(env),
  view: (s) => {
    const w = widthRatio(s.now, s.later);
    return sceneOf({
      w: null, today: TODAY + EXTRA_DAYS, xMax: HORIZON, compact: true, counts: s.later.counts,
      bands: [
        { key: 'pas', params: s.now.boot.power, model: 'power', color: 'orangeSoft', opacity: 0.8, to: HORIZON - 1 },
        { key: 'pas2', params: s.later.boot.power, model: 'power', color: 'blue', opacity: 0.55, to: HORIZON - 1, z: 0.02 },
      ],
      legend: [LEG_DATA, { text: `▮ pas dziś (dni 1–${TODAY - 1})`, color: 'orange' }, { text: '▮ pas po dodatkowych dniach', color: 'blue' }],
      lines: ['szerokość przedziału', `dziś ${zl(w.before)}`, `potem ${zl(w.after)}`],
      caption: `Pomarańczowy pas: wnioski z dni 1–${TODAY - 1}. Niebieski pas: ci sami gracze po dodatkowych dniach obserwacji.`,
    });
  },
};

const predictWidth: PredictTask = {
  kind: 'predykcja', id: PREDICT_WIDTH, title: 'Przedział po dłuższej obserwacji',
  prompt: `Ci sami ${fmtCount(STEP_CFG.perDay * STEP_CFG.cohorts, 'gracz', 'graczy', 'graczy')}, ale czekamy ${fmtCount(EXTRA_DAYS, 'dzień', 'dni', 'dni')} dłużej: najstarsza kohorta ma wtedy ${TODAY + EXTRA_DAYS - 1} dni. Dopasowujemy krzywą potęgową od nowa i liczymy przedział bootstrapowy LTV ${HORIZON} dni. **Jak zmieni się szerokość tego przedziału?**`,
  input: { type: 'choice', options: [
    { id: 'wcale', text: `prawie wcale: zostanie ponad ${fmtPct(WIDE)} obecnej szerokości` },
    { id: 'wyraznie', text: `zwęzi się wyraźnie: zostanie od ${fmtPct(NARROW)} do ${fmtPct(WIDE)} obecnej szerokości` },
    { id: 'zero', text: `spadnie prawie do zera: zostanie mniej niż ${fmtPct(NARROW)}` },
  ] },
  hints: [
    'Zastanów się, które dni z horyzontu będą wtedy zmierzone, a które nadal przewidziane.',
    `Dziś mierzymy dni 1–${TODAY - 1}, a przewidujemy dni ${FIRST_PREDICTED}–${HORIZON - 1}. Po dodatkowych dniach mierzymy dni 1–${LATER_FIRST_PREDICTED - 1}.`,
    `Przewidywanych dni jest wtedy ${HORIZON - LATER_FIRST_PREDICTED} zamiast ${HORIZON - FIRST_PREDICTED}, czyli o połowę mniej, i każdy dzień opiera się na większej liczbie graczy. Przedział nie zniknie, bo przyszłe dni i tak są przewidywaniem.`,
  ],
  explanation: 'Dłuższa obserwacja zamienia przewidywanie w pomiar: mniej dni trzeba przewidywać, a każdy zmierzony dzień opiera się na większej liczbie graczy.',
  demo: widthDemo,
  reveal: (answer, state) => {
    const s = state as RunState, w = widthRatio(s.now, s.later), cls = classOf(w.ratio);
    const comment: Record<WidthId, string> = {
      wyraznie: 'Dobrze. Dłuższa obserwacja zamienia przewidywanie w pomiar. Przy okazji maleje też różnica między kształtami krzywych, bo więcej dni leży w danych.',
      wcale: 'Kusi, bo graczy jest tyle samo. Ale to nie liczba graczy decyduje o szerokości, tylko to, ile dni horyzontu jest zmierzonych, a ile przewidzianych. Tych drugich jest wtedy o połowę mniej.',
      zero: 'Przedział nie znika, bo reszta horyzontu nadal jest przewidywaniem, a bootstrap wciąż zmienia graczy w próbie.',
    };
    return {
      truthText: `szerokość przedziału spadła z ${fmtFixed(w.before, 3)} zł do ${fmtFixed(w.after, 3)} zł, czyli do ${fmtPct(Number(w.after.toFixed(3)) / Number(w.before.toFixed(3)))} obecnej`,
      verdict: String(answer) === cls ? 'trafione' : 'daleko', comment: comment[String(answer) as WidthId] ?? comment.wyraznie,
    };
  },
  samples: { correct: 'wyraznie', wrong: 'wcale' },
};

// ───────────────────────────── zadanie 4: znajdź błąd ─────────────────────────────

const REF = defaultRun(makeEnv(DEFAULT_SEED_X, {}));
const refWorld = worldFor(makeEnv(DEFAULT_SEED_X, {}));
const R_YEAR = ltvOf(REF.now.power!, YEAR, ARPDAU), [R_LO, R_HI] = ltvInterval(REF.now.boot.power, 'power', YEAR, ARPDAU);
const R_EXP_YEAR = ltvOf(REF.now.exp!, YEAR, ARPDAU), R_30 = ltvOf(REF.now.power!, 30, ARPDAU), R_NAIVE = naiveAverage(refWorld, TODAY, ARPDAU).mean;

const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.8-z4', title: 'Raport o LTV',
  prompt: 'Analityk przedstawił wnioski z dopasowania krzywej retencji. **Zaznacz fragmenty, które są błędne.**',
  context: `Dane: ${fmtCount(STEP_CFG.perDay * STEP_CFG.cohorts, 'gracz', 'graczy', 'graczy')} z ostatnich ${TODAY} dni, najstarsza kohorta ma ${TODAY - 1} dni. Liczby pochodzą z losowania o ziarnie domyślnym.`,
  segments: [
    { id: 's1', text: `Retencję dnia ${DAY_CHECK} liczyliśmy tylko z kohort, które przeżyły już ${DAY_CHECK} dni.`, isError: false, why: 'Dobrze. Każdy dzień liczymy z graczy, którzy mogli w nim być aktywni, czyli widać ich co najmniej do tego dnia.' },
    { id: 's2', text: `Krzywą potęgową dopasowaliśmy do dni 1–${TODAY - 1} z wagami równymi liczbie obserwowanych graczy.`, isError: false, why: 'Dobrze. Dalekie dni opierają się na garstce graczy, więc dostają mniejszą wagę niż dni bliskie startu.' },
    { id: 's3', text: `LTV roczne: ${zl(R_YEAR)}, przedział bootstrapowy ${fmtFixed(R_LO, 2)}–${fmtFixed(R_HI, 2)} zł, więc gracz na pewno przyniesie w roku co najmniej ${fmtFixed(R_LO, 1)} zł.`, isError: true, why: `Przedział bootstrapowy mierzy szum danych, a nie wybór kształtu krzywej. Krzywa wykładnicza, dopasowana do tych samych dni równie dobrze, daje w tym losowaniu ${zl(R_EXP_YEAR)}.` },
    { id: 's4', text: `Średni przychód graczy do dziś (${zl(R_NAIVE)}) jest niższy niż nasze ${zl(R_30)} za ${fmtCount(30, 'dzień', 'dni', 'dni')}, więc prognoza jest zawyżona.`, isError: true, why: 'Te liczby są nieporównywalne. Średnia do dziś obejmuje młode kohorty, które mają za sobą po kilka dni, więc mierzy długość obserwacji, a nie wartość gracza.' },
  ],
  correctReasoning: `Retencję każdego dnia liczymy z graczy, którzy ten dzień przeżyli, i dopasowujemy krzywą z wagami. LTV roczne to ${zl(R_YEAR)} z przedziałem ${fmtFixed(R_LO, 2)}–${fmtFixed(R_HI, 2)} zł, ale pod warunkiem kształtu potęgowego; przy krzywej wykładniczej wychodzi ${zl(R_EXP_YEAR)}, więc uczciwy raport podaje oba. Średniej do dziś nie porównujemy z LTV ${fmtCount(30, 'dnia', 'dni', 'dni')}: młode kohorty nie miały jeszcze kiedy zagrać.`,
  hints: [
    'Dwa fragmenty są poprawne. Szukaj tych, które wyciągają zbyt mocny wniosek albo porównują liczby z różnych źródeł.',
    'Jeden z błędnych fragmentów ufa przedziałowi bootstrapowemu bez pytania, czy kształt krzywej jest dobry.',
    `Fragment trzeci: przedział mierzy szum, a krzywa wykładnicza daje ${zl(R_EXP_YEAR)}. Fragment czwarty: średnia do dziś (${zl(R_NAIVE)}) zawiera młode kohorty, więc nie jest porównywalna z LTV po ${fmtCount(30, 'dniu', 'dniach', 'dniach')}.`,
  ],
  explanation: 'Dwa pierwsze fragmenty opisują poprawną procedurę. Dwa ostatnie mylą szum danych z całą niepewnością i porównują średnią z uciętych danych z wartością po ustalonym horyzoncie.',
  samples: { correct: ['s3', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [study, z2, predictWidth, z4];
