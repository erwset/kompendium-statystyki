/**
 * Lekcja 6.6 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki. Bez C#.
 * Python uruchomiony w tej postaci (numpy, scipy); wyniki przy tym ziarnie w notce.
 * SQL przejrzany pod składnię BigQuery (tabela części 6 `projekt.stacja.sesje`, wiersz = sesja), lokalnie nieuruchamialny.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { DIFF, DIFF_IV, LEVEL, N_LARGE, N_MEAN, PROP, PROP_WILSON, RATE, RATE_EXACT, T5, T_TABLE_N, Z95, rateExactIv, tOf } from './model';

const WI = PROP_WILSON;
const ZERO = rateExactIv(T5.k, 1, LEVEL);
const f2 = (x: number): string => fmtFixed(x, 2);
const f3 = (x: number): string => fmtFixed(x, 3);
/** Stałe Wilsona w kodzie (kropka dziesiętna). */
const A = WI.a.toFixed(2);
const B = WI.b.toFixed(2);
const C = WI.c.toFixed(2);
const Z = Z95.toFixed(2);

export const sheet: Sheet = {
  words: [
    {
      name: 'średnia (mała próba)',
      formula: 'średnia ± mnożnik t (liczebność − 1 stopni swobody) × odchylenie / pierwiastek z liczebności',
      note: `Mnożniki t dla ${fmtInt(LEVEL)}%: ${T_TABLE_N.map((n) => `${fmtInt(n)} sesji → ${f3(tOf(LEVEL, n - 1))}`).join('; ')}. Od ok. ${fmtInt(N_LARGE)} sesji prawie ${f2(Z95)}.`,
    },
    {
      name: 'odsetek (Wilson)',
      formula: `środek = (sukcesy + ${f2(WI.a)}) / (sesje + ${f2(WI.b)});  połowa = ${f2(Z95)} / (sesje + ${f2(WI.b)}) × pierwiastek z (sukcesy × porażki / sesje + ${f2(WI.c)})`,
      note: `Przykład: ${fmtInt(PROP.k)} awarie na ${fmtInt(PROP.n)} sesji → od ${f2(WI.lo)} do ${f2(WI.hi)}%. Stałe: ${f2(Z95)} × ${f2(Z95)} = ${f2(WI.b)}, połowa ${f2(WI.a)}, ćwiartka ${f2(WI.c)}.`,
    },
    {
      name: 'różnica dwóch grup',
      formula: 'różnica ± mnożnik × pierwiastek z (błąd₁ × błąd₁ + błąd₂ × błąd₂)',
      note: `Błędy niezależnych grup dodają się w kwadratach. Przykład: dwa razy po ${fmtInt(DIFF.n)} sesji, błąd każdej średniej ${f2(DIFF_IV.se1)} ms → błąd różnicy ${f2(DIFF_IV.sed)} ms, a nie ${f2(DIFF_IV.se1 + DIFF_IV.se2)} ms.`,
    },
    {
      name: 'tempo zdarzeń',
      formula: 'przedział liczby zdarzeń (rozkład Poissona) / czas obserwacji',
      note: `Przykład: ${fmtInt(RATE.k)} błędów w ${fmtInt(RATE.hours)} h → od ${f2(RATE_EXACT.kLo)} do ${f2(RATE_EXACT.kHi)} błędów, czyli od ${f3(RATE_EXACT.lo)} do ${f3(RATE_EXACT.hi)} na godzinę. Przy 0 zdarzeń: górna granica = ${f2(ZERO.kHi)} / czas obserwacji.`,
    },
    { name: `kiedy wystarczy ± ${f2(Z95)} × błąd standardowy`, formula: 'tylko duże próby i odsetki daleko od 0 i 100%' },
  ],
  symbols: [
    { tex: '\\bar{x} \\pm t_{n-1} \\cdot \\frac{s}{\\sqrt{n}}', words: 'średnia z próby plus minus mnożnik t przy n − 1 stopniach swobody razy odchylenie w próbie przez pierwiastek z liczebności' },
    { tex: 't_{n-1}', words: `mnożnik z rozkładu t przy n − 1 stopniach swobody (dla ${fmtInt(LEVEL)}% i n = ${fmtInt(N_MEAN)}: ${f3(tOf(LEVEL, N_MEAN - 1))})` },
    { tex: 'SE(\\bar{x}_1 - \\bar{x}_2) = \\sqrt{\\frac{s_1^2}{n_1} + \\frac{s_2^2}{n_2}}', words: 'błąd standardowy różnicy: pierwiastek z sumy kwadratów błędów obu średnich' },
    { tex: '\\frac{\\hat{p} + \\frac{z^2}{2n} \\pm z\\sqrt{\\frac{\\hat{p}(1-\\hat{p})}{n} + \\frac{z^2}{4n^2}}}{1 + \\frac{z^2}{n}}', words: `przedział Wilsona: p z daszkiem to odsetek w próbie, z to mnożnik (${f2(Z95)}), n to liczba sesji` },
    { tex: '\\hat{\\lambda} = k / T', words: 'tempo: k zdarzeń podzielone przez czas obserwacji T' },
  ],
  english: [
    { pl: 'rozkład t', en: "Student's t distribution" },
    { pl: 'stopnie swobody', en: 'degrees of freedom' },
    { pl: 'przedział naiwny', en: 'Wald interval' },
    { pl: 'przedział Wilsona', en: 'Wilson score interval' },
    { pl: 'błąd standardowy różnicy', en: 'standard error of the difference' },
    { pl: 'przedział dokładny dla tempa', en: 'exact Poisson interval' },
    { pl: 'czas obserwacji', en: 'exposure' },
  ],
  python: [
    {
      title: 'Cztery przedziały: średnia, odsetek, różnica, tempo',
      code:
        'import numpy as np\n' +
        'from scipy import stats\n\n' +
        'rng = np.random.default_rng(1)\n' +
        'klasa_ms = rng.permutation(np.repeat([25.0, 20.0, 16.0], [500, 900, 600]))\n' +
        'arena = np.round(klasa_ms + rng.normal(0, 2, 2000), 1)     # 2000 sesji Areny (ms)\n\n' +
        '# 1. Średnia z 10 sesji: mnożnik t\n' +
        `proba = rng.choice(arena, ${N_MEAN}, replace=False)\n` +
        `print(stats.ttest_1samp(proba, 0).confidence_interval(${LEVEL / 100}))\n\n` +
        '# 2. Odsetek: 3 awarie na 200 sesji — Wilson\n' +
        `print(stats.binomtest(${PROP.k}, ${PROP.n}).proportion_ci(method='wilson'))\n\n` +
        '# 3. Różnica dwóch buildów (wersja Welcha)\n' +
        `stary = rng.choice(arena, ${DIFF.n}, replace=False)\n` +
        `nowy = rng.choice(arena, ${DIFF.n}, replace=False) - 1.8\n` +
        `print(stats.ttest_ind(stary, nowy, equal_var=False).confidence_interval(${LEVEL / 100}))\n\n` +
        '# 4. Tempo: 12 błędów w 40 godzinach — przedział dokładny\n' +
        `k, T = ${RATE.k}, ${RATE.hours}\n` +
        'dolna = stats.chi2.ppf(0.025, 2 * k) / 2 / T if k > 0 else 0.0\n' +
        'gorna = stats.chi2.ppf(0.975, 2 * k + 2) / 2 / T\n' +
        'print(round(dolna, 3), round(gorna, 3))',
      note: '`ttest_1samp(x, 0)` służy tu tylko do przedziału (wartość 0 nie ma znaczenia). Przy tym ziarnie: średnia (18,81; 23,43), Wilson (0,0051; 0,0432), różnica stary − nowy (−0,17; 3,04), tempo 0,155 i 0,524. Tu przedział różnicy obejmuje zero, choć nowy build dostał przesunięcie: dwie losowe próby z Areny różnią się też przypadkiem — inne ziarno da inne liczby.',
    },
  ],
  sql: [
    {
      title: 'Wilson dla odsetka awarii po buildach — czysta arytmetyka',
      code:
        'WITH z AS (\n' +
        '  SELECT build, COUNTIF(awaria) AS k, COUNT(*) AS n\n' +
        '  FROM `projekt.stacja.sesje`\n' +
        "  WHERE strefa = 'arena'\n" +
        '  GROUP BY build\n' +
        ')\n' +
        'SELECT\n' +
        '  build, k, n,\n' +
        '  SAFE_DIVIDE(k, n) AS odsetek,\n' +
        `  (k + ${A}) / (n + ${B}) - ${Z} / (n + ${B}) * SQRT(k * (n - k) / n + ${C}) AS wilson_dolna,\n` +
        `  (k + ${A}) / (n + ${B}) + ${Z} / (n + ${B}) * SQRT(k * (n - k) / n + ${C}) AS wilson_gorna\n` +
        'FROM z\n' +
        'ORDER BY build;',
      note: `Wiersz = sesja, \`awaria\` typu BOOL. Stałe dla ${fmtInt(LEVEL)}%; dla innego poziomu podstaw z × z / 2, z × z i z × z / 4 (z — mnożnik z dzwonu).`,
    },
    {
      title: 'Składniki przedziału dla średniej i dla tempa',
      code:
        'SELECT\n' +
        '  build,\n' +
        '  COUNT(*) AS liczba_sesji,\n' +
        '  AVG(sredni_czas_klatki_ms) AS srednia_ms,\n' +
        '  STDDEV_SAMP(sredni_czas_klatki_ms) / SQRT(COUNT(*)) AS blad_standardowy_ms,\n' +
        '  SUM(IFNULL(bledy, 0)) AS bledy,\n' +
        '  SUM(dlugosc_min) / 60 AS czas_obserwacji_h\n' +
        'FROM `projekt.stacja.sesje`\n' +
        'LEFT JOIN (\n' +
        '  SELECT sesja_id, COUNT(*) AS bledy\n' +
        '  FROM `projekt.stacja.zdarzenia`\n' +
        "  WHERE typ = 'blad'\n" +
        '  GROUP BY sesja_id\n' +
        ') USING (sesja_id)\n' +
        "WHERE strefa = 'arena'\n" +
        'GROUP BY build\n' +
        'ORDER BY build;',
      note: 'BigQuery nie ma kwantyla rozkładu t ani Poissona: mnożnik t wpisz z tabeli (ściąga wyżej), a przedział dokładny dla tempa dolicz w Pythonie z kolumn `bledy` i `czas_obserwacji_h`. Błąd standardowy różnicy dwóch buildów: pierwiastek z sumy kwadratów `blad_standardowy_ms` obu wierszy.',
    },
  ],
  links: [
    { label: 'Błąd standardowy średniej i odsetka', lessonId: '6.2' },
    { label: 'Przedział ufności — co znaczy', lessonId: '6.5' },
    { label: 'Rozkład Poissona', lessonId: '3.5' },
    { label: 'Rozkład t', lessonId: '3.16' },
    { label: 'Rzadkie zdarzenia i reguła trzech', lessonId: '5.10' },
    { label: 'Przedziały dla mediany i percentyli', lessonId: '6.7' },
    { label: 'Bootstrap — gdy dane mają długi ogon', lessonId: '6.8' },
    { label: 'Niepewność ilorazu: błędy na godzinę po graczach', lessonId: '6.13' },
    { label: 'Test i przedział to to samo', lessonId: '7.6' },
  ],
};
