/**
 * Lekcja 3.10 — ściąga: wzory słowne, symbole, PL–EN, Python i SQL (BigQuery), odnośniki. Bez C#.
 *
 * Python uruchomiony w tej postaci (scipy 1.x, numpy, pandas); wydruki losowania (numpy, ziarno 7) wpisane
 * po uruchomieniu w PY_RUN. SQL przejrzany pod składnię BigQuery, lokalnie nieuruchamialny;
 * tabela `projekt.stacja.zdarzenia` (sesja_id, czas, typ, x, y, z) — błędy jednego serwera, typ = 'blad'.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ALARM, DAY_GAPS, LN2_SHOWN, MEAN0, MEDIAN0, P60, RATE0, SEC, WAIT, round, sfExp } from './model';

/** Wydruki programu z losowaniem (numpy, ziarno 7) — z uruchomienia. */
const PY_RUN = { seed: 7, n: DAY_GAPS - 1, mean: 30.0, sd: 30.3, over: 54, rest: 30.4 };
const ALARMS_PY = round(DAY_GAPS * sfExp(ALARM, MEAN0), 1);
/** Liczba w kodzie: kropka dziesiętna. */
const code = (x: number): string => String(x);

const PY_MODEL = `from scipy import stats

przerwa = stats.expon(scale=${code(MEAN0)})       # scale = średnia przerwa w s, NIE tempo
print(przerwa.mean(), przerwa.std())  # średnia i odchylenie: równe
print(round(przerwa.median(), 1))     # mediana = ${code(LN2_SHOWN)} × średnia
print(round(przerwa.sf(${code(WAIT)}), 3))       # szansa czekania dłużej niż ${code(WAIT)} s
print(round(${code(DAY_GAPS)} * przerwa.sf(${code(ALARM)}), 1))  # fałszywe alarmy „2 minuty ciszy” na dobę`;

const PY_DATA = `import numpy as np
import pandas as pd

rng = np.random.default_rng(seed=${PY_RUN.seed})
przerwy_s = rng.exponential(scale=${code(MEAN0)}, size=${code(DAY_GAPS)})          # doba błędów, średnio co ${code(MEAN0)} s
start = pd.Timestamp("2026-11-02 00:00")
df = pd.DataFrame({"ts": start + pd.to_timedelta(np.cumsum(przerwy_s), unit="s")})

przerwa = df["ts"].sort_values().diff().dt.total_seconds().dropna()
print(len(przerwa), round(przerwa.mean(), 1), round(przerwa.std(ddof=0), 1))  # średnia ≈ odchylenie
print((przerwa > ${code(ALARM)}).sum())                                  # cisze dłuższe niż 2 minuty
reszta = przerwa[przerwa > ${code(WAIT)}] - ${code(WAIT)}                           # brak pamięci: co zostaje po minucie ciszy
print(round(reszta.mean(), 1))                                # znowu ok. ${code(MEAN0)} s`;

const SQL_GAPS = `-- przerwy między kolejnymi błędami serwera i ich podsumowanie na dobę
WITH bledy AS (
  SELECT
    czas,
    TIMESTAMP_DIFF(czas, LAG(czas) OVER (ORDER BY czas), MILLISECOND) / 1000 AS przerwa_s
  FROM \`projekt.stacja.zdarzenia\`
  WHERE typ = 'blad'
)
SELECT
  DATE(czas) AS dzien,
  COUNT(przerwa_s) AS przerwy,              -- COUNT(kolumna) pomija NULL pierwszego błędu
  AVG(przerwa_s) AS srednia_s,
  STDDEV_POP(przerwa_s) AS odchylenie_s,    -- przy rozkładzie wykładniczym bliskie średniej
  COUNTIF(przerwa_s > ${ALARM}) AS cisze_ponad_2_min
FROM bledy
GROUP BY dzien
ORDER BY dzien;`;

const SQL_REST = `-- brak pamięci w danych: ile średnio zostaje do błędu po minucie ciszy
WITH bledy AS (
  SELECT TIMESTAMP_DIFF(czas, LAG(czas) OVER (ORDER BY czas), MILLISECOND) / 1000 AS przerwa_s
  FROM \`projekt.stacja.zdarzenia\`
  WHERE typ = 'blad'
)
SELECT
  AVG(przerwa_s) AS srednia_przerwa_s,
  AVG(IF(przerwa_s > ${WAIT}, przerwa_s - ${WAIT}, NULL)) AS srednio_zostaje_po_${WAIT}_s   -- AVG pomija NULL
FROM bledy;`;

