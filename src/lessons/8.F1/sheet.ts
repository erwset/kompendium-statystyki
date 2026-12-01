/**
 * Lekcja 8.F1 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich to dane przykładu (12 sesji z kroków).
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'r', formula: 'suma iloczynów odchyleń / pierwiastek z (suma kwadratów odchyleń x × suma kwadratów odchyleń y)', note: 'Korelacja z lekcji 1.10.' },
    { name: 't', formula: 'r × pierwiastek z ((liczba par − 2) / (1 − r²))', note: 'Stopnie swobody: liczba par − 2. Wartość p z rozkładu t, dwustronnie.' },
    { name: 'wartość p z tasowań', formula: '(tasowania co najmniej tak skrajne + 1) / (tasowania + 1)', note: 'Tasujemy jedną kolumnę: obie kolumny zostają takie same, giną tylko pary.' },
    { name: 'rozrzut r z tasowań', formula: '1 / pierwiastek z (liczba par − 1)', note: 'Granica 5% to mniej więcej dwa takie rozrzuty.' },
    { name: 'przedział dla korelacji (Fisher)', formula: 'od tanh(atanh(r) − 1,96 / pierwiastek z (liczba par − 3)) do tanh(atanh(r) + 1,96 / pierwiastek z (liczba par − 3))', note: 'atanh(r) to przekształcenie Fishera; przedział nie jest symetryczny wokół r: korelacja nie wyjdzie poza −1 i 1.' },
    { name: 'r do kwadratu', formula: 'r × r', note: 'Część rozrzutu, która „idzie w parze” z drugą kolumną — nie dowód przyczyny.' },
  ],
  symbols: [
    { tex: 't = \\dfrac{r\\sqrt{n-2}}{\\sqrt{1-r^2}}', words: 't = r × pierwiastek z (n − 2) / pierwiastek z (1 − r²); n — liczba par' },
    { tex: 'z = \\tfrac{1}{2}\\ln\\dfrac{1+r}{1-r} = \\operatorname{atanh} r', words: 'przekształcenie Fishera; ln — logarytm naturalny' },
    { tex: '\\rho', words: 'rho — korelacja w całej populacji; r — w próbie' },
    { tex: 'H_0:\\ \\rho = 0', words: 'hipoteza zerowa: w całej populacji korelacji nie ma' },
  ],
  english: [
    { pl: 'test korelacji Pearsona', en: 'Pearson correlation test' },
    { pl: 'przekształcenie Fishera', en: 'Fisher z-transformation' },
    { pl: 'korelacja w populacji', en: 'population correlation (ρ)' },
    { pl: 'tasowanie jednej kolumny', en: 'permutation of one variable (pairings)' },
  ],
  python: [
    {
      title: 'Test Pearsona i przedział Fishera w scipy',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'obiekty = np.array([2, 3, 4, 5, 5, 6, 7, 8, 8, 9, 10, 11])  # setki obiektów w kadrze',
        'czas_ms = np.array([18, 21, 15, 19, 19, 19, 22, 23, 20, 19, 23, 22])',
        '',
        'res = stats.pearsonr(obiekty, czas_ms)',
        'ci = res.confidence_interval(0.95)',
        'print(round(res.statistic, 3), round(res.pvalue, 4))',
        'print(round(ci.low, 2), round(ci.high, 2))',
      ].join('\n'),
      note: 'Wydruk: `0.609 0.0356` oraz `0.05 0.88`. Jeden wiersz na sesję — najpierw agreguj klatki do sesji.',
    },
    {
      title: 'Tasowanie jednej kolumny',
      code: [
        'perm = stats.permutation_test(',
        '    (czas_ms,),',
        '    lambda y: np.corrcoef(obiekty, y)[0, 1],',
        "    permutation_type='pairings',",
        '    n_resamples=9999,',
        '    random_state=1,',
        ')',
        'print(round(perm.pvalue, 3))',
      ].join('\n'),
      note: "Wydruk przy random_state=1: `0.041` (inne ziarno — inna trzecia cyfra). `pairings` tasuje, która wartość trafia do której sesji.",
    },
    {
      title: 't, p i przedział ręcznie (np. z wyników SQL)',
      code: [
        'n = len(obiekty)',
        'r = res.statistic',
        't = r * np.sqrt((n - 2) / (1 - r**2))',
        'p = 2 * stats.t.sf(abs(t), n - 2)',
        'z = np.arctanh(r)',
        'blad = 1 / np.sqrt(n - 3)',
        'print(round(t, 2), round(p, 4), np.round(np.tanh([z - 1.96 * blad, z + 1.96 * blad]), 2))',
      ].join('\n'),
      note: 'Wydruk: `2.43 0.0356 [0.05 0.88]`.',
    },
  ],
  sql: [
    {
      title: 'Korelacja i t w BigQuery (najpierw agregacja do sesji)',
      code: [
        'WITH s AS (',
        '  SELECT sesja_id,',
        '         AVG(obiekty_w_kadrze) / 100 AS x,  -- setki obiektów',
        '         AVG(czas_klatki_ms) AS y',
        '  FROM `projekt.stacja.klatki`',
        "  WHERE strefa = 'arena'",
        '  GROUP BY sesja_id',
        ')',
        'SELECT CORR(x, y) AS r,',
        '       COUNT(*) AS n,',
        '       CORR(x, y) * SQRT((COUNT(*) - 2) / (1 - POW(CORR(x, y), 2))) AS t',
        'FROM s;',
      ].join('\n'),
      note: 'Kolumna `obiekty_w_kadrze` to przykład (licznik obiektów zapisywany przy każdej klatce). Wartość p policz w Pythonie: `2 * stats.t.sf(abs(t), n - 2)`.',
    },
  ],
  links: [
    { label: 'Korelacja i wykres punktowy', lessonId: '1.10' },
    { label: 'Korelacja rang', lessonId: '1.11' },
    { label: 'Test permutacyjny', lessonId: '7.1' },
    { label: 'Wielkość efektu', lessonId: '7.5' },
    { label: 'Test Spearmana i Kendalla', lessonId: '8.F2' },
    { label: 'Test permutacyjny zależności', lessonId: '8.F3' },
    { label: 'Reszty i R²', lessonId: '9.2' },
    { label: 'Korelacja a przyczynowość', lessonId: '11.1' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
  ],
};
