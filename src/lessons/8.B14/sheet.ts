/**
 * Lekcja 8.B14 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python uruchomiony na danych kroków; SQL według tabel z ustaleń spójności (sesje, jedna wartość na sesję).
 */
import type { CardSheetSpec } from '../../engine/testCard';

const DATA = [
  'import numpy as np',
  'from scipy import stats',
  '',
  'przed = np.array([11.3, 11.7, 12.0, 12.2, 12.4, 12.6, 12.8, 13.0, 13.3, 13.7])',
  'po = np.array([9.4, 10.6, 11.4, 11.9, 12.3, 12.7, 13.1, 13.6, 14.4, 15.6])',
];

export const sheet: CardSheetSpec = {
  words: [
    { name: 'wariancja', formula: 'suma kwadratów odchyleń od średniej / (liczba sesji − 1)', note: 'Liczona osobno w każdej grupie, przez (liczba sesji − 1).' },
    { name: 'F', formula: 'wariancja grupy po / wariancja grupy przed', note: 'Rozkład F o (liczba sesji po − 1) i (liczba sesji przed − 1) stopniach swobody; tylko przy danych z dzwonu.' },
    { name: 'wartość p testu F', formula: '2 × mniejsze z dwóch pól rozkładu F: powyżej F i poniżej F', note: 'Dwa ogony, bo iloraz mógł wyjść i duży, i mały.' },
    { name: 'odległość (Levene)', formula: 'wartość bezwzględna z (wartość sesji − średnia grupy)' },
    { name: 'odległość (Brown–Forsythe)', formula: 'wartość bezwzględna z (wartość sesji − mediana grupy)' },
    { name: 'test Levene’a i Browna–Forsythe’a dla dwóch grup', formula: 'test t Studenta na odległościach obu grup', note: 'Miara Levene’a W = t do kwadratu; wartość p taka sama jak z testu t.' },
    { name: 'stosunek odchyleń', formula: 'odchylenie grupy po / odchylenie grupy przed', note: 'To pierwiastek z F.' },
    { name: 'przedział dla stosunku odchyleń', formula: 'od pierwiastka z (F / granica rozkładu F) do pierwiastka z (F × granica rozkładu F)', note: 'Granica to kwantyl 97,5% rozkładu F; przedział ważny tylko przy dzwonie, inaczej bootstrap (zob. 8.B2).' },
  ],
  symbols: [
    { tex: 'F = \\dfrac{s_B^2}{s_A^2}', words: 'F = wariancja grupy B / wariancja grupy A; s² — wariancja z próby' },
    { tex: 'Z_{ij} = \\left| Y_{ij} - \\tilde{Y}_j \\right|', words: 'Z — odległość sesji i w grupie j; Y — wartość sesji; Ỹ (y z tyldą) — mediana grupy j (Brown–Forsythe) albo średnia grupy (Levene)' },
    { tex: 'W = t^2', words: 'W — miara Levene’a; dla dwóch grup to kwadrat t z testu t Studenta na odległościach Z' },
  ],
  english: [
    { pl: 'test F dla dwóch wariancji', en: 'F-test for equality of variances' },
    { pl: 'test Levene’a', en: "Levene's test" },
    { pl: 'test Browna–Forsythe’a', en: 'Brown–Forsythe test (median-centered Levene)' },
    { pl: 'stabilność czasu klatki', en: 'consistency / variability of frame time' },
    { pl: 'stosunek odchyleń', en: 'ratio of standard deviations' },
  ],
  python: [
    {
      title: 'Brown–Forsythe i Levene w scipy',
      code: [...DATA, '', "bf = stats.levene(przed, po, center='median')  # w scipy to wartość domyślna", "lv = stats.levene(przed, po, center='mean')", "print(f'Brown–Forsythe: W = {bf.statistic:.2f}, p = {bf.pvalue:.3f}')", "print(f'Levene: W = {lv.statistic:.2f}, p = {lv.pvalue:.3f}')"].join('\n'),
      note: 'W i p wychodzą jak w krokach (W = 4,76, p = 0,043; Python wypisze je z kropką dziesiętną). Oba warianty dają to samo, bo dane są symetryczne. Uwaga: `scipy.stats.levene` bez `center` liczy Browna–Forsythe’a, nie klasycznego Levene’a. Inny odporny test rozrzutu: `scipy.stats.fligner`.',
    },
    {
      title: 'Test F ręcznie (scipy nie ma gotowego testu F dla dwóch wariancji)',
      code: [...DATA, '', 'F = po.var(ddof=1) / przed.var(ddof=1)', 'df_po, df_przed = len(po) - 1, len(przed) - 1', 'p = 2 * min(stats.f.sf(F, df_po, df_przed), stats.f.cdf(F, df_po, df_przed))', "print(f'F = {F:.2f}, p = {p:.3f}')", "print(f'stosunek odchyleń = {np.sqrt(F):.2f}')"].join('\n'),
      note: 'Wynik jak w krokach: F = 6,10, p = 0,013, stosunek odchyleń 2,47 (Python wypisze je z kropką dziesiętną). `ddof=1` to dzielenie przez (liczba sesji − 1). Wiarygodny tylko przy danych z dzwonu.',
    },
    {
      title: 'Stabilność jako metryka obok średniej (pandas)',
      code: [
        'import numpy as np',
        'import pandas as pd',
        '',
        'przed = np.array([11.3, 11.7, 12.0, 12.2, 12.4, 12.6, 12.8, 13.0, 13.3, 13.7])',
        'po = np.array([9.4, 10.6, 11.4, 11.9, 12.3, 12.7, 13.1, 13.6, 14.4, 15.6])',
        "sesje = pd.DataFrame({'build': ['1.4'] * 10 + ['1.5'] * 10, 'sredni_czas_klatki_ms': np.concatenate([przed, po])})",
        '',
        "g = sesje.groupby('build')['sredni_czas_klatki_ms']",
        "print(g.agg(srednia='mean', odchylenie='std', iqr=lambda x: x.quantile(0.75) - x.quantile(0.25)).round(2))",
      ].join('\n'),
      note: 'Wydruk jak w krokach: build 1.4 — średnia 12,5, odchylenie 0,73, IQR 0,90; build 1.5 — średnia 12,5, odchylenie 1,82, IQR 1,95 (Python pisze kropki dziesiętne). Jedna wartość na sesję, nie na klatkę.',
    },
  ],
  sql: [
    {
      title: 'Stabilność jako metryka: średnia, odchylenie i IQR sesji w buildzie',
      code: [
        'SELECT',
        '  build,',
        '  COUNT(DISTINCT sesja_id) AS liczba_sesji,',
        '  AVG(sredni_czas_klatki_ms) AS srednia_ms,',
        '  STDDEV_SAMP(sredni_czas_klatki_ms) AS odchylenie_ms,',
        '  APPROX_QUANTILES(sredni_czas_klatki_ms, 4)[OFFSET(3)]',
        '    - APPROX_QUANTILES(sredni_czas_klatki_ms, 4)[OFFSET(1)] AS iqr_ms',
        'FROM `projekt.stacja.sesje`',
        "WHERE strefa = 'hol'",
        '  AND klasa_sprzetu = 1  -- 0 słaby, 1 średni, 2 mocny',
        "  AND build IN ('1.4', '1.5')",
        'GROUP BY build;',
      ].join('\n'),
      note: '`STDDEV_SAMP` dzieli przez (liczba sesji − 1). `APPROX_QUANTILES` daje kwartyle przybliżone, więc IQR może się nieco różnić od liczonego w Pythonie.',
    },
    {
      title: 'Odległości od mediany grupy (do testu Browna–Forsythe’a w Pythonie)',
      code: [
        'SELECT',
        '  build,',
        '  sesja_id,',
        '  ABS(sredni_czas_klatki_ms',
        '      - PERCENTILE_CONT(sredni_czas_klatki_ms, 0.5) OVER (PARTITION BY build)) AS odleglosc_ms',
        'FROM `projekt.stacja.sesje`',
        "WHERE strefa = 'hol'",
        '  AND klasa_sprzetu = 1  -- 0 słaby, 1 średni, 2 mocny',
        "  AND build IN ('1.4', '1.5');",
      ].join('\n'),
      note: 'Zapytanie daje odległości; sam test (t Studenta na tych odległościach albo `scipy.stats.levene`) liczysz w Pythonie.',
    },
  ],
  links: [
    { label: 'Rozrzut: rozstęp, IQR, wariancja, odchylenie standardowe, MAD', lessonId: '1.4' },
    { label: 'Dlaczego dzielimy przez n − 1', lessonId: '1.5' },
    { label: 'Rozkłady „testowe”: t, chi-kwadrat, F', lessonId: '3.16' },
    { label: 'Założenia i ich sprawdzanie', lessonId: '7.11' },
    { label: 'Test chi-kwadrat dla wariancji', lessonId: '8.A8' },
    { label: 'Test bootstrapowy (dwie grupy)', lessonId: '8.B2' },
    { label: 'Test t Studenta', lessonId: '8.B4' },
    { label: 'Test Brunnera–Munzela', lessonId: '8.B6' },
    { label: 'Analiza wariancji Welcha', lessonId: '8.D2' },
  ],
};