export const sheet: Sheet = {
  words: [
    { name: 'średnia przerwa', formula: '1 / tempo', note: `Tempo ${fmtCount(RATE0, "błąd", "błędy", "błędów")} na minutę: ${fmtInt(SEC)} s / ${fmtInt(RATE0)} = ${fmtInt(MEAN0)} s.` },
    { name: 'szansa czekania dłużej niż t', formula: 'e do potęgi (−t / średnia przerwa)' },
    { name: 'szansa zdarzenia w ciągu t', formula: '1 − e do potęgi (−t / średnia przerwa)' },
    { name: 'mediana', formula: `${fmtFixed(LN2_SHOWN, 3)} × średnia przerwa`, note: `Przy średniej ${fmtInt(MEAN0)} s: ${fmtNum(MEDIAN0, 1)} s. Połowa przerw jest krótsza.` },
    { name: 'odchylenie standardowe', formula: 'średnia przerwa', note: 'Znak rozpoznawczy rozkładu wykładniczego w danych.' },
    { name: 'brak pamięci: szansa czekania jeszcze t, gdy już czekaliśmy s', formula: 'szansa czekania t od początku' },
    { name: 'fałszywe alarmy ciszy na dobę', formula: 'liczba przerw w dobie × e do potęgi (−próg / średnia przerwa)', note: `${fmtInt(DAY_GAPS)} × e^(−${fmtInt(ALARM)} / ${fmtInt(MEAN0)}) ≈ ${fmtNum(ALARMS_PY, 1)}.` },
  ],
  symbols: [
    { tex: 'T \\sim \\mathrm{Exp}(\\lambda)', words: 'czas T ma rozkład wykładniczy z tempem lambda (zdarzeń na jednostkę czasu)' },
    { tex: 'P(T > t) = e^{-\\lambda t}', words: 'szansa czekania dłużej niż t to e do potęgi (minus tempo razy t)' },
    { tex: 'E[T] = 1/\\lambda', words: 'średni czas czekania to 1 przez tempo' },
    { tex: 'P(T > s + t \\mid T > s) = P(T > t)', words: 'szansa czekania jeszcze t pod warunkiem (kreska pionowa, lekcja 2.4), że już czekaliśmy s, równa się szansie czekania t od początku' },
  ],
  english: [
    { pl: 'rozkład wykładniczy', en: 'exponential distribution' },
    { pl: 'brak pamięci', en: 'memorylessness' },
    { pl: 'przerwa między zdarzeniami', en: 'inter-arrival time' },
    { pl: 'tempo', en: 'rate' },
  ],
  python: [
    { title: 'Rozkład wykładniczy w scipy', code: PY_MODEL, note: `Wydruk: średnia i odchylenie po ${fmtFixed(MEAN0, 1)} s; mediana ${fmtFixed(MEDIAN0, 1)} s; szansa czekania dłużej niż ${fmtInt(WAIT)} s ${fmtFixed(P60, 3)}; alarmów na dobę ${fmtFixed(ALARMS_PY, 1)}. Uwaga: scipy chce średniej (scale), nie tempa.` },
    { title: 'Przerwy z dziennika zdarzeń (pandas)', code: PY_DATA, note: `Wydruk: ${fmtInt(PY_RUN.n)} przerw, średnia ${fmtFixed(PY_RUN.mean, 1)} s, odchylenie ${fmtFixed(PY_RUN.sd, 1)} s; ${fmtInt(PY_RUN.over)} cisze dłuższe niż ${fmtInt(ALARM)} s; po minucie ciszy zostaje średnio ${fmtFixed(PY_RUN.rest, 1)} s. Pierwsza różnica jest pusta (brak poprzedniego błędu), stąd .dropna().` },
  ],
  sql: [
    { title: 'Przerwy między błędami: średnia, odchylenie, długie cisze', code: SQL_GAPS, note: 'TIMESTAMP_DIFF w sekundach obcina ułamki — dlatego milisekundy / 1000. Przy wielu serwerach dopisz PARTITION BY kolumną serwera.' },
    { title: 'Średnio zostaje po minucie ciszy', code: SQL_REST, note: 'Przy błędach bez pamięci obie kolumny wychodzą prawie równe.' },
  ],
  links: [
    { label: 'Czekanie na pierwszy sukces (rozkład geometryczny)', lessonId: '3.3' },
    { label: 'Rozkład Poissona: liczba zdarzeń w oknie', lessonId: '3.5' },
    { label: 'Proces Poissona', lessonId: '3.6' },
    { label: 'Gamma i Erlanga: czas do kilku zdarzeń', lessonId: '3.11' },
    { label: 'Ryzyko zmienne w czasie', lessonId: '3.14' },
    { label: 'Skala logarytmiczna', lessonId: '0.5' },
    { label: 'Prawdopodobieństwo warunkowe', lessonId: '2.4' },
    { label: 'Paradoks inspekcji: losowa chwila trafia w dłuższą przerwę', lessonId: '2.15' },
    { label: 'Losowanie z rozkładów przez odwracanie', lessonId: '4.16' },
    { label: 'Wykrywanie anomalii i progi', lessonId: '10.6' },
  ],
};
