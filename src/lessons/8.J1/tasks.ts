/**
 * Lekcja 8.J1 — zadania: trzy stałe z fabryk szablonu karty (policz G ręcznie, znajdź błąd w notatce, złam założenie
 * o dzwonie). Liczby liczone z danych zadań tą samą drogą co odpowiedź.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { Task } from '../../engine/types';
import { sd, variance } from '../../stats/describe';
import { grubbsTest } from '../../stats/htest-survival';
import { ALPHA, BREAK_N, BREAK_SIGMAS, BREAK_THRESHOLD, BREAK_WORLDS, FRAME_FLOOR, FRAME_SIGMA, N_SMALL, STREAM_BREAK, breakRates, grubbsCritical, keyNumbers, maxG } from './model';

// ───────────────────────────── stałe 1: policz G ręcznie ─────────────────────────────

const W6 = [14.2, 14.6, 14.4, 15.0, 14.8, 17.0];
const w6 = keyNumbers(W6);
const w6r = grubbsTest(W6);
const w6squares = W6.map((v) => (v - w6.suspect.mean) ** 2);
const list = (xs: readonly number[], d = 1): string => xs.map((v) => fmtFixed(v, d)).join('; ');

const byHand = byHandTask({
  id: '8.J1-z1',
  title: 'Policz G ręcznie',
  prompt: `${fmtCount(N_SMALL, 'sesja', 'sesje', 'sesji')} Warsztatu, średni czas klatki: ${list(W6)} ms. Policz G dla sesji ${fmtFixed(w6.suspect.value, 1)} ms (odchylenie z dzielnikiem liczba sesji − 1). Granica ${fmtPct(1 - ALPHA)} przy ${fmtInt(N_SMALL)} wartościach to ${fmtFixed(w6.crit, 3)}. Ile wynosi G?`,
  result: w6r,
  digits: 2,
  tolerance: 0.02,
  solution: [
    `średnia = ${fmtFixed(w6.total, 1)} / ${fmtInt(N_SMALL)} = ${fmtFixed(w6.suspect.mean, 1)} ms`,
    `suma kwadratów odchyłek = ${w6squares.map((v) => fmtNum(v, 2)).join(' + ')} = ${fmtNum(w6.ss, 1)}`,
    `wariancja = ${fmtNum(w6.ss, 1)} / ${fmtInt(N_SMALL - 1)} = ${fmtFixed(w6.variance, 2)}; odchylenie = pierwiastek z ${fmtFixed(w6.variance, 2)} = ${fmtFixed(w6.suspect.sd, 2)} ms`,
    `G = odległość od średniej / odchylenie = ${fmtFixed(w6.suspect.dev, 1)} / ${fmtFixed(w6.suspect.sd, 2)} = ${fmtFixed(w6.suspect.g, 2)}, więc większe niż granica ${fmtFixed(w6.crit, 3)}.`,
  ],
  mistakes: [
    { value: w6.suspect.dev / sd(W6, 0), tolerance: 0.01, message: 'Odchylenie liczysz z dzielnikiem równym liczbie sesji. Test Grubbsa używa dzielnika liczba sesji − 1.' },
    { value: w6.suspect.dev / variance(W6, 1), tolerance: 0.01, message: 'W mianowniku stoi wariancja. Ma stać odchylenie, czyli jej pierwiastek.' },
    { value: w6.robustZ, tolerance: 0.05, message: 'To odporny wynik z z lekcji 1.6 (mediana i MAD), czyli inna miara niż G.' },
  ],
  hints: [
    'Najpierw średnia, potem kwadraty odchyłek od niej.',
    `Suma kwadratów odchyłek wynosi ${fmtNum(w6.ss, 1)}; z niej wariancja i odchylenie.`,
    `G = (${fmtFixed(w6.suspect.value, 1)} − ${fmtFixed(w6.suspect.mean, 1)}) / ${fmtFixed(w6.suspect.sd, 2)} = ${fmtFixed(w6.suspect.g, 2)}, a to więcej niż granica ${fmtFixed(w6.crit, 3)}.`,
  ],
  explanation: `Tak, sesja ${fmtFixed(w6.suspect.value, 1)} ms odstaje, choć tylko ledwo: p = ${fmtFixed(w6r.pValue, 3)}. Przy ${fmtInt(N_SMALL)} wartościach największy możliwy G to ${fmtFixed(maxG(N_SMALL), 2)}, więc granica ${fmtFixed(grubbsCritical(N_SMALL), 3)} leży tuż pod sufitem: przy tak małej próbie test łapie tylko sesje bardzo odległe od reszty, a nawet wyraźnie odstające często przepuszcza.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const FRAMES = 5000;
const SESSION_ID = 412;
const P_LOW = 0.001;
const GALLERY = 40;
const REMOVED = 31;

const findError = findErrorTask({
  id: '8.J1-z2',
  context: 'Notatka analityka po przeglądzie telemetrii.',
  segments: [
    {
      text: `Wziąłem ${fmtInt(FRAMES)} czasów klatki z sesji ${fmtInt(SESSION_ID)} i test Grubbsa wskazał największą klatkę (p < ${fmtNum(P_LOW, 3)}), więc to awaria.`,
      isError: true,
      why: `Pojedyncze klatki mają długi ogon, więc przy ${fmtInt(FRAMES)} klatkach test alarmuje prawie zawsze, nawet bez awarii (pułapka 1). Małe p nie znaczy tu nic.`,
    },
    { text: `Dla średnich ${fmtInt(GALLERY)} sesji Galerii użyłem testu Grubbsa, bo średnie sesji mają w przybliżeniu kształt dzwonu.`, isError: false, why: 'Dobrze: to pole, na którym test działa (zob. 6.3). Zostaje pamiętać, że zakłada co najwyżej jedną podejrzaną.' },
    {
      text: `Test wskazał sesję ${fmtInt(REMOVED)}, usunąłem ją i powtarzałem test, aż przestał cokolwiek wskazywać.`,
      isError: true,
      why: 'Runda po rundzie obcinamy ogon, a każda runda zmienia granicę i zwiększa liczbę porównań. Regułę zapisz raz i zgłoś, ile sesji usunięto (zob. 1.6).',
    },
    { text: `Przed usunięciem sprawdziłem źródło sesji ${fmtInt(REMOVED)}: konto testera.`, isError: false, why: 'Dobrze: usuwamy z powodu, który znamy, a nie dlatego, że wartość odstaje.' },
  ],
  correctReasoning: 'Test Grubbsa stosujemy do średnich sesji, nie do pojedynczych klatek (długi ogon daje alarm bez awarii). Wskazaną sesję najpierw sprawdzamy u źródła, regułę usuwania zapisujemy raz i zgłaszamy, ile usunięto, zamiast powtarzać test do skutku.',
  hints: ['Które założenie testu dotyczy kształtu danych, a które liczby podejrzanych?', 'Jedno z błędnych zdań dotyczy wyboru danych: co właściwie zostało przetestowane?', 'Błędne są zdania pierwsze (klatki zamiast średnich sesji) i trzecie (usuwanie i powtarzanie testu).'],
  explanation: 'Dwa typowe skróty: test na surowych klatkach, gdzie dzwonu nie ma, oraz powtarzanie testu, aż zrobi się „czysto”. Oba dają wniosek, którego dane nie podtrzymują.',
});

// ───────────────────────────── stałe 3: złam założenie o dzwonie ─────────────────────────────

const REF_SIGMA_06 = 0.41;

const breakAssumption = breakAssumptionTask({
  id: '8.J1-z3',
  title: 'Złam założenie o dzwonie',
  prompt: `Scena pokazuje ${fmtInt(BREAK_N)} pojedynczych klatek bez żadnej awarii: ${fmtInt(FRAME_FLOOR)} ms plus wartość logarytmiczno-normalna. Ustawiaj suwak „rozrzut logarytmu”. **Znajdź najmniejszy rozrzut**, przy którym test Grubbsa alarmuje w ponad ${fmtPct(BREAK_THRESHOLD)} światów.`,
  param: { id: 'sigma', label: 'rozrzut logarytmu', values: BREAK_SIGMAS, format: (v) => fmtNum(v, 1) },
  rates: (env) => breakRates(env.rng(STREAM_BREAK)),
  threshold: BREAK_THRESHOLD,
  pick: 'smallest',
  expected: 0.3,
  worlds: BREAK_WORLDS,
  rateName: 'fałszywe alarmy Grubbsa',
  hints: [
    `Przy małym rozrzucie klatki są prawie symetryczne, jak dzwon, więc odsetek alarmów jest bliski nominalnym ${fmtPct(ALPHA)}.`,
    'Rosnący rozrzut wydłuża prawy ogon i odsetek rośnie. Szukaj pierwszego ustawienia powyżej progu.',
    `Przejdź suwakiem po kolejnych ustawieniach i porównaj odczyt z progiem ${fmtPct(BREAK_THRESHOLD)}; pierwsze ustawienie powyżej to ${fmtNum(0.3, 1)}.`,
  ],
  explanation: `Rozrzut logarytmu czasów klatki w świecie to ok. ${fmtNum(FRAME_SIGMA, 1)}, więc prawdziwe dane leżą daleko za tą granicą: przy ${fmtInt(BREAK_N)} klatkach test alarmuje wtedy w ok. ${fmtPct(REF_SIGMA_06, 0)} światów bez żadnej awarii.`,
});

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [];
export const TASK_ORDER = ['8.J1-z1', '8.J1-z2', '8.J1-z3'];
