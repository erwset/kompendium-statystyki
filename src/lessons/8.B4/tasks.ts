/**
 * Lekcja 8.B4 — zadania: trzy stałe (fabryki szablonu karty: wariancja łączna ręcznie, znajdź błąd, złam założenie) + wybór.
 * Liczby z danych zadań liczone tu z tych samych stałych (żadnych wyników na sztywno).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, tCritical, type FixedTasks } from '../../engine/testCard';
import type { ChoiceTask, Env, Task } from '../../engine/types';
import { studentTTest, welchTTest } from '../../stats/htest';
import { ALPHA, BIT, FIXED, Z3_N_AFTER, Z3_N_BEFORE, Z3_RATIOS, Z3_THRESHOLD, Z3_WORLDS, SD_BEFORE, EFFECT, fixedWorlds, fromSummary, rateBit, ratioRates } from './model';

const list = (xs: number[]): string => xs.map((x) => fmtFixed(x, 1)).join('; ');
const meanVar = (xs: number[]): [number, number] => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return [m, xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1)];
};

// ───────────────────────────── stałe 1: wariancja łączna ręcznie ─────────────────────────────

const T1_BEFORE = [20.0, 21.0, 22.0, 21.5, 20.5, 21.0];
const T1_AFTER = [16.0, 20.0, 24.0];
const t1s = studentTTest(T1_BEFORE, T1_AFTER);
const t1w = welchTTest(T1_BEFORE, T1_AFTER);
const [, t1vA] = meanVar(T1_BEFORE);
const [, t1vB] = meanVar(T1_AFTER);
const t1dfA = T1_BEFORE.length - 1;
const t1dfB = T1_AFTER.length - 1;
const t1pooled = (t1dfA * t1vA + t1dfB * t1vB) / (t1dfA + t1dfB);
const t1sizes = T1_BEFORE.length + T1_AFTER.length;

const byHand = byHandTask({
  id: '8.B4-z1',
  prompt: `Przed (${fmtCount(T1_BEFORE.length, 'sesja', 'sesje', 'sesji')}): ${list(T1_BEFORE)} ms, wariancja ${fmtFixed(t1vA, 1)}. Po (${fmtCount(T1_AFTER.length, 'sesja', 'sesje', 'sesji')}): ${list(T1_AFTER)} ms, wariancja ${fmtFixed(t1vB, 1)}. Ile wynosi wariancja łączna testu Studenta?`,
  result: t1s,
  answer: t1pooled,
  digits: 2,
  tolerance: 0.02,
  solution: [
    `Stopnie swobody: przed ${fmtInt(T1_BEFORE.length)} − 1 = ${fmtInt(t1dfA)}, po ${fmtInt(T1_AFTER.length)} − 1 = ${fmtInt(t1dfB)}.`,
    `wariancja łączna = (${fmtInt(t1dfA)} × ${fmtNum(t1vA, 1)} + ${fmtInt(t1dfB)} × ${fmtNum(t1vB, 1)}) / (${fmtInt(T1_BEFORE.length)} + ${fmtInt(T1_AFTER.length)} − 2) = (${fmtNum(t1dfA * t1vA, 1)} + ${fmtNum(t1dfB * t1vB, 1)}) / ${fmtInt(t1sizes - 2)} = ${fmtNum(t1dfA * t1vA + t1dfB * t1vB, 1)} / ${fmtInt(t1sizes - 2)} = ${fmtFixed(t1pooled, 2)}.`,
  ],
  mistakes: [
    { value: (t1vA + t1vB) / 2, message: 'To zwykła średnia dwóch wariancji. Grupy mają różną liczbę sesji, więc ich wkłady trzeba zważyć stopniami swobody.' },
    { value: (t1dfA * t1vA + t1dfB * t1vB) / t1sizes, message: 'Licznik jest dobry, ale dzielnik to suma stopni swobody (liczba sesji − 1 w każdej grupie), a nie suma liczebności.' },
    { value: (T1_BEFORE.length * t1vA + T1_AFTER.length * t1vB) / t1sizes, message: 'Wagami są stopnie swobody (liczba sesji − 1), nie same liczebności grup.' },
    { value: t1vA + t1vB, message: 'To suma wariancji. Wariancja łączna jest średnią ważoną, więc leży między wariancjami grup.' },
  ],
  hints: [
    'Wagi to liczba sesji pomniejszona o jeden w każdej grupie.',
    `${fmtInt(t1dfA)} × ${fmtNum(t1vA, 1)} = ${fmtNum(t1dfA * t1vA, 1)} i ${fmtInt(t1dfB)} × ${fmtNum(t1vB, 1)} = ${fmtNum(t1dfB * t1vB, 1)}.`,
    `wariancja łączna = ${fmtNum(t1dfA * t1vA + t1dfB * t1vB, 1)} / ${fmtInt(t1sizes - 2)} = ${fmtFixed(t1pooled, 2)}.`,
  ],
  explanation: `Z tą wariancją Student liczy t = ${fmtFixed(t1s.statistic, 2)}, a Welch ${fmtFixed(t1w.statistic, 2)}. Student „uspokoił” rozrzuconą grupę ${fmtInt(T1_AFTER.length)} sesji, rozcieńczając jej wariancję spokojną grupą ${fmtInt(T1_BEFORE.length)} sesji; Welch liczy szum każdej grupy osobno.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E = FIXED.notatka.cfg;
const eStudent = rateBit(fixedWorlds('notatka'), BIT.student);
const eWelch = rateBit(fixedWorlds('notatka'), BIT.welch);
const E_EQUAL = 60;

const findError = findErrorTask({
  id: '8.B4-z2',
  context: 'Notatka analityka po porównaniu dwóch buildów w Holu (średni czas klatki sesji).',
  segments: [
    { text: `Przed ${fmtInt(E.n1)} sesji (odchylenie ${fmtNum(E.sd1, 1)}), po ${fmtInt(E.n2)} (odchylenie ${fmtNum(E.sd2, 1)}).`, isError: false, why: 'Dobrze: to opis danych, nic jeszcze z niego nie wynika.' },
    {
      text: 'Wstępny test równości rozrzutów dał p = 0,08, więc rozrzuty są równe i liczę Studenta.',
      isError: true,
      why: `Brak dowodu różnicy to nie dowód równości. Mniejsza grupa ma tu dwa razy większe odchylenie, a Student w symulacji alarmuje wtedy w ${fmtPct(eStudent, 0)} światów bez efektu zamiast w ${fmtPct(ALPHA, 0)} (Welch: ${fmtPct(eWelch, 0)}).`,
    },
    { text: `Wariancję łączną liczę z wagami ${fmtInt(E.n1 - 1)} i ${fmtInt(E.n2 - 1)}.`, isError: false, why: 'Dobrze, jeśli już liczymy Studenta: wagami są stopnie swobody, czyli liczba sesji − 1 w każdej grupie.' },
    { text: `Przy grupach ${fmtInt(E_EQUAL)} + ${fmtInt(E_EQUAL)} Student i Welch dałyby to samo t.`, isError: false, why: 'Dobrze: przy równych liczebnościach błąd standardowy Studenta jest równy błędowi Welcha, więc t się zgadza.' },
  ],
  correctReasoning: `Wstępny test bez istotnego wyniku nie dowodzi równych rozrzutów, a mniejsza grupa jest tu głośniejsza. Poprawka: liczyć test Welcha (Student alarmowałby w ${fmtPct(eStudent, 0)} światów bez efektu); reszta notatki jest poprawna.`,
  hints: ['Co znaczy „brak istotnej różnicy rozrzutów”: dowód równości czy brak dowodu różnicy?', 'Która grupa jest mniejsza i która ma większe odchylenie?', 'Błędne jest drugie zdanie; poprawka: Welch zamiast Studenta.'],
  explanation: 'Dwa skróty, które wyglądają rozsądnie: „nieistotny test rozrzutów = rozrzuty równe” oraz wybór testu po wynikach wstępnego testu. Domyślny Welch omija oba.',
});

// ───────────────────────────── stałe 3: stosunek rozrzutów ─────────────────────────────

const STREAM_Z3 = 23;
const z3Memo = new Map<number, { student: number[]; welch: number[] }>();
const z3For = (env: Env): { student: number[]; welch: number[] } => {
  let r = z3Memo.get(env.seed);
  if (!r) {
    r = ratioRates(env.rng(STREAM_Z3), Z3_WORLDS);
    z3Memo.set(env.seed, r);
  }
  return r;
};

const breakAssumption = breakAssumptionTask({
  id: '8.B4-z3',
  prompt: `Świat bez efektu: przed ${fmtInt(Z3_N_BEFORE)} sesji (odchylenie ${fmtNum(SD_BEFORE, 1)} ms), po ${fmtInt(Z3_N_AFTER)} sesji. Suwak „rozrzut po / rozrzut przed” zmienia odchylenie grupy „po”. Znajdź **najmniejszy** stosunek rozrzutów, przy którym Student alarmuje w ponad ${fmtPct(Z3_THRESHOLD, 0)} światów.`,
  param: { id: 'stosunek', label: 'rozrzut po / rozrzut przed', values: Z3_RATIOS, format: (v) => fmtNum(v, 1) },
  rates: (env) => z3For(env).student,
  threshold: Z3_THRESHOLD,
  pick: 'smallest',
  expected: 2,
  worlds: Z3_WORLDS,
  rateName: 'fałszywe alarmy Studenta',
  readouts: (value, env) => {
    const k = Z3_RATIOS.indexOf(value);
    const w = z3For(env).welch[k];
    return [{ label: 'dla porównania: fałszywe alarmy Welcha', text: fmtPct(w, 1), value: w }];
  },
  hints: [
    'Przy stosunku 1 założenie Studenta jest spełnione.',
    'Mała grupa z dużym rozrzutem to najgorszy przypadek dla Studenta.',
    `Przejście przez próg leży między stosunkiem ${fmtNum(Z3_RATIOS[1], 1)} a ${fmtNum(Z3_RATIOS[2], 1)}.`,
  ],
  explanation: `Student zakłada jeden wspólny rozrzut. Gdy mała grupa jest głośniejsza, wspólna wariancja jest zdominowana przez dużą, spokojną grupę, więc szum wychodzi za mały, a t za duże. Welch trzyma się nominalnych ${fmtPct(ALPHA, 0)} przy każdym ustawieniu.`,
});

// ───────────────────────────── wybór ─────────────────────────────

const C_N = 50;
const C_SD_B = FIXED.glowny.cfg.sd2;
const eq = fromSummary(C_N, SD_BEFORE, C_N, C_SD_B, EFFECT);

const choice: ChoiceTask = {
  kind: 'wybor',
  id: '8.B4-z4',
  title: 'Równe grupy, różne rozrzuty',
  prompt: `Grupy po ${fmtInt(C_N)} sesji, odchylenia ${fmtNum(SD_BEFORE, 0)} i ${fmtNum(C_SD_B, 0)} ms. Co prawda o teście Studenta i teście Welcha?`,
  options: [
    { id: 'to-samo-t', text: 'mają to samo t; różnią się stopniami swobody i nieznacznie wartością p', correct: true, why: `Tak: przy równych liczebnościach oba testy mają ten sam błąd standardowy (pierwiastek z (${fmtNum(SD_BEFORE ** 2, 0)} / ${fmtInt(C_N)} + ${fmtNum(C_SD_B ** 2, 0)} / ${fmtInt(C_N)}) = ${fmtFixed(eq.seS, 3)} ms), więc to samo t. Stopni swobody jest ${fmtInt(eq.dfS)} kontra ${fmtNum(eq.dfW, 1)}, więc p różni się tylko trochę.` },
    { id: 'student-mniejsze-p', text: 'Student daje wyraźnie mniejsze p', correct: false, why: 'Kusi, bo w kroku o kosztach Student wychodził wyraźnie „pewniejszy”. Ale tam grupy były nierówne; tu mają tyle samo sesji.' },
    { id: 'welch-traci-moc', text: 'Welch traci tu dużo mocy', correct: false, why: `Kusi, bo drugi sposób liczenia brzmi jak kompromis z kosztem. Ale tu oba testy mają to samo t, a mniejsza liczba stopni swobody Welcha (${fmtNum(eq.dfW, 1)} zamiast ${fmtInt(eq.dfS)}) podnosi granicę tylko z ${fmtFixed(tCritical(eq.dfS), 3)} do ${fmtFixed(tCritical(eq.dfW), 3)}, więc moc prawie się nie zmienia.` },
    { id: 'najpierw-test', text: 'trzeba najpierw sprawdzić równość rozrzutów', correct: false, why: 'Kusi, bo tak robi wiele kreatorów. Ale wstępny test często nie wykrywa różnicy rozrzutów (pułapka 1) i dokłada drugą decyzję na tych samych danych.' },
  ],
  hints: [
    'Sprawdź, jak wygląda błąd standardowy Studenta, gdy obie grupy mają tyle samo sesji.',
    'Przy równych liczebnościach wariancja łączna to zwykła średnia dwóch wariancji.',
    `Błąd standardowy obu testów = pierwiastek z ((${fmtNum(SD_BEFORE ** 2, 0)} + ${fmtNum(C_SD_B ** 2, 0)}) / ${fmtInt(C_N)}) = ${fmtFixed(eq.seS, 3)} ms, więc t jest to samo; różnią się tylko stopnie swobody.`,
  ],
  explanation: 'Różnica między testami bierze się z nierównych liczebności połączonych z różnymi rozrzutami. Przy równych liczebnościach oba liczą ten sam szum i dają to samo t.',
  samples: { correct: ['to-samo-t'], wrong: ['student-mniejsze-p'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [choice];
export const TASK_ORDER = ['8.B4-z1', '8.B4-z2', '8.B4-z3', '8.B4-z4'];
