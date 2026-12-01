/**
 * Lekcja 4.14 — ściąga. Fragmenty Pythona uruchomiono w tej postaci (Python 3, numpy 2); wydruki w `note`.
 * SQL przejrzany pod składnię BigQuery.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { DIGITS, KEY_SMALL, N, exactMatrix, factorial, maxDeviation } from './model';

const prodText = (from: number, to: number): string => Array.from({ length: from - to + 1 }, (_, s) => fmtInt(from - s)).join(' × ');

const NAIVE = exactMatrix('naive', N);

const PERM_PY = [
  'import numpy as np',
  '',
  "strefy = ['Hol', 'Galeria', 'Warsztat', 'Taras', 'Tunel', 'Arena']",
  'rng = np.random.default_rng(7)',
  'print(rng.permutation(strefy))',
].join('\n');

const FY_PY = [
  'import random',
  '',
  'def fisher_yates(lista, rng):',
  '    a = list(lista)',
  '    for i in range(len(a) - 1, 0, -1):   # od końca: i = n − 1, …, 1',
  '        j = rng.randint(0, i)            # od 0 do i włącznie',
  '        a[i], a[j] = a[j], a[i]',
  '    return a',
  '',
  'rng = random.Random(7)',
  "print(fisher_yates(['Hol', 'Galeria', 'Warsztat', 'Taras', 'Tunel', 'Arena'], rng))",
  "lista = ['Hol', 'Galeria', 'Warsztat', 'Taras', 'Tunel', 'Arena']",
  'random.Random(7).shuffle(lista)   # to samo w bibliotece',
  'print(lista)',
].join('\n');

const MATRIX_PY = [
  'import numpy as np',
  '',
  'n, przebiegi = 6, 60_000',
  'rng = np.random.default_rng(7)',
  '',
  'def naiwne(rng, n):',
  '    a = np.arange(n)',
  '    for i in range(n):',
  '        j = rng.integers(0, n)           # BŁĄD: spośród wszystkich n',
  '        a[i], a[j] = a[j], a[i]',
  '    return a',
  '',
  'M = np.zeros((n, n))                     # wiersz = element, kolumna = miejsce',
  'for _ in range(przebiegi):',
  '    perm = naiwne(rng, n)',
  '    M[perm, np.arange(n)] += 1',
  'M /= przebiegi',
  'print(M[1, 0].round(4), M[5, 0].round(4))   # Galeria i Arena na miejscu 1',
  'print(np.abs(M - 1 / n).max().round(4))',
].join('\n');

const PERMTEST_PY = [
  'import numpy as np',
  '',
  'rng = np.random.default_rng(7)',
  'czasy = np.array([18.0, 21.0, 19.0, 25.0, 24.0, 27.0])',
  "grupa = np.array(['A', 'A', 'A', 'B', 'B', 'B'])",
  "roznica = czasy[grupa == 'B'].mean() - czasy[grupa == 'A'].mean()",
  'wieksze = 0',
  'for _ in range(10_000):',
  '    g = rng.permutation(grupa)           # tasowanie etykiet',
  "    d = czasy[g == 'B'].mean() - czasy[g == 'A'].mean()",
  '    wieksze += d >= roznica',
  'print(round(roznica, 2), wieksze / 10_000)',
].join('\n');

export const sheet: Sheet = {
  words: [
    { name: 'liczba ułożeń n elementów', formula: 'n × (n − 1) × … × 2 × 1', note: `Dla ${fmtInt(N)} stref: ${prodText(N, 1)} = ${fmtInt(factorial(N))}.` },
    { name: 'Fisher–Yates', formula: 'dla i od n − 1 do 1: j = losowa liczba od 0 do i (włącznie); zamień(i, j)', note: 'Pozycje liczone od zera; losowanie bez obciążenia.' },
    { name: 'liczba ścieżek Fishera–Yatesa', formula: 'n × (n − 1) × … × 2', note: 'Tyle, ile ułożeń: po jednej ścieżce na każde ułożenie.' },
    { name: 'liczba ścieżek tasowania naiwnego', formula: 'n × n × … × n (n razy) = nⁿ', note: `Dla n ≥ 3 nie dzieli się przez liczbę ułożeń: ${fmtInt(N)}⁶ = ${fmtInt(N ** N)}, a ${fmtInt(N ** N)} / ${fmtInt(factorial(N))} = ${fmtNum(N ** N / factorial(N), 1)}.` },
    { name: 'komórka macierzy częstości (element, miejsce)', formula: 'liczba przebiegów z elementem na tym miejscu / liczba przebiegów', note: `Ideał: 1/n. Tasowanie naiwne, Galeria na miejscu 1: ${fmtFixed(NAIVE[N], DIGITS)}.` },
  ],
  symbols: [
    { tex: 'n!', words: 'n silnia: n × (n − 1) × … × 1' },
    { tex: 'P_{ij} = 1/n', words: 'szansa, że element i stanie na miejscu j, przy dobrym tasowaniu' },
  ],
  english: [
    { pl: 'tasowanie', en: 'shuffle' },
    { pl: 'algorytm Fishera–Yatesa', en: 'Fisher–Yates (Knuth) shuffle' },
    { pl: 'tasowanie naiwne', en: 'naive shuffle' },
    { pl: 'algorytm Sattolo', en: "Sattolo's algorithm (cyclic permutation)" },
    { pl: 'macierz częstości', en: 'position frequency matrix' },
    { pl: 'ułożenie', en: 'permutation' },
  ],
  python: [
    { title: 'Gotowe tasowanie w numpy', code: PERM_PY, note: "Wydruk w numpy 2: ['Arena' 'Warsztat' 'Hol' 'Tunel' 'Galeria' 'Taras']." },
    { title: 'Fisher–Yates ręcznie i random.shuffle', code: FY_PY, note: "Oba wydruki: ['Tunel', 'Hol', 'Arena', 'Taras', 'Galeria', 'Warsztat'] — `random.shuffle` robi dokładnie to samo." },
    { title: 'Macierz częstości tasowania naiwnego', code: MATRIX_PY, note: `Wydruk: \`0.2038 0.1328\`, potem \`0.0395\` (dokładnie: ${fmtFixed(NAIVE[N], DIGITS)}, ${fmtFixed(NAIVE[5 * N], DIGITS)} i ${fmtFixed(maxDeviation(NAIVE, N), DIGITS)}). Trwa kilka sekund.` },
    { title: 'Test permutacyjny (lekcja 7.1): tasowanie etykiet', code: PERMTEST_PY, note: 'Wydruk: `6.0 0.05` — z 20 możliwych podziałów etykiet tylko prawdziwy daje różnicę 6 ms.' },
  ],
  sql: [
    {
      title: 'Losowa kolejność stref',
      code: ['SELECT strefa', 'FROM (SELECT DISTINCT strefa FROM `projekt.stacja.sesje`)', 'ORDER BY RAND();'].join('\n'),
      note: 'RAND() daje losowy klucz zmiennoprzecinkowy — remisy praktycznie nie występują.',
    },
    {
      title: 'Powtarzalna kolejność (ta sama przy każdym uruchomieniu)',
      code: ['SELECT strefa', 'FROM (SELECT DISTINCT strefa FROM `projekt.stacja.sesje`)', "ORDER BY FARM_FINGERPRINT(CONCAT('trasa-17:', strefa));"].join('\n'),
      note: 'Inny napis przed dwukropkiem — inna kolejność.',
    },
    {
      title: 'Nie tak: klucz z małego zakresu',
      code: ['SELECT strefa', 'FROM (SELECT DISTINCT strefa FROM `projekt.stacja.sesje`)', `ORDER BY CAST(FLOOR(RAND() * ${KEY_SMALL}) AS INT64);  -- remisy!`].join('\n'),
      note: 'Przy remisie kolejność zależy od silnika, nie od losowania — wynik obciążony.',
    },
  ],
  links: [
    { label: 'Liczenie możliwości i silnia', lessonId: '2.8' },
    { label: 'Kolizje i paradoks urodzin', lessonId: '2.15' },
    { label: 'Liczba z zakresu bez obciążenia', lessonId: '4.13' },
    { label: 'Losowanie bez zwracania i ze strumienia', lessonId: '4.15' },
    { label: 'Prosta próba losowa', lessonId: '5.3' },
    { label: 'Test permutacyjny', lessonId: '7.1' },
  ],
};
