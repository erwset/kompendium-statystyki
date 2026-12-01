/**
 * Lekcja 8.E1 — zadania: trzy stałe (chi-kwadrat ręcznie dla tras patrolu, znajdź błąd w notatce o reprezentatywności,
 * odrodzenia w tej samej strefie) + predykcja stopni swobody (plansza 2) + dobierz metodę. Liczby liczone ze stałych.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { MethodTask, PredictTask, Task } from '../../engine/types';
import { chiSquareGoodnessOfFit } from '../../stats/htest';
import {
  ALPHA,
  MIN_EXPECTED,
  POP_HW,
  RESPAWN_VALUES,
  ROUTES,
  SAMPLE_HW,
  SHARES,
  TASK_N,
  TASK_THRESHOLD,
  TASK_WORLDS,
  TUNNEL_FIT,
  ZONE_IDS,
  expectedOf,
  respawnRates,
  total,
  tunnelP,
  tunnelTest,
} from './model';

// ───────────────────────────── stałe 1: chi-kwadrat ręcznie ─────────────────────────────

const R1 = chiSquareGoodnessOfFit(ROUTES);
const N1 = total(ROUTES);
const E1 = N1 / ROUTES.length;
const sq1 = ROUTES.map((o) => (o - E1) ** 2);
const byHandSum = sq1.map((s) => `${fmtInt(s)} / ${fmtInt(E1)}`).join(' + ');

const byHand = byHandTask({
  id: '8.E1-z1',
  title: 'Trasy patrolu w Arenie',
  prompt: `Generator wybiera jedną z ${fmtInt(ROUTES.length)} tras patrolu przeciwnika w Arenie, każdą z szansą 1 / ${fmtInt(ROUTES.length)}. W ${fmtInt(N1)} losowaniach trasy wypadły: ${ROUTES.map((v) => fmtInt(v)).join(' / ')}. Policz chi-kwadrat zgodności z równymi udziałami.`,
  result: R1,
  digits: 2,
  tolerance: 0.05,
  solution: [
    `Oczekiwane na trasę: ${fmtInt(N1)} / ${fmtInt(ROUTES.length)} = ${fmtInt(E1)}.`,
    `Różnice: ${ROUTES.map((o) => fmtInt(o - E1)).join(', ')}; kwadraty: ${sq1.map((s) => fmtInt(s)).join(', ')}.`,
    `chi-kwadrat = ${byHandSum} = ${fmtFixed(R1.statistic, 2)}.`,
    `Stopnie swobody: ${fmtInt(ROUTES.length)} − 1 = ${fmtInt(R1.df ?? NaN)}, p = ${fmtFixed(R1.pValue, 2)} — nic niezwykłego.`,
  ],
  mistakes: [
    { value: total(sq1), message: 'To suma kwadratów różnic. Każdy kwadrat trzeba jeszcze podzielić przez oczekiwane.' },
    { value: total(ROUTES.map((o) => o - E1)), message: 'Różnice bez kwadratu znoszą się do zera. Najpierw podnieś każdą do kwadratu.' },
    { value: total(sq1) / N1, message: 'Kwadraty podzielone przez liczbę wszystkich losowań. Dzielimy przez oczekiwane w kategorii.' },
  ],
  hints: [
    'Oczekiwane: wszystkie losowania podzielone po równo na trasy.',
    `Kwadraty różnic: ${sq1.map((s) => fmtInt(s)).join(', ')}.`,
    `${byHandSum} = ${fmtFixed(R1.statistic, 2)}`,
  ],
  explanation: `Każda trasa ma oczekiwane ${fmtInt(E1)}. Chi-kwadrat ${fmtFixed(R1.statistic, 2)} przy ${fmtInt(R1.df ?? NaN)} stopniach swobody daje p = ${fmtFixed(R1.pValue, 2)} — takie rozrzuty idealny generator daje często.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const SAMPLE_FRACTION = 0.05;
const N2 = total(SAMPLE_HW);
const E2 = expectedOf(SAMPLE_HW, POP_HW);
const R2 = chiSquareGoodnessOfFit(SAMPLE_HW, POP_HW);
const HW = ['słaby', 'średni', 'mocny'];

const findError = findErrorTask({
  id: '8.E1-z2',
  context: `Notatka analityka: czy próba ${fmtPct(SAMPLE_FRACTION)} sesji jest reprezentatywna?`,
  segments: [
    { text: `Skład sprzętu w próbie ${fmtPct(SAMPLE_FRACTION)}: ${SAMPLE_HW.map((v) => fmtInt(v)).join(' / ')} sesji (${HW.join(' / ')}) przy udziałach całości ${POP_HW.map((p) => fmtPct(p)).join(' / ')}.`, isError: false, why: 'Dobrze: udziały całości są znane z góry, a próba daje zaobserwowane liczebności.' },
    { text: 'Oczekiwane policzyłem z udziałów w samej próbie.', isError: true, why: `Wtedy oczekiwane równają się zaobserwowanym i chi-kwadrat wynosi 0 przy każdych danych. Udziały muszą pochodzić z całości: ${POP_HW.map((p, i) => `${fmtInt(N2)} × ${fmtNum(p)} = ${fmtInt(E2[i])}`).join(', ')}.` },
    { text: `Chi-kwadrat ${fmtFixed(R2.statistic, 2)} z ${fmtInt(R2.df ?? NaN)} stopniami swobody.`, isError: false, why: `Dobrze: ${fmtInt(SAMPLE_HW.length)} − 1 = ${fmtInt(R2.df ?? NaN)}, bo z próby nic nie szacowano.` },
    { text: `p = ${fmtFixed(R2.pValue, 2)}, więc próba jest reprezentatywna pod każdym względem.`, isError: true, why: 'Zgodność składu sprzętu nie mówi nic o cechach, których nie sprawdzono (zob. 5.23), a brak alarmu nie dowodzi braku różnicy (pułapka 1).' },
  ],
  correctReasoning: `Oczekiwane z udziałów całości: ${E2.map((e) => fmtInt(e)).join(' / ')}; chi-kwadrat ${fmtFixed(R2.statistic, 2)} przy ${fmtInt(R2.df ?? NaN)} stopniach swobody, p = ${fmtFixed(R2.pValue, 2)} — skład sprzętu nie odbiega wyraźnie od całości. O innych cechach próby ten test nic nie mówi.`,
  hints: ['Skąd biorą się oczekiwane liczebności?', 'O czym mówi zgodność jednej cechy próby z całością?', `Oczekiwane z całości: ${E2.map((e) => fmtInt(e)).join(' / ')}; wniosek dotyczy tylko składu sprzętu.`],
  explanation: 'Dwa skróty: oczekiwane wzięte z tych samych danych (test traci sens) i brak alarmu dla jednej cechy czytany jako reprezentatywność we wszystkim.',
});

// ───────────────────────────── stałe 3: odrodzenia ─────────────────────────────

const breakAssumption = breakAssumptionTask({
  id: '8.E1-z3',
  title: 'Złam założenie: powielone starty',
  prompt: `Generator jest idealny (udziały ze specyfikacji), w logu ${fmtInt(TASK_N)} startów. Po jednym losowaniu gracz odradza się kilka razy w tej samej strefie (suwak), a każde odrodzenie trafia do logu jako start. **Znajdź najmniejszą liczbę odrodzeń, przy której test alarmuje (p < ${fmtNum(ALPHA)}) w ponad połowie światów.**`,
  param: { id: 'odrodzenia', label: 'odrodzeń po jednym losowaniu', values: RESPAWN_VALUES, format: (v) => fmtInt(v) },
  rates: (env) => respawnRates(env),
  threshold: TASK_THRESHOLD,
  pick: 'smallest',
  expected: 3,
  worlds: TASK_WORLDS,
  rateName: `alarmy testu (p < ${fmtNum(ALPHA)})`,
  hints: [
    `Przy ${fmtInt(RESPAWN_VALUES[0])} odrodzeniu każdy start to osobne losowanie — test alarmuje w ok. ${fmtPct(ALPHA)} światów.`,
    'Przy kilku odrodzeniach każda różnica od oczekiwanych jest powielona, więc chi-kwadrat rośnie mniej więcej tyle razy, ile odrodzeń.',
    `Przejście leży między ${fmtInt(RESPAWN_VALUES[1])} a ${fmtInt(RESPAWN_VALUES[2])} odrodzeniami.`,
  ],
  explanation: 'Test liczy każdy start jako osobną informację. Powielone starty nie wnoszą nowych losowań, tylko mnożą odchylenia — test widzi niezgodność, której nie ma. Licz losowania, nie zdarzenia w logu.',
});

// ───────────────────────────── predykcja: te same 8,44, ale dwa parametry z danych ─────────────────────────────

const T3 = tunnelTest(TUNNEL_FIT, 1);
const df3 = T3.df ?? NaN;
/** Rozkład z dwoma parametrami (średnia i rozrzut) dopasowany do tych samych sesji: o jeden stopień mniej niż Poisson. */
const df2 = df3 - 1;
const p2 = tunnelP(T3.statistic, df2);
const K = TUNNEL_FIT.counts.length;
const NT = total(TUNNEL_FIT.counts);
const predictDf: PredictTask = {
  kind: 'predykcja',
  id: '8.E1-z4',
  title: 'Ta sama liczba, więcej parametrów',
  prompt: `Przycięcia w Tunelu, ${fmtInt(K)} kategorii, chi-kwadrat zgodności = ${fmtFixed(T3.statistic, 2)}. Ktoś dopasował do tych samych ${fmtInt(NT)} sesji rozkład z dwoma parametrami (średnia i rozrzut) i znów dostał ${fmtFixed(T3.statistic, 2)}. **Jaka będzie wartość p w porównaniu z ${fmtFixed(T3.pValue, 3)} (Poisson, ${fmtInt(df3)} stopnie)?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'a', text: 'mniejsza' },
      { id: 'b', text: 'większa' },
      { id: 'c', text: 'taka sama — statystyka ta sama' },
    ],
  },
  hints: [
    'Ile stopni swobody zabierają dwa parametry policzone z tych samych danych?',
    `${fmtInt(K)} − 1 − 2 = ${fmtInt(df2)}; krzywa o ${fmtInt(df2)} stopniach ma średnią ${fmtInt(df2)}.`,
    `${fmtFixed(T3.statistic, 2)} leży dalej w ogonie krzywej o średniej ${fmtInt(df2)}: p = ${fmtFixed(p2, 3)}, mniej niż ${fmtFixed(T3.pValue, 3)}.`,
  ],
  explanation: `Każdy parametr z danych zabiera stopień: ${fmtInt(K)} − 1 − 2 = ${fmtInt(df2)}. Krzywa o ${fmtInt(df2)} stopniach leży bardziej w lewo, więc za tą samą liczbą zostaje mniej pola: p = ${fmtFixed(p2, 3)} kontra ${fmtFixed(T3.pValue, 3)}.`,
  reveal: (answer) => {
    const truthText = `mniejsza (${fmtFixed(p2, 3)} kontra ${fmtFixed(T3.pValue, 3)})`;
    if (answer === 'a') return { truthText, verdict: 'trafione', comment: `Tak: ${fmtInt(df2)} stopnie zamiast ${fmtInt(df3)}. Elastyczniejszy model zwykle daje mniejsze chi-kwadrat, ale gdy statystyka wyszła ta sama, kara za drugi parametr zmniejsza p.` };
    if (answer === 'c') return { truthText, verdict: 'daleko', comment: 'Statystyka jest ta sama, ale krzywe nie. Wartość p to pole pod krzywą za wynikiem, a drugi parametr zabiera stopień i przesuwa krzywą w lewo.' };
    return { truthText, verdict: 'daleko', comment: 'Odwrotnie: mniej stopni to krzywa przesunięta w lewo, więc za tą samą liczbą zostaje pod nią mniej pola.' };
  },
  samples: { correct: 'a', wrong: 'c' },
};

// ───────────────────────────── dobierz metodę ─────────────────────────────

const SMALL_STARTS = 12;
const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.E1-z5',
  title: 'Który test zgodności?',
  prompt: 'Dla każdej sytuacji wybierz test.',
  options: [
    { id: 'gof', label: 'test chi-kwadrat zgodności' },
    { id: 'ks', label: 'test Kołmogorowa–Smirnowa dla jednej próby (zob. 8.E2)' },
    { id: 'indep', label: 'test chi-kwadrat niezależności (zob. 8.D8)' },
    { id: 'sim', label: 'test chi-kwadrat zgodności z wartością p z symulacji' },
  ],
  scenarios: [
    { id: 'a', text: `Strefa startu (${fmtInt(ZONE_IDS.length)} kategorii) w ${fmtInt(TASK_N)} startach kontra udziały ze specyfikacji.`, correct: 'gof', why: 'Kategorie, udziały z góry i duże oczekiwane — klasyczny test zgodności z odczytem z krzywej.' },
    { id: 'b', text: 'Odstępy między zdarzeniami w sekundach (wartości ciągłe) kontra rozkład wykładniczy ze specyfikacji.', correct: 'ks', why: 'Wartości są ciągłe; dzielenie ich na przedziały traci informację. Test Kołmogorowa–Smirnowa porównuje całe schodki z krzywą.' },
    { id: 'c', text: 'Strefa startu × klasa sprzętu: czy wybór strefy zależy od sprzętu?', correct: 'indep', why: 'Pytanie dotyczy związku dwóch cech, a nie zgodności z udziałami danymi z góry.' },
    { id: 'd', text: `${fmtInt(SMALL_STARTS)} startów w ${fmtInt(ZONE_IDS.length)} strefach kontra specyfikacja.`, correct: 'sim', why: `Oczekiwane wynoszą od ${fmtNum(SMALL_STARTS * Math.min(...SHARES), 1)} do ${fmtNum(SMALL_STARTS * Math.max(...SHARES), 1)}, poniżej ${fmtInt(MIN_EXPECTED)} — krzywa zawodzi, p trzeba policzyć z symulacji.` },
  ],
  hints: ['Kategorie czy liczby ciągłe?', 'Udziały dane z góry czy związek dwóch cech?', `Czy każde oczekiwane wynosi co najmniej ${fmtInt(MIN_EXPECTED)}?`],
  explanation: `Test chi-kwadrat zgodności pasuje do kategorii i udziałów danych z góry; przy oczekiwanych poniżej ${fmtInt(MIN_EXPECTED)} p liczy się z symulacji. Wartości ciągłe — test Kołmogorowa–Smirnowa; związek dwóch cech — test niezależności.`,
  samples: { correct: { a: 'gof', b: 'ks', c: 'indep', d: 'sim' }, wrong: { a: 'gof', b: 'gof', c: 'gof', d: 'gof' } },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictDf, method];
export const TASK_ORDER = ['8.E1-z1', '8.E1-z2', '8.E1-z3', '8.E1-z4', '8.E1-z5'];
