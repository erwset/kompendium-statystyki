/**
 * Lekcja 8.A3 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich (czasy, norma, nazwy tabel) to dane przykładu.
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'liczba plusów', formula: 'liczba sesji z czasem większym niż wartość odniesienia', note: 'Sesje równe wartości odniesienia odrzucamy i zmniejszamy liczbę sesji.' },
    { name: 'szansa k plusów w świecie bez efektu', formula: 'liczba układów z k plusami / liczba wszystkich układów (dwa do potęgi liczby sesji)', note: 'Każda sesja ma szansę pół na plus, więc wszystkie układy plusów i minusów są jednakowo prawdopodobne.' },
    { name: 'wartość p dwustronna', formula: 'szansa co najmniej tylu plusów, podwojona (dla liczby plusów powyżej połowy sesji)', note: 'Rozkład jest symetryczny, więc lustrzany ogon ma tę samą szansę.' },
    { name: 'przedział z pozycji dla mediany', formula: 'od sesji o numerze d do sesji o numerze (liczba sesji + 1 − d) w szeregu rosnącym', note: 'd to najmniejsza liczba, dla której szansa na d lub mniej plusów (rozkład dwumianowy z szansą pół) wynosi co najmniej połowę poziomu błędu, czyli połowę z jednego minus poziom ufności.' },
  ],
  symbols: [
    { tex: 'S = \\#\\{\\, i : x_i > m_0 \\,\\}', words: 'S to liczba sesji, których czas x_i jest większy niż wartość odniesienia m₀ („m zero”)' },
    { tex: 'S \\sim \\mathrm{Bin}\\!\\left(n, \\tfrac{1}{2}\\right)', words: 'Przy braku zmiany S ma rozkład dwumianowy z n próbami i szansą pół' },
  ],
  english: [
    { pl: 'test znaków', en: 'sign test' },
    { pl: 'remis', en: 'tie' },
    { pl: 'mediana', en: 'median' },
    { pl: 'wartość odniesienia', en: 'reference value' },
    { pl: 'rozkład dwumianowy', en: 'binomial distribution' },
    { pl: 'przedział z pozycji', en: 'distribution-free quantile interval' },
  ],
  python: [
    {
      title: 'Test znaków w scipy (remisy odrzucone)',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'czas_s = np.array([2.6, 2.9, 3.2, 3.4, 3.5, 3.6, 3.8, 4.1, 4.4, 5.0, 6.3, 9.8])',
        'norma = 3.0',
        'plusy = int((czas_s > norma).sum())',
        'n = int((czas_s != norma).sum())  # sesje równe normie odrzucamy',
        'wynik = stats.binomtest(plusy, n, p=0.5)',
        'print(plusy, n, round(wynik.pvalue, 4))  # 10 12 0.0386',
      ].join('\n'),
      note: 'Wynik: 10 plusów na 12 sesji, wartość p = 0,0386. `binomtest` domyślnie liczy test dwustronny.',
    },
    {
      title: 'Przedział z pozycji dla mediany',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'czas_s = np.sort(np.array([2.6, 2.9, 3.2, 3.4, 3.5, 3.6, 3.8, 4.1, 4.4, 5.0, 6.3, 9.8]))',
        'n = len(czas_s)',
        'd = int(stats.binom.ppf(0.025, n, 0.5))  # numer dolnej sesji w szeregu (od 1)',
        'dol, gora = czas_s[d - 1], czas_s[n - d]',
        'pokrycie = 1 - 2 * stats.binom.cdf(d - 1, n, 0.5)',
        'print(d, n + 1 - d, dol, gora, round(pokrycie, 3))  # 3 10 3.2 5.0 0.961',
      ].join('\n'),
      note: 'Wynik: sesje o numerach 3 i 10, przedział 3,2 … 5,0 s, pokrycie 96,1%. W scipy od wersji 1.11 jest też `stats.quantile_test`.',
    },
  ],
  sql: [
    {
      title: 'Plusy, minusy i remisy w BigQuery (wartość p policz w Pythonie: stats.binomtest)',
      code: [
        'SELECT',
        '  COUNTIF(czas_ladowania_s > 3.0) AS plusy,',
        '  COUNTIF(czas_ladowania_s < 3.0) AS minusy,',
        '  COUNTIF(czas_ladowania_s = 3.0) AS remisy',
        'FROM `projekt.stacja.sesje`',
        "WHERE strefa = 'taras'",
        '  AND klasa_sprzetu = 2  -- 0 słaby, 1 średni, 2 mocny',
        "  AND build = '1.5';",
      ].join('\n'),
      note: '`COUNTIF` pomija wiersze z brakiem czasu (NULL). Do `binomtest` podaj plusy oraz plusy + minusy (remisy odpadają).',
    },
  ],
  links: [
    { label: 'Mediana', lessonId: '1.2' },
    { label: 'Średnia kontra mediana', lessonId: '1.3' },
    { label: 'Rozkład dwumianowy', lessonId: '3.2' },
    { label: 'Rozkład logarytmiczno-normalny', lessonId: '3.12' },
    { label: 'Przedział z pozycji dla mediany', lessonId: '6.7' },
    { label: 'Test t dla jednej próby', lessonId: '8.A2' },
    { label: 'Test Wilcoxona (rangowanych znaków)', lessonId: '8.A4' },
    { label: 'Test dwumianowy dokładny', lessonId: '8.A5' },
    { label: 'Test znaków dla par', lessonId: '8.C3' },
  ],
};
