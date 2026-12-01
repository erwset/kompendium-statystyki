/**
 * Lekcja 8.F5 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python uruchomiony na danych lekcji; wydruki w uwagach to prawdziwe wyniki. Bez C#.
 */
import { fmtInt } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { N, factorial } from './model';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'odległość dwóch sond', formula: 'pierwiastek z (różnica x × różnica x + różnica z × różnica z)', note: 'Położenia w metrach; z góry „góra” to −z, ale w odległości kierunek nie ma znaczenia.' },
    { name: 'różnica wartości', formula: 'dłuższy czas klatki − krótszy czas klatki', note: 'Różnica bez znaku, czyli |czas 1 − czas 2|.' },
    { name: 'macierz odległości', formula: 'tabela „każda sonda z każdą”, w której stoi odległość albo różnica wartości tej pary', note: 'Pary leżą nad i pod przekątną symetrycznie, więc liczy się jedną połowę.' },
    { name: 'r (korelacja par)', formula: 'korelacja (zob. 1.10) wszystkich odległości w metrach z odpowiadającymi im różnicami wartości, po parach nad przekątną obu macierzy', note: 'Dodatnie r: bliższe sondy mają podobniejsze wartości.' },
    { name: 'liczba ułożeń', formula: 'liczba sond × (liczba sond − 1) × … × 2 × 1', note: 'Tyle jest sposobów przypisania czasów sondom (zob. 2.8).' },
    { name: 'tasowanie sond', formula: 'przestaw sondy w macierzy wartości: wiersz i kolumna razem, macierz odległości zostaje', note: 'Tasujemy jednostki, nie pary: pary dzielą sondy.' },
    { name: 'wartość p z ułożeń', formula: 'ułożenia z r co najmniej tak dużym / wszystkie ułożenia', note: 'Przy pełnym przeglądzie bez „+ 1”; przy losowych tasowaniach: (ułożenia z r co najmniej tak dużym + 1) / (liczba tasowań + 1).' },
  ],
  symbols: [
    { tex: 'D_A,\\; D_B', words: 'D_A, D_B — macierze odległości (w metrach i w milisekundach)' },
    { tex: 'r_M = \\mathrm{corr}\\big(D_A[i<j],\\, D_B[i<j]\\big)', words: 'r_M = korelacja elementów nad przekątną macierzy D_A z odpowiadającymi elementami macierzy D_B' },
    { tex: '\\pi', words: 'π — przetasowanie sond (wiersze i kolumny macierzy D_B razem)' },
  ],
  english: [
    { pl: 'macierz odległości', en: 'distance matrix' },
    { pl: 'test Mantela', en: 'Mantel test' },
    { pl: 'pełny przegląd ułożeń', en: 'exact (complete) permutation test' },
    { pl: 'tasowanie sond (jednostek)', en: 'permuting the units (rows and columns together)' },
    { pl: 'liczba ułożeń', en: 'number of permutations' },
  ],
  python: [
    {
      title: 'Dwie macierze odległości i r (jako listy par, scipy)',
      code: [
        'import numpy as np',
        'from scipy import stats',
        'from scipy.spatial.distance import pdist',
        '',
        'x = np.array([5, 20, 25, 35, 45, 50, 60, 70])',
        'z = np.array([5, 30, 10, 25, 5, 35, 20, 30])',
        'czas = np.array([17.1, 17.6, 17.3, 17.2, 17.6, 17.4, 18.2, 19.2])',
        '',
        "odl = pdist(np.column_stack([x, z]))                # 28 odległości w metrach",
        "roznica = pdist(czas.reshape(-1, 1), 'cityblock')   # 28 różnic w milisekundach",
        'r = np.corrcoef(odl, roznica)[0, 1]',
        'print(round(r, 3))',
        '',
        "naiwne = stats.pearsonr(odl, roznica, alternative='greater')   # pary jak niezależne: błąd",
        'print(round(naiwne.pvalue, 4))',
      ].join('\n'),
      note: 'Wydruk: `0.44` i `0.0095`. `pdist` oddaje elementy nad przekątną macierzy w kolejności A–B, A–C, …, G–H; odległość `cityblock` dla jednej liczby to |różnica|. Drugi wynik pokazuje, jak NIE liczyć: pary dzielą sondy.',
    },
    {
      title: 'Test Mantela: tasujemy sondy (wiersze i kolumny razem)',
      code: [
        'import numpy as np',
        'from scipy.spatial.distance import pdist, squareform',
        '',
        'x = np.array([5, 20, 25, 35, 45, 50, 60, 70])',
        'z = np.array([5, 30, 10, 25, 5, 35, 20, 30])',
        'czas = np.array([17.1, 17.6, 17.3, 17.2, 17.6, 17.4, 18.2, 19.2])',
        'odl = pdist(np.column_stack([x, z]))',
        "roznica = pdist(czas.reshape(-1, 1), 'cityblock')",
        'r = np.corrcoef(odl, roznica)[0, 1]',
        '',
        'n = len(czas)',
        'D = squareform(roznica)                 # macierz różnic 8 x 8',
        'gora = np.triu_indices(n, 1)            # elementy nad przekątną, w kolejności pdist',
        'rng = np.random.default_rng(1)',
        'wiecej = 0',
        'for _ in range(9999):',
        '    p = rng.permutation(n)              # nowe przypisanie czasów sondom',
        '    if np.corrcoef(odl, D[np.ix_(p, p)][gora])[0, 1] >= r - 1e-12:',
        '        wiecej += 1',
        'print((wiecej + 1) / (9999 + 1))',
      ].join('\n'),
      note: `Wydruk przy tym ziarnie: \`0.0526\`. Wszystkie ${N}! = ${fmtInt(factorial(N))} ułożeń da się przejrzeć pętlą po \`itertools.permutations(range(n))\` i wtedy wartość p liczy się bez „+ 1”. Gotowa funkcja istnieje w pakiecie scikit-bio (\`skbio.stats.distance.mantel\`), poza standardową instalacją.`,
    },
  ],
  sql: [
    {
      title: 'Pary sond z odległością i różnicą czasów, potem r w BigQuery (tasowanie sond w Pythonie)',
      code: [
        'WITH pary AS (',
        '  SELECT',
        '    a.sonda AS sonda_a,',
        '    b.sonda AS sonda_b,',
        '    SQRT(POW(a.x - b.x, 2) + POW(a.z - b.z, 2)) AS odl_m,',
        '    ABS(a.sredni_czas_klatki_ms - b.sredni_czas_klatki_ms) AS roznica_ms',
        '  FROM `projekt.stacja.sondy` AS a',
        '  JOIN `projekt.stacja.sondy` AS b ON a.sonda < b.sonda',
        ')',
        'SELECT COUNT(*) AS pary, CORR(odl_m, roznica_ms) AS r',
        'FROM pary;',
      ].join('\n'),
      note: 'Warunek `a.sonda < b.sonda` bierze każdą parę raz. Tabela `sondy` ma po jednym wierszu na sondę: `sonda`, `x`, `z`, `sredni_czas_klatki_ms`. Wartości p z tasowania policz w Pythonie.',
    },
  ],
  links: [
    { label: 'Korelacja', lessonId: '1.10' },
    { label: 'Liczba ułożeń', lessonId: '2.8' },
    { label: 'Tasowanie i wymienialność', lessonId: '7.1' },
    { label: 'Test korelacji Pearsona', lessonId: '8.F1' },
    { label: 'Test permutacyjny zależności', lessonId: '8.F3' },
    { label: 'I Morana: inna miara podobieństwa sąsiadów', lessonId: '8.H4' },
    { label: 'Wspólna przyczyna', lessonId: '11.1' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
  ],
};
