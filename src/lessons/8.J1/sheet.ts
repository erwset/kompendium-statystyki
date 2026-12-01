/**
 * Lekcja 8.J1 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich (nazwy buildów, tabel) to dane przykładu.
 */
import { fmtFixed, fmtNum, fmtPct } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { ALPHA, N, N_SMALL, ROBUST_LIMIT, SESSIONS, gToT, grubbsCritical, keyNumbers, maxG, pGrubbs } from './model';

const K = keyNumbers(SESSIONS);

export const sheet: CardSheetSpec = {
  words: [
    {
      name: 'G',
      formula: 'największa odległość wartości od średniej / odchylenie (dzielnik: liczba wartości − 1)',
      note: 'To największy wynik z w zbiorze, liczony z dzielnikiem liczba wartości − 1. Dla kilku podejrzanych istnieją wersje wielokrotne testu, ale w telemetrii prościej użyć reguł odpornych z 1.6.',
    },
    { name: 'największy możliwy G', formula: '(liczba wartości − 1) / pierwiastek z liczby wartości', note: `Przy ${N} wartościach: ${fmtFixed(maxG(N), 2)}; przy ${N_SMALL} wartościach: ${fmtFixed(maxG(N_SMALL), 2)}.` },
    {
      name: 'wartość p testu Grubbsa',
      formula: '2 × liczba wartości × szansa, że t o (liczba wartości − 2) stopniach przekroczy pierwiastek z (liczba wartości × (liczba wartości − 2) × G² / ((liczba wartości − 1)² − liczba wartości × G²))',
      note: `Wynik obcinamy do jedności. ${N} sesji i G = ${fmtFixed(K.suspect.g, 2)}: t = ${fmtFixed(gToT(K.suspect.g, N), 2)}, p = ${fmtFixed(pGrubbs(K.suspect.g, N), 3)}. Granicę ${fmtPct(1 - ALPHA)} liczy się z tego samego rozkładu t; dla ${N} sesji to ${fmtFixed(grubbsCritical(N), 2)}.`,
    },
    { name: 'nadwyżka', formula: 'podejrzana − średnia pozostałych wartości', note: 'W milisekundach: ile podejrzana leży ponad zwykłym poziomem.' },
  ],
  symbols: [
    { tex: 'G = \\max_i |x_i - \\bar{x}| / s', words: 'G = największa odległość od średniej w jednostkach odchylenia standardowego s; x_i — kolejne wartości, x̄ — ich średnia' },
    {
      tex: 'G_{\\mathrm{kryt}} = \\frac{n-1}{\\sqrt{n}} \\sqrt{\\frac{t^2}{n-2+t^2}}',
      words: `granica odrzucenia rośnie z liczbą wartości n, bo sprawdzamy n wartości naraz; t — kwantyl rozkładu t o n − 2 stopniach dla pola α / (2n), gdzie α to przyjęty poziom (${fmtPct(ALPHA)})`,
    },
  ],
  english: [
    { pl: 'test Grubbsa', en: 'Grubbs test (extreme studentized deviate test)' },
    { pl: 'wartość odstająca', en: 'outlier' },
    { pl: 'maskowanie', en: 'masking' },
    { pl: 'granica odrzucenia', en: 'critical value' },
    { pl: 'odporny wynik z', en: 'robust z-score' },
  ],
  python: [
    {
      title: 'Test Grubbsa ręcznie (scipy nie ma gotowej funkcji)',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'x = np.array([11.2, 12.9, 13.4, 10.8, 12.1, 14.0, 11.7, 12.6, 13.1, 11.9, 12.4, 16.9])  # średnie sesji',
        'n = len(x)',
        'm, s = x.mean(), x.std(ddof=1)',
        'i = np.argmax(np.abs(x - m))',
        'G = abs(x[i] - m) / s',
        't = np.sqrt(n * (n - 2) * G**2 / ((n - 1)**2 - n * G**2))',
        'p = min(1, 2 * n * stats.t.sf(t, n - 2))',
        'tc = stats.t.isf(0.05 / (2 * n), n - 2)',
        'granica = (n - 1) / np.sqrt(n) * np.sqrt(tc**2 / (n - 2 + tc**2))',
        'odporny = (x - np.median(x)) / stats.median_abs_deviation(x, scale="normal")',
        'print(f"G = {G:.2f}, p = {p:.3f}, granica = {granica:.2f}, odporny wynik z = {odporny[i]:.2f}")',
      ].join('\n'),
      note: `Wynik: G = ${fmtFixed(K.suspect.g, 2)}, p = ${fmtFixed(pGrubbs(K.suspect.g, N), 3)}, granica = ${fmtFixed(K.crit, 2)}, odporny wynik z = ${fmtFixed(K.robustZ, 2)} (Python wypisze te liczby z kropką). Odchylenie z \`ddof=1\`, czyli dzielnik liczba wartości − 1. Odporny wynik z przy progu ${fmtNum(ROBUST_LIMIT, 1)} wskazuje tę samą sesję. Test stosuj do średnich sesji, nie do pojedynczych klatek.`,
    },
  ],
  sql: [
    {
      title: 'G na średnich sesji w BigQuery (p policz w Pythonie)',
      code: [
        'WITH s AS (',
        '  SELECT k.sesja_id, AVG(k.czas_klatki_ms) AS sredni',
        '  FROM `projekt.stacja.klatki` AS k',
        '  JOIN `projekt.stacja.sesje` AS e USING (sesja_id)',
        "  WHERE e.strefa = 'hol'",
        '    AND e.klasa_sprzetu = 1  -- 0 słaby, 1 średni, 2 mocny',
        "    AND e.build = '1.6'",
        '  GROUP BY k.sesja_id',
        ')',
        'SELECT',
        '  sesja_id,',
        '  sredni,',
        '  ABS(sredni - AVG(sredni) OVER ()) / STDDEV_SAMP(sredni) OVER () AS g,',
        '  COUNT(*) OVER () AS n',
        'FROM s',
        'ORDER BY g DESC',
        'LIMIT 1',
      ].join('\n'),
      note: 'Najpierw średnie sesji (CTE), dopiero potem test, nigdy na wierszach-klatkach. Wiersz wyniku to podejrzana sesja z jej G i liczbą sesji n; wartość p liczysz w Pythonie wzorem ze ściągi.',
    },
  ],
  links: [
    { label: 'Wykres pudełkowy i wartości odstające', lessonId: '1.6' },
    { label: 'Rozrzut: rozstęp, IQR, wariancja, odchylenie standardowe, MAD', lessonId: '1.4' },
    { label: 'Centralne twierdzenie graniczne', lessonId: '6.3' },
    { label: 'Wiele porównań naraz', lessonId: '7.8' },
    { label: 'Założenia i ich sprawdzanie', lessonId: '7.11' },
    { label: 'Testy Shapiro–Wilka i Lillieforsa', lessonId: '8.E4' },
    { label: 'Rozkład logarytmiczno-normalny', lessonId: '3.12' },
    { label: 'Wykrywanie anomalii', lessonId: '10.6' },
    { label: 'Jakość danych', lessonId: '12.11' },
  ],
};
