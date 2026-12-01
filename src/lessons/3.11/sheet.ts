/**
 * Lekcja 3.11 — ściąga: wzory słowne, symbole, PL–EN, Python i SQL (BigQuery), odnośniki. Bez C#.
 *
 * Python uruchomiony w tej postaci (scipy 1.18, numpy, pandas 2.2); wydruki wpisane po uruchomieniu
 * (numpy, ziarno 7) w PY_RUN. SQL przejrzany pod składnię BigQuery, lokalnie nieuruchamialny;
 * tabele `projekt.stacja.sesje` (czas_startu) i `projekt.stacja.zdarzenia` (sesja_id, czas, typ), typ = 'interakcja'.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { K0, MEAN0, MEDIAN0, P90_0, P_WIN, RATE0, WINDOW, mirror, round } from './model';

/** Wydruki programów z losowaniem (numpy, ziarno 7) — z uruchomienia. */
const PY_RUN = { n: 2000, mean: 2.51, sd: 1.14, shape: 4.84, scale: 0.52, fitShape: 5.01, fitScale: 0.5, pandasMean: 2.49 };
const code = (x: number): string => String(x);
const SCALE = 1 / RATE0;
const LAM = RATE0 * WINDOW;

const PY_MODEL = `from scipy import stats

zadanie = stats.gamma(a=${K0}, scale=${code(SCALE)})   # scale = 1 / tempo (min), NIE tempo
print(round(zadanie.mean(), 2), round(zadanie.std(), 3))   # średnia i odchylenie
print(round(zadanie.median(), 2), round(zadanie.ppf(0.9), 2))  # mediana i 90. percentyl
print(round(zadanie.sf(${WINDOW}), 4))   # szansa, że zadanie trwa dłużej niż ${WINDOW} min
print(round(stats.poisson(${LAM}).cdf(${K0 - 1}), 4))   # lustro: Poisson ze średnią ${RATE0} × ${WINDOW} = ${LAM}, najwyżej ${K0 - 1} interakcje`;

const PY_DATA = `import numpy as np
from scipy import stats

rng = np.random.default_rng(seed=7)
przerwy = rng.exponential(scale=${code(SCALE)}, size=(${PY_RUN.n}, ${K0}))   # ${PY_RUN.n} graczy, ${K0} przerw po średnio ${code(SCALE)} min
czas = przerwy.sum(axis=1)                             # czas zadania = suma ${K0} przerw
print(round(czas.mean(), 2), round(czas.std(), 2))     # średnia i odchylenie (przez liczbę graczy)
ksztalt = (czas.mean() / czas.std()) ** 2              # odwrócenie wzorów: kształt
skala = czas.std() ** 2 / czas.mean()                  # odwrócenie wzorów: skala
print(round(ksztalt, 2), round(skala, 2))
a, loc, scale = stats.gamma.fit(czas, floc=0)          # gotowe dopasowanie; floc=0: czas nie może być ujemny
print(round(a, 2), round(scale, 2))`;

const PY_PANDAS = `import numpy as np
import pandas as pd

rng = np.random.default_rng(seed=7)
n, k = ${PY_RUN.n}, ${K0}
przerwy = rng.exponential(scale=${code(SCALE)}, size=(n, 30))
df = pd.DataFrame({"sesja_id": np.repeat(np.arange(n), 30), "czas_min": przerwy.cumsum(axis=1).ravel()})   # chwile interakcji

do_piatej = df.groupby("sesja_id")["czas_min"].nth(k - 1)   # chwila ${K0}. interakcji w każdej sesji
print(len(do_piatej), round(do_piatej.mean(), 2))`;

