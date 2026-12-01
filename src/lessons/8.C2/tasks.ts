/**
 * Lekcja 8.C2 — zadania: trzy stałe (fabryki szablonu karty) + predykcja i dobór metody.
 * Liczby z danych zadań liczone tutaj z tych samych funkcji co karta (żadnych wyników na sztywno).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, flatCamera, type FixedTasks } from '../../engine/testCard';
import type { MethodTask, PredictTask, Task } from '../../engine/types';
import { wilcoxonSignedRank } from '../../stats/htest';
import {
  ALPHA,
  CORE,
  PLAYER,
  PREDICT_OUTLIER,
  ROUND_MS,
  SKEW_EXPECTED,
  SKEW_N,
  SKEW_THRESHOLD,
  SKEW_VALUES,
  SKEW_WORLDS,
  T1,
  byRank,
  dataWith,
  diffsOf,
  exactTails,
  meanOf,
  plusRanks,
  plusSum,
  populationPseudomedian,
  rankRows,
  skewRates,
  wilcoxonPairs,
} from './model';
import { pairedTTest } from '../../stats/htest';
import { middleBand } from './scene';

const list = (xs: readonly number[]): string => xs.map((x) => fmtSigned(x, 1)).join('; ');

// ───────────────────────────── stałe 1: policz ręcznie ─────────────────────────────

const t1Rows = rankRows(T1);
const t1Sum = plusSum(t1Rows);
const t1Layouts = 2 ** t1Rows.length;
const t1Low = Math.round(exactTails(t1Rows).low * t1Layouts);
const t1P = exactTails(t1Rows).p;
const t1Plus = plusRanks(t1Rows);

const byHand = byHandTask({
  id: '8.C2-z1',
  title: 'Suma rang i p dla sześciu par',
  prompt: `${fmtInt(T1.length)} par, różnice po − przed: ${list(T1)} ms. Policz sumę rang dodatnich, a potem **wpisz p dwustronne** dokładne, ze wszystkich układów znaków.`,
  result: wilcoxonSignedRank(T1, 0, { method: 'exact' }),
  answer: t1P,
  digits: 4,
  tolerance: 0.002,
  solution: [
    `Odległości od zera i rangi: ${byRank(t1Rows).map((r) => `${fmtFixed(r.dist, 1)} → ${fmtNum(r.rank, 1)}`).join('; ')}.`,
    t1Plus.length === 1
      ? `Dodatnia jest tylko ${list(T1.filter((d) => d > 0))} (ranga ${fmtNum(t1Plus[0], 1)}), więc suma rang dodatnich = ${fmtNum(t1Sum, 1)}.`
      : `Dodatnie są ${list(T1.filter((d) => d > 0))}, więc suma rang dodatnich = ${t1Plus.map((r) => fmtNum(r, 1)).join(' + ')} = ${fmtNum(t1Sum, 1)}.`,
    `Układów znaków jest 2 do potęgi ${fmtInt(t1Rows.length)} = ${fmtInt(t1Layouts)}. Sumę ≤ ${fmtNum(t1Sum, 1)} dają: brak dodatnich (suma 0) i sama ranga 1 — razem ${fmtInt(t1Low)}.`,
    `p = 2 × ${fmtInt(t1Low)} / ${fmtInt(t1Layouts)} = ${fmtFixed(t1P, 4)} (razy 2, bo test dwustronny: lustrzany ogon ma tyle samo układów).`,
  ],
  mistakes: [
    { value: 1 / t1Layouts, message: 'Policzono jeden ogon i do tego pominięto układ bez żadnej dodatniej różnicy.' },
    { value: t1Low / t1Layouts, message: 'To jeden ogon (albo dwa ogony bez układu „brak dodatnich”). Test jest dwustronny, a układ z sumą 0 też jest co najmniej tak skrajny.' },
    { value: t1Sum, tolerance: 0.01, message: 'To suma rang dodatnich. Pole czeka na wartość p.' },
  ],
  hints: [
    'Ułóż odległości różnic od zera od najmniejszej i ponumeruj je.',
    `Jedyna dodatnia różnica ma rangę ${fmtNum(t1Plus[0], 1)}; zostaje policzyć, ile układów znaków daje sumę nie większą.`,
    `Sumę 0 lub ${fmtNum(t1Sum, 1)} dają ${fmtInt(t1Low)} układy z ${fmtInt(t1Layouts)}: p = 2 × ${fmtInt(t1Low)} / ${fmtInt(t1Layouts)}.`,
  ],
  explanation: `Przy ${fmtInt(t1Rows.length)} parach najmniejsze możliwe p to 2 × 1 / ${fmtInt(t1Layouts)} = ${fmtFixed(2 / t1Layouts, 3)} (wszystkie różnice w jedną stronę). Tu jedna mała dodatnia różnica wystarcza, żeby p przekroczyło ${fmtPct(ALPHA)}: przy tak małej liczbie par test ma niewiele możliwych wyników.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E = { zones: 20, zeros: 7, median: -0.4, p: 0.02 };

const findError = findErrorTask({
  id: '8.C2-z2',
  context: 'Notatka analityka po zmianie oświetlenia we wszystkich strefach.',
  segments: [
    { text: `${fmtInt(E.zones)} stref, średni czas klatki przed i po; różnice skośne, więc Wilcoxon dla par.`, isError: false, why: 'Wątpliwe, ale nie błąd: test dla par jest tu dopuszczalny; skośność zmienia tylko to, o jaki środek pyta (zob. zdanie o medianie).' },
    { text: `Usunąłem ${fmtInt(E.zeros)} stref z różnicą dokładnie ${fmtFixed(0, 1)} i nie wspominam o tym.`, isError: true, why: `Zera usuwa sam test, ale trzeba to zgłosić: po zaokrągleniu do ${fmtNum(ROUND_MS, 1)} ms tyle zer to dużo informacji „bez zmiany”, a test liczy już tylko pozostałe strefy.` },
    { text: `Wynik: mediana zmiany wynosi ${fmtSigned(E.median, 1)} ms (p = ${fmtNum(E.p, 2)}).`, isError: true, why: 'Przy skośnych różnicach test dotyczy pseudomediany, nie mediany. Trzeba podać pseudomedianę i nie nazywać tego p „testem mediany”.' },
    { text: 'Liczyłem na średnich ze stref, nie na klatkach.', isError: false, why: 'Dobrze: jednostką jest strefa; klatki jednej strefy nie są niezależnymi parami.' },
  ],
  correctReasoning: `Zgłosić liczbę usuniętych zer (${fmtInt(E.zeros)} z ${fmtInt(E.zones)}) i podać pseudomedianę różnic jako wielkość efektu, zaznaczając, że przy asymetrii test nie mówi o medianie.`,
  hints: ['Co test robi z różnicami równymi zeru — i kto o tym wie?', 'O jaki środek różnic pyta test, gdy różnice są skośne?', 'Błędne są zdanie o zerach i zdanie o medianie.'],
  explanation: 'Dwa typowe błędy przy teście Wilcoxona dla par: ciche usunięcie zer i nazywanie wyniku „testem mediany” przy skośnych różnicach.',
});

// ───────────────────────────── stałe 3: złam założenie symetrii ─────────────────────────────

const breakAssumption = breakAssumptionTask({
  id: '8.C2-z3',
  prompt: `${fmtInt(SKEW_N)} par, zmiany „typowo” nie ma: mediana różnic wynosi 0. Różnica = (e do potęgi (σ × z) − 1) / σ, gdzie z to liczba z dzwonu, a e ≈ ${fmtNum(Math.E, 3)}; przy σ = 0 różnica = z. Im większe σ, tym dłuższy ogon w stronę pogorszenia. **Znajdź najmniejsze σ**, przy którym test Wilcoxona dla par (próg ${fmtPct(ALPHA)}) alarmuje w ponad ${fmtPct(SKEW_THRESHOLD)} światów.`,
  param: { id: 'skos', label: 'skośność różnic (σ)', values: SKEW_VALUES, format: (v) => fmtNum(v, 1) },
  rates: (env) => skewRates(env.rng(41)),
  threshold: SKEW_THRESHOLD,
  pick: 'smallest',
  expected: SKEW_EXPECTED,
  worlds: SKEW_WORLDS,
  rateName: 'alarmy przy medianie różnic 0',
  readouts: (v) => [
    { label: 'mediana różnic (prawda)', text: `${fmtFixed(0, 2)} ms`, value: 0 },
    { label: 'pseudomediana różnic (prawda)', text: `${fmtFixed(populationPseudomedian(v), 2)} ms`, value: populationPseudomedian(v) },
  ],
  hints: [
    'Przy σ = 0 różnice są symetryczne: alarmy powinny trzymać się progu testu.',
    'Skośność przesuwa pseudomedianę od mediany — a test pyta o pseudomedianę.',
    `Przejście przez próg leży między σ = ${fmtNum(SKEW_VALUES[3], 1)} a σ = ${fmtNum(SKEW_VALUES[4], 1)}.`,
  ],
  explanation: 'Mediana różnic jest równa 0, a test alarmuje coraz częściej — bo przy asymetrii pytanie testu dotyczy pseudomediany, a ta przy długim ogonie w stronę pogorszenia nie jest zerem. Wniosek „mediana się zmieniła” byłby fałszywy; prawdziwy jest tylko „różnice nie są symetryczne wokół zera”.',
});

// ───────────────────────────── predykcja: −50 ms (odwrócony znak) ─────────────────────────────

/** Gracz 9 z wielką UJEMNĄ różnicą: odpowiedzi nie da się wziąć z kroku 3 (tam +50 ms i suma bez zmian). */
const Z4_OUTLIER = -PREDICT_OUTLIER;
const BIG = dataWith(Z4_OUTLIER);
const BIG_P = wilcoxonPairs(BIG).pValue;
const BIG_DIFFS = diffsOf(BIG);
const BIG_ROWS = rankRows(BIG_DIFFS);
const BIG_SUM = plusSum(BIG_ROWS);
const BIG_PLUS = BIG_DIFFS.filter((d) => d > 0);
const BIG_LAYOUTS = 2 ** BIG_ROWS.length;
const BIG_LOW = Math.round(exactTails(BIG_ROWS).low * BIG_LAYOUTS);
const BIG_T = pairedTTest(BIG.before, BIG.after);
/** Typowa pomyłka: „wielkość nie gra roli, więc p jak w lekcji” — p z lekcji (gracz 9 z różnicą dodatnią). */
export const Z4_MISTAKE = wilcoxonPairs(dataWith(PREDICT_OUTLIER)).pValue;
const TOL = 0.0015;
const OTHERS = BIG_DIFFS.filter((_, i) => i !== PLAYER);

