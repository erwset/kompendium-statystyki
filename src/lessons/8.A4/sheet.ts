/**
 * Lekcja 8.A4 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python uruchomiony na danych z lekcji (wydruki w komentarzach są prawdziwe); SQL to przykład do skopiowania.
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'odchylenie od normy', formula: 'czas sesji − wartość odniesienia (odchylenia równe zero odrzucamy)' },
    { name: 'ranga ze znakiem', formula: 'miejsce odległości od normy w szeregu (od 1) i znak odchylenia', note: 'Remisy w odległości dostają średnią rangę.' },
    { name: 'suma rang ujemnych + suma rang dodatnich', formula: 'liczba sesji × (liczba sesji + 1) / 2', note: 'Gdy nic się nie zmieniło, każda suma leży blisko połowy.' },
    { name: 'p dokładne', formula: '2 × liczba układów znaków co najmniej tak skrajnych / 2 do potęgi liczba sesji', note: 'Układy liczymy dla mniejszej z dwóch sum; mnożenie przez 2 bierze pod uwagę oba ogony.' },
    { name: 'z (duże próby)', formula: '(suma rang ujemnych − środek) / rozrzut, gdzie środek = liczba × (liczba + 1) / 4, a rozrzut = pierwiastek z (liczba × (liczba + 1) × (2 × liczba + 1) / 24)', note: 'p z dzwonu standardowego, dwustronnie; przy remisach rozrzut jest nieco mniejszy.' },
    { name: 'pseudomediana', formula: 'mediana średnich ze wszystkich par odchyleń (łącznie z parą „sesja sama ze sobą”)', note: 'Liczba średnich to liczba × (liczba + 1) / 2. Przy odchyleniach symetrycznych równa medianie.' },
  ],
  symbols: [
    { tex: 'W^{+} = \\sum_i R_i \\, [d_i > 0]', words: 'W⁺ — suma rang tych odchyleń, które są dodatnie; R_i — ranga odległości i-tej sesji; d_i — jej odchylenie od normy' },
    { tex: 'z = \\dfrac{W^{-} - n(n+1)/4}{\\sqrt{n(n+1)(2n+1)/24}}', words: 'z — miara dla dużych prób; W⁻ — suma rang ujemnych; n — liczba sesji' },
    { tex: '\\hat{\\theta}_{HL} = \\operatorname{med}\\{(d_i + d_j)/2 : i \\le j\\}', words: 'mediana średnich par odchyleń (estymator Hodgesa–Lehmanna), czyli pseudomediana' },
  ],
  english: [
    { pl: 'test Wilcoxona rangowanych znaków', en: 'Wilcoxon signed-rank test' },
    { pl: 'ranga ze znakiem', en: 'signed rank' },
    { pl: 'pseudomediana', en: 'pseudomedian (Hodges–Lehmann estimate)' },
    { pl: 'symetria', en: 'symmetry' },
    { pl: 'wartość odniesienia', en: 'reference value' },
  ],
  python: [
    {
      title: 'Test Wilcoxona dla 10 sesji Holu (norma 12,5 ms)',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'czas_ms = np.array([12.9, 13.4, 12.2, 13.7, 13.2, 14.1, 11.9, 13.5, 14.6, 21.5])',
        'd = czas_ms - 12.5',
        '',
        "wynik = stats.wilcoxon(d, method='exact')",
        'print(wynik.statistic, wynik.pvalue)  # 4.0 0.013671875',
      ].join('\n'),
      note: 'Wynik: suma rang ujemnych 4, p = 0,0137. Dla testu dwustronnego scipy podaje mniejszą z dwóch sum rang, a zera domyślnie odrzuca (`zero_method=\'wilcox\'`). `method=\'exact\'` wypisuje wszystkie układy znaków; przy dużej liczbie sesji użyj `method=\'approx\'` (dzwon).',
    },
    {
      title: 'Rangi ze znakiem i obie sumy ręcznie',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'd = np.array([0.4, 0.9, -0.3, 1.2, 0.7, 1.6, -0.6, 1.0, 2.1, 9.0])',
        '',
        'ranga = stats.rankdata(np.abs(d))   # rangi odległości, remisy: średnia ranga',
        'suma_ujemnych = ranga[d < 0].sum()',
        'suma_dodatnich = ranga[d > 0].sum()',
        'print(suma_ujemnych, suma_dodatnich)  # 4.0 51.0',
      ].join('\n'),
      note: 'Wynik: 4 i 51, razem 55 = 10 × 11 / 2.',
    },
    {
      title: 'Pseudomediana (mediana średnich par)',
      code: [
        'import numpy as np',
        '',
        'd = np.array([0.4, 0.9, -0.3, 1.2, 0.7, 1.6, -0.6, 1.0, 2.1, 9.0])',
        '',
        'srednie_par = (d[:, None] + d[None, :]) / 2',
        'pseudomediana = np.median(srednie_par[np.triu_indices(len(d))])',
        'print(len(srednie_par[np.triu_indices(len(d))]), pseudomediana, np.median(d), d.mean())  # 55 0.95 0.95 1.6',
      ].join('\n'),
      note: 'Wynik: 55 średnich par, pseudomediana 0,95, mediana 0,95, średnia 1,6 (średnią ciągnie sesja z odchyleniem 9,0).',
    },
  ],
  sql: [
    {
      title: 'Suma rang ujemnych w BigQuery (p policz w Pythonie)',
      code: [
        'WITH odchylenia AS (',
        '  SELECT sesja_id, sredni_czas_klatki_ms - 12.5 AS odchylenie',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'hol'",
        "    AND build = '1.5'",
        '    AND klasa_sprzetu = 1  -- 0 słaby, 1 średni, 2 mocny',
        '    AND sredni_czas_klatki_ms != 12.5',
        '), rangi AS (',
        '  SELECT',
        '    odchylenie,',
        '    RANK() OVER (ORDER BY ABS(odchylenie))',
        '      + (COUNT(*) OVER (PARTITION BY ABS(odchylenie)) - 1) / 2 AS ranga  -- remisy: średnia ranga',
        '  FROM odchylenia',
        ')',
        'SELECT',
        '  COUNT(*) AS liczba_sesji,',
        '  SUM(IF(odchylenie < 0, ranga, 0)) AS suma_rang_ujemnych,',
        '  SUM(IF(odchylenie > 0, ranga, 0)) AS suma_rang_dodatnich',
        'FROM rangi;',
      ].join('\n'),
      note: 'Zera odrzucamy w WHERE (test ich nie rangowuje). Wartość p z sum policz w Pythonie: `scipy.stats.wilcoxon`.',
    },
  ],
  links: [
    { label: 'Wartości odstające', lessonId: '1.6' },
    { label: 'Rangi', lessonId: '1.11' },
    { label: 'Liczenie układów', lessonId: '2.8' },
    { label: 'Przekształcenia (logarytm)', lessonId: '3.20' },
    { label: 'Wielkość efektu', lessonId: '7.5' },
    { label: 'Test t dla jednej próby', lessonId: '8.A2' },
    { label: 'Test znaków', lessonId: '8.A3' },
    { label: 'Wilcoxon dla par', lessonId: '8.C2' },
  ],
};
