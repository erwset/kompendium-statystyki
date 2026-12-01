/**
 * Lekcja 3.5 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 *
 * Kod Pythona uruchomiono w tej postaci (scipy, numpy, pandas); wyniki losowania (numpy, ziarno 5) zapisane
 * po uruchomieniu w PY_RUN. Pozostałe liczby w uwagach liczone ze stałych lekcji.
 * SQL sprawdzony pod składnię BigQuery, lokalnie nieuruchamialny; tabela `projekt.stacja.zdarzenia`
 * z kolumnami `sesja`, `typ` ('blad') i `czas_zdarzenia` — jak w lekcjach 0.3 i 2.14.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BATCH, DAY, K_ALARM, K_EX, RATE0, WINDOW_DEMO, atLeast, pmf } from './model';
import { p4, rateText } from './scene';

/** Liczba w kodzie: kropka dziesiętna. */
const code = (x: number): string => String(Number(x.toFixed(4)));
/** Wyniki uruchomienia programu z losowaniem (numpy, ziarno 5) — nie da się ich policzyć w TypeScripcie. */
const PY_RUN = { seed: 5, mean: 2.54, variance: 2.547, index: 1.0, alarms: 20, nonEmpty: 1328, meanNonEmpty: 2.755, indexNonEmpty: 0.79 };

const TAIL = atLeast(K_ALARM, RATE0);

const PY_MODEL = `from scipy import stats

tempo = ${code(RATE0)}                 # błędów na minutę
okno = 1                    # długość okna w minutach
srednia = tempo * okno
p = stats.poisson(srednia)
print(round(p.pmf(0), 4), round(p.pmf(2), 4))   # szansa ciszy i dokładnie 2 błędów
print(round(p.sf(${K_ALARM - 1}), 4))                        # co najmniej ${K_ALARM}: sf(${K_ALARM - 1}) = szansa wyniku > ${K_ALARM - 1}
print(round(${DAY} * p.sf(${K_ALARM - 1}), 1))                 # minut na dobę z co najmniej ${K_ALARM}
print(p.mean(), p.var(), round(p.std(), 2))     # średnia = wariancja`;

const PY_DATA = `import numpy as np
import pandas as pd

rng = np.random.default_rng(seed=${PY_RUN.seed})
start = pd.Timestamp("2026-11-02 00:00")
n = rng.poisson(${code(RATE0)} * ${DAY})                                   # liczba błędów w dobie
chwile = np.sort(rng.uniform(0, ${DAY}, n))                     # każda chwila równie prawdopodobna
bledy = pd.DataFrame({"czas_zdarzenia": start + pd.to_timedelta(chwile, unit="min")})

minuty = pd.date_range(start, periods=${DAY}, freq="1min")
na_minute = (bledy.resample("1min", on="czas_zdarzenia").size()
                  .reindex(minuty, fill_value=0))             # puste minuty jako 0
print(len(na_minute), round(na_minute.mean(), 3), round(na_minute.var(ddof=0), 3))
print("wskaźnik rozproszenia:", round(na_minute.var(ddof=0) / na_minute.mean(), 2))
print("minut z co najmniej ${K_ALARM}:", (na_minute >= ${K_ALARM}).sum())

bez_zer = na_minute[na_minute > 0]                            # błąd: zgubione puste minuty
print("bez pustych:", len(bez_zer), round(bez_zer.mean(), 3), round(bez_zer.var(ddof=0) / bez_zer.mean(), 2))`;

const SQL_MINUTES = `-- liczba błędów w każdej minucie doby; minuty bez błędu dostają 0
WITH minuty AS (
  SELECT minuta
  FROM UNNEST(GENERATE_TIMESTAMP_ARRAY(
    TIMESTAMP '2026-11-02 00:00:00', TIMESTAMP '2026-11-02 23:59:00', INTERVAL 1 MINUTE)) AS minuta
),
bledy AS (
  SELECT TIMESTAMP_TRUNC(czas_zdarzenia, MINUTE) AS minuta, sesja
  FROM \`projekt.stacja.zdarzenia\`
  WHERE typ = 'blad'
    AND czas_zdarzenia >= TIMESTAMP '2026-11-02 00:00:00'
    AND czas_zdarzenia < TIMESTAMP '2026-11-03 00:00:00'
)
SELECT m.minuta, COUNT(b.minuta) AS bledy
FROM minuty AS m
LEFT JOIN bledy AS b ON b.minuta = m.minuta
GROUP BY m.minuta
ORDER BY m.minuta;`;

