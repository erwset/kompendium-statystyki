/**
 * Lekcja 8.H1 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania (uruchomione: wydruk w `note`).
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'średnia', formula: 'liczba zdarzeń / liczba wokseli' },
    { name: 'wskaźnik rozproszenia', formula: 'wariancja liczebności / średnia', note: 'Wariancja liczebności liczona przez (liczba wokseli − 1). Wskaźnik > 1 — skupianie albo nierówne tempo w różnych miejscach; < 1 — regularność.' },
    { name: 'chi-kwadrat', formula: 'suma (liczba w wokselu − średnia) do kwadratu / średnia = (liczba wokseli − 1) × wskaźnik' },
    { name: 'stopnie swobody', formula: 'liczba wokseli − 1' },
    { name: 'wartość p', formula: 'pole rozkładu chi-kwadrat za wynikiem (strona „skupianie”); dwustronnie 2 × mniejszy ogon' },
    { name: 'test w warstwach', formula: 'suma chi-kwadrat z warstw, stopnie swobody = suma (wokseli w warstwie − 1)', note: 'Każda warstwa z własną średnią — odejmuje różnice intensywności między warstwami.' },
  ],
  symbols: [
    { tex: 'X^2 = \\sum_{i=1}^{k} \\dfrac{(n_i - \\bar n)^2}{\\bar n} \\sim \\chi^2_{k-1}', words: 'X² = suma po wokselach (n_i − n̄)² / n̄; ma w przybliżeniu rozkład chi-kwadrat o k − 1 stopniach swobody; n_i — liczba w wokselu i, n̄ — średnia, k — liczba wokseli' },
    { tex: '\\text{wskaźnik} = \\dfrac{s^2}{\\bar n} = \\dfrac{X^2}{k-1}', words: 'wskaźnik rozproszenia = wariancja liczebności s² / średnia n̄ = X² / (k − 1)' },
  ],
  english: [
    { pl: 'test zliczeń w komórkach', en: 'quadrat count test (index of dispersion test)' },
    { pl: 'wskaźnik rozproszenia', en: 'index of dispersion (variance-to-mean ratio)' },
    { pl: 'woksel', en: 'voxel' },
    { pl: 'pełna losowość przestrzenna', en: 'complete spatial randomness (CSR)' },
  ],
  python: [
    {
      title: 'Test z liczebności wokseli',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        '# liczby kolizji w 63 wokselach Areny (kolejność wokseli nie ma znaczenia)',
        'c = np.array([1, 2, 2, 3, 4, 7, 6, 2, 1, 3, 2, 3, 5, 7, 3, 4, 4, 2, 1, 2, 3,',
        '              0, 1, 1, 2, 3, 4, 5, 1, 0, 2, 1, 2, 4, 3, 2, 3, 3, 4, 0, 1, 2,',
        '              2, 0, 1, 0, 1, 2, 1, 0, 3, 0, 1, 0, 1, 1, 1, 0, 0, 0, 0, 1, 0])',
        'wskaznik = c.var(ddof=1) / c.mean()',
        'x2 = ((c - c.mean())**2).sum() / c.mean()   # = (c.size - 1) * wskaznik',
        'df = c.size - 1',
        'p = stats.chi2.sf(x2, df)                     # strona „skupianie”',
        'p2 = 2 * min(p, stats.chi2.cdf(x2, df))       # dwustronnie',
        'print(round(wskaznik, 2), round(x2, 1), df, round(p, 4), round(p2, 4))',
      ].join('\n'),
      note: 'Wydruk: `1.5 93.0 62 0.0066 0.0132`.',
    },
    {
      title: 'Od pozycji zdarzeń do liczebności (z pustymi wokselami)',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'rng = np.random.default_rng(1)',
        'pts = rng.uniform([-4, 0, -10], [10, 6, -4], size=(126, 3))  # tu: pozycje kolizji x, y, z',
        'counts, _ = np.histogramdd(pts, bins=(7, 3, 3), range=[(-4, 10), (0, 6), (-10, -4)])',
        'c = counts.ravel()                      # 63 woksele, także puste',
        'x2 = ((c - c.mean())**2).sum() / c.mean()',
        'print(c.size, round(c.var(ddof=1) / c.mean(), 2), round(stats.chi2.sf(x2, c.size - 1), 3))',
      ].join('\n'),
      note: 'Wydruk przy tym ziarnie: `63 0.85 0.785` (losowe rozsianie — wskaźnik bliski 1). Prawdziwe pozycje: np. `zdarzenia[[\'x\', \'y\', \'z\']].to_numpy()`.',
    },
  ],
  sql: [
    {
      title: 'Wskaźnik i chi-kwadrat z wokseli Areny (z pustymi wokselami)',
      code: [
        'WITH siatka AS (',
        '  SELECT ix, iy, iz',
        '  FROM UNNEST(GENERATE_ARRAY(0, 6)) AS ix, UNNEST(GENERATE_ARRAY(0, 2)) AS iy, UNNEST(GENERATE_ARRAY(0, 2)) AS iz',
        '),',
        'z AS (',
        '  SELECT CAST(FLOOR((x + 4) / 2) AS INT64) AS ix, CAST(FLOOR(y / 2) AS INT64) AS iy,',
        '         CAST(FLOOR((z + 10) / 2) AS INT64) AS iz, COUNT(*) AS n',
        '  FROM `projekt.stacja.zdarzenia`',
        "  WHERE typ = 'kolizja' AND x >= -4 AND x < 10 AND y >= 0 AND y < 6 AND z >= -10 AND z < -4",
        '  GROUP BY ix, iy, iz',
        '),',
        'c AS (SELECT IFNULL(n, 0) AS n FROM siatka LEFT JOIN z USING (ix, iy, iz))',
        'SELECT VAR_SAMP(n) / AVG(n) AS wskaznik, (COUNT(*) - 1) * VAR_SAMP(n) / AVG(n) AS chi2, COUNT(*) - 1 AS stopnie',
        'FROM c;',
      ].join('\n'),
      note: 'LEFT JOIN z siatką dokłada puste woksele (bez nich wskaźnik wyjdzie fałszywie). Liczenie sesji zamiast kolizji (pułapka 1): `COUNT(DISTINCT sesja_id)` zamiast `COUNT(*)`. Wartość p: w Pythonie (`stats.chi2.sf`).',
    },
  ],
  links: [
    { label: 'Wskaźnik rozproszenia i nadmierna zmienność', lessonId: '3.5' },
    { label: 'Proces Poissona i pełna losowość przestrzenna', lessonId: '3.6' },
    { label: 'Woksele', lessonId: '1.15' },
    { label: 'Rozmiar woksela i efekt brzegu', lessonId: '5.18' },
    { label: 'Najbliższy sąsiad', lessonId: '8.H2' },
    { label: 'Funkcja K', lessonId: '8.H3' },
    { label: 'Zdarzenia jednej sesji', lessonId: '12.1' },
    { label: 'Zdarzenia a ruch (ekspozycja)', lessonId: '12.7' },
  ],
};
