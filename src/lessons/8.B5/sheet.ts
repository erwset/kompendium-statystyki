/**
 * Lekcja 8.B5 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich to dane karty.
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'U', formula: 'liczba par (sesja przed, sesja po), w których sesja po jest krótsza', note: 'Remis liczy się za pół pary. Par jest liczba sesji przed × liczba sesji po.' },
    { name: 'szansa przewagi', formula: 'U / (liczba sesji przed × liczba sesji po)', note: '0,5 = żadna grupa nie wygrywa częściej; 0,74 = sesja po wygrywa w trzech na cztery pary.' },
    { name: 'U (skrót przez rangi)', formula: 'suma rang grupy przed − liczba sesji przed × (liczba sesji przed + 1) / 2', note: 'Rangi w jednym szeregu obu grup; remis dostaje średnią rangę.' },
    { name: 'z (przybliżenie dzwonem)', formula: '(U − liczba sesji przed × liczba sesji po / 2) / pierwiastek z (liczba sesji przed × liczba sesji po × (liczba sesji przed + liczba sesji po + 1) / 12)', note: 'Bez remisów; przy remisach mianownik jest nieco mniejszy (poprawka na remisy).' },
    { name: 'przesunięcie Hodgesa–Lehmanna', formula: 'mediana wszystkich różnic „sesja po − sesja przed”', note: 'Typowa różnica w sekundach — wielkość efektu obok szansy przewagi.' },
  ],
  symbols: [
    { tex: 'U = \\sum_i \\sum_j \\left( [Y_j < X_i] + \\tfrac12 [Y_j = X_i] \\right)', words: 'dla każdej pary (Xᵢ — sesja przed, Yⱼ — sesja po) dodaj 1, gdy sesja po jest krótsza, i pół przy remisie' },
    { tex: 'H_0:\\ P(Y < X) = \\tfrac12', words: 'świat bez efektu: obie grupy mają ten sam rozkład, więc sesja po wygrywa połowę par' },
  ],
  english: [
    { pl: 'test Manna–Whitneya', en: 'Mann–Whitney U test (Wilcoxon rank-sum test)' },
    { pl: 'statystyka U', en: 'U statistic' },
    { pl: 'szansa przewagi', en: 'probability of superiority (common-language effect size)' },
    { pl: 'przesunięcie Hodgesa–Lehmanna', en: 'Hodges–Lehmann shift estimate' },
    { pl: 'suma rang', en: 'rank sum' },
  ],
  python: [
    {
      title: 'Mann–Whitney w scipy — uwaga na kierunek U',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'przed = np.array([2.8, 3.0, 3.3, 3.5, 3.7, 3.9, 4.2, 4.5, 4.9, 5.4, 6.6, 8.8])',
        'po = np.array([2.3, 2.4, 2.6, 2.7, 2.9, 3.1, 3.2, 3.4, 3.6, 3.8, 4.6, 11.5])',
        "r = stats.mannwhitneyu(po, przed, method='exact')",
        'U_po_krotsze = len(po) * len(przed) - r.statistic',
        'print(r.statistic, U_po_krotsze, round(r.pvalue, 4))',
        'print(round(U_po_krotsze / (len(po) * len(przed)), 2))',
        'print(np.median(np.subtract.outer(po, przed)))',
      ].join('\n'),
      note: 'Wydruk: `37.0 107.0 0.0449`, potem `0.74` i `-0.8500000000000003` (−0,85 z resztką zaokrąglenia). `r.statistic` to pary, w których **po > przed** (37), a nie wygrane „po krótsze” (107).',
    },
  ],
  sql: [
    {
      title: 'Suma rang i U w BigQuery (Taras, mocny sprzęt)',
      code: [
        'WITH r AS (',
        '  SELECT build,',
        '    RANK() OVER (ORDER BY czas_ladowania_s) AS r_min,',
        '    COUNT(*) OVER (PARTITION BY czas_ladowania_s) AS remis',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'taras' AND klasa_sprzetu = 2  -- 0 słaby, 1 średni, 2 mocny",
        "    AND build IN ('1.4', '1.5')",
        ')',
        'SELECT build, COUNT(*) AS n,',
        '  SUM(r_min + (remis - 1) / 2) AS suma_rang,',
        '  SUM(r_min + (remis - 1) / 2) - COUNT(*) * (COUNT(*) + 1) / 2 AS u',
        'FROM r',
        'GROUP BY build;',
      ].join('\n'),
      note: '`RANK()` daje remisom najniższe miejsce; dodanie (liczba remisujących − 1) / 2 zamienia je na średnią rangę. Wiersz build 1.4 („przed”) ma u = pary, w których sesja po jest krótsza.',
    },
    {
      title: 'Małe grupy: pary wprost',
      code: [
        'WITH s AS (',
        '  SELECT build, czas_ladowania_s AS x',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'taras' AND klasa_sprzetu = 2",
        ')',
        'SELECT COUNTIF(po.x < przed.x) + 0.5 * COUNTIF(po.x = przed.x) AS u,',
        '  COUNT(*) AS pary',
        'FROM s AS przed CROSS JOIN s AS po',
        "WHERE przed.build = '1.4' AND po.build = '1.5';",
      ].join('\n'),
      note: 'Złączenie każdy z każdym rośnie jak liczba sesji przed × liczba sesji po — tylko dla setek sesji, nie milionów.',
    },
  ],
  links: [
    { label: 'Rangi i para zgodna', lessonId: '1.11' },
    { label: 'Rangi a „o ile”', lessonId: '3.20' },
    { label: 'Wielkość efektu', lessonId: '7.5' },
    { label: 'Test nieparametryczny', lessonId: '7.14' },
    { label: 'Test permutacyjny (dwie grupy)', lessonId: '8.B1' },
    { label: 'Test bootstrapowy (dwie grupy)', lessonId: '8.B2' },
    { label: 'Test t Welcha', lessonId: '8.B3' },
    { label: 'Test Brunnera–Munzela', lessonId: '8.B6' },
    { label: 'Test mediany Mooda', lessonId: '8.B7' },
    { label: 'Test Wilcoxona dla par', lessonId: '8.C2' },
  ],
};