const SQL_DISPERSION = `WITH minuty AS (
  SELECT minuta
  FROM UNNEST(GENERATE_TIMESTAMP_ARRAY(
    TIMESTAMP '2026-11-02 00:00:00', TIMESTAMP '2026-11-02 23:59:00', INTERVAL 1 MINUTE)) AS minuta
),
bledy AS (
  SELECT TIMESTAMP_TRUNC(czas_zdarzenia, MINUTE) AS minuta, sesja
  FROM \`projekt.stacja.zdarzenia\`
  WHERE typ = 'blad'
    AND czas_zdarzenia >= TIMESTAMP '2026-11-02 00:00:00'
    AND czas_zdarzenia < TIMESTAMP '2026-11-03 00:00:00'
),
na_minute AS (
  SELECT m.minuta, COUNT(b.minuta) AS n
  FROM minuty AS m
  LEFT JOIN bledy AS b ON b.minuta = m.minuta
  GROUP BY m.minuta
)
SELECT
  AVG(n) AS srednia,
  VAR_POP(n) AS wariancja,
  VAR_POP(n) / AVG(n) AS wskaznik_rozproszenia,
  COUNTIF(n >= ${K_ALARM}) AS minuty_z_alarmem
FROM na_minute;`;

export const sheet: Sheet = {
  words: [
    { name: 'średnia w oknie', formula: 'tempo × długość okna', note: `Przy ${rateText(RATE0)} błędu na minutę: okno 1 min → ${rateText(RATE0)}, okno ${fmtInt(WINDOW_DEMO)} min → ${rateText(RATE0 * WINDOW_DEMO)}.` },
    { name: 'szansa k zdarzeń', formula: 'średnia do potęgi k / (k silnia) × e do potęgi (−średnia)', note: `Przy średniej ${rateText(RATE0)}: k = ${fmtInt(K_EX)} → ${p4(pmf(K_EX, RATE0))}. e do potęgi — przycisk eˣ na kalkulatorze.` },
    { name: 'szansa ciszy (0 zdarzeń)', formula: 'e do potęgi (−średnia)', note: `Przy średniej ${rateText(RATE0)}: ${p4(pmf(0, RATE0))}, czyli ok. ${fmtNum(60 * pmf(0, RATE0), 1)} pustej minuty na godzinę.` },
    { name: 'szansa co najmniej k', formula: '1 − suma słupków od 0 do k − 1', note: `Przy średniej ${rateText(RATE0)} i k = ${fmtInt(K_ALARM)}: ${p4(TAIL)} → ${fmtNum(DAY * TAIL, 1)} minuty na dobę.` },
    { name: 'wariancja', formula: 'średnia', note: 'W rozkładzie Poissona rozrzut nie jest osobnym parametrem; odchylenie = pierwiastek ze średniej.' },
    { name: 'wskaźnik rozproszenia', formula: 'wariancja liczby zdarzeń w oknie / średnia', note: `Ok. 1 — Poisson pasuje; wyraźnie powyżej 1 — nadmierna zmienność (serie, zmienne tempo). Przy paczkach po ${fmtInt(BATCH)} wychodzi ok. ${fmtInt(BATCH)}.` },
  ],
  symbols: [
    { tex: 'X \\sim \\mathrm{Pois}(\\lambda)', words: 'X — liczba zdarzeń w oknie — ma rozkład Poissona; λ („lambda”) to średnia liczba zdarzeń w oknie, czyli tempo × długość okna' },
    { tex: 'P(X = k) = \\dfrac{\\lambda^k\\, e^{-\\lambda}}{k!}', words: 'szansa k zdarzeń: lambda do potęgi k razy e do potęgi minus lambda, podzielone przez k silnia' },
    { tex: 'E[X] = \\mathrm{Var}(X) = \\lambda', words: 'wartość oczekiwana (średnia w długim biegu) i wariancja są równe lambdzie' },
    { tex: 'D = s^2 / \\bar{x}', words: 'wskaźnik rozproszenia D: wariancja z danych (s kwadrat) podzielona przez średnią z danych (x z kreską)' },
  ],
  english: [
    { pl: 'rozkład Poissona', en: 'Poisson distribution' },
    { pl: 'tempo', en: 'rate' },
    { pl: 'wskaźnik rozproszenia', en: 'index of dispersion (variance-to-mean ratio)' },
    { pl: 'nadmierna zmienność', en: 'overdispersion' },
    { pl: 'czas obserwacji (ekspozycja)', en: 'exposure' },
  ],
  python: [
    {
      title: 'Wzory w scipy',
      code: PY_MODEL,
      note: `Wynik: ${p4(pmf(0, RATE0))} i ${p4(pmf(2, RATE0))}; ${p4(TAIL)}; ${fmtNum(DAY * TAIL, 1)}; ${rateText(RATE0)}, ${rateText(RATE0)} i ${fmtFixed(Math.sqrt(RATE0), 2)} (Python pisze liczby z kropką). \`sf(k)\` to szansa wyniku WIĘKSZEGO niż k — „co najmniej ${fmtInt(K_ALARM)}” to \`sf(${fmtInt(K_ALARM - 1)})\`, nie \`sf(${fmtInt(K_ALARM)})\`.`,
    },
    {
      title: 'Liczby błędów na minutę z logu (pandas) i wskaźnik rozproszenia',
      code: PY_DATA,
      note: `Wynik przy ziarnie ${PY_RUN.seed}: ${fmtInt(DAY)} minut, średnia ${fmtFixed(PY_RUN.mean, 2)}, wariancja ${fmtFixed(PY_RUN.variance, 3)}; wskaźnik ${fmtFixed(PY_RUN.index, 2)}; minut z co najmniej ${fmtInt(K_ALARM)}: ${fmtInt(PY_RUN.alarms)}. Bez \`reindex\` pandas gubi puste minuty na początku i na końcu doby, a filtr \`> 0\` gubi wszystkie: zostaje ${fmtInt(PY_RUN.nonEmpty)} minut, średnia rośnie do ${fmtFixed(PY_RUN.meanNonEmpty, 3)}, a wskaźnik spada do ${fmtFixed(PY_RUN.indexNonEmpty, 2)} — dane wyglądają na zbyt równe.`,
    },
  ],
  sql: [
    {
      title: 'Błędy na minutę z pustymi minutami',
      code: SQL_MINUTES,
      note: '`GENERATE_TIMESTAMP_ARRAY` daje wszystkie minuty doby, `TIMESTAMP_TRUNC(…, MINUTE)` przypisuje błąd do jego minuty, a `LEFT JOIN` zostawia minuty bez błędu. `COUNT(b.minuta)` liczy tylko dołączone wiersze, więc pusta minuta dostaje 0 — `COUNT(*)` dałby jej 1. Najczęstszy błąd: `GROUP BY` po samej tabeli zdarzeń, która pustych minut w ogóle nie ma.',
    },
    {
      title: 'Średnia, wariancja i wskaźnik rozproszenia',
      code: SQL_DISPERSION,
      note: `\`VAR_POP\` dzieli przez liczbę minut (jak lekcja); \`VAR_SAMP\` przez liczbę minut − 1 — przy ${fmtInt(DAY)} minutach różnica jest pomijalna. Wskaźnik ok. 1 — progi z rozkładu Poissona obowiązują; wyraźnie powyżej — szukaj serii albo zmiennego tempa.`,
    },
  ],
  links: [
    { label: 'Dwumianowy: liczba sukcesów w n powtórzeniach', lessonId: '3.2' },
    { label: 'Co najmniej raz w wielu próbach', lessonId: '2.6' },
    { label: 'Ujemny dwumianowy: zliczenia z nadmierną zmiennością', lessonId: '3.3' },
    { label: 'Proces Poissona w przestrzeni', lessonId: '3.6' },
    { label: 'Wykładniczy: czas między zdarzeniami', lessonId: '3.10' },
    { label: 'Tempo na czas obserwacji', lessonId: '1.12' },
    { label: 'Wykrywanie anomalii i progi', lessonId: '10.6' },
    { label: 'Zdarzenia na ekspozycję w strefach', lessonId: '12.7' },
    { label: 'Test tempa Poissona', lessonId: '8.A7' },
    { label: 'Test ilorazu temp Poissona', lessonId: '8.B13' },
  ],
};
