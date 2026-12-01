/**
 * Lekcja 8.G4 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich to dane z kroków (16 tygodni Tarasu).
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'S', formula: 'liczba par (wcześniejszy, późniejszy), w których późniejszy jest większy − liczba par, w których późniejszy jest mniejszy', note: 'Par jest liczba × (liczba − 1) / 2; remisy nie liczą się ani w górę, ani w dół.' },
    { name: 'wariancja S (bez remisów)', formula: 'liczba × (liczba − 1) × (2 × liczba + 5) / 18', note: 'Przy remisach od nawiasu odejmuje się poprawkę za każdą grupę równych wartości; rozrzut S = pierwiastek z wariancji.' },
    { name: 'z', formula: '(S − 1) / rozrzut S dla S > 0; (S + 1) / rozrzut S dla S < 0; 0 dla S = 0', note: 'Wartość p z dzwonu, dwustronnie. Poprawka „∓ 1”, bo S zmienia się co 2.' },
    { name: 'nachylenie Sena', formula: 'mediana po wszystkich parach z (późniejsza − wcześniejsza) / odstęp w czasie', note: 'Tempo zmiany na krok czasu (np. s na tydzień); pojedyncza awaria go nie przekręca.' },
    { name: 'tau', formula: 'S / liczba par', note: 'Od −1 (stale maleje) do 1 (stale rośnie).' },
  ],
  symbols: [
    { tex: 'S = \\sum_{i<j} \\operatorname{sgn}(x_j - x_i)', words: 'suma znaków po wszystkich parach: sgn — „znak”: +1, gdy późniejsza większa, −1, gdy mniejsza, 0 przy remisie' },
    { tex: '\\operatorname{Var}(S) = \\dfrac{n(n-1)(2n+5)}{18}', words: 'wariancja S bez remisów; n — liczba punktów szeregu' },
    { tex: '\\beta_{Sen} = \\operatorname{median}\\left(\\dfrac{x_j - x_i}{j - i}\\right)', words: 'beta Sena — mediana nachyleń wszystkich par (i wcześniejszy, j późniejszy)' },
  ],
  english: [
    { pl: 'trend monotoniczny', en: 'monotonic trend' },
    { pl: 'test Manna–Kendalla', en: 'Mann–Kendall trend test' },
    { pl: 'nachylenie Sena', en: "Sen's slope (Theil–Sen estimator)" },
    { pl: 'pary w górę / w dół', en: 'concordant / discordant pairs in time' },
  ],
  python: [
    {
      title: 'Kendall z czasem jako pierwszą kolumną i nachylenie Sena (scipy)',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'mediana_s = np.array([3.21, 3.30, 6.40, 3.28, 3.42, 3.37, 3.51, 3.46,',
        '                      3.60, 3.55, 3.71, 3.66, 3.80, 3.77, 3.93, 3.88])',
        'tydzien = np.arange(1, len(mediana_s) + 1)',
        '',
        "tau = stats.kendalltau(tydzien, mediana_s, method='asymptotic')",
        'print(round(tau.statistic, 3), round(tau.pvalue, 4))',
        'sen = stats.theilslopes(mediana_s, tydzien)',
        'print(round(sen.slope, 3), round(sen.low_slope, 3), round(sen.high_slope, 3))',
      ].join('\n'),
      note: "Wydruk: `0.667 0.0003` oraz `0.045 0.037 0.052` (nachylenie Sena z przedziałem). `method='asymptotic'` daje p Manna–Kendalla bez poprawki „− 1”; domyślnie przy krótkim szeregu bez remisów scipy liczy p dokładne (tu ok. 0,00013). Wersje z poprawkami (sezonowa, na autokorelację) ma pakiet `pymannkendall` (poza standardem).",
    },
    {
      title: 'S, wariancja, z i p ręcznie (jak w karcie)',
      code: [
        'n = len(mediana_s)',
        'S = sum(np.sign(mediana_s[j] - mediana_s[i]) for i in range(n) for j in range(i + 1, n))',
        'war = n * (n - 1) * (2 * n + 5) / 18',
        'z = (S - 1) / np.sqrt(war) if S > 0 else (S + 1) / np.sqrt(war) if S < 0 else 0.0',
        'p = 2 * stats.norm.sf(abs(z))',
        'print(int(S), round(war, 1), round(z, 2), round(p, 4))',
      ].join('\n'),
      note: 'Ciąg dalszy poprzedniego fragmentu (te same `mediana_s`, `np`, `stats`). Wydruk: `80 493.3 3.56 0.0004`. Bez poprawki na remisy — przy zaokrąglonych danych użyj `pymannkendall`.',
    },
  ],
  sql: [
    {
      title: 'S i nachylenie Sena z par tygodni (p policz w Pythonie: 2 × norm.sf)',
      code: [
        '-- wiersz = jedno ładowanie: dzien (DATE), strefa, czas_ladowania_s',
        'WITH w AS (',
        '  SELECT DATE_TRUNC(dzien, WEEK) AS tydz,',
        '         APPROX_QUANTILES(czas_ladowania_s, 2)[OFFSET(1)] AS med',
        '  FROM `projekt.stacja.ladowania`',
        "  WHERE strefa = 'taras'",
        '  GROUP BY tydz',
        '), p AS (',
        '  SELECT SIGN(b.med - a.med) AS znak,',
        '         (b.med - a.med) / DATE_DIFF(b.tydz, a.tydz, WEEK) AS nach',
        '  FROM w AS a JOIN w AS b ON a.tydz < b.tydz',
        ')',
        'SELECT SUM(znak) AS S,',
        '       COUNT(*) AS liczba_par,',
        '       APPROX_QUANTILES(nach, 2)[OFFSET(1)] AS nachylenie_sena',
        'FROM p;',
      ].join('\n'),
      note: '`APPROX_QUANTILES` daje medianę przybliżoną (przy małej liczbie par zwykle dokładną). Wariancja S: liczba × (liczba − 1) × (2 × liczba + 5) / 18, gdzie liczba = liczba tygodni.',
    },
  ],
  links: [
    { label: 'Korelacja rangowa (Spearman, Kendall)', lessonId: '1.11' },
    { label: 'Opis danych w czasie', lessonId: '1.16' },
    { label: 'Testy korelacji Spearmana i Kendalla', lessonId: '8.F2' },
    { label: 'Test serii (Walda–Wolfowitza)', lessonId: '8.G1' },
    { label: 'Test autokorelacji i test Ljunga–Boxa', lessonId: '8.G2' },
    { label: 'Testy punktu zmiany: CUSUM i Pettitta', lessonId: '8.G6' },
    { label: 'Regresja liniowa', lessonId: '9.1' },
    { label: 'Składniki szeregu', lessonId: '10.1' },
    { label: 'Wykrywanie punktu zmiany', lessonId: '10.7' },
  ],
};
