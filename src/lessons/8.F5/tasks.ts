/**
 * Lekcja 8.F5 — trzy zadania stałe (fabryki szablonu karty): (1) policz r ręcznie na czterech sondach w Tunelu,
 * (2) znajdź błąd w notatce, (3) złam „bliżej = podobniej”: gorące miejsce przesuwane od ściany do środka hali.
 * Liczby z danych zadań liczone z tych samych stałych (żadnych wyników wpisanych na sztywno).
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtP, fmtPct, verbFor } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { Env } from '../../engine/types';
import { pearson } from '../../stats/describe';
import { HOT_HALL, HOT_N, HOT_POSITIONS, HOT_SD, HOT_STRENGTH, HOT_WORLDS, LESSON_DATA, LETTERS, N, TUNNEL, hotDetection, mantelResult, numsOf, pairList, pairName } from './model';

const STREAM_HOT = 41;
const DETECT_LIMIT = 0.4;
const MISS_LIMIT = 1 - DETECT_LIMIT;

// ───────────────────────────── stałe 1: policz r ręcznie ─────────────────────────────

const tk = numsOf(TUNNEL);
const tn = TUNNEL.x.length;
const tPairs = pairList(tn).map(([i, j]) => pairName(i, j));
const listNum = (xs: ArrayLike<number>, d = 0): string => Array.from(xs, (v) => fmtFixed(v, d)).join('; ');
const tDen = Math.sqrt(tk.saa * tk.sbb);
const sqDiff = pearson(Array.from(tk.a), Array.from(tk.b, (v) => v * v));
const keepNonZero = tk.b.map((_, i) => i).filter((i) => tk.b[i] !== 0);
const noZero = pearson(keepNonZero.map((i) => tk.a[i]), keepNonZero.map((i) => tk.b[i]));
const tResult = mantelResult(TUNNEL);

const byHand = byHandTask({
  id: '8.F5-z1',
  title: 'Policz r ręcznie',
  prompt: `${fmtCount(tn, 'sonda', 'sondy', 'sond')} ${LETTERS[0]}–${LETTERS[tn - 1]} stoją w Tunelu na prostej, ${fmtList(TUNNEL.x.map((v) => fmtNum(v)))} m od wejścia; ich średnie czasy klatki to ${fmtList(TUNNEL.v.map((v) => fmtNum(v)))} ms. Policz r, czyli korelację odległości między sondami z różnicą ich czasów klatki. Pary weź w kolejności ${fmtList(tPairs)}.`,
  result: tResult,
  digits: 3,
  tolerance: 0.003,
  solution: [
    `Odległości par (${fmtList(tPairs)}): ${listNum(tk.a)} m, różnice czasów: ${listNum(tk.b)} ms.`,
    `Średnie: odległość ${fmtFixed(tk.meanA, 2)} m, różnica ${fmtFixed(tk.meanB, 1)} ms.`,
    `Mnożymy odchylenia każdej pary od tych średnich i dodajemy: suma iloczynów odchyleń = ${fmtFixed(tk.sab, 0)}. Suma kwadratów odchyleń odległości = ${fmtFixed(tk.saa, 1)}, różnic = ${fmtFixed(tk.sbb, 1)}.`,
    `r = suma iloczynów / pierwiastek z (suma kwadratów odległości × suma kwadratów różnic) = ${fmtFixed(tk.sab, 0)} / pierwiastek z (${fmtFixed(tk.saa, 1)} × ${fmtFixed(tk.sbb, 1)}) = ${fmtFixed(tk.sab, 0)} / ${fmtFixed(tDen, 1)} = ${fmtFixed(tk.r, 3)}.`,
  ],
  mistakes: [
    { value: sqDiff, tolerance: 0.002, message: 'Do rachunku wchodzą różnice czasów w ms, a nie ich kwadraty.' },
    { value: noZero, tolerance: 0.002, message: `Para z różnicą 0 też jest parą: wszystkie ${fmtInt(tk.m)} par wchodzą do średnich i do sum.` },
  ],
  hints: [
    `Wypisz ${fmtInt(tk.m)} par w tej samej kolejności w obu macierzach: odległości w metrach i różnice czasów w milisekundach.`,
    `Średnia odległość to ${fmtFixed(tk.meanA, 2)} m, średnia różnica czasów ${fmtFixed(tk.meanB, 1)} ms.`,
    `r = ${fmtFixed(tk.sab, 0)} / pierwiastek z (${fmtFixed(tk.saa, 1)} × ${fmtFixed(tk.sbb, 1)}) = ${fmtFixed(tk.r, 3)}`,
  ],
  explanation: `Cztery sondy dają ${fmtCount(tk.exact.total, 'ułożenie', 'ułożenia', 'ułożeń')} czasów; ${fmtInt(tk.exact.count)} z nich ${verbFor(tk.exact.count, 'daje', 'dają', 'daje')} r co najmniej tak duże, więc p = ${fmtInt(tk.exact.count)} / ${fmtInt(tk.exact.total)} = ${fmtP(tk.p)}. Przy ${fmtInt(tn)} sondach nawet r bliskie ${fmtNum(tk.r, 1)} nie wystarcza na poziomie ${fmtPct(0.05)}: niezależnych jednostek jest za mało.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const lk = numsOf(LESSON_DATA);

const findError = findErrorTask({
  id: '8.F5-z2',
  context: 'Notatka analityka po sprawdzeniu sond w hali.',
  segments: [
    {
      text: `Policzyłem ${fmtInt(lk.m)} par sond zwykłym testem korelacji z 8.F1: p = ${fmtFixed(lk.naiveP, 4)}.`,
      isError: true,
      why: `Pary nie są niezależne: jedna sonda stoi w ${fmtInt(N - 1)} parach naraz. Test z 8.F1 przecenia dowód, a po przetasowaniu sond wychodzi p = ${fmtP(lk.p)}.`,
    },
    { text: 'Tasowałem czasy klatki między sondami, przestawiając całe wiersze i kolumny macierzy.', isError: false, why: 'Dobrze: tasujemy to, co niezależne, a każda różnica zostaje różnicą dwóch prawdziwych czasów.' },
    {
      text: `r = ${fmtFixed(lk.r, 2)}, więc ${fmtPct(lk.r)} różnic czasu klatki wynika z odległości.`,
      isError: true,
      why: 'r nie jest udziałem: to siła związku w skali od −1 do 1. Związek nie dowodzi też przyczyny: odległość od miejsca, gdzie jest więcej graczy, mogłaby być wspólną przyczyną (zob. 11.1).',
    },
    { text: `Przy ${fmtInt(N)} sondach sprawdziłem wszystkie ${fmtInt(lk.exact.total)} ułożeń.`, isError: false, why: `Dobrze: przy ${fmtInt(N)} sondach przegląd wszystkich ułożeń jest wykonalny, a wartość p liczy się bez „+ 1”.` },
  ],
  correctReasoning: `Pary dzielą sondy, więc wartość p liczymy z tasowania sond (${fmtP(lk.p)}, nie ${fmtFixed(lk.naiveP, 4)}); r = ${fmtFixed(lk.r, 2)} to siła związku, a nie udział, i nie mówi o przyczynie. Zdania o tasowaniu sond i o przeglądzie wszystkich ułożeń są poprawne.`,
  hints: [
    'Dwa zdania udają pewność, której dane nie dają: jedno dotyczy liczenia jednostek, drugie czytania r.',
    'Czym jest r: udziałem różnic czy miarą siły związku?',
    'Błędne są zdania pierwsze i trzecie: pary nie są niezależne, a r nie jest odsetkiem ani przyczyną.',
  ],
  explanation: 'Dwa typowe skróty: liczenie par jak niezależnych obserwacji (za małe p) i czytanie r jak odsetka wyjaśnionych różnic.',
});

// ───────────────────────────── stałe 3: złam „bliżej = podobniej” ─────────────────────────────

const detectMemo = new Map<number, number[]>();
function detectionFor(env: Env): number[] {
  let d = detectMemo.get(env.seed);
  if (!d) {
    d = hotDetection(env.rng(STREAM_HOT));
    detectMemo.set(env.seed, d);
  }
  return d;
}

const breakAssumption = breakAssumptionTask({
  id: '8.F5-z3',
  title: 'Złam „bliżej = podobniej”',
  prompt: `W hali ${fmtInt(HOT_HALL.w)} × ${fmtInt(HOT_HALL.d)} m stoi ${fmtInt(HOT_N)} sond rozrzuconych losowo. Jest tu jedno gorące miejsce (+${fmtInt(HOT_STRENGTH)} ms w środku garbu, zasięg ok. ${fmtInt(HOT_SD)} m), zawsze ${fmtInt(HOT_HALL.d / 2)} m od dolnej ściany. Suwak ustawia jego odległość od lewej ściany (${fmtInt(HOT_HALL.w / 2)} m to środek hali). Przesuwaj gorące miejsce do środka. Przy jakim położeniu test Mantela po raz pierwszy wykrywa związek w mniej niż ${fmtPct(DETECT_LIMIT)} światów, czyli przeocza go w ponad ${fmtPct(MISS_LIMIT)}?`,
  param: { id: 'polozenie', label: 'gorące miejsce od lewej ściany', values: HOT_POSITIONS, format: (v) => `${fmtInt(v)} m` },
  rates: (env) => detectionFor(env).map((d) => 1 - d),
  threshold: MISS_LIMIT,
  pick: 'smallest',
  expected: 22,
  worlds: HOT_WORLDS,
  rateName: 'światy bez wykrycia związku',
  readouts: (value, env) => {
    const d = detectionFor(env)[HOT_POSITIONS.indexOf(value)];
    return [{ label: 'test Mantela wykrywa związek w', text: fmtPct(d, 1), value: d }];
  },
  hints: [
    `Gdy gorące miejsce leży przy samej ścianie (${fmtInt(HOT_POSITIONS[0])} m), test wykrywa związek w większości światów.`,
    'Im bliżej środka, tym słabiej sama odległość porządkuje podobieństwo: sondy po obu stronach gorącego miejsca są daleko od siebie, a mają podobne wartości.',
    `Próg leży między ${fmtInt(HOT_POSITIONS[1])} a ${fmtInt(HOT_POSITIONS[2])} m: sprawdź oba ustawienia i porównaj odsetek wykrytych światów z ${fmtPct(DETECT_LIMIT)}.`,
  ],
  explanation:
    'Przy ścianie wartości tworzą spadek „od ściany”, więc bliższe sondy są podobniejsze i test to widzi. W środku hali sondy po przeciwnych stronach gorącego miejsca są daleko od siebie, a mają podobne wartości: „bliżej = podobniej” przestaje być prostą zależnością od odległości, choć wartości wyraźnie zależą od miejsca. Test Mantela mierzy właśnie tę prostoliniową zależność.',
});

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const TASK_ORDER = ['8.F5-z1', '8.F5-z2', '8.F5-z3'];
