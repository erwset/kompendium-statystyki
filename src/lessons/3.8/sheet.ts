/**
 * Lekcja 3.8 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 *
 * Kod Pythona uruchomiono w tej postaci (scipy 1.18, numpy, pandas); wyniki losowania (numpy, ziarno 7) zapisane
 * po uruchomieniu w PY_RUN. Pozostałe liczby w uwagach liczone ze stałych lekcji.
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany: przycięcia w `projekt.stacja.zdarzenia`
 * (`sesja_id`, `czas`, `typ` = 'przyciecie' — kolumny z karty), zapisy pozycji
 * w `projekt.stacja.probki_pozycji` (`sesja_id`, `czas`).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CYCLE, MEAN_ABS_NEAR, N_EV, P90, Q, SD_SHOWN, SPEED, TWELVE, X_DEFAULT, meters } from './model';

/** Wyniki uruchomienia programu z losowaniem (numpy, ziarno 7). */
const PY_RUN = { seed: 7, mean: 49.6, sd: 28.6, nearMean: 0.3, nearSd: 28.9, nearAbs: 25.1 };
const C = fmtInt(CYCLE);
const T12 = fmtInt(TWELVE);

const PY_MODEL = `from scipy import stats

krok = ${CYCLE}                                            # ms między zapisami
ostatni = stats.uniform(loc=0, scale=krok)            # scale to SZEROKOŚĆ, nie koniec
najblizszy = stats.uniform(loc=-krok / 2, scale=krok)
print(ostatni.mean(), round(ostatni.std(), 2))        # średnia i odchylenie
print(najblizszy.mean(), round(najblizszy.std(), 2))
print(round(ostatni.sf(${X_DEFAULT}), 2), ostatni.ppf(0.5), ostatni.ppf(${P90 / 100}))  # powyżej ${X_DEFAULT} ms, mediana, p${P90}
print(${SPEED} * ostatni.mean() / 1000, ${SPEED} * krok / 1000)     # metry przy ${SPEED} m/s: średnio i najwyżej`;

const PY_DATA = `import numpy as np
import pandas as pd

krok = ${CYCLE}
rng = np.random.default_rng(seed=${PY_RUN.seed})
start = pd.Timestamp("2026-11-02 12:00")
zapisy = pd.DataFrame({"ts": start + pd.to_timedelta(np.arange(0, ${N_EV * CYCLE}, krok), unit="ms")})
zapisy["t_zapisu"] = zapisy["ts"]
chwile = np.sort(rng.uniform(0, ${N_EV * CYCLE}, ${N_EV}))       # zdarzenia w losowych chwilach
zdarzenia = pd.DataFrame({"ts": start + pd.to_timedelta(chwile, unit="ms")})

ost = pd.merge_asof(zdarzenia, zapisy, on="ts", direction="backward")
naj = pd.merge_asof(zdarzenia, zapisy, on="ts", direction="nearest")
spoz = (ost["ts"] - ost["t_zapisu"]).dt.total_seconds() * 1000
blad = (naj["ts"] - naj["t_zapisu"]).dt.total_seconds() * 1000
print(round(spoz.mean(), 1), round(spoz.std(ddof=0), 1), round(spoz.max(), 1))
print(round(blad.mean(), 1), round(blad.std(ddof=0), 1), round(blad.abs().mean(), 1))`;

const SQL_DELAY = `-- spóźnienie ostatniego zapisu pozycji przed każdym przycięciem
WITH ost AS (
  SELECT
    z.sesja_id,
    z.czas AS czas_zdarzenia,
    ARRAY_AGG(p.czas ORDER BY p.czas DESC LIMIT 1)[OFFSET(0)] AS czas_zapisu
  FROM \`projekt.stacja.zdarzenia\` AS z
  JOIN \`projekt.stacja.probki_pozycji\` AS p
    ON p.sesja_id = z.sesja_id
   AND p.czas <= z.czas
   AND p.czas > TIMESTAMP_SUB(z.czas, INTERVAL 1 SECOND)
  WHERE z.typ = 'przyciecie'
  GROUP BY z.sesja_id, z.czas
)
SELECT
  COUNT(*) AS zdarzenia,
  AVG(TIMESTAMP_DIFF(czas_zdarzenia, czas_zapisu, MILLISECOND)) AS srednie_spoznienie_ms,
  STDDEV_POP(TIMESTAMP_DIFF(czas_zdarzenia, czas_zapisu, MILLISECOND)) AS odchylenie_ms,
  MAX(TIMESTAMP_DIFF(czas_zdarzenia, czas_zapisu, MILLISECOND)) AS najwiecej_ms
FROM ost;`;