const SQL_K = `-- czas do ${K0}. interakcji w każdej sesji i kształt z danych
WITH interakcje AS (
  SELECT
    z.sesja_id,
    TIMESTAMP_DIFF(z.czas, s.czas_startu, MILLISECOND) / 60000 AS minuty,
    ROW_NUMBER() OVER (PARTITION BY z.sesja_id ORDER BY z.czas) AS nr
  FROM \`projekt.stacja.zdarzenia\` AS z
  JOIN \`projekt.stacja.sesje\` AS s ON s.sesja_id = z.sesja_id
  WHERE z.typ = 'interakcja'
)
SELECT
  COUNT(DISTINCT sesja_id) AS sesje,                          -- sesje z co najmniej ${K0} interakcjami
  AVG(minuty) AS srednia_min,
  STDDEV_POP(minuty) AS odchylenie_min,                       -- opis zebranych danych: przez liczbę sesji
  POW(AVG(minuty) / STDDEV_POP(minuty), 2) AS ksztalt,
  POW(STDDEV_POP(minuty), 2) / AVG(minuty) AS skala_min,
  COUNTIF(minuty > ${WINDOW}) / COUNT(*) AS odsetek_ponad_${WINDOW}_min
FROM interakcje
WHERE nr = ${K0};`;

const SQL_WINDOW = `-- lustro w danych: sesje z najwyżej ${K0 - 1} interakcjami w pierwszych ${WINDOW} minutach
SELECT COUNTIF(interakcje_w_oknie <= ${K0 - 1}) / COUNT(*) AS odsetek_najwyzej_${K0 - 1}
FROM (
  SELECT
    s.sesja_id,
    COUNTIF(TIMESTAMP_DIFF(z.czas, s.czas_startu, SECOND) <= ${WINDOW * 60}) AS interakcje_w_oknie   -- COUNTIF pomija NULL (sesja bez interakcji)
  FROM \`projekt.stacja.sesje\` AS s
  LEFT JOIN \`projekt.stacja.zdarzenia\` AS z ON z.sesja_id = s.sesja_id AND z.typ = 'interakcja'
  GROUP BY s.sesja_id
);`;

