/**
 * Lekcja 8.D3 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python uruchomiony na danych lekcji (wydruki w komentarzach); SQL dla BigQuery na tabeli `sesje`.
 */
import type { CardSheetSpec } from '../../engine/testCard';

const DATA = [
  'czasy = {',
  "    'hol': [2.1, 2.4, 2.6, 2.9, 3.1, 3.4],",
  "    'galeria': [2.7, 3.2, 3.6, 3.9, 4.3, 14.8],",
  "    'taras': [3.5, 3.8, 4.1, 4.6, 5.0, 5.4],",
  '}',
  "sesje = pd.DataFrame([(s, x) for s, xs in czasy.items() for x in xs], columns=['strefa', 'czas_ladowania_s'])",
];

export const sheet: CardSheetSpec = {
  words: [
    { name: 'ranga', formula: 'miejsce sesji we wspólnym szeregu wszystkich grup od najkrótszej', note: 'Remisy dostają średnią z miejsc, które razem zajmują.' },
    { name: 'średnia ranga grupy', formula: 'suma rang grupy / liczba w grupie' },
    { name: 'średnia wszystkich rang', formula: '(liczba wszystkich + 1) / 2' },
    { name: 'H', formula: '(liczba wszystkich − 1) × suma kwadratów rang między grupami / suma kwadratów rang całkowita', note: 'To analiza wariancji policzona na rangach; z remisami ten zapis od razu zawiera poprawkę na remisy.' },
    { name: 'H bez remisów', formula: '12 / (liczba wszystkich × (liczba wszystkich + 1)) × suma (suma rang grupy² / liczba w grupie) − 3 × (liczba wszystkich + 1)' },
    { name: 'epsilon kwadrat', formula: 'H / (liczba wszystkich − 1)', note: 'Udział rozrzutu rang przypadający na różnice między grupami.' },
    { name: 'wartość p', formula: 'pole rozkładu chi-kwadrat o (liczba grup − 1) stopniach na prawo od H albo odsetek tasowań rang z H co najmniej takim jak nasze', note: 'Przy kilku sesjach w grupie wiarygodniejsze jest tasowanie.' },
  ],
  symbols: [
    { tex: 'H = \\dfrac{12}{N(N+1)} \\sum_{j} \\dfrac{R_j^2}{n_j} - 3(N + 1)', words: 'H bez remisów; Rⱼ — suma rang grupy j, nⱼ — liczba sesji w grupie j, N — liczba wszystkich sesji' },
    { tex: '\\varepsilon^2 = \\dfrac{H}{N - 1}', words: 'ε² (epsilon kwadrat)' },
  ],
  english: [
    { pl: 'test Kruskala–Wallisa', en: 'Kruskal–Wallis H test' },
    { pl: 'średnia ranga', en: 'mean rank' },
    { pl: 'epsilon kwadrat', en: 'epsilon squared (rank eta squared)' },
    { pl: 'remis', en: 'tie' },
    { pl: 'poprawka na remisy', en: 'tie correction' },
  ],
  python: [
    {
      title: 'Kruskal–Wallis w scipy (jedna wartość na sesję)',
      code: [
        'import pandas as pd',
        'from scipy import stats',
        '',
        ...DATA,
        '',
        "grupy = [g['czas_ladowania_s'].to_numpy() for _, g in sesje.groupby('strefa', sort=False)]",
        'wynik = stats.kruskal(*grupy)  # z poprawką na remisy',
        'print(round(wynik.statistic, 2), round(wynik.pvalue, 4))  # 9.73 0.0077',
        'print(round(wynik.statistic / (len(sesje) - 1), 2))  # epsilon kwadrat: 0.57',
      ].join('\n'),
      note: 'Wydruk: H = 9,73, p = 0,0077 (chi-kwadrat, 2 stopnie), epsilon kwadrat 0,57.',
    },
    {
      title: 'Analiza wariancji na rangach krok po kroku',
      code: [
        "sesje['ranga'] = sesje['czas_ladowania_s'].rank()  # remisy: średnia ranga",
        'n_wszystkich = len(sesje)',
        'srodek = (n_wszystkich + 1) / 2',
        "srednie = sesje.groupby('strefa', sort=False)['ranga'].mean()",
        "liczby = sesje.groupby('strefa', sort=False)['ranga'].size()",
        'miedzy = (liczby * (srednie - srodek) ** 2).sum()',
        "calkowita = ((sesje['ranga'] - srodek) ** 2).sum()",
        'print(srednie.round(2).to_dict())  # hol 4.17, galeria 10.83, taras 13.5',
        'print(round(miedzy, 1), round(calkowita, 1), round((n_wszystkich - 1) * miedzy / calkowita, 2))  # 277.3 484.5 9.73',
      ].join('\n'),
      note: 'Ciąg dalszy poprzedniego fragmentu. Wynik ten sam co w scipy: 9,73.',
    },
    {
      title: 'Tasowanie rang (test permutacyjny)',
      code: [
        'perm = stats.permutation_test(',
        '    grupy, lambda *g: stats.kruskal(*g).statistic,',
        "    permutation_type='independent', alternative='greater', n_resamples=9999, random_state=1,",
        ')',
        'print(round(perm.pvalue, 4))  # 0.0034',
      ].join('\n'),
      note: 'Przy 9 999 tasowaniach i random_state=1 wydruk 0,0034; w lekcji, przy innej liczbie tasowań, wychodzi ok. 0,003.',
    },
  ],
  sql: [
    {
      title: 'H dla stref w BigQuery (bez poprawki na remisy)',
      code: [
        'WITH r AS (',
        '  SELECT strefa,',
        '    RANK() OVER (ORDER BY czas_ladowania_s) AS r_min,',
        '    COUNT(*) OVER (PARTITION BY czas_ladowania_s) AS remis,',
        '    COUNT(*) OVER () AS n_wszystkich',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa IN ('hol', 'galeria', 'taras') AND czas_ladowania_s IS NOT NULL",
        '),',
        'g AS (',
        '  SELECT strefa, COUNT(*) AS n,',
        '    SUM(r_min + (remis - 1) / 2) AS suma_rang,  -- remis: średnia ranga',
        '    ANY_VALUE(n_wszystkich) AS n_wszystkich',
        '  FROM r',
        '  GROUP BY strefa',
        ')',
        'SELECT',
        '  12 / (ANY_VALUE(n_wszystkich) * (ANY_VALUE(n_wszystkich) + 1)) * SUM(suma_rang * suma_rang / n)',
        '    - 3 * (ANY_VALUE(n_wszystkich) + 1) AS h,',
        '  COUNT(*) - 1 AS stopnie_swobody',
        'FROM g;',
      ].join('\n'),
      note: 'Wartość p policz w Pythonie: scipy.stats.chi2.sf(h, stopnie_swobody). Z remisami H trzeba jeszcze podzielić przez poprawkę na remisy (robi to scipy.stats.kruskal).',
    },
  ],
  links: [
    { label: 'Rangi i remisy', lessonId: '1.11' },
    { label: 'Wartość odstająca', lessonId: '1.6' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Test Manna–Whitneya („to nie test median”)', lessonId: '8.B5' },
    { label: 'Test mediany Mooda', lessonId: '8.B7' },
    { label: 'Analiza wariancji', lessonId: '8.D1' },
    { label: 'Porównania po fakcie (test Dunna)', lessonId: '8.D4' },
  ],
};