const SQL_RAND = `-- RAND() w BigQuery: liczba jednostajna od 0 do 1
SELECT
  COUNTIF(u >= 0.2 AND u < 0.5) / COUNT(*) AS odsetek_odcinka,
  AVG(u) AS srednia,
  STDDEV_POP(u) AS odchylenie
FROM (SELECT RAND() AS u FROM UNNEST(GENERATE_ARRAY(1, 10000)));`;

export const sheet: Sheet = {
  words: [
    { name: 'szansa odcinka', formula: 'długość odcinka / długość przedziału', note: `Liczby z generatora: (${fmtNum(Q.hi, 1)} − ${fmtNum(Q.lo, 1)}) / 1 = ${fmtNum(Q.hi - Q.lo, 1)}.` },
    { name: 'gęstość (wysokość prostokąta)', formula: '1 / (koniec − początek)', note: `Spóźnienie 0–${C} ms: ${fmtNum(1 / CYCLE, 2)} na ms.` },
    { name: 'średnia', formula: '(początek + koniec) / 2', note: `Ostatni zapis co ${C} ms: ${fmtInt(CYCLE / 2)} ms; najbliższy: 0 ms.` },
    { name: 'odchylenie standardowe', formula: `(koniec − początek) / √${T12}`, note: `√${T12} ≈ ${fmtFixed(Math.sqrt(TWELVE), 2)}. Zapis co ${C} ms: ${fmtFixed(SD_SHOWN, 1)} ms — tyle samo dla ostatniego i najbliższego zapisu.` },
    { name: 'dystrybuanta w x', formula: '(x − początek) / (koniec − początek)', note: `Część spóźnień poniżej ${fmtInt(X_DEFAULT)} ms: ${fmtNum(X_DEFAULT / CYCLE, 2)}; powyżej: ${fmtNum(1 - X_DEFAULT / CYCLE, 2)}.` },
    { name: 'percentyl', formula: 'początek + rząd percentyla (jako ułamek) × (koniec − początek)', note: `p${fmtInt(P90)} spóźnienia: 0 + ${fmtNum(P90 / 100, 1)} × ${fmtInt(CYCLE)} = ${fmtInt((P90 / 100) * CYCLE)} ms.` },
    { name: 'błąd położenia', formula: 'prędkość × błąd czasu', note: `${fmtInt(SPEED)} m/s: ostatni zapis średnio ${fmtNum(meters(CYCLE / 2) * 100, 1)} cm, najbliższy ${fmtNum(meters(MEAN_ABS_NEAR) * 100, 1)} cm.` },
  ],
  symbols: [
    { tex: 'U \\sim \\mathcal{U}(a, b)', words: 'U ma rozkład jednostajny od a (początek) do b (koniec)' },
    { tex: 'f(x) = \\dfrac{1}{b - a}', words: 'gęstość f w każdym punkcie przedziału: 1 / (koniec − początek)' },
    { tex: 'F(x) = \\dfrac{x - a}{b - a}', words: 'dystrybuanta F w punkcie x: część rozkładu poniżej x' },
    { tex: 'E[U] = \\dfrac{a + b}{2}', words: 'wartość oczekiwana (średnia w długim biegu) to środek przedziału' },
    { tex: '\\mathrm{Var}(U) = \\dfrac{(b - a)^2}{12}', words: `wariancja: kwadrat szerokości przez ${T12}; odchylenie to szerokość przez pierwiastek z ${T12}` },
  ],
  english: [
    { pl: 'rozkład jednostajny', en: 'uniform distribution' },
    { pl: 'dystrybuanta', en: 'cumulative distribution function (CDF)' },
    { pl: 'faza (miejsce w cyklu)', en: 'phase' },
    { pl: 'błąd kwantyzacji (zaokrąglenia)', en: 'quantization error' },
    { pl: 'generator liczb losowych', en: 'random number generator' },
  ],
  python: [
    {
      title: 'Rozkład jednostajny w scipy',
      code: PY_MODEL,
      note: `Wynik (Python pisze liczby z kropką): średnia ${fmtInt(CYCLE / 2)} i odchylenie ${fmtFixed(CYCLE / Math.sqrt(TWELVE), 2)}; 0 i ${fmtFixed(CYCLE / Math.sqrt(TWELVE), 2)}; ${fmtNum(1 - X_DEFAULT / CYCLE, 2)}, ${fmtInt(CYCLE / 2)} i ${fmtInt((P90 / 100) * CYCLE)}; ${fmtNum(meters(CYCLE / 2), 3)} i ${fmtNum(meters(CYCLE), 3)}. Uwaga: \`scale\` to szerokość przedziału, nie jego koniec — \`uniform(loc=${fmtInt(-CYCLE / 2)}, scale=${C})\` sięga od −${fmtInt(CYCLE / 2)} do +${fmtInt(CYCLE / 2)}.`,
    },
    {
      title: 'Spóźnienie z danych: merge_asof do ostatniego i najbliższego zapisu',
      code: PY_DATA,
      note: `Wynik przy ziarnie ${PY_RUN.seed}: ostatni zapis — średnia ${fmtFixed(PY_RUN.mean, 1)} ms, odchylenie ${fmtFixed(PY_RUN.sd, 1)} ms, najwięcej ok. ${C} ms; najbliższy — średnia ${fmtFixed(PY_RUN.nearMean, 1)} ms, odchylenie ${fmtFixed(PY_RUN.nearSd, 1)} ms, bez znaku ${fmtFixed(PY_RUN.nearAbs, 1)} ms. \`merge_asof\` wymaga tabel posortowanych po \`ts\`; \`direction="backward"\` bierze ostatni zapis, \`"nearest"\` — najbliższy.`,
    },
  ],
  sql: [
    {
      title: 'Spóźnienie ostatniego zapisu przed przycięciem',
      code: SQL_DELAY,
      note: `\`ARRAY_AGG(… ORDER BY p.czas DESC LIMIT 1)[OFFSET(0)]\` wybiera najpóźniejszy zapis nie późniejszy niż zdarzenie. Warunek „w ostatniej sekundzie” ogranicza złączenie (bez niego każde zdarzenie łączy się z całą sesją). \`TIMESTAMP_DIFF(…, MILLISECOND)\` obcina do pełnych milisekund — to dokłada mały błąd zaokrąglenia. Średnia blisko połowy kroku zapisu i odchylenie blisko kroku / √${T12} mówią, że chwile zdarzeń są niezależne od zapisów.`,
    },
    {
      title: 'RAND(): generator jednostajny w BigQuery',
      code: SQL_RAND,
      note: `Spodziewaj się ok. ${fmtNum(Q.hi - Q.lo, 1)}, ${fmtNum(0.5, 1)} i ${fmtFixed(1 / Math.sqrt(TWELVE), 3)} (1 / √${T12}). Każde uruchomienie losuje od nowa.`,
    },
  ],
  links: [
    { label: 'Gęstość prawdopodobieństwa', lessonId: '2.11' },
    { label: 'Dystrybuanta empiryczna (schodki)', lessonId: '1.8' },
    { label: 'Suma wielu wpływów: rozkład normalny', lessonId: '3.9' },
    { label: 'Czas do zdarzenia: rozkład wykładniczy', lessonId: '3.10' },
    { label: 'Najmniejsza z kilku: rozkład beta', lessonId: '3.15' },
    { label: 'Z bitów na liczbę z zakresu', lessonId: '4.13' },
    { label: 'Z jednostajnego na dowolny rozkład', lessonId: '4.16' },
    { label: 'Próbkowanie w czasie: częstość i aliasing', lessonId: '5.13' },
    { label: 'Próbkowanie okresowe a zdarzeniowe', lessonId: '5.16' },
    { label: 'Uśredniaj czasy klatek, nie FPS', lessonId: '12.8' },
  ],
};