export const sheet: Sheet = {
  words: [
    { name: 'czas do k-tego zdarzenia', formula: 'suma k przerw', note: 'k to liczba zdarzeń, na które czekamy. Przerwy są niezależne i mają ten sam rozkład wykładniczy.' },
    { name: 'średnia', formula: 'k / tempo = kształt × skala', note: `Tempo ${RATE0} na minutę, k = ${K0}: ${K0} / ${RATE0} = ${fmtFixed(MEAN0, 2)} min.` },
    { name: 'wariancja', formula: 'k × (1 / tempo)²', note: 'Wariancje niezależnych przerw się dodają.' },
    { name: 'odchylenie', formula: '(pierwiastek z k) / tempo = (pierwiastek z kształtu) × skala', note: `Dla k = ${K0}: ${fmtFixed(round(Math.sqrt(K0), 3), 3)} / ${RATE0} = ${fmtFixed(Math.sqrt(K0) / RATE0, 2)} min.` },
    { name: 'skala', formula: '1 / tempo', note: 'Średni czas jednego etapu, w jednostkach danych (min, s).' },
    { name: 'szansa, że k-te zdarzenie przyjdzie po czasie t', formula: 'szansa, że w czasie t było mniej niż k zdarzeń (Poisson ze średnią tempo × t)', note: `Dla t = ${WINDOW} min: Poisson ze średnią ${RATE0} × ${WINDOW} = ${LAM}, najwyżej ${K0 - 1} interakcji: ${fmtFixed(mirror(K0, RATE0, WINDOW), 4)}.` },
    { name: 'kształt z danych', formula: '(średnia / odchylenie)²', note: 'Odwrócenie dwóch wzorów na średnią i odchylenie.' },
    { name: 'skala z danych', formula: 'odchylenie² / średnia' },
  ],
  symbols: [
    { tex: 'T \\sim \\mathrm{Gamma}(k, \\theta)', words: 'czas T ma rozkład gamma z kształtem k i skalą theta (grecka litera „theta”)' },
    { tex: 'E[T] = k\\theta', words: 'średnia to kształt razy skala' },
    { tex: '\\mathrm{Var}(T) = k\\theta^2', words: 'wariancja to kształt razy skala do kwadratu' },
    { tex: '\\theta = 1/\\lambda', words: 'rozkład Erlanga to gamma z całkowitym k i skalą równą 1 przez tempo (lambda, lekcja 3.10)' },
    { tex: 'P(T > t) = P(N(t) < k)', words: 'szansa, że k-te zdarzenie przyjdzie po czasie t, równa się szansie, że do chwili t liczba zdarzeń N(t) była mniejsza niż k' },
  ],
  english: [
    { pl: 'rozkład gamma', en: 'gamma distribution' },
    { pl: 'rozkład Erlanga', en: 'Erlang distribution' },
    { pl: 'parametr kształtu', en: 'shape parameter' },
    { pl: 'parametr skali', en: 'scale parameter' },
    { pl: 'tempo (odwrotność skali)', en: 'rate' },
  ],
  python: [
    { title: 'Rozkład Erlanga jako gamma w scipy', code: PY_MODEL, note: `Wydruk: średnia ${fmtFixed(MEAN0, 1)} i odchylenie ${fmtFixed(Math.sqrt(K0) / RATE0, 3)}; mediana ${fmtFixed(MEDIAN0, 2)} i 90. percentyl ${fmtFixed(P90_0, 1)}; obie szanse ${fmtFixed(P_WIN, 4)}. Uwaga: scale to średnia przerwa (1 / tempo), nie tempo. Obie szanse są równe: to lustro Poissona.` },
    { title: 'Kształt i skala z danych oraz dopasowanie', code: PY_DATA, note: `Wydruk (ziarno 7): średnia ${fmtNum(PY_RUN.mean, 2)} i odchylenie ${fmtNum(PY_RUN.sd, 2)}; kształt ${fmtNum(PY_RUN.shape, 2)} i skala ${fmtNum(PY_RUN.scale, 2)}; z dopasowania ${fmtNum(PY_RUN.fitShape, 2)} i ${fmtNum(PY_RUN.fitScale, 2)}. Z ${fmtInt(PY_RUN.n)} graczy kształt wychodzi blisko ${fmtInt(K0)}, a skala blisko ${fmtNum(SCALE, 1)}.` },
    { title: `Czas do ${K0}. zdarzenia z dziennika (pandas)`, code: PY_PANDAS, note: `Wydruk (ziarno 7): ${fmtInt(PY_RUN.n)} sesji, średnia ${fmtNum(PY_RUN.pandasMean, 2)}. nth(k − 1) bierze k-ty wiersz każdej grupy, więc dane muszą być posortowane po czasie.` },
  ],
  sql: [
    { title: `Czas do ${K0}. interakcji: średnia, odchylenie, kształt`, code: SQL_K, note: `Jeden wiersz na sesję dzięki warunkowi nr = ${K0}. COUNT(DISTINCT sesja_id) liczy sesje, nie graczy.` },
    { title: 'Lustro Poissona w danych', code: SQL_WINDOW, note: `Odsetek sesji z najwyżej ${K0 - 1} interakcjami w oknie ${WINDOW} minut równa się odsetkowi sesji, w których ${K0}. interakcja przyszła później, o ile każda sesja trwała co najmniej ${WINDOW} minuty. Krótsze sesje odrzuć w obu zapytaniach (\`WHERE s.dlugosc_min >= ${WINDOW}\`).` },
  ],
  links: [
    { label: 'Czekanie na k-ty sukces (ujemny dwumianowy)', lessonId: '3.3' },
    { label: 'Rozkład Poissona: liczba zdarzeń w oknie', lessonId: '3.5' },
    { label: 'Rozkład wykładniczy', lessonId: '3.10' },
    { label: 'Rozkład logarytmiczno-normalny', lessonId: '3.12' },
    { label: 'Rozkład Weibulla', lessonId: '3.14' },
    { label: 'Rozkłady t, chi-kwadrat i F', lessonId: '3.16' },
    { label: 'Mieszanki', lessonId: '3.17' },
    { label: 'Wariancja sumy', lessonId: '2.10' },
    { label: 'Dopasowanie przez średnią i rozrzut', lessonId: '6.11' },
  ],
};
