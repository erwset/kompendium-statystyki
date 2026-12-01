/**
 * Lekcja 8.H7 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python uruchomiony (wydruk w `note`); SQL dla BigQuery przejrzany.
 */
import type { CardSheetSpec } from '../../engine/testCard';
import { AFTER, BEFORE, BUILD, type Pt } from './model';

/** Build przed zmianą (nazwa wersji, nie liczba z danych). */
const BUILD_BEFORE = '1.5';

const rows = (g: readonly Pt[]): string => `[${g.map((p) => `[${p.map((v) => String(v)).join(', ')}]`).join(', ')}]`;

export const sheet: CardSheetSpec = {
  words: [
    { name: 'różnica środków', formula: 'środek po − środek przed', note: 'Trzy liczby: po jednej na oś (x, wysokość, z).' },
    { name: 'odległość Mahalanobisa', formula: 'długość różnicy środków mierzona w rozrzutach chmury, z jej pochyleniem', note: 'Przy niezależnych osiach: pierwiastek z sumy (różnica / rozrzut)² z każdej osi.' },
    { name: 'T²', formula: 'liczba przed × liczba po / liczba razem × odległość²' },
    { name: 'F', formula: '(liczba razem − liczba wymiarów − 1) / (liczba wymiarów × (liczba razem − 2)) × T²', note: 'Rozkład F ma tyle stopni swobody: liczba wymiarów i liczba razem − liczba wymiarów − 1. Stąd wartość p.' },
    { name: 'odległość energetyczna E', formula: '2 × średnia odległość między chmurami − średnia wewnątrz pierwszej − średnia wewnątrz drugiej', note: 'Średnie po wszystkich parach punktów (także punktu z samym sobą). Zero tylko dla identycznych chmur.' },
    { name: 'miara testu energetycznego', formula: 'liczba przed × liczba po / liczba razem × E', note: 'Wartość p obu testów: tasowanie etykiet przed / po.' },
  ],
  symbols: [
    { tex: 'T^2 = \\dfrac{n_1 n_2}{n_1 + n_2}\\, \\mathbf{d}^\\top S^{-1} \\mathbf{d}', words: 'T² = liczba przed × liczba po / liczba razem × odległość²; d — wektor różnicy środków, S — wspólna macierz kowariancji; dᵀ S⁻¹ d to kwadrat odległości Mahalanobisa („różnica podzielona przez rozrzut w trzech wymiarach naraz”)' },
    { tex: 'E = 2\\,\\mathbb{E}\\lvert X - Y\\rvert - \\mathbb{E}\\lvert X - X^{\\prime}\\rvert - \\mathbb{E}\\lvert Y - Y^{\\prime}\\rvert', words: 'E — odległość energetyczna; |X − Y| — odległość punktu z jednej chmury od punktu z drugiej; X′, Y′ — drugie, niezależne punkty z tej samej chmury; 𝔼 — średnia po wszystkich parach' },
  ],
  english: [
    { pl: 'T² Hotellinga', en: "Hotelling's T²" },
    { pl: 'odległość energetyczna', en: 'energy distance' },
    { pl: 'odległość Mahalanobisa', en: 'Mahalanobis distance' },
    { pl: 'wspólna macierz kowariancji', en: 'pooled covariance matrix' },
    { pl: 'tasowanie etykiet', en: 'permutation of labels' },
  ],
  python: [
    {
      title: 'T² Hotellinga, F i wartość p',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        `a = np.array(${rows(BEFORE)})  # przed: x, wysokość, z (m)`,
        `b = np.array(${rows(AFTER)})  # po`,
        '',
        'd = b.mean(0) - a.mean(0)                  # różnica środków',
        'S = ((len(a) - 1) * np.cov(a.T) + (len(b) - 1) * np.cov(b.T)) / (len(a) + len(b) - 2)  # wspólna macierz kowariancji',
        'mahal2 = d @ np.linalg.solve(S, d)         # kwadrat odległości Mahalanobisa',
        'n = len(a) + len(b)',
        'T2 = len(a) * len(b) / n * mahal2',
        'F = (n - 3 - 1) / (3 * (n - 2)) * T2',
        'p = stats.f.sf(F, 3, n - 3 - 1)            # 3 wymiary',
        'print(round(np.sqrt(mahal2), 2), round(T2, 2), round(F, 2), round(p, 4))  # wydruk: 1.56 18.28 5.66 0.004',
      ].join('\n'),
      note: 'Wydruk w komentarzu na końcu: odległość Mahalanobisa, T², F, p. Gotowiec: `pingouin.multivariate_ttest(a, b)`.',
    },
    {
      title: 'Odległość energetyczna z tasowaniem etykiet (dalszy ciąg poprzedniego kodu)',
      code: [
        'from scipy.spatial.distance import cdist',
        '',
        'def srednia_odl(x, y):',
        '    return cdist(x, y).mean()               # po wszystkich parach, także punkt z samym sobą',
        '',
        'def energia(x, y):',
        '    return 2 * srednia_odl(x, y) - srednia_odl(x, x) - srednia_odl(y, y)',
        '',
        'E = energia(a, b)',
        'miara = len(a) * len(b) / n * E',
        'rng = np.random.default_rng(1)',
        'pula = np.vstack([a, b])',
        'ile = 0',
        'for _ in range(999):                         # tasowanie etykiet przed / po',
        '    kol = rng.permutation(n)',
        '    e = energia(pula[kol[:len(a)]], pula[kol[len(a):]])',
        '    ile += len(a) * len(b) / n * e >= miara',
        'print(round(E, 3), round(miara, 2), (ile + 1) / 1000)  # wydruk: 0.096 0.72 0.211',
      ].join('\n'),
      note: 'Wydruk w komentarzu na końcu: E, miara testu, p z tasowań (p zależy od ziarna generatora). Gotowiec: `dcor.energy_distance(a, b)`.',
    },
  ],
  sql: [
    {
      title: 'Środki i wspólne kowariancje obu okresów w BigQuery (odwrócenie macierzy 3 × 3 i p policz w Pythonie)',
      code: [
        'WITH pierwsze AS (',
        '  SELECT s.uzytkownik,',
        `         IF(s.build = '${BUILD}', 'po', 'przed') AS okres,`,
        '         ARRAY_AGG(STRUCT(z.x, z.y, z.z) ORDER BY z.czas LIMIT 1)[OFFSET(0)] AS p   -- jeden gracz = jeden punkt: pierwsze użycie',
        '  FROM `projekt.stacja.zdarzenia` AS z',
        '  JOIN `projekt.stacja.sesje` AS s USING (sesja_id)',
        `  WHERE z.typ = 'uzycie_konsoli' AND s.strefa = 'warsztat' AND s.build IN ('${BUILD_BEFORE}', '${BUILD}')`,
        '  GROUP BY s.uzytkownik, okres',
        ')',
        'SELECT okres, COUNT(*) AS n,',
        '  AVG(p.x) AS mx, AVG(p.y) AS my, AVG(p.z) AS mz,   -- y to wysokość głowy',
        '  VAR_SAMP(p.x) AS vxx, VAR_SAMP(p.y) AS vyy, VAR_SAMP(p.z) AS vzz,',
        '  COVAR_SAMP(p.x, p.y) AS cxy, COVAR_SAMP(p.x, p.z) AS cxz, COVAR_SAMP(p.y, p.z) AS cyz',
        'FROM pierwsze',
        'GROUP BY okres',
      ].join('\n'),
      note: 'Wspólna macierz to średnia z dwóch macierzy kowariancji ważona liczbą stopni swobody (n − 1) każdej grupy.',
    },
  ],
  links: [
    { label: 'Rozkład normalny wielowymiarowy', lessonId: '3.18' },
    { label: 'Opis danych przestrzennych', lessonId: '1.15' },
    { label: 'Rozkłady „testowe”: t, chi-kwadrat, F', lessonId: '3.16' },
    { label: 'Test t Welcha', lessonId: '8.B3' },
    { label: 'Test t Studenta', lessonId: '8.B4' },
    { label: 'Test Kołmogorowa–Smirnowa (2 próby)', lessonId: '8.B8' },
    { label: 'Wiele porównań naraz', lessonId: '7.8' },
    { label: 'Porównanie dwóch map gęstości', lessonId: '8.H6' },
  ],
};
