/**
 * Lekcja 8.E2 — zadania stałe karty: (1) policz D ręcznie (starty w Tunelu, krzywa jednostajna),
 * (2) znajdź błąd w notatce, (3) złam założenie ciągłości zaokrągleniem odstępów.
 * Predykcja „typowe D” ze specyfikacji jest w kroku 4 karty.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import { ksOneSample } from '../../stats/htest';
import { ALPHA, ROUND_N, ROUND_THRESHOLD, ROUND_VALUES, ROUND_WORLDS, SPEC_MEAN, critical, kolmogorovAsymptoticSf, roundingRates } from './model';

// ───────────────────────────── stałe 1: policz D ręcznie ─────────────────────────────

export const Z1 = [8, 15, 22, 61, 70];
export const Z1_LENGTH = 100;
const z1n = Z1.length;
const z1F = (x: number): number => x / Z1_LENGTH;
export const z1Result = ksOneSample(Z1, z1F, { method: 'exact' });
const z1Above = Z1.map((x, i) => (i + 1) / z1n - z1F(x));
const z1Below = Z1.map((x, i) => z1F(x) - i / z1n);
const z1At = z1Above.indexOf(Math.max(...z1Above));
const n2 = (v: number): string => fmtNum(v, 2);
const pair = (a: number, b: number): string => `${n2(a)} − ${n2(b)} = ${n2(a - b)}`;

const byHand = byHandTask({
  id: '8.E2-z1',
  prompt: `Specyfikacja: punkt startu w korytarzu Tunelu losowany jednostajnie na odcinku 0–${fmtInt(Z1_LENGTH)} m, więc szansa startu ≤ x = x / ${fmtInt(Z1_LENGTH)}. Pięć startów: ${fmtList(Z1.map((v) => fmtInt(v)))} m. Ile wynosi D — największy pionowy odstęp schodków od tej krzywej, sprawdzany z obu stron każdego skoku?`,
  result: z1Result,
  digits: 2,
  tolerance: 0.005,
  solution: [
    `Schodki po kolejnych punktach: ${fmtList(Z1.map((_, i) => n2((i + 1) / z1n)))}; krzywa w punktach: ${fmtList(Z1.map((x) => n2(z1F(x))))}.`,
    `Nad krzywą (schodek po punkcie − krzywa): ${Z1.map((x, i) => pair((i + 1) / z1n, z1F(x))).join('; ')}.`,
    `Pod krzywą (krzywa − schodek przed punktem): ${Z1.map((x, i) => pair(z1F(x), i / z1n)).join('; ')}.`,
    `D = największa z tych liczb = ${n2(z1Result.statistic)}, nad krzywą przy ${fmtInt(Z1[z1At])} m.`,
  ],
  mistakes: [
    { value: z1Above[z1n - 1], message: 'To odstęp tylko przy ostatnim punkcie. D to największy odstęp ze WSZYSTKICH punktów.' },
    { value: Math.abs(z1Below[z1At]), message: 'W najgorszym punkcie porównałeś krzywą ze schodkiem PRZED skokiem. Nad krzywą liczy się schodek tuż PO punkcie.' },
    { value: 1 - z1Result.statistic, message: 'To jeden minus odstęp. D to sam największy odstęp.' },
  ],
  hints: [
    `Schodki po każdym punkcie: ${n2(1 / z1n)}, ${n2(2 / z1n)}, …`,
    `W każdym punkcie policz różnicę schodek po punkcie − x / ${fmtInt(Z1_LENGTH)}, np. przy ${fmtInt(Z1[0])} m: ${pair(1 / z1n, z1F(Z1[0]))}.`,
    `Największa różnica wypada przy ${fmtInt(Z1[z1At])} m: ${pair((z1At + 1) / z1n, z1F(Z1[z1At]))}. Odstępy pod krzywą są mniejsze.`,
  ],
  explanation: `D = ${n2(z1Result.statistic)} przy ${fmtInt(Z1[z1At])} m. Wartość p (dokładnie) = ${fmtFixed(z1Result.pValue, 2)}: przy ${fmtInt(z1n)} startach taki odstęp to nic niezwykłego — granica ${fmtPct(ALPHA)} dla ${fmtInt(z1n)} wartości to dopiero ${fmtFixed(critical(z1n).d, 3)}.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const NOTE_N = 10_000;
const NOTE_D = 0.02;
const NOTE_P = kolmogorovAsymptoticSf(Math.sqrt(NOTE_N) * NOTE_D);

const findError = findErrorTask({
  id: '8.E2-z2',
  context: 'Notatka analityka po sprawdzeniu, czy czasy klatki pasują do rozkładu ze specyfikacji silnika:',
  segments: [
    { text: `Czasy klatki ${fmtInt(NOTE_N)} klatek z jednej sesji porównałem testem KS z rozkładem log-normalnym.`, isError: true, why: 'Klatki jednej sesji nie są niezależne: po wolnej klatce zwykle przychodzi wolna (zob. 7.11, szeregi czasowe w części 10). KS liczy je jak tysiące osobnych pomiarów i alarmuje za często.' },
    { text: 'Parametry log-normalnego wziąłem ze specyfikacji silnika z poprzedniego kwartału.', isError: false, why: 'Dobrze: parametry ustalone z góry, nie z tych samych danych — tego wymagają tablice KS.' },
    { text: `Czasy w logu są zapisane z dokładnością do ${fmtNum(0.01, 2)} ms, przy medianie ${fmtInt(16)} ms.`, isError: false, why: 'Dobrze: zaokrąglenie jest znikome wobec rozrzutu czasów klatki, więc schodki nie skaczą paczkami.' },
    { text: `D = ${fmtNum(NOTE_D, 2)}, p = ${fmtFixed(NOTE_P, 3)}, więc rozkład jest kompletnie inny.`, isError: true, why: `D = ${fmtNum(NOTE_D, 2)} to różnica ${fmtCountCase(NOTE_D * 100, 'punktu procentowego', 'punktów procentowych')} — mała. Przy ${fmtInt(NOTE_N)} wartościach nawet taki drobiazg daje małe p; p mówi „jest jakaś różnica”, a nie „duża różnica”.` },
  ],
  correctReasoning: `Błędne są zdania 1 i 4. Jednostką powinna być sesja (albo trzeba uwzględnić zależność klatek), a D = ${fmtNum(NOTE_D, 2)} należy opisać wprost: w najgorszym miejscu odsetki różnią się o ${fmtCount(NOTE_D * 100, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')}. Parametry z góry i drobne zaokrąglenie są w porządku.`,
  hints: [
    'Zapytaj, co tu jest jednostką pomiaru i czy pomiary są od siebie niezależne.',
    'Skąd wzięły się parametry krzywej — z góry czy z tych samych danych?',
    `Zdanie 1: klatki jednej sesji nie są niezależne. Zdanie 4: D = ${fmtNum(NOTE_D, 2)} to tylko ${fmtCount(NOTE_D * 100, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')} — małe p przy ogromnej liczbie wartości nie znaczy „kompletnie inny”.`,
  ],
  explanation: 'Przy ogromnej liczbie wartości KS wykrywa nawet drobiazgi, więc zawsze podawaj samo D z miejscem. A klatki jednej sesji to nie tysiące niezależnych pomiarów.',
});

// ───────────────────────────── stałe 3: złam założenie (zaokrąglenie) ─────────────────────────────

/** Odpowiedź przy ziarnie domyślnym (offline ze scipy: 4,8 / 6,5 / 10,8 / 60,9 / 100% alarmów). */
const EXPECTED = 5;
const roundLabel = (v: number): string => (v === 0 ? 'brak' : `${fmtInt(v)} s`);

