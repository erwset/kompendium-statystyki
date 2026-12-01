/**
 * Lekcja 2.8 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 *
 * Python uruchomiony w tej postaci (wyniki w uwagach liczone w TypeScripcie z tych samych liczb).
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany. Czasy klatki ośmiu sesji w kodzie to dane przykładu.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { difference, exactPermutationTest } from '../../stats/permutation';
import { BIG_TOP, QUEUE_BIG, QUEUE_N, Z1, combBig, factorial, falling, fmtBig, nChooseK } from './model';

/** Dane przykładu (ms): 4 sesje przed i 4 po. */
const PY_PRZED = [21.4, 19.8, 22.6, 20.3];
const PY_PO = [19.1, 18.7, 20.5, 19.6];
const PY_TEST = exactPermutationTest(PY_PRZED, PY_PO, { alternative: 'less' });
const PY_DIFF = difference(PY_PRZED, PY_PO);
const list = (xs: number[]): string => xs.map((x) => x.toFixed(1)).join(', ');
const MASKS = 2 ** Z1.n;
/** Liczby sesji w uwadze o rozmiarze zapytania (2 do potęgi n wierszy). */
const SQL_N = [20, 30];

export const sheet: Sheet = {
  words: [
    { name: 'ustawienia n rzeczy w kolejce', formula: 'n × (n − 1) × … × 1', note: `To silnia. ${fmtInt(QUEUE_N)} sesje: ${fmtInt(factorial(QUEUE_N))}; ${fmtInt(QUEUE_BIG)} sesji: ${fmtInt(factorial(QUEUE_BIG))}.` },
    { name: 'wybory k z n po kolei', formula: 'n × (n − 1) × … (k liczb)', note: `Kolejność wskazania się liczy. ${fmtInt(Z1.k)} z ${fmtInt(Z1.n)}: ${fmtInt(falling(Z1.n, Z1.k))}.` },
    {
      name: 'wybory k z n bez kolejności („n po k”)',
      formula: 'wybory po kolei / ustawienia k',
      note: `Każdy zbiór k rzeczy był policzony tyle razy, ile jest jego ustawień. ${fmtInt(Z1.k)} z ${fmtInt(Z1.n)}: ${fmtInt(falling(Z1.n, Z1.k))} / ${fmtInt(factorial(Z1.k))} = ${fmtInt(nChooseK(Z1.n, Z1.k))}.`,
    },
    { name: 'liczba w trójkącie Pascala', formula: 'suma dwóch liczb nad nią', note: 'Rząd n trójkąta to „n po k” dla k = 0, 1, …, n.' },
    { name: 'wszystkie podziały n rzeczy na dwie grupy dowolnej wielkości', formula: '2 do potęgi n', note: `Każda rzecz ma dwie możliwe etykiety, niezależnie od innych. ${fmtInt(Z1.n)} sesji: ${fmtInt(MASKS)}.` },
    { name: 'przydziały w teście permutacyjnym', formula: '(liczba wszystkich sesji) po (liczba sesji „po”)', note: 'Test zachowuje liczebności grup. Gdy przydziałów jest za dużo, żeby sprawdzić każdy, losujemy kilka tysięcy.' },
  ],
  symbols: [
    { tex: 'n! = n \\cdot (n-1) \\cdots 2 \\cdot 1', words: '„n silnia”: iloczyn wszystkich liczb od 1 do n; umownie 0! = 1' },
    { tex: '\\binom{n}{k} = C(n, k) = \\frac{n!}{k!\\,(n-k)!}', words: '„n po k”: liczba wyborów k rzeczy z n bez kolejności = n silnia podzielone przez (k silnia razy (n − k) silnia)' },
    { tex: '\\binom{n}{k} = \\binom{n-1}{k-1} + \\binom{n-1}{k}', words: 'liczba w trójkącie Pascala = suma dwóch liczb nad nią (z lewej i z prawej)' },
    { tex: '2^n = \\sum_{k=0}^{n} \\binom{n}{k}', words: '2 do potęgi n: wszystkie podziały = suma liczb w rzędzie n trójkąta' },
  ],
  english: [
    { pl: 'silnia', en: 'factorial' },
    { pl: 'ustawienie (kolejność)', en: 'permutation' },
    { pl: 'wybory po kolei (k z n)', en: 'k-permutations, falling factorial' },
    { pl: 'liczba kombinacji, „n po k”', en: 'binomial coefficient, combinations' },
    { pl: 'trójkąt Pascala', en: "Pascal's triangle" },
    { pl: 'test dokładny (wszystkie przydziały)', en: 'exact permutation test' },
  ],
  python: [
    {
      title: 'Silnia, wybory po kolei, „n po k”',
      code: `import math\n\nprint(math.factorial(${QUEUE_N}), math.factorial(${QUEUE_BIG}))      # ustawienia ${QUEUE_N} i ${QUEUE_BIG} sesji\nprint(math.perm(${Z1.n}, ${Z1.k}), math.comb(${Z1.n}, ${Z1.k}))          # ${Z1.k} z ${Z1.n}: po kolei i bez kolejności\nprint(math.comb(${2 * BIG_TOP}, ${BIG_TOP}))                         # ${BIG_TOP} + ${BIG_TOP}: Python liczy dokładnie`,
      note: `Wynik: ${fmtInt(factorial(QUEUE_N))} i ${fmtInt(factorial(QUEUE_BIG))}; ${fmtInt(falling(Z1.n, Z1.k))} i ${fmtInt(nChooseK(Z1.n, Z1.k))}; ${fmtBig(combBig(2 * BIG_TOP, BIG_TOP))}. Liczby całkowite w Pythonie nie mają górnej granicy, więc nawet „${fmtInt(2 * BIG_TOP)} po ${fmtInt(BIG_TOP)}” wychodzi co do cyfry.`,
    },
    {
      title: `Test dokładny na ${Z1.k} + ${Z1.n - Z1.k} sesjach: pętla po wszystkich przydziałach`,
      code: `from itertools import combinations\nfrom statistics import mean\n\nprzed = [${list(PY_PRZED)}]   # średni czas klatki sesji przed wdrożeniem (ms)\npo = [${list(PY_PO)}]      # po wdrożeniu\nwszystkie = przed + po\nprawdziwa = mean(po) - mean(przed)\n\nskrajne = 0\nprzydzialy = list(combinations(range(len(wszystkie)), len(po)))   # numery sesji „po”\nfor wybrane in przydzialy:\n    grupa_po = [wszystkie[i] for i in wybrane]\n    grupa_przed = [x for i, x in enumerate(wszystkie) if i not in wybrane]\n    if mean(grupa_po) - mean(grupa_przed) <= prawdziwa + 1e-9:   # co najmniej tak niska różnica\n        skrajne += 1\n\nprint(f"przydziałów: {len(przydzialy)}, co najmniej tak skrajnych: {skrajne}")\nprint(f"różnica po - przed: {prawdziwa:.2f} ms, p = {skrajne / len(przydzialy):.3f}")`,
      note: `Wynik: ${fmtInt(PY_TEST.resamples)} przydziałów, ${fmtInt(PY_TEST.extreme)} co najmniej tak skrajnych, różnica ${fmtFixed(PY_DIFF, 2)} ms, p = ${fmtInt(PY_TEST.extreme)} / ${fmtInt(PY_TEST.resamples)} = ${fmtFixed(PY_TEST.pValue, 3)}. Test jednostronny: pytamy, czy po wdrożeniu klatka jest krótsza. Prawdziwy przydział jest wśród wyliczonych, więc nie dodajemy „+1” jak przy losowaniu. \`+ 1e-9\` chroni przed błędem zaokrąglenia przy remisach.`,
    },
  ],
  sql: [
    {
      title: `Wszystkie przydziały ${Z1.n} sesji na ${Z1.k} i ${Z1.n - Z1.k}`,
      code: `-- maska to liczba 0…${MASKS - 1}; bit nr i = 1 znaczy „sesja i po”\nSELECT maska\nFROM UNNEST(GENERATE_ARRAY(0, ${MASKS - 1})) AS maska\nWHERE BIT_COUNT(maska) = ${Z1.k}\nORDER BY maska;`,
      note: `Zwraca ${fmtInt(nChooseK(Z1.n, Z1.k))} wierszy — tyle, ile „${fmtInt(Z1.n)} po ${fmtInt(Z1.k)}”. Bez warunku \`BIT_COUNT\` byłoby ich ${fmtInt(MASKS)}: wszystkie podziały dowolnej wielkości.`,
    },
    {
      title: 'Test dokładny w SQL dla kilku sesji Areny',
      code: "WITH sesje AS (\n  SELECT\n    czas_klatki_ms,\n    ROW_NUMBER() OVER (ORDER BY czas_startu) - 1 AS nr,\n    build = '1.5' AS po\n  FROM `projekt.stacja.sesje`\n  WHERE strefa = 'arena'\n    AND build IN ('1.4', '1.5')\n    AND DATE(czas_startu) = DATE '2026-11-10'\n),\nliczby AS (\n  SELECT COUNT(*) AS n, COUNTIF(po) AS k FROM sesje\n),\nprzydzialy AS (\n  SELECT maska\n  FROM liczby, UNNEST(GENERATE_ARRAY(0, (1 << liczby.n) - 1)) AS maska\n  WHERE BIT_COUNT(maska) = liczby.k\n),\nroznice AS (\n  SELECT\n    p.maska,\n    AVG(IF(((p.maska >> s.nr) & 1) = 1, s.czas_klatki_ms, NULL))\n      - AVG(IF(((p.maska >> s.nr) & 1) = 0, s.czas_klatki_ms, NULL)) AS roznica\n  FROM przydzialy AS p\n  CROSS JOIN sesje AS s\n  GROUP BY p.maska\n),\nprawdziwa AS (\n  SELECT AVG(IF(po, czas_klatki_ms, NULL)) - AVG(IF(NOT po, czas_klatki_ms, NULL)) AS roznica\n  FROM sesje\n)\nSELECT\n  COUNT(*) AS przydzialy,\n  COUNTIF(r.roznica <= p.roznica + 1e-9) AS co_najmniej_tak_skrajne,\n  COUNTIF(r.roznica <= p.roznica + 1e-9) / COUNT(*) AS wartosc_p\nFROM roznice AS r\nCROSS JOIN prawdziwa AS p;",
      note: `Tylko dla małych liczb sesji: masek jest 2 do potęgi n, więc przy ${fmtInt(SQL_N[0])} sesjach to już ${fmtInt(2 ** SQL_N[0])} wierszy, a przy ${fmtInt(SQL_N[1])} — ${fmtInt(2 ** SQL_N[1])}. Założenia: jeden wiersz na sesję, \`czas_klatki_ms\` typu FLOAT64, \`build\` typu STRING. Dzielenie \`/\` w BigQuery zwraca FLOAT64.`,
    },
  ],
  links: [
    { label: 'Wszystkie możliwe wyniki: liczenie przez wypisanie', lessonId: '2.2' },
    { label: 'Rozkład dwumianowy: koszyki trójkąta jako szanse', lessonId: '3.2' },
    { label: 'Rozkład hipergeometryczny: „n po k” przy losowaniu bez zwracania', lessonId: '3.4' },
    { label: 'Test permutacyjny', lessonId: '7.1' },
    { label: 'Test dokładny Fishera: wszystkie tabele o tych samych sumach', lessonId: '8.B12' },
  ],
};
