/** 14.25 — ściąga: wzory słowne z przykładami ze stałej tabeli sześciu testów, symbole, PL–EN, Python (uruchomiony) i SQL BigQuery. */
import { fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BASE, K, SD_METRIC, SIG_IDX, SUB, TESTS, Z95 } from './model';
import { f2, fI2 } from './scene';

const A = BASE, F = A.fixed, R = A.random, S = SUB, df = A.df;
const BIG = TESTS.reduce((b, t, i) => (t.n > TESTS[b].n ? i : b), 0), WEAK = A.effects.indexOf(Math.min(...A.effects));
const z95 = fmtNum(Z95), fNum = (v: number): string => fmtNum(v, 1);

const PY_FIXED = `import numpy as np

efekt = np.array([2.1, 0.4, 1.5, 0.6, -0.4, 1.3])      # efekt testu, minuty
blad = np.array([0.85, 0.34, 0.57, 0.31, 0.69, 0.44])  # błąd testu

waga = 1 / blad**2
efekt_staly = (waga * efekt).sum() / waga.sum()
blad_staly = 1 / np.sqrt(waga.sum())
q = (waga * (efekt - efekt_staly) ** 2).sum()
df = len(efekt) - 1
i2 = max(0, (q - df) / q)
print(round(efekt_staly, 2), round(blad_staly, 2), round(q, 2), f"{i2:.0%}")  # 0.75 0.18 9.89 49%`;

const PY_RANDOM = `import numpy as np
from scipy import stats

efekt = np.array([2.1, 0.4, 1.5, 0.6, -0.4, 1.3])      # efekt testu, minuty
blad = np.array([0.85, 0.34, 0.57, 0.31, 0.69, 0.44])  # błąd testu

waga = 1 / blad**2
efekt_staly = (waga * efekt).sum() / waga.sum()
q = (waga * (efekt - efekt_staly) ** 2).sum()
df = len(efekt) - 1
tau2 = max(0, (q - df) / (waga.sum() - (waga**2).sum() / waga.sum()))   # rozrzut prawdziwych efektów

waga_los = 1 / (blad**2 + tau2)
efekt_los = (waga_los * efekt).sum() / waga_los.sum()
blad_los = 1 / np.sqrt(waga_los.sum())
t = stats.t.ppf(0.975, len(efekt) - 2)
pol = t * np.sqrt(tau2 + blad_los**2)                   # połowa przedziału dla następnego testu
print(round(tau2, 2), round(efekt_los, 2), round(blad_los, 2))  # 0.21 0.82 0.27
print(round(efekt_los - pol, 2), round(efekt_los + pol, 2))     # -0.66 2.3`;

const PY_SM = `from statsmodels.stats.meta_analysis import combine_effects

wynik = combine_effects(efekt, blad**2, method_re='dl', row_names=['1.1', '1.2', '1.3', '1.4', '1.5', '1.6'])
print(wynik.summary_frame())   # wiersz każdego testu oraz wyniki połączone: efekt stały i efekty losowe
wynik.plot_forest()            # wykres lasu`;

const SQL_META = `WITH t AS (
  SELECT build, efekt, blad, 1 / POW(blad, 2) AS w
  FROM \`projekt.stacja.archiwum_testow\`
  WHERE zmiana = 'dobieranie_meczow'
),
f AS (
  SELECT SUM(w * efekt) / SUM(w) AS efekt_staly, 1 / SQRT(SUM(w)) AS blad_staly
  FROM t
)
SELECT
  efekt_staly,
  blad_staly,
  SUM(w * POW(efekt - efekt_staly, 2)) AS q,
  COUNT(*) - 1 AS df
FROM t CROSS JOIN f
GROUP BY efekt_staly, blad_staly;`;