const predictBig: PredictTask = {
  kind: 'predykcja',
  id: '8.C2-z4',
  title: `Gracz 9 z różnicą ${fmtSigned(Z4_OUTLIER, 0)} ms`,
  prompt: `Gracz 9 ma różnicę **${fmtSigned(Z4_OUTLIER, 0)} ms** (tydzień wyjątkowo płynny), pozostałych ${fmtInt(BIG_DIFFS.length - 1)} graczy jak w lekcji. **Ile wyniesie p testu Wilcoxona dla par?** (trzy miejsca po przecinku)`,
  input: { type: 'number', min: 0, max: 1, step: 0.001, format: (v) => fmtFixed(v, 3) },
  hints: [
    'Czy zmienił się znak różnicy gracza 9?',
    `Dodatnia zostaje tylko ${BIG_PLUS.map((d) => fmtSigned(d, 1)).join(' i ')} z rangą ${BIG_ROWS.filter((r) => r.diff > 0).map((r) => fmtNum(r.rank, 1)).join(' i ')}.`,
    `Sumę rang dodatnich ≤ ${fmtNum(BIG_SUM, 1)} dają ${fmtCount(BIG_LOW, 'układ', 'układy', 'układów')} z ${fmtInt(BIG_LAYOUTS)}: p = 2 × ${fmtInt(BIG_LOW)} / ${fmtInt(BIG_LAYOUTS)} = ${fmtFixed(BIG_P, 3)}.`,
  ],
  explanation: 'Wielkość różnicy nie gra roli, ale jej znak tak: gracz 9 przeszedł z dodatnich do ujemnych, więc jego ranga (ostatnia) wypada z sumy rang dodatnich, a p spada. Średnia i test t reagują za to na każdą milisekundę.',
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : Number(answer);
    const off = Math.abs(a - BIG_P);
    const verdict = off <= TOL ? 'trafione' : a > BIG_P ? 'daleko' : off <= 0.01 ? 'blisko' : 'daleko';
    const same = Math.abs(a - Z4_MISTAKE) <= TOL ? `Wpisane p jak w lekcji (${fmtFixed(Z4_MISTAKE, 3)}) zakłada „wielkość nie gra roli, więc bez zmian”, a zmienił się znak. ` : '';
    const comment = `${same}Dodatnia zostaje tylko ${BIG_PLUS.map((d) => fmtSigned(d, 1)).join(' i ')}, suma rang dodatnich = ${fmtNum(BIG_SUM, 1)}, p = 2 × ${fmtInt(BIG_LOW)} / ${fmtInt(BIG_LAYOUTS)} = ${fmtFixed(BIG_P, 3)}. Test t: średnia zmiana ${fmtSigned(meanOf(BIG_DIFFS), 1)} ms, p = ${fmtFixed(BIG_T.pValue, 2)} — znów „nic”, choć odstająca para tym razem „pomaga”.`;
    return { truthText: fmtFixed(BIG_P, 3), verdict, comment };
  },
  demo: {
    params: [],
    init: () => ({ diffs: OTHERS }),
    view: (s: { diffs: number[] }) => ({
      camera: flatCamera(20, 15, [0, 0, 0]),
      actors: [
        ...middleBand(s.diffs, { band: { x0: -9, x1: 9, y0: -1.6, y1: 3.4 }, id: 'z4-os', core: CORE, big: null, ranked: 0, title: `różnice pozostałych ${fmtInt(s.diffs.length)} graczy (ms)` }),
      ],
      caption: `Różnice pozostałych graczy; gracz 9 (${fmtSigned(Z4_OUTLIER, 0)} ms) leży daleko poza osią, po lewej.`,
    }),
  },
  samples: { correct: Math.round(BIG_P * 1000) / 1000, wrong: Math.round(Z4_MISTAKE * 1000) / 1000 },
};

