/**
 * Lekcja 8.F4 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich to dane przykładu (10 sesji Tarasu z kroków).
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    {
      name: 'korelacja punktowo-dwuseryjna',
      formula: '(średnia grupy 1 − średnia grupy 0) / odchylenie wszystkich (przez liczbę sesji) × pierwiastek z (udział grupy 1 × udział grupy 0)',
      note: 'Zwykła korelacja (zob. 1.10), gdy jedna kolumna to 0 i 1. Zamiana kodów zmienia tylko znak.',
    },
    { name: 't z korelacji', formula: 'korelacja × pierwiastek z ((liczba sesji − 2) / (1 − korelacja²))', note: 'Stopnie swobody: liczba sesji − 2. To dokładnie t Studenta z 8.B4, więc p też to samo.' },
    { name: 'korelacja z t', formula: 't / pierwiastek z (t² + liczba sesji − 2)', note: 'Przeliczenie w drugą stronę, np. z raportu testu t.' },
    {
      name: 'korelacja przy dużej próbie',
      formula: 'd / pierwiastek z (d² + 1 / (udział grupy 1 × udział grupy 0))',
      note: 'd to różnica średnich w odchyleniach wewnątrz grup. Ta sama różnica daje mniejszą korelację, gdy grupa „1” jest rzadka.',
    },
    { name: 'd Cohena', formula: 'różnica średnich / odchylenie łączne', note: 'Odchylenie łączne to pierwiastek z (suma kwadratów odchyleń obu grup od ich średnich / (liczba sesji − 2)).' },
  ],
  symbols: [
    { tex: 'r_{pb} = \\dfrac{M_1 - M_0}{s_n}\\sqrt{p\\,q}', words: 'M₁, M₀ — średnie grup; sₙ — odchylenie wszystkich wartości (przez liczbę sesji); p, q = 1 − p — udziały grup' },
    { tex: 't = r_{pb}\\sqrt{\\dfrac{n-2}{1-r_{pb}^2}}', words: 'n — liczba sesji; t z tym samym wzorem co w teście korelacji Pearsona' },
    { tex: 'r_{pb} = \\dfrac{t}{\\sqrt{t^2 + n - 2}}', words: 'przeliczenie t na korelację' },
  ],
  english: [
    { pl: 'korelacja punktowo-dwuseryjna', en: 'point-biserial correlation' },
    { pl: 'kodowanie 0/1', en: 'dummy (indicator) coding' },
    { pl: 'test t Studenta', en: "Student's t-test" },
    { pl: 'd Cohena', en: "Cohen's d" },
  ],
  python: [
    {
      title: 'Korelacja punktowo-dwuseryjna i test t Studenta dają to samo p',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'awaria = np.array([1, 1, 1, 1, 0, 0, 0, 0, 0, 0])  # 1 = awaria, 0 = brak',
        'czas_klatki = np.array([23.2, 25.6, 27.6, 29.2, 16.8, 19.6, 20.4, 22.0, 24.0, 25.2])',
        '',
        'pb = stats.pointbiserialr(awaria, czas_klatki)',
        'tt = stats.ttest_ind(czas_klatki[awaria == 1], czas_klatki[awaria == 0])',
        'print(round(pb.statistic, 3), round(pb.pvalue, 4))',
        'print(round(tt.statistic, 2), round(tt.pvalue, 4))',
      ].join('\n'),
      note: 'Wydruk: `0.692 0.0266` oraz `2.71 0.0266`. Jeden wiersz na sesję: najpierw agreguj klatki do sesji.',
    },
    {
      title: 'Przeliczenie t na korelację i test Welcha przy różnych rozrzutach',
      code: [
        'r_z_t = tt.statistic / np.sqrt(tt.statistic**2 + tt.df)',
        'print(round(r_z_t, 3))',
        '',
        'w = stats.ttest_ind(czas_klatki[awaria == 1], czas_klatki[awaria == 0], equal_var=False)',
        'print(round(w.statistic, 2), round(w.pvalue, 4))',
      ].join('\n'),
      note: 'Ciąg dalszy poprzedniego fragmentu (te same zmienne). Wydruk: `0.692` oraz `2.81 0.0247`. `equal_var=False` to test Welcha; używaj go, gdy grupy mają różne liczebności i rozrzuty (zadanie 3).',
    },
  ],
  sql: [
    {
      title: 'Korelacja czasu klatki z awarią i t w BigQuery (p policz w Pythonie: 2 * scipy.stats.t.sf(abs(t), n - 2))',
      code: [
        'WITH r AS (',
        '  SELECT',
        '    CORR(IF(awaria, 1, 0), sredni_czas_klatki_ms) AS r_pb,',
        '    COUNTIF(awaria IS NOT NULL AND sredni_czas_klatki_ms IS NOT NULL) AS n',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'taras'",
        ')',
        'SELECT',
        '  r_pb,',
        '  n,',
        '  r_pb * SQRT((n - 2) / (1 - POW(r_pb, 2))) AS t',
        'FROM r',
      ].join('\n'),
      note: 'Wiersz tabeli `sesje` to jedna sesja, więc `n` to liczba sesji. `CORR` pomija wiersze z brakiem w którejkolwiek kolumnie, dlatego `n` liczy tylko pełne wiersze.',
    },
  ],
  links: [
    { label: 'Korelacja i wykres punktowy', lessonId: '1.10' },
    { label: 'Wielkość efektu', lessonId: '7.5' },
    { label: 'Test korelacji Pearsona', lessonId: '8.F1' },
    { label: 'Test t Welcha', lessonId: '8.B3' },
    { label: 'Test t Studenta', lessonId: '8.B4' },
  ],
};