export const sheet: Sheet = {
  words: [
    { name: 'błąd testu', formula: 'odchylenie metryki × pierwiastek z (2 / graczy w grupie)', note: `Przykład, ${TESTS[BIG].label}: ${fmtInt(SD_METRIC)} × pierwiastek z (2 / ${fmtInt(TESTS[BIG].n)}) = ${f2(TESTS[BIG].se)}. Obie grupy mają tylu samo graczy.` },
    { name: 'waga testu', formula: '1 / błąd²', note: `Przykład, ${TESTS[BIG].label}: 1 / ${f2(TESTS[BIG].se)}² = ${f2(A.weights[BIG])}. Przy efektach losowych: 1 / (błąd² + τ²).` },
    { name: 'efekt łączny', formula: 'suma (waga × efekt) / suma wag', note: `Przykład: ${f2(A.sumWY)} / ${f2(A.sumW)} = ${f2(F.est)} min (efekt stały).` },
    { name: 'błąd efektu łącznego', formula: '1 / pierwiastek z (suma wag)', note: `Przykład: 1 / pierwiastek z ${f2(A.sumW)} = ${f2(F.se)}. Przedział 95%: efekt ± ${z95} × błąd, czyli od ${f2(F.lower)} do ${f2(F.upper)}.` },
    { name: 'wkład testu do Q', formula: 'waga × (efekt testu − efekt łączny)²', note: `Przykład, ${TESTS[WEAK].label}: ${f2(A.weights[WEAK])} × (${fNum(TESTS[WEAK].effect)} − ${f2(F.est)})² = ${f2(A.contribs[WEAK])}.` },
    { name: 'Q', formula: 'suma wkładów testów do Q', note: `Przykład: Q = ${f2(A.q)}. Bez niespójności wynosi średnio liczba testów − 1 = ${fmtInt(df)}.` },
    { name: 'I²', formula: '(Q − (liczba testów − 1)) / Q, nie mniej niż 0', note: `Przykład: (${f2(A.q)} − ${fmtInt(df)}) / ${f2(A.q)} = ${fI2(A.iSq)}. Zapisujemy w procentach.` },
    { name: 'τ²', formula: '(Q − (liczba testów − 1)) / (suma wag − suma wag² / suma wag)', note: `Przykład: ${f2(A.q - df)} / ${f2(A.scale)} = ${f2(A.tau2)}, czyli τ = ${f2(A.tau)} min. To szacunek rozrzutu prawdziwych efektów między buildami.` },
    { name: 'przedział dla następnego testu', formula: 'efekt łączny ± t × pierwiastek z (τ² + błąd²)', note: `Przykład: ${f2(R.est)} ± ${f2(A.tCrit)} × pierwiastek z (${f2(A.tau2)} + ${f2(R.se)}²), czyli od ${f2(A.predLower)} do ${f2(A.predUpper)}. Mnożnik t ma (liczba testów − 2) stopni swobody.` },
    { name: 'przesada raportu z samych istotnych testów', formula: 'efekt z testów istotnych / efekt ze wszystkich testów', note: `Przykład: ${f2(S.fixed.est)} / ${f2(F.est)} = ${f2(S.fixed.est / F.est)}. Z ${fmtInt(SIG_IDX.length)} testów istotnych z ${fmtInt(K)}.` },
  ],
  symbols: [
    { tex: '\\hat\\mu = \\sum w_i y_i / \\sum w_i, \\quad w_i = 1 / (s_i^2 + \\tau^2)', words: 'efekt łączny = suma (waga × efekt) / suma wag; y_i to efekt testu i, s_i jego błąd, τ² („tau kwadrat”) rozrzut prawdziwych efektów (przy efekcie stałym τ² = 0)' },
    { tex: 'Q = \\sum w_i (y_i - \\hat\\mu_{FE})^2', words: 'Q = suma wag razy kwadrat różnicy efektu testu i efektu stałego' },
    { tex: 'I^2 = \\max(0, (Q - (k-1)) / Q)', words: 'I² = (Q − (liczba testów − 1)) / Q, nie mniej niż 0; k to liczba testów' },
    { tex: '\\hat\\mu \\pm t_{k-2} \\sqrt{\\hat\\tau^2 + SE(\\hat\\mu)^2}', words: 'efekt łączny plus minus mnożnik t (k − 2 stopni swobody) razy pierwiastek z (τ² + błąd efektu łącznego²)' },
  ],
  english: [
    { pl: 'metaanaliza', en: 'meta-analysis' },
    { pl: 'wykres lasu', en: 'forest plot' },
    { pl: 'średnia ważona odwrotnością wariancji', en: 'inverse-variance weighted mean' },
    { pl: 'model efektu stałego', en: 'fixed-effect (common-effect) model' },
    { pl: 'model efektów losowych', en: 'random-effects model' },
    { pl: 'Q Cochrana', en: "Cochran's Q" },
    { pl: 'I²', en: 'I-squared (heterogeneity)' },
    { pl: 'efekt szuflady', en: 'file-drawer effect (publication bias)' },
    { pl: 'przedział dla następnego testu', en: 'prediction interval' },
  ],
  python: [
    { title: 'Efekt stały, Q i I² ręcznie w numpy', code: PY_FIXED, note: 'Wydruk: `0.75 0.18 9.89 49%`, czyli efekt stały, jego błąd, Q i I².' },
    { title: 'Efekty losowe i przedział dla następnego testu', code: PY_RANDOM, note: 'Wydruk: `0.21 0.82 0.27` (τ², efekt losowy, jego błąd), potem `-0.66 2.3` (przedział dla następnego testu).' },
    { title: 'To samo gotową funkcją z pakietu statsmodels', code: PY_SM, note: 'Zmienne efekt i blad jak w poprzednich fragmentach. Tabela zawiera wiersze testów oraz romby efektu stałego i losowego (metoda DerSimoniana–Lairda).' },
  ],
  sql: [
    { title: 'Efekt stały i Q z tabeli archiwum testów', code: SQL_META, note: 'Jeden wiersz wyniku: efekt stały, jego błąd, Q i df (stopnie swobody). I² = (q − df) / q, jeśli q > df, inaczej 0.' },
  ],
  links: [
    { label: 'Eksperyment A/B od początku do końca', lessonId: '14.18' },
    { label: 'Ranking małych grup i ściąganie do średniej', lessonId: '14.9' },
    { label: 'Komu zmiana pomogła: efekty zróżnicowane', lessonId: '14.20' },
    { label: 'Średnia ważona i średnia ze średnich', lessonId: '1.13' },
    { label: 'Przedział ufności, predykcji i tolerancji', lessonId: '6.14' },
    { label: 'Rozkłady „testowe”: t, chi-kwadrat, F', lessonId: '3.16' },
  ],
};
