/**
 * Lekcja 8.A8 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Fragmenty Pythona uruchomione (numpy, scipy); SQL pod BigQuery (tabela sesje z ustaleń spójności kompendium).
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'wariancja normy', formula: 'norma odchylenia × norma odchylenia' },
    { name: 'wariancja z próby', formula: 'suma kwadratów odchyleń od średniej / (liczba sesji − 1)', note: 'Dzielnik liczba sesji − 1, bo szacujemy rozrzut całości z próby.' },
    { name: 'miara', formula: '(liczba sesji − 1) × wariancja z próby / wariancja normy', note: 'To samo co suma kwadratów odchyleń od średniej / wariancja normy. Liczba sesji − 1 to stopnie swobody rozkładu chi-kwadrat.' },
    { name: 'p górne', formula: 'pole rozkładu chi-kwadrat (liczba sesji − 1 stopni swobody) za miarą' },
    { name: 'p dwustronne', formula: '2 × mniejszy z dwóch ogonów', note: 'Rozkład jest krzywy, więc nie ma lustra wokół zera: podwajamy mniejszy ogon.' },
    { name: 'przedział dla odchylenia', formula: 'pierwiastek z (suma kwadratów odchyleń / granica górna) … pierwiastek z (suma kwadratów odchyleń / granica dolna)', note: 'Granice odcinają po 2,5% pola rozkładu chi-kwadrat z każdej strony (poziom 95%).' },
  ],
  symbols: [
    { tex: '\\chi^2 = \\dfrac{(n-1)\\,s^2}{\\sigma_0^2}', words: 'miara = (liczba sesji − 1) × wariancja z próby / wariancja normy; s² — wariancja z próby, σ₀² — wariancja normy' },
    { tex: '\\chi^2_{n-1}', words: 'rozkład chi-kwadrat o n − 1 stopniach swobody' },
  ],
  english: [
    { pl: 'test chi-kwadrat dla wariancji', en: 'chi-squared test for variance' },
    { pl: 'wariancja', en: 'variance' },
    { pl: 'suma kwadratów odchyleń', en: 'sum of squared deviations' },
    { pl: 'stopnie swobody', en: 'degrees of freedom' },
    { pl: 'wartość odniesienia', en: 'reference value' },
    { pl: 'wrażliwość na kształt rozkładu', en: 'sensitivity to non-normality' },
  ],
  python: [
    {
      title: 'Test chi-kwadrat dla wariancji, p i przedział dla odchylenia',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'czas_ms = np.array([8.7, 10.3, 11.1, 11.4, 12.3, 12.9, 13.4, 14.1, 14.8, 16.0])',
        'n = len(czas_ms)',
        'norma = 1.5  # ms',
        '',
        'wariancja = czas_ms.var(ddof=1)',
        'miara = (n - 1) * wariancja / norma**2',
        'p_gorne = stats.chi2.sf(miara, n - 1)',
        'p = 2 * min(p_gorne, 1 - p_gorne)',
        'print(round(miara, 2), round(p_gorne, 4), round(p, 4))  # 19.36 0.0223 0.0446',
        '',
        'granice = stats.chi2.ppf([0.975, 0.025], n - 1)',
        'print(np.sqrt((n - 1) * wariancja / granice).round(2))  # [1.51 4.02]',
      ].join('\n'),
      note: 'Wynik: miara 19,36, p górne 0,0223, p dwustronne 0,0446, przedział dla odchylenia 1,51 … 4,02 ms.',
    },
    {
      title: 'Bootstrap odchylenia dla porównania (przy 10 sesjach jest za wąski)',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'czas_ms = np.array([8.7, 10.3, 11.1, 11.4, 12.3, 12.9, 13.4, 14.1, 14.8, 16.0])',
        'r = stats.bootstrap((czas_ms,), lambda x, axis: np.std(x, ddof=1, axis=axis),',
        "                    confidence_level=0.95, method='percentile', random_state=1)",
        'print(r.confidence_interval.low.round(2), r.confidence_interval.high.round(2))  # 1.23 2.81',
      ].join('\n'),
      note: 'Wynik przy random_state=1: 1,23 … 2,81 ms. Przy tak małej próbie bootstrap bywa za wąski i przesunięty w dół; test chi-kwadrat jest szerszy, ale zakłada dzwon.',
    },
    {
      title: 'Ile naprawdę wynosi odsetek fałszywych alarmów, gdy kilka procent sesji to sesje z przycięciami',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'rng = np.random.default_rng(1)',
        'n, udzial, swiaty = 30, 0.02, 20000',
        'norma = 1.5',
        'skala = norma / np.sqrt(1 + 8 * udzial)  # całość nadal ma odchylenie 1,5 ms',
        'x = skala * np.where(rng.random((swiaty, n)) < udzial, 3, 1) * rng.standard_normal((swiaty, n))',
        'miara = (n - 1) * x.var(axis=1, ddof=1) / norma**2',
        'dol, gora = stats.chi2.ppf([0.025, 0.975], n - 1)',
        'print(np.mean((miara < dol) | (miara > gora)))  # 0.1207',
      ].join('\n'),
      note: 'Wynik przy ziarnie 1: 0,1207, czyli ok. 12% alarmów zamiast obiecanych 5%, choć rozrzut całości się nie zmienił. Sesje z przycięciami mają tu 3 razy większy rozrzut.',
    },
  ],
  sql: [
    {
      title: 'Liczba sesji, wariancja i miara testu w BigQuery (p policz w Pythonie: stats.chi2.sf)',
      code: [
        'SELECT',
        '  COUNT(DISTINCT sesja_id) AS n,',
        '  VAR_SAMP(sredni_czas_klatki_ms) AS wariancja,',
        '  (COUNT(DISTINCT sesja_id) - 1) * VAR_SAMP(sredni_czas_klatki_ms) / POW(1.5, 2) AS miara',
        'FROM `projekt.stacja.sesje`',
        "WHERE strefa = 'hol'",
        '  AND klasa_sprzetu = 1  -- 0 słaby, 1 średni, 2 mocny',
        "  AND build = '1.5';",
      ].join('\n'),
      note: 'Jedna wartość na sesję: tabela sesje ma wiersz na sesję. 1,5 to norma odchylenia (ms).',
    },
  ],
  links: [
    { label: 'Wariancja i odchylenie standardowe', lessonId: '1.4' },
    { label: 'Dlaczego n − 1', lessonId: '1.5' },
    { label: 'Rozkłady t, chi-kwadrat i F', lessonId: '3.16' },
    { label: 'Bootstrap', lessonId: '6.8' },
    { label: 'Założenia testów i rzeczywisty odsetek alarmów', lessonId: '7.11' },
    { label: 'Test t dla jednej próby', lessonId: '8.A2' },
    { label: 'Czy rozrzut wzrósł? F, Levene, Brown–Forsythe', lessonId: '8.B14' },
  ],
};
