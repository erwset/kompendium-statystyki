/**
 * Lekcja 8.B7 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich to dane karty (wydruki sprawdzone w Pythonie ze scipy).
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'wspólna mediana', formula: 'mediana wszystkich sesji obu grup razem', note: 'Przy parzystej liczbie sesji: średnia dwóch środkowych wartości.' },
    { name: 'tabela', formula: '(ile powyżej, ile nie powyżej) w każdej grupie', note: 'Sesja równa wspólnej medianie to remis; regułę jego przydziału ustal przed obejrzeniem danych.' },
    { name: 'p', formula: 'szansa tabeli co najmniej tak skrajnej przy tych samych sumach brzegowych', note: 'Rozkład hipergeometryczny; dwustronnie: suma szans tabel nie bardziej prawdopodobnych niż nasza.' },
    { name: 'szansa jednej tabeli', formula: 'wybory (powyżej w grupie przed) z (wszystkich powyżej) × wybory (reszta grupy przed) z (wszystkich nie powyżej) / wybory (liczebność grupy przed) ze wszystkich sesji', note: 'Przykład: 495 × 495 / 2 704 156 = 0,0906 dla 8 sesji przed powyżej mediany.' },
    { name: 'wielkość efektu', formula: 'różnica median po − przed, z przedziałem bootstrapowym', note: 'Test Mooda mówi „czy”, przedział mówi „o ile”.' },
  ],
  symbols: [
    { tex: 'M = \\operatorname{mediana}(X \\cup Y)', words: 'wspólna mediana: mediana wszystkich sesji obu grup razem' },
    { tex: 'A = \\#\\{X_i > M\\}', words: 'liczba sesji przed (X), które leżą powyżej wspólnej mediany' },
    { tex: 'P(A = a) = \\dfrac{\\binom{K}{a}\\binom{N-K}{n_1 - a}}{\\binom{N}{n_1}}', words: 'wybór a z K sesji powyżej razy wybór reszty grupy z pozostałych sesji, przez wszystkie wybory n₁ sesji z N (K — sesje powyżej mediany w obu grupach, n₁ — liczebność grupy przed)' },
  ],
  english: [
    { pl: 'test mediany Mooda', en: 'Mood’s median test' },
    { pl: 'wspólna mediana', en: 'grand median' },
    { pl: 'remis', en: 'tie' },
    { pl: 'tabela krzyżowa', en: 'contingency table' },
    { pl: 'rozkład hipergeometryczny', en: 'hypergeometric distribution' },
    { pl: 'różnica median', en: 'difference in medians' },
  ],
  python: [
    {
      title: 'Test mediany Mooda w scipy',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'przed = np.array([2.8, 3.0, 3.3, 3.5, 3.7, 3.9, 4.2, 4.5, 4.9, 5.4, 6.6, 8.8])',
        'po = np.array([2.3, 2.4, 2.6, 2.7, 2.9, 3.1, 3.2, 3.4, 3.6, 3.8, 4.6, 11.5])',
        "stat, p_chi, wspolna, tabela = stats.median_test(przed, po, ties='below')",
        'print(wspolna)',
        'print(tabela)',
        'print(round(p_chi, 3))',
        'print(round(stats.fisher_exact(tabela)[1], 4))',
      ].join('\n'),
      note: 'Wydruk: `3.55`, tabela `[[8 4] [4 8]]` (wiersze: powyżej i nie powyżej, kolumny: przed i po), `0.221` i `0.2203`. Domyślnie scipy liczy chi-kwadrat z poprawką Yatesa (0,221); przy małych liczbach lepszy jest dokładny `fisher_exact` (0,2203, w lekcji 0,220). Parametr `ties` (`below`, `above`, `ignore`) ustal przed obejrzeniem danych.',
    },
    {
      title: 'Wartość p z rozkładu hipergeometrycznego',
      code: [
        'from scipy.stats import hypergeom',
        '',
        '# 24 sesje, 12 powyżej wspólnej mediany, 12 losowanych do grupy „przed”',
        'rozklad = hypergeom(M=24, n=12, N=12)',
        'print(round(rozklad.sf(7), 4))',
        'print(round(2 * rozklad.sf(7), 3))',
      ].join('\n'),
      note: 'Wydruk: `0.1102` (szansa co najmniej 8 sesji przed powyżej) i `0.22` (dwustronnie, bo rozkład jest symetryczny).',
    },
  ],
  sql: [
    {
      title: 'Tabela powyżej / nie powyżej wspólnej mediany (Taras, mocny sprzęt)',
      code: [
        'WITH mediana AS (',
        '  SELECT DISTINCT PERCENTILE_CONT(czas_ladowania_s, 0.5) OVER () AS m',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'taras' AND klasa_sprzetu = 2  -- 0 słaby, 1 średni, 2 mocny",
        "    AND build IN ('1.4', '1.5')",
        ')',
        'SELECT build,',
        '  COUNTIF(czas_ladowania_s > m) AS powyzej,',
        '  COUNTIF(czas_ladowania_s <= m) AS nie_powyzej',
        'FROM `projekt.stacja.sesje` CROSS JOIN mediana',
        "WHERE strefa = 'taras' AND klasa_sprzetu = 2",
        "  AND build IN ('1.4', '1.5')",
        'GROUP BY build;',
      ].join('\n'),
      note: '`PERCENTILE_CONT(…, 0.5)` to mediana z interpolacją, czyli średnia dwóch środkowych wartości. `<=` przypisuje remisy do „nie powyżej”. Wartość p policz w Pythonie z dwóch wierszy wyniku, np. `fisher_exact`.',
    },
  ],
  links: [
    { label: 'Rozkład hipergeometryczny', lessonId: '3.4' },
    { label: 'Test znaków', lessonId: '8.A3' },
    { label: 'Test bootstrapowy (dwie grupy)', lessonId: '8.B2' },
    { label: 'Test Manna–Whitneya', lessonId: '8.B5' },
    { label: 'Test Brunnera–Munzela', lessonId: '8.B6' },
    { label: 'Test dokładny Fishera', lessonId: '8.B12' },
  ],
};
