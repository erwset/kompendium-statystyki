/**
 * Lekcja 8.D9 — ściąga (część autora; szablon dopisuje świat bez trendu, założenia i odpowiednik symulacyjny).
 * Python uruchomiony na danych lekcji (numpy + scipy); SQL dla BigQuery, bez C#.
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'wspólny odsetek', formula: 'wszystkie zdarzenia / wszystkie sesje' },
    { name: 'nadwyżka poziomu', formula: 'zdarzenia − sesje poziomu × wspólny odsetek', note: 'Ile zdarzeń ponad to, co dałby wspólny odsetek; ujemna oznacza niedobór.' },
    { name: 'T', formula: 'suma po poziomach z (punktacja × nadwyżka poziomu)', note: 'Duże, gdy nadwyżki są ujemne na niskich poziomach i dodatnie na wysokich.' },
    { name: 'wariancja T', formula: 'wspólny odsetek × (1 − wspólny odsetek) × (suma z sesje × punktacja² − (suma z sesje × punktacja)² / wszystkie sesje)' },
    { name: 'z', formula: 'T / pierwiastek z wariancji T', note: 'Wartość p dwustronnie z rozkładu normalnego.' },
    { name: 'nachylenie', formula: 'T / (suma po poziomach z sesje × (punktacja − średnia punktacja)²)', note: 'O ile rośnie odsetek na jedną jednostkę punktacji; przy punktacji 1, 2, 3, … na jeden poziom.' },
    { name: 'chi-kwadrat tabeli', formula: 'z² (trend) + reszta (odchylenie od prostej)', note: 'Trend ma 1 stopień swobody, reszta o jeden mniej niż cała tabela.' },
  ],
  symbols: [
    { tex: 'T = \\sum_i t_i\\,(x_i - n_i \\bar p)', words: 'T = suma po poziomach z (punktacja × (zdarzenia − sesje poziomu × wspólny odsetek)); t — punktacja, x — zdarzenia, n — sesje poziomu, p z kreską — wspólny odsetek' },
    { tex: '\\mathrm{Var}(T) = \\bar p\\,(1-\\bar p)\\Big[\\sum_i n_i t_i^2 - \\dfrac{(\\sum_i n_i t_i)^2}{N}\\Big]', words: 'wariancja T = wspólny odsetek × (1 − wspólny odsetek) × (suma sesje × punktacja² − (suma sesje × punktacja)² / wszystkie sesje); N — wszystkie sesje' },
    { tex: 'z = T / \\sqrt{\\mathrm{Var}(T)}', words: 'z = T / pierwiastek z wariancji T' },
  ],
  english: [
    { pl: 'test trendu Cochrana–Armitage’a', en: 'Cochran–Armitage test for trend' },
    { pl: 'punktacja poziomów', en: 'scores' },
    { pl: 'nachylenie', en: 'slope' },
    { pl: 'wspólny odsetek', en: 'pooled proportion' },
    { pl: 'odchylenie od prostej', en: 'deviation from linearity' },
  ],
  python: [
    {
      title: 'Test trendu w numpy i scipy (dane lekcji)',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'awarie = np.array([10, 12, 16, 22])',
        'sesje = np.array([150, 150, 150, 150])',
        'punktacja = np.array([1, 2, 3, 4])',
        '',
        'p = awarie.sum() / sesje.sum()',
        'T = (punktacja * (awarie - sesje * p)).sum()',
        'rozrzut = (sesje * punktacja**2).sum() - (sesje * punktacja).sum() ** 2 / sesje.sum()',
        'wariancja = p * (1 - p) * rozrzut',
        'z = T / np.sqrt(wariancja)',
        'p_trendu = 2 * stats.norm.sf(abs(z))',
        'nachylenie = T / rozrzut',
        'print(round(T, 1), round(wariancja, 1), round(z, 2), round(p_trendu, 3), round(100 * nachylenie, 1))',
        '',
        'tabela = np.column_stack([awarie, sesje - awarie])',
        'chi2, p_chi, df, _ = stats.chi2_contingency(tabela, correction=False)',
        'print(round(chi2, 2), df, round(p_chi, 2), round(z**2, 2))',
      ].join('\n'),
      note: 'Pierwszy wydruk: `20.0 67.5 2.43 0.015 2.7` (T, wariancja T, z, p, nachylenie w punktach procentowych na poziom). Drugi: `6.22 3 0.1 5.93` (chi-kwadrat tabeli, stopnie swobody, p, z² trendu). Gotowa wersja: `Table(tabela).test_ordinal_association()` z biblioteki statsmodels (nie ma jej w każdym środowisku).',
    },
  ],
  sql: [
    {
      title: 'z testu trendu w BigQuery (p policz w Pythonie: stats.norm.sf)',
      code: [
        'WITH g AS (',
        '  SELECT poziom_grafiki AS t, COUNT(*) AS n, COUNTIF(awaria) AS x',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'arena'",
        '    AND klasa_sprzetu = 1  -- 0 słaby, 1 średni, 2 mocny',
        '  GROUP BY t',
        '), s AS (',
        '  SELECT SUM(x) / SUM(n) AS wspolny, SUM(n) AS wszystkie,',
        '         SUM(n * t) AS snt, SUM(n * t * t) AS sntt',
        '  FROM g',
        ')',
        'SELECT',
        '  SUM(g.t * (g.x - g.n * s.wspolny)) AS T,',
        '  SUM(g.t * (g.x - g.n * s.wspolny))',
        '    / SQRT(ANY_VALUE(s.wspolny * (1 - s.wspolny) * (s.sntt - s.snt * s.snt / s.wszystkie))) AS z',
        'FROM g CROSS JOIN s',
      ].join('\n'),
      note: 'Zakłada kolumnę `poziom_grafiki` zakodowaną liczbą 1–4 (niski … ultra); w tabeli `sesje` z ustaleń projektu jej nie ma, więc trzeba ją dodać albo policzyć z ustawień. Jedno zapytanie na jedną strefę i klasę sprzętu.',
    },
  ],
  links: [
    { label: 'Test chi-kwadrat niezależności (tabela dowolna)', lessonId: '8.D8' },
    { label: 'Test dwóch odsetków', lessonId: '8.B10' },
    { label: 'Test z (znany rozrzut)', lessonId: '8.A1' },
    { label: 'Regresja liniowa', lessonId: '9.1' },
    { label: 'Regresja logistyczna', lessonId: '9.8' },
    { label: 'Ogród ścieżek', lessonId: '7.9' },
  ],
};
