/**
 * Lekcja 8.A5 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich (25 wejść, 2 przycięcia, 30%) to dane przykładu.
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'szansa k przycięć', formula: 'liczba wyborów k z n × szansa do potęgi k × (1 − szansa) do potęgi (n − k)', note: 'n to liczba wejść, szansa to wartość odniesienia.' },
    { name: 'oczekiwane przycięcia', formula: 'n × szansa' },
    { name: 'p jednostronne', formula: 'suma słupków od wyniku w stronę ogona', note: 'Kierunek ustalony przed zebraniem danych.' },
    { name: 'p dwustronne', formula: 'suma słupków nie wyższych niż słupek wyniku', note: 'Porównanie wysokości z małą tolerancją (względnie 1e-7), jak w scipy. Inna konwencja: podwojony jeden ogon — podaj w raporcie, którą liczono.' },
  ],
  symbols: [
    { tex: 'P(X = k) = \\binom{n}{k}\\, p_0^{k} (1 - p_0)^{n-k}', words: 'szansa k przycięć: C(n, k) to liczba wyborów k z n, p₀ („p zero”) to wartość odniesienia' },
    { tex: 'p = \\sum_{j:\\, P(X=j) \\le P(X=k)} P(X = j)', words: 'dodaj szanse wszystkich wyników nie bardziej prawdopodobnych niż nasz' },
  ],
  english: [
    { pl: 'test dwumianowy', en: 'binomial test' },
    { pl: 'test dokładny', en: 'exact test' },
    { pl: 'przedział Cloppera–Pearsona (dokładny)', en: 'Clopper–Pearson (exact) interval' },
    { pl: 'przedział Wilsona', en: 'Wilson interval' },
    { pl: 'ryzyko względne', en: 'relative risk' },
    { pl: 'wartość odniesienia', en: 'reference value' },
  ],
  python: [
    {
      title: 'Test dwumianowy i przedziały w scipy',
      code: [
        'from scipy import stats',
        '',
        'r = stats.binomtest(2, n=25, p=0.3)',
        'print(round(r.pvalue, 4))  # dwustronnie, słupki nie wyższe',
        "print(round(stats.binomtest(2, n=25, p=0.3, alternative='less').pvalue, 4))",
        "ci = r.proportion_ci(confidence_level=0.95, method='exact')",
        'print(round(ci.low, 3), round(ci.high, 3))',
        "ci_w = r.proportion_ci(confidence_level=0.95, method='wilson')",
        'print(round(ci_w.low, 3), round(ci_w.high, 3))',
      ].join('\n'),
      note: 'Wynik: p dwustronne 0,015, jednostronne 0,009, przedział dokładny od 0,01 do 0,26 (1,0 … 26,0%), Wilson od 0,022 do 0,25 (2,2 … 25,0%).',
    },
    {
      title: 'Słupki i obie konwencje dwustronne ręcznie',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'n, p0 = 25, 0.3',
        'k = np.arange(n + 1)',
        'slupki = stats.binom.pmf(k, n, p0)',
        'wynik = 2',
        'p_dwu = slupki[slupki <= slupki[wynik] * (1 + 1e-7)].sum()',
        'p_podwojone = min(1, 2 * stats.binom.cdf(wynik, n, p0))',
        'print(round(slupki[wynik], 5), round(p_dwu, 5), round(p_podwojone, 5))',
      ].join('\n'),
      note: 'Wynik: słupek wyniku 0,00739, p ze słupków nie wyższych 0,01495, p z podwojonego ogona 0,01792.',
    },
  ],
  sql: [
    {
      title: 'Wejścia, przycięcia i liczba sesji w BigQuery (wartość p policz w Pythonie)',
      code: [
        'SELECT',
        '  COUNT(*) AS wejscia,',
        "  COUNTIF(z.typ = 'wejscie_tunel_przyciete') AS przyciecia,",
        '  COUNT(DISTINCT z.sesja_id) AS sesje',
        'FROM `projekt.stacja.zdarzenia` AS z',
        'JOIN `projekt.stacja.sesje` AS s USING (sesja_id)',
        "WHERE z.typ IN ('wejscie_tunel_gladkie', 'wejscie_tunel_przyciete')",
        "  AND s.build = '1.5';",
      ].join('\n'),
      note: 'Trzecia kolumna pilnuje założenia o tej samej szansie: z ilu sesji pochodzą wejścia? Gdy sesji jest dużo mniej niż wejść, test dwumianowy na wejściach alarmuje za często (pułapka 1).',
    },
  ],
  links: [
    { label: 'Szansa przycięcia w Tunelu', lessonId: '2.1' },
    { label: 'Liczba kombinacji', lessonId: '2.8' },
    { label: 'Rozkład dwumianowy', lessonId: '3.2' },
    { label: 'Nadmierna zmienność', lessonId: '3.5' },
    { label: 'Efekt schematu', lessonId: '5.8' },
    { label: 'Przedział Wilsona', lessonId: '6.6' },
    { label: 'Moc testu', lessonId: '7.3' },
    { label: 'Wielkość efektu', lessonId: '7.5' },
    { label: 'Podglądanie wyników', lessonId: '7.10' },
    { label: 'Brak dowodu to nie dowód braku', lessonId: '7.12' },
    { label: 'Test znaków', lessonId: '8.A3' },
    { label: 'Test z dla odsetka', lessonId: '8.A6' },
    { label: 'Test dokładny Fishera', lessonId: '8.B12' },
  ],
};
