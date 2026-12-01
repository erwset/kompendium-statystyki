/**
 * Lekcja 8.B12 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w kodzie to dane z kroków lekcji, wydruki w `note` liczone z modelu.
 */
import { fmtFixed, fmtInt, fmtList } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { allSplits, allTables, boschlooP, effectOf, fisher, lessonData } from './model';

const D = lessonData();
const R = fisher(D);
const ROWS = allTables(D);
const E = effectOf(D);

export const sheet: CardSheetSpec = {
  words: [
    { name: 'szansa tabeli', formula: '(wybór k z awarii) × (wybór reszty grupy przed z sesji bez awarii) / (wybór liczby sesji grupy przed ze wszystkich sesji)', note: 'k — awarie w grupie przed; to rozkład hipergeometryczny.' },
    { name: 'wartość p (Fisher)', formula: 'suma szans tabel o tych samych sumach, nie bardziej prawdopodobnych niż zaobserwowana' },
    { name: 'liczba tabel o tych sumach', formula: 'największe możliwe k − najmniejsze możliwe k + 1' },
    { name: 'wielkość efektu', formula: 'różnica odsetków z przedziałem (Newcombe), ryzyko względne, iloraz szans' },
  ],
  symbols: [
    { tex: 'P(A = k) = \\dfrac{\\binom{K}{k}\\binom{N-K}{n_1-k}}{\\binom{N}{n_1}}', words: 'N — wszystkie sesje, K — wszystkie awarie, n₁ — sesje grupy przed, k — awarie w grupie przed; nawias z dwiema liczbami to liczba kombinacji' },
    { tex: 'p = \\sum_{k:\\,P(k) \\le P(k_{obs})} P(k)', words: 'suma szans wszystkich k, których szansa nie przekracza szansy zaobserwowanego k' },
  ],
  english: [
    { pl: 'test dokładny Fishera', en: "Fisher's exact test" },
    { pl: 'liczby brzegowe (sumy wierszy i kolumn)', en: 'marginal totals' },
    { pl: 'iloraz szans', en: 'odds ratio' },
    { pl: 'test Boschloo', en: "Boschloo's exact test" },
  ],
  python: [
    {
      title: 'Fisher w scipy (i mocniejszy Boschloo)',
      code: [
        'from scipy.stats import fisher_exact, boschloo_exact',
        '',
        'tabela = [[1, 9],   # przed: awaria, bez awarii',
        '          [6, 4]]   # po',
        'wynik = fisher_exact(tabela)',
        'print(round(wynik.pvalue, 4), round(wynik.statistic, 3))',
        '# jednostronnie „po więcej awarii” — stronę ustal PRZED danymi',
        "print(round(fisher_exact(tabela, alternative='less').pvalue, 4))",
        '# Boschloo w scipy: kolumny = grupy, więc tabela odwrócona',
        'print(round(boschloo_exact([[1, 6], [9, 4]]).pvalue, 4))',
      ].join('\n'),
      note: `Wydruk (Python pisze kropkę dziesiętną): p = ${fmtFixed(R.pValue, 4)}, iloraz szans przed / po = ${fmtFixed(R.statistic, 3)} (odwrotność ${fmtFixed(E.or, 1)}); jednostronnie ${fmtFixed(fisher(D, 'less').pValue, 4)}; Boschloo ${fmtFixed(boschlooP(D), 4)}.`,
    },
    {
      title: 'Wszystkie tabele i ich szanse ręcznie',
      code: [
        'from math import comb',
        '',
        'wszystkie = comb(20, 10)',
        'for k in range(8):  # k = awarie w grupie przed',
        '    sposoby = comb(7, k) * comb(13, 10 - k)',
        '    print(k, sposoby, round(sposoby / wszystkie, 4))',
        'print(wszystkie)',
      ].join('\n'),
      note: `Sposoby: ${fmtList(ROWS.map((r) => fmtInt(r.ways)))}; wszystkich podziałów ${fmtInt(allSplits(D))}. Ogon (k = ${fmtList(ROWS.filter((r) => r.tail).map((r) => fmtInt(r.k)))}) daje p = ${fmtFixed(R.pValue, 4)}.`,
    },
    {
      title: 'Przedział różnicy odsetków (Newcombe, z dwóch przedziałów Wilsona)',
      code: [
        'import numpy as np',
        'from scipy.stats import norm',
        '',
        'def wilson(k, n, z=norm.ppf(0.975)):',
        '    p = k / n',
        '    srodek = (p + z**2 / (2 * n)) / (1 + z**2 / n)',
        '    pol = z * np.sqrt(p * (1 - p) / n + z**2 / (4 * n**2)) / (1 + z**2 / n)',
        '    return p, srodek - pol, srodek + pol',
        '',
        'p_przed, d_przed, g_przed = wilson(1, 10)',
        'p_po, d_po, g_po = wilson(6, 10)',
        'roznica = p_po - p_przed',
        'dolna = roznica - np.sqrt((p_po - d_po)**2 + (g_przed - p_przed)**2)',
        'gorna = roznica + np.sqrt((g_po - p_po)**2 + (p_przed - d_przed)**2)',
        'print(round(roznica, 2), round(dolna, 3), round(gorna, 3))',
      ].join('\n'),
      note: `Wydruk: ${fmtFixed(E.diff, 1)}, ${fmtFixed(E.lower, 3)}, ${fmtFixed(E.upper, 3)}. To samo daje statsmodels: confint_proportions_2indep(6, 10, 1, 10, method='newcombe').`,
    },
  ],
  sql: [
    {
      title: 'Tabela 2 × 2 z sesji testowych w BigQuery',
      code: [
        'SELECT build,',
        '  COUNTIF(awaria) AS awarie,',
        '  COUNTIF(NOT awaria) AS bez_awarii,',
        '  COUNT(DISTINCT sesja_id) AS sesje',
        'FROM `projekt.stacja.sesje`',
        "WHERE strefa = 'tunel' AND build IN ('1.5', '1.6')",
        'GROUP BY build;',
      ].join('\n'),
      note: 'Wartość p policz w Pythonie (scipy.stats.fisher_exact) — BigQuery nie ma rozkładu hipergeometrycznego. COUNTIF pomija wiersze, w których awaria jest NULL.',
    },
  ],
  links: [
    { label: 'Rozkład hipergeometryczny', lessonId: '3.4' },
    { label: 'Test permutacyjny', lessonId: '7.1' },
    { label: 'Strona testu', lessonId: '7.4' },
    { label: 'Ile sesji potrzeba', lessonId: '7.7' },
    { label: 'Test dwumianowy i test dokładny', lessonId: '8.A5' },
    { label: 'Rozkład permutacyjny', lessonId: '8.B1' },
    { label: 'Test mediany Mooda', lessonId: '8.B7' },
    { label: 'Test dwóch odsetków', lessonId: '8.B10' },
    { label: 'Test chi-kwadrat dla tabeli 2 × 2', lessonId: '8.B11' },
    { label: 'Test McNemara (te same sesje przed i po)', lessonId: '8.C5' },
  ],
};
