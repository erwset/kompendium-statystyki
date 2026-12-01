/**
 * Lekcja 8.E1 — ściąga (bez pól dokładanych przez szablon: świat bez efektu, założenia, symulacja).
 * Python uruchomiony (numpy, scipy 1.15); wydruki w `note`. SQL: BigQuery.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { MIN_EXPECTED, OBSERVED, RES_LIMIT, SHARES, TUNNEL_FIT, chiOf, cohenW, expectedOf, residualsOf, testOf, lessonData, total, tunnelTest } from './model';
import { fmtP4, fmtRes } from './scene';

const R = testOf(lessonData());
const E = expectedOf(OBSERVED, SHARES);
const W = cohenW(chiOf(OBSERVED, E), total(OBSERVED));
const T3 = tunnelTest(TUNNEL_FIT, 1);
const T4 = tunnelTest(TUNNEL_FIT, 0);

export const sheet: CardSheetSpec = {
  words: [
    { name: 'oczekiwane', formula: 'wszystkie × zakładany udział' },
    { name: 'chi-kwadrat', formula: 'suma po kategoriach (zaobserwowane − oczekiwane)² / oczekiwane' },
    { name: 'stopnie swobody', formula: 'kategorie − 1 − parametry policzone z tych samych danych' },
    { name: 'reszta kategorii', formula: '(zaobserwowane − oczekiwane) / √oczekiwane', note: `nadmiar ze znakiem plus, niedobór z minusem; poza ±${fmtInt(RES_LIMIT)} — miejsce niezgodności` },
    { name: 'w Cohena', formula: '√(chi-kwadrat / wszystkie)', note: 'nie rośnie z liczbą danych' },
    { name: 'warunek krzywej', formula: `każde oczekiwane co najmniej ${fmtInt(MIN_EXPECTED)}`, note: 'inaczej wartość p z symulacji' },
  ],
  symbols: [
    { tex: '\\chi^2 = \\sum_i \\frac{(O_i - E_i)^2}{E_i}', words: 'chi-kwadrat = suma wkładów; O — zaobserwowane, E — oczekiwane w kategorii i' },
    { tex: 'E_i = n\\,p_i', words: 'oczekiwane = wszystkie (n) × zakładany udział kategorii i (p_i)' },
    { tex: 'df = k - 1 - m', words: 'stopnie swobody; k — liczba kategorii, m — liczba parametrów oszacowanych z danych' },
    { tex: 'w = \\sqrt{\\chi^2 / n}', words: 'w Cohena' },
  ],
  english: [
    { pl: 'test chi-kwadrat zgodności', en: 'chi-squared goodness-of-fit test' },
    { pl: 'w Cohena', en: "Cohen's w" },
    { pl: 'reszta kategorii', en: '(Pearson) residual' },
    { pl: 'parametr oszacowany z danych', en: 'estimated parameter' },
    { pl: 'liczebność oczekiwana', en: 'expected count' },
  ],
  python: [
    {
      title: 'Test, reszty i w Cohena',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        "strefy = ['hol', 'galeria', 'taras', 'warsztat', 'arena']",
        'obs = np.array([214, 95, 128, 83, 80])',
        "# z logu: obs = starty['strefa'].value_counts().reindex(strefy).to_numpy()",
        'udzialy = np.array([2, 1, 1, 1, 1]) / 6',
        'E = obs.sum() * udzialy',
        'chi2, p = stats.chisquare(obs, f_exp=E)',
        'reszty = (obs - E) / np.sqrt(E)',
        'w = np.sqrt(chi2 / obs.sum())',
        'print(round(chi2, 2), round(p, 4), np.round(reszty, 2), round(w, 2))',
      ].join('\n'),
      note: `Wydruk (Python pisze kropkę dziesiętną): chi-kwadrat ${fmtFixed(R.statistic, 2)}, p = ${fmtP4(R.pValue)}, reszty ${residualsOf(OBSERVED, E).map((r) => fmtRes(r)).join(' / ')}, w = ${fmtFixed(W, 2)}. f_exp musi sumować się do tej samej liczby co obs.`,
    },
    {
      title: 'Odpowiednik symulacyjny: dni zgodne ze specyfikacją',
      code: [
        'rng = np.random.default_rng(1)',
        'M = rng.multinomial(600, udzialy, size=10_000)',
        'sym = ((M - E) ** 2 / E).sum(axis=1)',
        'print(round(sym.mean(), 2), ((sym >= chi2).sum() + 1) / (10_000 + 1))',
      ].join('\n'),
      note: `Ciąg dalszy poprzedniego fragmentu. Wydruk: średnia ${fmtNum(4.01)} (krzywa: ${fmtInt(R.df ?? NaN)}), p z symulacji ${fmtP4(0.0033)}. Przy oczekiwanych poniżej ${fmtInt(MIN_EXPECTED)} to jedyna uczciwa wartość p.`,
    },
    {
      title: 'Poisson ze średnią z danych: ddof=1',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'k = np.arange(5)',
        'sesje = np.array([66, 64, 38, 18, 14])',
        'lam = (k * sesje).sum() / sesje.sum()',
        'pk = stats.poisson.pmf(k[:4], lam)',
        'E = sesje.sum() * np.append(pk, 1 - pk.sum())  # ostatnia kategoria: 4 lub więcej',
        'print(stats.chisquare(sesje, f_exp=E, ddof=1))  # 3 stopnie',
        'print(stats.chisquare(sesje, f_exp=E))          # błędnie: 4 stopnie',
      ].join('\n'),
      note: `Wydruk: chi-kwadrat ${fmtFixed(T3.statistic, 2)}, p = ${fmtFixed(T3.pValue, 3)} przy ${fmtInt(T3.df ?? NaN)} stopniach i ${fmtFixed(T4.pValue, 3)} przy ${fmtInt(T4.df ?? NaN)}. ddof to liczba parametrów oszacowanych z danych.`,
    },
  ],
  sql: [
    {
      title: 'Chi-kwadrat i reszty startów (udziały z tabeli punktów)',
      code: `WITH o AS (
  SELECT strefa, COUNT(*) AS obs
  FROM \`projekt.stacja.starty\`
  WHERE build = '1.6'
  GROUP BY strefa
),
u AS (
  SELECT strefa, COUNT(*) / SUM(COUNT(*)) OVER () AS udzial
  FROM \`projekt.stacja.punkty_startowe\`
  GROUP BY strefa
),
t AS (SELECT SUM(obs) AS n FROM o)
SELECT
  u.strefa,
  IFNULL(o.obs, 0) AS obs,
  u.udzial * t.n AS oczekiwane,
  (IFNULL(o.obs, 0) - u.udzial * t.n) / SQRT(u.udzial * t.n) AS reszta,
  SUM(POW(IFNULL(o.obs, 0) - u.udzial * t.n, 2) / (u.udzial * t.n)) OVER () AS chi2
FROM u
LEFT JOIN o USING (strefa)
CROSS JOIN t
ORDER BY u.strefa;`,
      note: 'Założenia: tabela `starty(sesja_id, czas, strefa, build)` — wiersz = jeden start; `punkty_startowe(id, strefa)` — wiersz = punkt. LEFT JOIN zostawia strefę bez startów (obs = 0). Wartość p w Pythonie: `stats.chi2.sf(chi2, liczba_stref - 1)`.',
    },
    {
      title: 'Przycięcia w sesjach Tunelu (tabela do testu z Poissonem)',
      code: `WITH n AS (
  SELECT s.sesja_id, COUNT(z.sesja_id) AS przyciecia
  FROM \`projekt.stacja.sesje\` AS s
  LEFT JOIN \`projekt.stacja.zdarzenia\` AS z
    ON z.sesja_id = s.sesja_id AND z.typ = 'przyciecie'
  WHERE s.strefa = 'tunel'
  GROUP BY s.sesja_id
)
SELECT
  LEAST(przyciecia, 4) AS kategoria,
  COUNT(*) AS sesje,
  ANY_VALUE(srednia) AS srednia_z_danych
FROM n
CROSS JOIN (SELECT AVG(przyciecia) AS srednia FROM n)
GROUP BY kategoria
ORDER BY kategoria;`,
      note: '`COUNT(z.sesja_id)` pomija NULL, więc sesja bez przycięć dostaje 0. Średnia liczona z surowych liczb; kategoria 4 to „4 lub więcej”. Średnia z tych samych danych → ddof=1.',
    },
  ],
  links: [
    { label: 'Rozkład wielomianowy', lessonId: '3.7' },
    { label: 'Jak się bada generator', lessonId: '4.19' },
    { label: 'Czy próba jest reprezentatywna', lessonId: '5.23' },
    { label: 'Rozkład Poissona', lessonId: '3.5' },
    { label: 'Test chi-kwadrat niezależności', lessonId: '8.D8' },
    { label: 'Test Kołmogorowa–Smirnowa (1 próba)', lessonId: '8.E2' },
    { label: 'Dwa rodzaje błędów i moc', lessonId: '7.3' },
    { label: 'Testy równoważności', lessonId: '7.12' },
  ],
};
