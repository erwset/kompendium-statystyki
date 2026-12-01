/**
 * Lekcja 8.G1 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python uruchomiony (wydruki w `note`); liczby w kodzie to dane przykładu.
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'liczba serii', formula: 'liczba zmian + 1', note: 'Seria = ciąg kolejnych jednakowych wyników.' },
    { name: 'średnia liczba serii przy losowej kolejności', formula: '2 × liczba A × liczba B / wszystkie + 1' },
    { name: 'wariancja liczby serii', formula: '2 × A × B × (2 × A × B − wszystkie) / (wszystkie × wszystkie × (wszystkie − 1))' },
    { name: 'z', formula: '(serie − średnia) / pierwiastek z wariancji', note: 'Za mało serii = skupianie albo zmiana w czasie; za dużo = naprzemienność. Dwustronnie: 2 × ogon po stronie wyniku.' },
    { name: 'A i B dla liczb', formula: 'A = wartości powyżej mediany, B = wartości poniżej mediany (równe medianie pomijamy)' },
  ],
  symbols: [
    { tex: 'R', words: 'liczba serii' },
    { tex: 'n_1,\\ n_2', words: 'liczebności dwóch rodzajów (np. przycięcia i gładkie wejścia)' },
    { tex: 'E[R] = \\dfrac{2 n_1 n_2}{n_1 + n_2} + 1', words: 'średnia liczba serii przy losowej kolejności' },
    { tex: '\\mathrm{Var}[R] = \\dfrac{2 n_1 n_2 (2 n_1 n_2 - N)}{N^2 (N - 1)},\\ N = n_1 + n_2', words: 'wariancja liczby serii; N — wszystkie wartości' },
  ],
  english: [
    { pl: 'seria', en: 'run' },
    { pl: 'test serii Walda–Wolfowitza', en: 'Wald–Wolfowitz runs test' },
    { pl: 'skupianie', en: 'clustering' },
    { pl: 'naprzemienność', en: 'alternation' },
  ],
  python: [
    {
      title: 'Serie, średnia, rozrzut i z',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        "ciag = '·····PPP···PP····PPPP··PP····PPP···PP···'",
        "s = np.array([c == 'P' for c in ciag], dtype=int)  # z tabeli: sesje.sort_values('czas_startu').przyciecie.astype(int).values",
        'R = 1 + np.count_nonzero(np.diff(s))',
        'a, b = s.sum(), len(s) - s.sum()',
        'N = a + b',
        'srednia = 2 * a * b / N + 1',
        'wariancja = 2 * a * b * (2 * a * b - N) / (N**2 * (N - 1))',
        'z = (R - srednia) / np.sqrt(wariancja)',
        'p = 2 * stats.norm.sf(abs(z))',
        'print(R, a, b, srednia, round(wariancja, 2), round(z, 2), round(p, 3))',
      ].join('\n'),
      note: 'Wydruk: `13 16 24 20.2 8.96 -2.41 0.016` (serie, przycięcia, gładkie, średnia, wariancja, z, p z dzwonu).',
    },
    {
      title: 'Tasowanie kolejności (bez wzoru)',
      code: [
        'rng = np.random.default_rng(1)',
        'serie = np.array([1 + np.count_nonzero(np.diff(rng.permutation(s))) for _ in range(10_000)])',
        'lewy = np.mean(serie <= R)',
        'print(lewy, min(1, 2 * lewy))',
      ].join('\n'),
      note: 'Wydruk: `0.0117 0.0234` (lewy ogon i dwustronnie; dokładnie: 0,0124 i 0,025). Ciąg dalszy poprzedniego fragmentu.',
    },
    {
      title: 'Liczby: podział na medianę',
      code: [
        'x = np.array([21.4, 19.8, 24.1, 18.2, 22.7, 20.5, 25.3, 19.1, 23.6, 20.0])  # czas klatki w kolejnych wejściach',
        'm = np.median(x)',
        'znak = (x > m)[x != m].astype(int)  # równe medianie odpadają',
        'print(m, znak, 1 + np.count_nonzero(np.diff(znak)))',
      ].join('\n'),
      note: 'Wydruk: `20.95 [1 0 1 0 1 0 1 0 1 0] 10` — dziesięć serii na dziesięć wartości: czysta naprzemienność. Dalej jak w pierwszym fragmencie.',
    },
  ],
  sql: [
    {
      title: 'Serie wejść do Tunelu z jednego dnia (funkcja okna LAG)',
      code: [
        'SELECT',
        '  COUNTIF(przyciecie != poprz) + 1 AS serie,',
        '  COUNTIF(przyciecie) AS przyciecia,',
        '  COUNTIF(NOT przyciecie) AS gladkie',
        'FROM (',
        '  SELECT przyciecie, LAG(przyciecie) OVER (ORDER BY czas_startu) AS poprz',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'tunel' AND dzien = '2026-11-12'",
        ')',
      ].join('\n'),
      note: 'Pierwszy wiersz ma poprz = NULL, a COUNTIF go nie liczy — stąd „+ 1”. Wiersz = wejście (sesja) w strefie.',
    },
    {
      title: 'Średnia, rozrzut i z w tym samym zapytaniu (p policz w Pythonie)',
      code: [
        'WITH s AS (',
        '  SELECT przyciecie, LAG(przyciecie) OVER (ORDER BY czas_startu) AS poprz',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'tunel' AND dzien = '2026-11-12'",
        '), k AS (',
        '  SELECT COUNTIF(przyciecie != poprz) + 1 AS r, COUNTIF(przyciecie) AS a, COUNTIF(NOT przyciecie) AS b',
        '  FROM s',
        ')',
        'SELECT',
        '  r,',
        '  2 * a * b / (a + b) + 1 AS srednia,',
        '  SQRT(2 * a * b * (2 * a * b - a - b) / (POW(a + b, 2) * (a + b - 1))) AS rozrzut,',
        '  (r - (2 * a * b / (a + b) + 1))',
        '    / SQRT(2 * a * b * (2 * a * b - a - b) / (POW(a + b, 2) * (a + b - 1))) AS z',
        'FROM k',
      ].join('\n'),
    },
  ],
  links: [
    { label: 'Test serii na bitach generatora', lessonId: '4.19' },
    { label: 'Złudzenie gracza', lessonId: '2.1' },
    { label: 'Jedna czy dwie strony', lessonId: '7.4' },
    { label: 'Autokorelacja i test Ljunga–Boxa', lessonId: '8.G2' },
    { label: 'Trend: test Manna–Kendalla', lessonId: '8.G4' },
    { label: 'Punkt zmiany: CUSUM i Pettitt', lessonId: '8.G6' },
  ],
};