const breakAssumption = breakAssumptionTask({
  id: '8.E2-z3',
  prompt: `Generator działa zgodnie ze specyfikacją (wykładniczy, średnia ${fmtInt(SPEC_MEAN)} s), mecz ma ${fmtInt(ROUND_N)} odstępów, ale log zapisuje odstępy zaokrąglone. Test KS porównuje je z ciągłą krzywą specyfikacji. **Znajdź najmniejsze zaokrąglenie, przy którym test alarmuje w ponad ${fmtPct(ROUND_THRESHOLD)} meczów.**`,
  param: { id: 'zaokraglenie', label: 'zaokrąglenie odstępów w logu', values: ROUND_VALUES, format: roundLabel },
  rates: roundingRates,
  threshold: ROUND_THRESHOLD,
  pick: 'smallest',
  expected: EXPECTED,
  worlds: ROUND_WORLDS,
  rateName: 'alarmy KS',
  hints: [
    `Bez zaokrąglenia alarmów jest ok. ${fmtPct(ALPHA)} — tyle, ile obiecuje próg.`,
    'Zaokrąglenie skupia wartości w kilku punktach: schodki skaczą całymi paczkami, a krzywa rośnie gładko.',
    `Przy ${roundLabel(ROUND_VALUES[ROUND_VALUES.indexOf(EXPECTED) - 1])} odsetek jest jeszcze daleko pod progiem, przy ${roundLabel(EXPECTED)} — wysoko ponad nim. Odpowiedź: ${roundLabel(EXPECTED)}.`,
  ],
  explanation: `Schodki skaczą o całe paczki naraz — odstęp do ciągłej krzywej rośnie od samego zaokrąglenia, choć generator działa bez zarzutu. Przy ${fmtInt(ROUND_N)} odstępach granica ${fmtPct(ALPHA)} to tylko ${fmtFixed(critical(ROUND_N).d, 3)}, więc nawet kilka sekund zaokrąglenia przy średniej ${fmtInt(SPEC_MEAN)} s wystarcza do fałszywego alarmu.`,
});

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
