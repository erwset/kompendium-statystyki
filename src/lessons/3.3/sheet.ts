/**
 * Lekcja 3.3 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 *
 * Kod Pythona uruchomiono w tej postaci (scipy, numpy, pandas); wyniki losowania (numpy, ziarno 7) zapisane
 * po uruchomieniu w PY_RUN. Pozostałe liczby w uwagach liczone ze stałych lekcji (te same funkcje co kroki).
 * SQL sprawdzony pod składnię BigQuery, lokalnie nieuruchamialny; tabela `projekt.stacja.sesje`
 * z kolumnami `uzytkownik`, `czas_startu`, `awaria` (BOOL) — jak w lekcjach 0.3 i 3.1.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { K0, P0, PLAN, Q50, Q90, cdfTrials, meanOf, quantileTrials, sdOf } from './model';
import { one } from './scene';

/** Liczba w kodzie: kropka dziesiętna. */
const code = (x: number): string => String(Number(x.toFixed(4)));
/** Wyniki uruchomienia programu z losowaniem (numpy, ziarno 7) — nie da się ich policzyć w TypeScripcie. */
const PY_RUN = { seed: 7, mean: 20.7, median: 14.5, q90: 44, enough: 0.624, mean3: 59.1, q10_3: 24, q90_3: 99.2 };

const PY_MODEL = `from scipy import stats

p = ${code(P0)}
g = stats.geom(p)                        # sesje do pierwszego błędu, łącznie z sesją z błędem
print(g.mean(), round(g.std(), 1))       # średnia i odchylenie
print(g.median(), g.ppf(${code(Q90)}))            # mediana i ${fmtInt(Q90 * 100)}. percentyl
print(round(g.cdf(${PLAN}), 4))               # szansa, że wystarczy ${PLAN} sesji

k = ${K0}
nb = stats.nbinom(k, p)                  # UWAGA: scipy liczy PORAŻKI przed k-tym sukcesem
print(round(nb.mean() + k, 1), round(nb.std(), 1))   # liczba sesji = wynik + k
print(nb.median() + k, nb.ppf(${code(Q90)}) + k)`;

const PY_SIM = `import numpy as np

rng = np.random.default_rng(seed=${PY_RUN.seed})
sesje = rng.geometric(${code(P0)}, size=500)    # numpy też liczy sesje łącznie z sesją z błędem
print(round(sesje.mean(), 1), np.median(sesje), np.percentile(sesje, ${fmtInt(Q90 * 100)}))
print("budżet ${PLAN} wystarczył:", (sesje <= ${PLAN}).mean())

trzy = rng.geometric(${code(P0)}, size=(500, ${K0})).sum(axis=1)   # do trzeciego błędu: suma trzech czekań
print(round(trzy.mean(), 1), np.percentile(trzy, [10, ${fmtInt(Q90 * 100)}]))`;

const PY_TABLE = `import pandas as pd

sesje = pd.DataFrame({
    "uzytkownik": ["a", "a", "a", "b", "b", "c", "c", "c"],
    "czas_startu": pd.to_datetime(["2026-11-02 18:00", "2026-11-03 19:10", "2026-11-05 20:30",
                                   "2026-11-02 17:45", "2026-11-04 21:00",
                                   "2026-11-01 16:20", "2026-11-03 18:05", "2026-11-06 19:40"]),
    "awaria": [0, 0, 1, 1, 0, 0, 0, 0],
})
sesje = sesje.sort_values(["uzytkownik", "czas_startu"])
sesje["numer_sesji"] = sesje.groupby("uzytkownik").cumcount() + 1
pierwsza = sesje[sesje["awaria"] == 1].groupby("uzytkownik")["numer_sesji"].min()
wynik = pierwsza.reindex(sesje["uzytkownik"].unique())   # c: NaN — jeszcze bez awarii
print(wynik)`;

const SQL_USER = `WITH numerowane AS (
  SELECT
    uzytkownik,
    awaria,
    ROW_NUMBER() OVER (PARTITION BY uzytkownik ORDER BY czas_startu) AS numer_sesji,
    COUNTIF(awaria) OVER (PARTITION BY uzytkownik ORDER BY czas_startu
                          ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS awarie_do_tej_pory
  FROM \`projekt.stacja.sesje\`
)
SELECT
  uzytkownik,
  MIN(IF(awaria, numer_sesji, NULL)) AS sesje_do_pierwszej_awarii,
  MIN(IF(awaria AND awarie_do_tej_pory = ${K0}, numer_sesji, NULL)) AS sesje_do_awarii_nr_${K0},
  COUNT(*) AS sesje_razem
FROM numerowane
GROUP BY uzytkownik;`;

