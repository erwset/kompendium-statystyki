/**
 * Lekcja 6.11 — zadania:
 *   1. liczbowe: kształt gammy z metody momentów dla doczytów w Galerii,
 *   2. liczbowe: parametr a bety dla udziału czasu na Tarasie,
 *   3. wybór: kiedy metoda momentów wystarczy.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { ChoiceTask, NumericTask, Task } from '../../engine/types';
import { FIT, N_LOAD, OUT_SHOWN, SIM, betaFromMoments, gammaFromMoments, rmseOf, roundTo, stepNo } from './model';

const f1 = (x: number): string => fmtFixed(x, 1);
const f2 = (x: number): string => fmtFixed(x, 2);

// ───────────────────────────── 1. kształt gammy ─────────────────────────────

/** Doczyty w Galerii: średnia i odchylenie (s). */
export const Z1 = { mean: 3, sd: 1.5 };
const z1v = Z1.sd * Z1.sd;
const z1 = gammaFromMoments(Z1.mean, z1v);

const task1: NumericTask = {
  kind: 'liczbowe',
  id: '6.11-z1',
  title: 'Kształt gammy dla Galerii',
  prompt: `Doczyty zasobów w Galerii: średnia ${f1(Z1.mean)} s, odchylenie ${f1(Z1.sd)} s (liczone przez liczbę pomiarów). **Jaki kształt gammy daje metoda momentów?**`,
  hints: [
    'Wzory metody momentów dla gammy używają wariancji, a nie odchylenia. Jak z odchylenia zrobić wariancję?',
    `Wariancja = ${f1(Z1.sd)} × ${f1(Z1.sd)} = ${f2(z1v)}. Najpierw skala = wariancja / średnia = ${f2(z1v)} / ${f1(Z1.mean)} = ${f2(z1.scale)} s.`,
    `Kształt = średnia / skala = ${f1(Z1.mean)} / ${f2(z1.scale)} = ${f1(z1.shape)}. To samo daje średnia² / wariancja = ${f2(Z1.mean * Z1.mean)} / ${f2(z1v)} = ${f1(z1.shape)}.`,
  ],
  answer: roundTo(z1.shape, 2),
  tolerance: 0.05,
  answerText: `kształt ${f1(z1.shape)}`,
  mistakes: [
    { value: Z1.mean / Z1.sd, message: 'Podzieliłeś średnią przez odchylenie. Wzór dzieli kwadrat średniej przez wariancję.' },
    { value: z1.scale, message: 'To skala (wariancja / średnia). Pytanie dotyczy drugiego parametru.' },
    { value: roundTo(Z1.mean / z1v, 2), message: 'Podzieliłeś średnią przez wariancję. W liczniku stoi średnia do kwadratu.' },
  ],
  solution: [
    `Wariancja = odchylenie² = ${f1(Z1.sd)} × ${f1(Z1.sd)} = ${f2(z1v)} s².`,
    `Skala = wariancja / średnia = ${f2(z1v)} / ${f1(Z1.mean)} = ${f2(z1.scale)} s.`,
    `Kształt = średnia / skala = ${f1(Z1.mean)} / ${f2(z1.scale)} = ${f1(z1.shape)} (albo średnia² / wariancja = ${f2(Z1.mean * Z1.mean)} / ${f2(z1v)} = ${f1(z1.shape)}).`,
  ],
  explanation: `Gamma o kształcie ${f1(z1.shape)} i skali ${f2(z1.scale)} s ma średnią ${f1(z1.shape)} × ${f2(z1.scale)} = ${f1(Z1.mean)} s i wariancję ${f1(z1.shape)} × ${f2(z1.scale)} × ${f2(z1.scale)} = ${f2(z1v)} — dokładnie jak dane.`,
  samples: { correct: f1(z1.shape), wrong: f1(Z1.mean / Z1.sd) },
};

// ───────────────────────────── 2. parametr a bety ─────────────────────────────

/** Udział czasu na Tarasie: liczba użytkowników, średnia, odchylenie. */
export const Z2 = { users: 300, mean: 0.3, sd: 0.15 };
const z2v = Z2.sd * Z2.sd;
const z2raw = roundTo((Z2.mean * (1 - Z2.mean)) / z2v, 2);
const z2sum = roundTo(z2raw - 1, 2);
const z2 = betaFromMoments(Z2.mean, z2v);

