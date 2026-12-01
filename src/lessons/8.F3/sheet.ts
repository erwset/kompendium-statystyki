/**
 * Lekcja 8.F3 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich to dane z kroków (25 sesji QA w Tunelu).
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { N, RESAMPLES, SEGMENTS, nullMeanEta } from './model';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'eta kwadrat', formula: 'suma kwadratów między odcinkami / suma kwadratów całkowita', note: 'Jaką część rozrzutu tłumaczą różnice między odcinkami (zob. 8.D1).' },
    { name: 'suma kwadratów między odcinkami', formula: 'suma po odcinkach (liczba sesji w odcinku × (średnia odcinka − średnia ogólna)²)' },
    { name: 'suma kwadratów całkowita', formula: 'suma po wszystkich sesjach (czas klatki − średnia ogólna)²' },
    { name: 'eta kwadrat bez związku (średnio)', formula: '(odcinki − 1) / (sesje − 1)', note: `Przy ${fmtInt(SEGMENTS)} odcinkach i ${fmtInt(N)} sesjach: ${fmtInt(SEGMENTS - 1)} / ${fmtInt(N - 1)} ≈ ${fmtFixed(nullMeanEta(SEGMENTS, N), 2)} — nie zero.` },
    { name: 'wartość p z tasowań', formula: '(tasowania co najmniej tak skrajne + 1) / (tasowania + 1)', note: `Przy 0 skrajnych z ${fmtInt(RESAMPLES)}: 1 / ${fmtInt(RESAMPLES + 1)} ≈ ${fmtFixed(1 / (RESAMPLES + 1), 4)}, nigdy „p = 0”.` },
  ],
  symbols: [
    { tex: '\\eta^2 = \\dfrac{SS_{\\text{między}}}{SS_{\\text{całk}}}', words: 'eta kwadrat (η — „eta”) = suma kwadratów między odcinkami / suma kwadratów całkowita' },
    { tex: 'T(x, y)', words: 'dowolna miara związku kolumn x i y, ustalona przed spojrzeniem w dane' },
    { tex: 'T(x, \\pi(y))', words: 'ta sama miara po tasowaniu kolumny y; π (pi) — przetasowanie' },
    { tex: 'p = \\dfrac{\\#\\{T^* \\ge T\\} + 1}{B + 1}', words: 'T* — miara z jednego tasowania; # — „ile razy”; B — liczba tasowań' },
  ],
  english: [
    { pl: 'miara związku', en: 'measure of association' },
    { pl: 'test permutacyjny zależności', en: 'permutation test of association (independence)' },
    { pl: 'eta kwadrat', en: 'eta squared (correlation ratio)' },
    { pl: 'wymienialność', en: 'exchangeability' },
  ],
  python: [
    {
      title: 'Eta kwadrat po odcinkach i test permutacyjny w scipy',
      code: [
        'import numpy as np',
        'import pandas as pd',
        'from scipy import stats',
        '',
        'pozycja = np.arange(2, 100, 4)  # 2, 6, …, 98 m',
        'czas_ms = np.array([16.9, 15.7, 15.6, 15.2, 15.4, 19.1, 17.5, 18.3, 19.9, 20.4,',
        '                    20.3, 20.9, 22.4, 21.2, 21.9, 19.7, 18.3, 18.0, 16.7, 16.8,',
        '                    14.6, 15.8, 17.3, 15.7, 17.6])',
        'odc = pd.cut(pozycja, bins=[0, 20, 40, 60, 80, 100])  # podział ustalony z góry',
        '',
        'def eta2(y, g):',
        '    y = pd.Series(y)',
        '    m = y.mean()',
        '    miedzy = sum(len(v) * (v.mean() - m) ** 2 for _, v in y.groupby(g, observed=True))',
        '    return miedzy / ((y - m) ** 2).sum()',
        '',
        'res = stats.permutation_test((czas_ms,), lambda y: eta2(y, odc),',
        "                             permutation_type='pairings', alternative='greater',",
        '                             n_resamples=9999, random_state=1)',
        'print(round(eta2(czas_ms, odc), 3), res.pvalue)',
      ].join('\n'),
      note: "Wydruk: eta kwadrat 0,822 i wartość p 0,0001. permutation_type='pairings' z jedną próbą tasuje kolejność czasów klatki, a odcinki zostają na miejscu.",
    },
  ],
  sql: [
    {
      title: 'Eta kwadrat po pięciu odcinkach Tunelu (BigQuery)',
      code: [
        'WITH s AS (',
        '  SELECT LEAST(CAST(FLOOR(pozycja_m / 20) AS INT64), 4) AS odcinek,  -- odcinki 0–20, …, 80–100 m',
        '         sredni_czas_klatki_ms AS y',
        '  FROM `projekt.stacja.sesje_qa`',
        "  WHERE strefa = 'tunel'",
        '),',
        'm AS (SELECT AVG(y) AS sr FROM s),',
        'g AS (SELECT odcinek, COUNT(*) AS n, AVG(y) AS sr_odc FROM s GROUP BY odcinek)',
        'SELECT',
        '  (SELECT SUM(g.n * POW(g.sr_odc - m.sr, 2)) FROM g, m)',
        '  / (SELECT SUM(POW(s.y - m.sr, 2)) FROM s, m) AS eta2;',
      ].join('\n'),
      note: 'Tabela `sesje_qa` (sesje testowe bota) i kolumna `pozycja_m` (pozycja bota w metrach od wejścia) to przykład; ich układ jest jak w tabeli `sesje`. Tasowanie liczymy w Pythonie. Wariant w SQL — losowa kolejność przez ROW_NUMBER() OVER (ORDER BY RAND()) (zob. 7.1) — wymaga osobnego zapytania na każde tasowanie i jest kosztowny.',
    },
  ],
  links: [
    { label: 'Test permutacyjny i wymienialność', lessonId: '7.1' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Analiza wariancji i eta kwadrat', lessonId: '8.D1' },
    { label: 'Test korelacji Pearsona', lessonId: '8.F1' },
    { label: 'Testy Spearmana i Kendalla', lessonId: '8.F2' },
    { label: 'Sąsiednie pomiary szeregu', lessonId: '8.G2' },
    { label: 'Pozorne korelacje szeregów', lessonId: '10.4' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
  ],
};
