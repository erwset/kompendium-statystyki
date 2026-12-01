/**
 * Lekcja 3.12 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 *
 * Kod Pythona uruchomiono w tej postaci (scipy, numpy); wydruki zapisane w PY_RUN (program z losowaniem: ziarno 7).
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany; tabela `projekt.stacja.sesje` według ustaleń spójności.
 */
import { fmtFixed, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { DIST, E_HALF_SQ, LN_EX, E_S, E_Z95, HALF_SQ, HI68, LO68, MED, MEAN_SHOWN, P60, P95_SHOWN, P99, SIGMA, THRESH, Z95, Z95_S } from './model';

/** Wydruki programów (drugi z losowaniem numpy, ziarno 7). */
const PY_RUN = { seed: 7, geo: 11.88, sdLog: 0.795, mean: 16.32, median: 11.87, r: '1.0' };
const dot = (x: number, d = 2): string => String(Math.round(x * 10 ** d) / 10 ** d);

const PY_FORMULA = `from scipy import stats

sesja = stats.lognorm(s=${dot(SIGMA)}, scale=${MED})     # s = σ, scale = mediana = e^μ
print(round(sesja.sf(${THRESH}), 4))              # szansa sesji ponad ${THRESH} min
print(round(sesja.ppf(0.95), 1), round(sesja.ppf(0.99), 1))   # p95, p99
print(round(sesja.mean(), 2), round(sesja.median(), 2))       # średnia, mediana`;

const PY_DATA = `import numpy as np
from scipy import stats

rng = np.random.default_rng(seed=${PY_RUN.seed})
x = ${MED} * np.exp(rng.normal(0, ${dot(SIGMA)}, 10_000))   # 10 000 sesji
ln_x = np.log(x)
print(round(np.exp(ln_x.mean()), 2), round(ln_x.std(), 3))   # mediana (średnia geometryczna), σ
print(round(x.mean(), 2), round(np.median(x), 2))            # średnia i mediana z danych
s, loc, scale = stats.lognorm.fit(x, floc=0)                   # dopasowanie: loc = 0
print(round(s, 3), round(scale, 2))
(_, _), (nachylenie, wyraz, r) = stats.probplot(ln_x, dist='norm')
print(round(r, 4))                                             # logarytmy na prostej: r blisko 1`;

const SQL_SUMMARY = `SELECT
  EXP(AVG(LN(dlugosc_min))) AS mediana_geom,
  STDDEV_POP(LN(dlugosc_min)) AS sigma,
  AVG(dlugosc_min) AS srednia,
  APPROX_QUANTILES(dlugosc_min, 100)[OFFSET(95)] AS p95,
  COUNTIF(dlugosc_min > ${THRESH}) / COUNT(*) AS odsetek_ponad_godzine
FROM \`projekt.stacja.sesje\`
WHERE klasa_sprzetu = 1  -- 0 słaby, 1 średni, 2 mocny
  AND dlugosc_min > 0;`;

const SQL_CHECK = `WITH s AS (
  SELECT
    EXP(AVG(LN(dlugosc_min))) AS mediana_geom,
    STDDEV_POP(LN(dlugosc_min)) AS sigma,
    AVG(dlugosc_min) AS srednia
  FROM \`projekt.stacja.sesje\`
  WHERE klasa_sprzetu = 1
    AND dlugosc_min > 0
)
SELECT
  srednia / mediana_geom AS stosunek_z_danych,
  EXP(POW(sigma, 2) / 2) AS stosunek_ze_wzoru
FROM s;`;

export const sheet: Sheet = {
  words: [
    { name: 'ln(iloczyn)', formula: `suma ln, np. ln(${LN_EX.map((x) => fmtNum(x, 1)).join(' × ')}) = ${LN_EX.map((x) => `ln ${fmtNum(x, 1)}`).join(' + ')}` },
    { name: 'wynik z na skali logarytmicznej', formula: `(ln wartości − ln mediany) / σ, np. (ln ${THRESH} − ln ${MED}) / ${fmtNum(SIGMA, 1)} = ${fmtFixed(Math.log(THRESH / MED) / SIGMA, 2)}` },
    { name: 'wartość (percentyl)', formula: `mediana × e^(wynik z × σ); p95: wynik z = ${fmtFixed(Z95, 3)}, ${MED} × e^${fmtFixed(Z95_S, 3)} = ${MED} × ${fmtFixed(E_Z95, 3)} = ${fmtFixed(P95_SHOWN, 1)} min` },
    { name: '68% wartości', formula: `między mediana / e^σ a mediana × e^σ, np. ${MED} / ${fmtFixed(E_S, 3)} = ${fmtFixed(LO68, 1)} i ${MED} × ${fmtFixed(E_S, 3)} = ${fmtFixed(HI68, 1)} min` },
    { name: 'średnia', formula: `mediana × e^(σ² / 2), np. ${MED} × e^${fmtNum(HALF_SQ, 2)} = ${MED} × ${fmtFixed(E_HALF_SQ, 3)} = ${fmtFixed(MEAN_SHOWN, 1)} min` },
    { name: 'mediana', formula: 'średnia geometryczna = e^(średnia z ln)' },
    { name: 'σ z danych', formula: 'odchylenie logarytmów danych', note: 'Mediana z danych: e^(średnia logarytmów).' },
  ],
  symbols: [
    { tex: 'X \\sim \\mathrm{LogN}(\\mu, \\sigma^2)', words: 'ln X ma rozkład normalny ze średnią μ i odchyleniem σ; μ to ln mediany, a nie średnia X' },
    { tex: 'E[X] = e^{\\mu + \\sigma^2/2}', words: 'średnia X = e do potęgi (μ + σ² / 2) = mediana × e^(σ² / 2)' },
    { tex: '\\mathrm{mediana} = e^{\\mu}', words: 'mediana = e do potęgi μ' },
  ],
  english: [
    { pl: 'rozkład logarytmiczno-normalny', en: 'log-normal distribution' },
    { pl: 'logarytm naturalny', en: 'natural logarithm (ln)' },
    { pl: 'odchylenie w skali logarytmicznej', en: 'log-scale standard deviation (σ, parametr s w scipy)' },
    { pl: 'średnia geometryczna', en: 'geometric mean' },
  ],
  python: [
    {
      title: 'Szansa progu, p95, p99 i średnia ze wzoru',
      code: PY_FORMULA,
      note: `Wydruk (w zapisie polskim): ${fmtFixed(P60, 4)}; ${fmtFixed(DIST.quantile(0.95), 1)} i ${fmtFixed(P99, 1)}; ${fmtNum(DIST.mean, 2)} i ${fmtNum(MED, 2)}. W scipy s to σ, a scale to mediana (nie średnia).`,
    },
    {
      title: 'Mediana, σ i dopasowanie z danych',
      code: PY_DATA,
      note: `Wydruk (w zapisie polskim): ${fmtNum(PY_RUN.geo, 2)} i ${fmtNum(PY_RUN.sdLog, 3)}; ${fmtNum(PY_RUN.mean, 2)} i ${fmtNum(PY_RUN.median, 2)}; ${fmtNum(PY_RUN.sdLog, 3)} i ${fmtNum(PY_RUN.geo, 2)}; ${PY_RUN.r.replace('.', ',')}. lognorm.fit z floc=0 daje to samo, co odchylenie i średnia logarytmów.`,
    },
  ],
  sql: [
    { title: 'Mediana, σ, średnia, p95 i odsetek ponad godzinę', code: SQL_SUMMARY, note: 'LN wymaga wartości dodatnich, stąd warunek dlugosc_min > 0. COUNT(*) liczy wszystkie sesje po filtrze.' },
    { title: 'Sprawdzian kształtu: średnia / mediana a e^(σ² / 2)', code: SQL_CHECK, note: 'Przy rozkładzie logarytmiczno-normalnym obie kolumny są bliskie.' },
  ],
  links: [
    { label: 'Skala logarytmiczna', lessonId: '0.5' },
    { label: 'Mediana i percentyle', lessonId: '1.2' },
    { label: 'Mediana i średnia ucinana', lessonId: '1.3' },
    { label: 'Wykres kwantyl–kwantyl', lessonId: '1.8' },
    { label: 'Rozkład normalny', lessonId: '3.9' },
    { label: 'Rozkład gamma', lessonId: '3.11' },
    { label: 'Rozkład Pareto', lessonId: '3.13' },
    { label: 'Mieszanki rozkładów', lessonId: '3.17' },
    { label: 'Przekształcenia danych', lessonId: '3.20' },
    { label: 'Rozkład średnich', lessonId: '6.3' },
  ],
};