const task2: NumericTask = {
  kind: 'liczbowe',
  id: '6.11-z2',
  title: 'Beta dla czasu na Tarasie',
  prompt: `Dla każdego z ${fmtInt(Z2.users)} użytkowników liczymy, jaką część czasu sesji spędził na Tarasie. Średnia ${f2(Z2.mean)}, odchylenie ${f2(Z2.sd)}. **Ile wynosi a w becie dopasowanej metodą momentów?**`,
  hints: [
    'Najpierw policz wspólny czynnik a + b. Do niego potrzebna jest wariancja, czyli odchylenie do kwadratu.',
    `Wariancja = ${f2(Z2.sd)} × ${f2(Z2.sd)} = ${fmtFixed(z2v, 4)}. Średnia × (1 − średnia) / wariancja = ${f2(Z2.mean)} × ${f2(1 - Z2.mean)} / ${fmtFixed(z2v, 4)} = ${f2(z2raw)}.`,
    `a + b = ${f2(z2raw)} − 1 = ${f2(z2sum)}; a = średnia × (a + b) = ${f2(Z2.mean)} × ${f2(z2sum)} = ${f1(Z2.mean * z2sum)}.`,
  ],
  answer: roundTo(z2.a, 2),
  tolerance: 0.05,
  answerText: `a = ${f1(z2.a)}`,
  mistakes: [
    { value: Z2.mean * z2raw, message: 'Zapomniałeś odjąć 1: wspólny czynnik to średnia × (1 − średnia) / wariancja − 1.' },
    { value: z2.sum, message: 'To wspólny czynnik a + b. Parametr a to jego część przypadająca na średnią.' },
    { value: z2raw, message: 'To średnia × (1 − średnia) / wariancja jeszcze przed odjęciem 1 — a pytanie jest o parametr a.' },
    { value: z2.b, message: 'To b — część wspólnego czynnika przypadająca na (1 − średnia).' },
  ],
  solution: [
    `Wariancja = ${f2(Z2.sd)} × ${f2(Z2.sd)} = ${fmtFixed(z2v, 4)}.`,
    `a + b = średnia × (1 − średnia) / wariancja − 1 = ${f2(Z2.mean)} × ${f2(1 - Z2.mean)} / ${fmtFixed(z2v, 4)} − 1 = ${f2(z2sum)}.`,
    `a = średnia × (a + b) = ${f2(Z2.mean)} × ${f2(z2sum)} = ${f1(Z2.mean * z2sum)}; b = ${f2(1 - Z2.mean)} × ${f2(z2sum)} = ${f2((1 - Z2.mean) * z2sum)}.`,
  ],
  explanation: `Beta(${f1(z2.a)}; ${f2(z2.b)}) ma średnią ${f2(Z2.mean)} i odchylenie ${f2(Z2.sd)}, tak jak dane. Parametr a wychodzi mniejszy od b, bo średnio użytkownik spędza na Tarasie mniej niż połowę czasu: a = średnia × (a + b), b = (1 − średnia) × (a + b).`,
  samples: { correct: f1(z2.a), wrong: f2(z2.sum) },
};

// ───────────────────────────── 3. kiedy wystarczy ─────────────────────────────

const task3: ChoiceTask = {
  kind: 'wybor',
  id: '6.11-z3',
  title: 'Kiedy metoda momentów wystarczy',
  prompt: '**Kiedy metoda momentów wystarczy?**',
  options: [
    {
      id: 'ok',
      text: 'Do szybkich parametrów generatora testowego z czystych danych albo jako punkt startowy dla dopasowania największą wiarygodnością.',
      correct: true,
      why: `Tak. To przepis z kartki: dwie liczby z danych i dwa wzory, wykonalny nawet w SQL. Przy czystych danych myli się niewiele bardziej niż największa wiarygodność (błąd łączny ${f2(rmseOf(SIM.mom))} wobec ${f2(rmseOf(SIM.mle))} przy ${fmtInt(N_LOAD)} doczytach).`,
    },
    {
      id: 'zawsze',
      text: 'Zawsze — skoro krzywa ma średnią i rozrzut danych, to do nich pasuje.',
      correct: false,
      why: `Kusi, bo zgodność dwóch liczb wygląda jak dowód. Ale jeden zerwany doczyt zmienia kształt z ${f2(FIT.shape)} na ${f2(OUT_SHOWN.shape)} (pułapka 1), a zgodna średnia i wariancja nie mówią nic o reszcie kształtu.`,
    },
    {
      id: 'nigdy',
      text: 'Nigdy — jest obciążona, więc nie nadaje się do niczego.',
      correct: false,
      why: `Kusi, bo obciążenie brzmi jak dyskwalifikacja (lekcja 6.4). Ale liczy się błąd łączny, a przy czystych danych wynosi ${f2(rmseOf(SIM.mom))} wobec ${f2(rmseOf(SIM.mle))} dla największej wiarygodności — która przy ${fmtInt(N_LOAD)} pomiarach też jest obciążona.`,
    },
    {
      id: 'normalny',
      text: 'Tylko dla rozkładu normalnego.',
      correct: false,
      why: 'Kusi, bo średnia i odchylenie kojarzą się z dzwonem. Ale dla dzwonu oba przepisy dają to samo — średnią i odchylenie z danych. Metoda momentów przydaje się właśnie tam, gdzie parametry nie są wprost średnią i odchyleniem: przy gammie i becie.',
    },
  ],
  hints: [
    'Przypomnij sobie, co z dopasowaniem zrobił jeden zerwany doczyt.',
    `Porównaj błąd łączny obu przepisów przy czystych danych (krok ${fmtInt(stepNo('porownanie'))}).`,
    'Przy czystych danych momenty mylą się niewiele bardziej niż wiarygodność, za to łatwo psuje je wartość odstająca — więc nadają się do zastosowań szybkich i roboczych, nie do raportu z brudnych danych.',
  ],
  explanation:
    'Metoda momentów jest szybka i jawna: dobra do generatora testowego z czystych danych i jako punkt startu dla wspinaczki z lekcji 6.10. Do raportu i przy danych z wartościami odstającymi lepsza jest największa wiarygodność, a jeszcze wcześniej — sprawdzenie, skąd wzięły się wartości odstające.',
  samples: { correct: ['ok'], wrong: ['zawsze'] },
};

export const tasks: Task[] = [task1, task2, task3];