// ───────────────────────────── dobierz metodę ─────────────────────────────

const M = { zones: 15, players: 300, sessions: 40 };

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.C2-z5',
  title: 'Który test?',
  prompt: 'Dobierz test do każdej sytuacji.',
  options: [
    { id: 't', label: 'test t dla par' },
    { id: 'w', label: 'Wilcoxon dla par' },
    { id: 'mw', label: 'Mann–Whitney' },
  ],
  scenarios: [
    { id: 'a', text: `${fmtInt(M.zones)} stref przed i po buildzie; w jednej strefie w tygodniu „po” padł serwer.`, correct: 'w', why: 'Pary (te same strefy) i jedna skrajna różnica: rangi nie dają się jednej strefie, a pytanie o typową zmianę jest naturalne.' },
    { id: 'b', text: `${fmtInt(M.players)} graczy przed i po; różnice bliskie dzwonu; pytanie: ile czasu zyskali gracze razem.`, correct: 't', why: 'Pytanie o łączny zysk to pytanie o średnią. Przy tylu parach i różnicach bliskich dzwonu test t dla par jest właściwy.' },
    { id: 'c', text: `${fmtInt(M.sessions)} sesji przed i ${fmtInt(M.sessions)} innych sesji po; czasy z długim ogonem.`, correct: 'mw', why: 'To nie są pary — każda sesja jest tylko w jednej grupie. Rangi dla dwóch grup: Mann–Whitney.' },
  ],
  hints: ['Najpierw sprawdź, czy to te same jednostki przed i po.', 'Przy parach: pytanie o średnią czy o typową zmianę? Czy jest skrajna para?', 'a — Wilcoxon dla par, b — t dla par, c — Mann–Whitney.'],
  explanation: 'Najpierw pary czy grupy, potem pytanie: średnia (t dla par) czy typowa zmiana odporna na pojedyncze pary (Wilcoxon dla par). Dla dwóch różnych grup rangi daje Mann–Whitney.',
  samples: { correct: { a: 'w', b: 't', c: 'mw' }, wrong: { a: 't', b: 't', c: 'mw' } },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictBig, method];
export const TASK_ORDER = ['8.C2-z1', '8.C2-z2', '8.C2-z3', '8.C2-z4', '8.C2-z5'];