const SQL_SUMMARY = `WITH numerowane AS (
  SELECT
    uzytkownik,
    awaria,
    ROW_NUMBER() OVER (PARTITION BY uzytkownik ORDER BY czas_startu) AS numer_sesji
  FROM \`projekt.stacja.sesje\`
),
czekanie AS (
  SELECT uzytkownik, MIN(IF(awaria, numer_sesji, NULL)) AS sesje_do_awarii
  FROM numerowane
  GROUP BY uzytkownik
)
SELECT
  COUNT(sesje_do_awarii) AS z_awaria,
  COUNTIF(sesje_do_awarii IS NULL) AS bez_awarii,
  AVG(sesje_do_awarii) AS srednia,
  APPROX_QUANTILES(sesje_do_awarii, 10)[OFFSET(5)] AS mediana,
  APPROX_QUANTILES(sesje_do_awarii, 10)[OFFSET(9)] AS percentyl_${fmtInt(Q90 * 100)}
FROM czekanie;`;

const M1 = meanOf(1, P0);
const MK = meanOf(K0, P0);

export const sheet: Sheet = {
  words: [
    { name: 'szansa, że pierwszy sukces w powtórzeniu n', formula: '(1 − p) do potęgi (n − 1) × p', note: `n − 1 porażek, potem sukces. Przy p = ${fmtNum(P0)}: n = 1 → ${fmtNum(P0)}, n = 2 → ${fmtNum((1 - P0) * P0, 4)}; każdy następny słupek × ${fmtNum(1 - P0)}.` },
    { name: 'szansa, że wystarczy n powtórzeń', formula: '1 − (1 − p) do potęgi n', note: `Wzór „co najmniej raz” z lekcji 2.6. Przy p = ${fmtNum(P0)} i n = ${fmtInt(PLAN)}: ${fmtFixed(cdfTrials(1, P0, PLAN), 4)} — tylko ${fmtPct(cdfTrials(1, P0, PLAN))}.` },
    { name: 'średnia (do pierwszego sukcesu)', formula: '1 / p', note: `Przy p = ${fmtNum(P0)}: ${fmtNum(M1)}. Mediana ${fmtInt(quantileTrials(1, P0, Q50))}, ${fmtInt(Q90 * 100)}. percentyl ${fmtInt(quantileTrials(1, P0, Q90))}.` },
    { name: 'odchylenie (do pierwszego sukcesu)', formula: 'pierwiastek z (1 − p) / p', note: `Przy p = ${fmtNum(P0)}: ${one(sdOf(1, P0))} — przy małym p prawie tyle co średnia.` },
    { name: 'średnia (do k-tego sukcesu)', formula: 'k / p', note: `Suma k czekań. Przy k = ${fmtInt(K0)}: ${fmtNum(MK)}; mediana ${fmtInt(quantileTrials(K0, P0, Q50))}, ${fmtInt(Q90 * 100)}. percentyl ${fmtInt(quantileTrials(K0, P0, Q90))}.` },
    { name: 'odchylenie (do k-tego sukcesu)', formula: 'pierwiastek z (k × (1 − p)) / p', note: `Przy k = ${fmtInt(K0)}: ${one(sdOf(K0, P0))}.` },
    { name: 'budżet sesji na plan', formula: `wysoki percentyl (np. ${fmtInt(Q90 * 100)}.), nie średnia`, note: `Budżet równy średniej zawodzi u ${fmtPct(1 - cdfTrials(1, P0, PLAN))} testerów (k = 1).` },
  ],
  symbols: [
    { tex: 'N \\sim \\mathrm{Geom}(p)', words: 'N — liczba powtórzeń do pierwszego sukcesu włącznie — ma rozkład geometryczny z szansą sukcesu p' },
    { tex: 'P(N = n) = (1-p)^{n-1}\\,p', words: 'szansa, że pierwszy sukces wypadnie w powtórzeniu n: n − 1 porażek, potem sukces' },
    { tex: 'P(N \\le n) = 1 - (1-p)^{n}', words: 'szansa, że wystarczy n powtórzeń' },
    { tex: 'E[N] = 1/p', words: 'wartość oczekiwana (średnia w długim biegu) to 1 przez p' },
    { tex: 'N_k \\sim \\mathrm{NegBin}(k, p),\\quad E[N_k] = k/p', words: 'N_k — liczba powtórzeń do k-tego sukcesu — ma rozkład ujemny dwumianowy; średnia to k przez p. Uwaga: niektóre źródła liczą tylko porażki przed sukcesem — wtedy średnia to k × (1 − p) / p' },
  ],
  english: [
    { pl: 'rozkład geometryczny', en: 'geometric distribution' },
    { pl: 'rozkład ujemny dwumianowy', en: 'negative binomial distribution' },
    { pl: 'czas oczekiwania', en: 'waiting time' },
    { pl: 'percentyl', en: 'percentile' },
  ],
  python: [
    {
      title: 'Wzory w scipy — i pułapka z nbinom',
      code: PY_MODEL,
      note: `Wynik: ${fmtNum(M1, 1)} i ${one(sdOf(1, P0))}; ${fmtNum(quantileTrials(1, P0, Q50), 1)} i ${fmtNum(quantileTrials(1, P0, Q90), 1)}; ${fmtFixed(cdfTrials(1, P0, PLAN), 4)}; ${fmtNum(MK, 1)} i ${one(sdOf(K0, P0))}; ${fmtNum(quantileTrials(K0, P0, Q50), 1)} i ${fmtNum(quantileTrials(K0, P0, Q90), 1)} (Python pisze liczby z kropką). \`geom\` liczy powtórzenia łącznie z sukcesem, a \`nbinom\` — same porażki, więc do liczby sesji trzeba dodać k. Bez tego „${fmtInt(Q90 * 100)}. percentyl” wyjdzie o ${fmtInt(K0)} za mały.`,
    },
    {
      title: 'Symulacja testerów (numpy)',
      code: PY_SIM,
      note: `Wynik przy ziarnie ${PY_RUN.seed}: średnia ${fmtNum(PY_RUN.mean, 1)}, mediana ${fmtNum(PY_RUN.median, 1)}, ${fmtInt(Q90 * 100)}. percentyl ${fmtNum(PY_RUN.q90, 1)}; budżet ${fmtInt(PLAN)} wystarczył ${fmtNum(PY_RUN.enough, 3)}; do ${fmtInt(K0)} błędów średnio ${fmtNum(PY_RUN.mean3, 1)}, percentyle ${fmtNum(PY_RUN.q10_3, 1)} i ${fmtNum(PY_RUN.q90_3, 1)}. Z danych wychodzi blisko wzoru, ale nie co do sesji.`,
    },
    {
      title: 'Sesje do pierwszej awarii z tabeli sesji (pandas)',
      code: PY_TABLE,
      note: 'Wynik: a — 3, b — 1, a dla c pandas pokazuje brak liczby. Użytkownik c jeszcze nie miał awarii: jego czekanie trwa dłużej niż dotychczasowe sesje, ale nie wiemy ile. Takie obserwacje ucięte omawia lekcja 3.14; wyrzucenie ich zaniża średnią.',
    },
  ],
  sql: [
    {
      title: 'Na użytkownika: sesje do pierwszej i do k-tej awarii',
      code: SQL_USER,
      note: '`ROW_NUMBER()` numeruje sesje użytkownika od 1 według czasu startu, a `COUNTIF(awaria) OVER (…)` liczy awarie do bieżącej sesji włącznie. `MIN(IF(…, numer_sesji, NULL))` bierze numer pierwszej sesji spełniającej warunek. Użytkownik bez takiej awarii dostaje NULL — to obserwacja ucięta (lekcja 3.14).',
    },
    {
      title: `Średnia, mediana i ${fmtInt(Q90 * 100)}. percentyl czekania`,
      code: SQL_SUMMARY,
      note: '`APPROX_QUANTILES(x, 10)` dzieli wartości na 10 równych części i zwraca 11 granic: `[OFFSET(5)]` to mediana, `[OFFSET(9)]` — 90. percentyl (w przybliżeniu). `AVG` i `APPROX_QUANTILES` pomijają NULL, czyli użytkowników bez awarii — gdy jest ich dużo, oba wyniki są zaniżone.',
    },
  ],
  links: [
    { label: 'Zero-jedynkowy: jedna sesja tak/nie', lessonId: '3.1' },
    { label: 'Co najmniej raz', lessonId: '2.6' },
    { label: 'Złudzenie gracza', lessonId: '2.1' },
    { label: 'Mediana i percentyle', lessonId: '1.2' },
    { label: 'Wykładniczy: to samo czekanie w ciągłym czasie', lessonId: '3.10' },
    { label: 'Gamma i Erlanga: czekanie na k-te zdarzenie', lessonId: '3.11' },
    { label: 'Poissona: zliczenia w oknie', lessonId: '3.5' },
  ],
};
