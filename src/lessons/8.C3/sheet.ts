/**
 * Lekcja 8.C3 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich (testerzy, różnice, nazwy tabel) to dane przykładu.
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'zmienionych', formula: 'wszyscy testerzy − testerzy bez różnicy', note: 'Testerów bez różnicy odrzucamy i raportujemy osobno; nie dopisujemy ich do żadnej strony.' },
    { name: 'liczba „gorzej” w świecie bez efektu', formula: 'rozkład dwumianowy (zmienionych; ½): oczekiwane = zmienionych × ½, odchylenie = pierwiastek z (zmienionych × ½ × ½)', note: 'Każdy zmieniony tester ma szansę pół na „gorzej”, niezależnie od pozostałych.' },
    { name: 'wartość p dwustronna', formula: '2 × szansa co najwyżej tylu zmian, ile wynosi mniejsza z dwóch liczb (poprawionych, pogorszonych)', note: 'Rozkład jest symetryczny, więc lustrzany ogon ma tę samą szansę.' },
    { name: 'z z dzwonu', formula: '(|większa liczba zmian − zmienionych / 2| − 0,5) / pierwiastek z (zmienionych / 4)', note: 'Szybkie sprawdzenie z poprawką na ciągłość (0,5); rachunek dokładny jest zawsze lepszy.' },
    { name: 'wielkość efektu', formula: 'poprawionych / zmienionych', note: 'Razem z przedziałem Wilsona. Obok osobno: poprawionych / wszyscy oraz bez różnicy / wszyscy.' },
  ],
  symbols: [
    { tex: 'S \\sim \\mathrm{Bin}\\!\\left(m, \\tfrac{1}{2}\\right), \\quad m = n_{+} + n_{-}', words: 'S to liczba „gorzej”; przy braku efektu ma rozkład dwumianowy z m próbami i szansą pół; m to liczba zmienionych, czyli poprawionych n₊ i pogorszonych n₋' },
    { tex: 'p = 2\\,P\\!\\left(S \\le \\min(n_{+}, n_{-})\\right)', words: 'wartość p to dwa razy szansa, że liczba „gorzej” nie przekroczy mniejszej z dwóch liczb zmian' },
  ],
  english: [
    { pl: 'test znaków dla par', en: 'paired sign test' },
    { pl: 'bez zmiany', en: 'ties / zero differences' },
    { pl: 'zmienieni testerzy', en: 'non-tied pairs' },
    { pl: 'odsetek poprawionych', en: 'proportion improved' },
    { pl: 'rozkład dwumianowy', en: 'binomial distribution' },
    { pl: 'poprawka na ciągłość', en: 'continuity correction' },
    { pl: 'przedział Wilsona', en: 'Wilson score interval' },
  ],
  python: [
    {
      title: 'Test znaków dla par w scipy (bez zmiany odrzucone) i przedział Wilsona',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        '# kierunek zmiany u 40 testerów: -1 płynniej, +1 gorzej, 0 bez różnicy',
        'd = np.array([-1] * 26 + [1] * 10 + [0] * 4)',
        'gorzej = int((d > 0).sum())',
        'zmienionych = int((d != 0).sum())  # bez różnicy odrzucamy',
        'wynik = stats.binomtest(gorzej, zmienionych, 0.5)',
        'print(gorzej, zmienionych, round(wynik.pvalue, 4))  # 10 36 0.0113',
        'ci = stats.binomtest(zmienionych - gorzej, zmienionych).proportion_ci(method="wilson")',
        'print(round(ci.low, 2), round(ci.high, 2))  # 0.56 0.84',
      ].join('\n'),
      note: 'Wynik: 10 „gorzej” wśród 36 zmienionych, wartość p = 0,0113; odsetek poprawionych 72%, przedział Wilsona 56–84%. `binomtest` domyślnie liczy test dwustronny.',
    },
    {
      title: 'Trzy testy par na tych samych różnicach w ms',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        '# różnice „po - przed” (ms) dwunastu graczy',
        'd = np.array([-0.6, -1.4, 0.2, -1.1, -0.9, -1.8, -0.3, -0.7, 0.4, -1.5, -0.9, -1.0])',
        'gorzej = int((d > 0).sum())',
        'zmienionych = int((d != 0).sum())',
        'p_znakow = stats.binomtest(gorzej, zmienionych, 0.5).pvalue',
        'p_wilcoxon = stats.wilcoxon(d).pvalue',
        'p_t = stats.ttest_1samp(d, 0).pvalue',
        'print(round(p_znakow, 4), round(p_wilcoxon, 4), round(p_t, 4))  # 0.0386 0.0034 0.0014',
      ].join('\n'),
      note: 'Wynik: znaki 0,0386, Wilcoxon 0,0034, t 0,0014. Znaki wyrzucają wielkości różnic, więc są najsłabsze z trzech.',
    },
  ],
  sql: [
    {
      title: 'Liczby do testu znaków z ankiety (wartość p policz w Pythonie: stats.binomtest)',
      code: [
        'SELECT',
        "  COUNTIF(ocena = 'płynniej') AS lepiej,",
        "  COUNTIF(ocena = 'gorzej') AS gorzej,",
        "  COUNTIF(ocena = 'bez różnicy') AS bez_zmian",
        'FROM `projekt.stacja.ankiety`',
        "WHERE build_porownany = '1.5';",
      ].join('\n'),
      note: '`COUNTIF` pomija wiersze bez oceny (NULL). Do `binomtest` podaj „gorzej” oraz lepiej + gorzej (bez zmiany odpada).',
    },
    {
      title: 'Kierunki zmian graczy w ms (po jednej wartości na gracza i build)',
      code: [
        'WITH g AS (',
        '  SELECT uzytkownik,',
        "    AVG(IF(build = '1.4', sredni_czas_klatki_ms, NULL)) AS przed,",
        "    AVG(IF(build = '1.5', sredni_czas_klatki_ms, NULL)) AS po",
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'arena' AND build IN ('1.4', '1.5')",
        '  GROUP BY uzytkownik',
        ')',
        'SELECT',
        '  COUNTIF(po < przed) AS przyspieszyli,',
        '  COUNTIF(po > przed) AS zwolnili,',
        '  COUNTIF(po = przed) AS bez_zmian',
        'FROM g',
        'WHERE przed IS NOT NULL AND po IS NOT NULL;',
      ].join('\n'),
      note: 'Gracz bez sesji w jednym z buildów odpada (NULL): policz takich graczy osobno. Dla danych w ms zwykle lepszy jest test Wilcoxona albo t.',
    },
  ],
  links: [
    { label: 'Test znaków (jedna próba)', lessonId: '8.A3' },
    { label: 'Test dwumianowy dokładny', lessonId: '8.A5' },
    { label: 'Rozkład dwumianowy', lessonId: '3.2' },
    { label: 'Przedział Wilsona', lessonId: '6.6' },
    { label: 'Test t dla par', lessonId: '8.C1' },
    { label: 'Test Wilcoxona dla par', lessonId: '8.C2' },
    { label: 'Test McNemara', lessonId: '8.C5' },
  ],
};
