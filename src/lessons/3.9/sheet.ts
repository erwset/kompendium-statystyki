/**
 * Lekcja 3.9 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 *
 * Kod Pythona uruchomiono w tej postaci (scipy, numpy); wydruki zapisane w PY_RUN (program z losowaniem: ziarno 7).
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany: tabele `projekt.stacja.klatki` i `projekt.stacja.sesje`
 * według ustaleń spójności (docs/KARTA-AUTORA.md, rozdz. 7).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { FPS_RUN, MU, P_SHOWN, RULE, SD, SEC_PER_MIN, SPIKES, THRESH, Z95, Z99, Z_THRESH } from './model';

/** Wydruki programów (drugi z losowaniem numpy, ziarno 7). */
const PY_RUN = { seed: 7, p99Bell: 15.99, mean: 13.03, sd: 4.6, p99Formula: 23.7, p99Data: 42.0, p95Formula: 20.6, p95Data: 15.2, r: 0.605 };
const pct = RULE.map((p) => fmtFixed(100 * p, 1));
const dot = (x: number, d = 2): string => String(Math.round(x * 10 ** d) / 10 ** d);

const PY_BELL = `from scipy import stats

klatka = stats.norm(loc=${dot(MU)}, scale=${dot(SD)})       # średnia, odchylenie (nie wariancja)
p = klatka.sf(${THRESH})                            # pole na prawo od progu
print(round(p, 5), round(p * ${FPS_RUN} * ${SEC_PER_MIN}, 1))      # szansa i klatki na minutę przy ${FPS_RUN} FPS
print(round((${THRESH} - ${dot(MU)}) / ${dot(SD)}, 2))           # wynik z progu
print(round(klatka.ppf(0.99), 2))              # p99 z dzwonu
print([round(float(stats.norm.cdf(k) - stats.norm.cdf(-k)), 4) for k in (1, 2, 3)])`;

const PY_DATA = `import numpy as np
from scipy import stats

rng = np.random.default_rng(seed=${PY_RUN.seed})
n = 10_000
ms = rng.normal(${dot(MU)}, ${dot(SD)}, n)                  # zwykłe klatki
piki = rng.random(n) < ${SPIKES.share}                    # ${fmtInt(100 * SPIKES.share)}% klatek to piki
ms[piki] = rng.uniform(${SPIKES.lo}, ${SPIKES.hi}, piki.sum())

srednia, odch = ms.mean(), ms.std()            # opis tych klatek: przez liczbę wartości
print(round(srednia, 2), round(odch, 2))
print(round(srednia + ${Z99} * odch, 1), round(np.percentile(ms, 99), 1))   # p99: wzór a dane
print(round(srednia + ${Z95} * odch, 1), round(np.percentile(ms, 95), 1))   # p95: wzór a dane
_, (nachylenie, wyraz, r) = stats.probplot(ms, dist='norm')
print(round(r, 3))                              # przy dzwonie punkty leżą na prostej, r blisko 1`;

const SQL_TAIL = `SELECT
  AVG(k.czas_klatki_ms) AS srednia_ms,
  STDDEV_POP(k.czas_klatki_ms) AS odchylenie_ms,
  COUNTIF(k.czas_klatki_ms > ${THRESH}) / COUNT(*) AS odsetek_ponad_progiem
FROM \`projekt.stacja.klatki\` AS k
JOIN \`projekt.stacja.sesje\` AS s USING (sesja_id)
WHERE k.strefa = 'hol'
  AND s.klasa_sprzetu = 1;  -- 0 słaby, 1 średni, 2 mocny`;

const SQL_P99 = `SELECT
  APPROX_QUANTILES(czas_klatki_ms, 100)[OFFSET(99)] AS p99_z_danych,
  AVG(czas_klatki_ms) + ${Z99} * STDDEV_POP(czas_klatki_ms) AS p99_z_dzwonu
FROM \`projekt.stacja.klatki\`
WHERE strefa = 'hol';`;

export const sheet: Sheet = {
  words: [
    { name: 'wynik z', formula: `(wartość − średnia) / odchylenie, np. (${fmtNum(THRESH, 1)} − ${fmtNum(MU, 1)}) / ${fmtNum(SD, 1)} = ${fmtNum(Z_THRESH, 1)}` },
    { name: 'szansa powyżej progu', formula: `pole pod dzwonem na prawo od wyniku z progu (dla z = ${fmtNum(Z_THRESH, 1)}: ${fmtFixed(P_SHOWN, 5)})` },
    { name: 'klatek ponad progiem na minutę', formula: `szansa × klatek na sekundę × ${fmtInt(SEC_PER_MIN)}, np. ${fmtFixed(P_SHOWN, 5)} × ${fmtInt(FPS_RUN)} × ${fmtInt(SEC_PER_MIN)} ≈ ${fmtInt(P_SHOWN * FPS_RUN * SEC_PER_MIN)}` },
    { name: 'reguła 68–95–99,7', formula: `w ± 1 odchyleniu od średniej ${pct[0]}%, w ± 2 — ${pct[1]}%, w ± 3 — ${pct[2]}% wartości`, note: 'Tylko dla kształtu dzwonu.' },
    { name: 'wartość (percentyl z dzwonu)', formula: `średnia + wynik z × odchylenie; p95: wynik z = ${fmtFixed(Z95, 3)}, p99: ${fmtFixed(Z99, 3)}`, note: 'Tylko gdy dzwon pasuje; przy pikach i długim ogonie percentyl licz z danych.' },
  ],
  symbols: [
    { tex: 'X \\sim N(\\mu, \\sigma^2)', words: 'X ma rozkład normalny o średniej μ („mi”) i odchyleniu σ („sigma”); w nawiasie podaje się σ², czyli wariancję' },
    { tex: 'Z = \\frac{X - \\mu}{\\sigma} \\sim N(0, 1)', words: 'wynik z ma dzwon standardowy: średnia 0, odchylenie 1' },
    { tex: '\\Phi(z)', words: 'Φ („fi”): część dzwonu standardowego leżąca na lewo od z; szansa powyżej progu to 1 − Φ(z)' },
  ],
  english: [
    { pl: 'rozkład normalny', en: 'normal (Gaussian) distribution' },
    { pl: 'reguła 68–95–99,7', en: '68–95–99.7 rule (empirical rule)' },
    { pl: 'wynik z', en: 'z-score' },
    { pl: 'dzwon', en: 'bell curve' },
    { pl: 'szansa powyżej progu', en: 'survival function, tail probability' },
  ],
  python: [
    {
      title: 'Szansa progu, p99 i reguła z dzwonu',
      code: PY_BELL,
      note: `Wydruk (w zapisie polskim): ${fmtNum(P_SHOWN, 5)} i ${fmtNum(P_SHOWN * FPS_RUN * SEC_PER_MIN, 1)}; ${fmtNum(Z_THRESH, 2)}; ${fmtNum(PY_RUN.p99Bell, 2)}; lista ${RULE.map((p) => fmtNum(p, 4)).join(' · ')}. W scipy scale to odchylenie, a .sf to pole na prawo.`,
    },
    {
      title: 'Wzór a dane, gdy są piki',
      code: PY_DATA,
      note: `Wydruk (w zapisie polskim): ${fmtNum(PY_RUN.mean, 2)} i ${fmtNum(PY_RUN.sd, 2)}; p99 ${fmtFixed(PY_RUN.p99Formula, 1)} i ${fmtFixed(PY_RUN.p99Data, 1)}; p95 ${fmtFixed(PY_RUN.p95Formula, 1)} i ${fmtFixed(PY_RUN.p95Data, 1)}; ${fmtNum(PY_RUN.r, 3)}. Wzór myli się w obie strony: p99 za nisko, p95 za wysoko; gdy kształt jest wątpliwy, bierz np.percentile.`,
    },
  ],
  sql: [
    { title: 'Średnia, odchylenie i odsetek klatek ponad progiem', code: SQL_TAIL, note: 'COUNTIF liczy klatki ponad progiem, COUNT(*) wszystkie klatki.' },
    { title: 'p99 z danych obok p99 z dzwonu', code: SQL_P99, note: 'Duża różnica między kolumnami znaczy, że dzwon nie opisuje ogona.' },
  ],
  links: [
    { label: 'Wynik z i standaryzacja', lessonId: '1.9' },
    { label: 'Wykres kwantyl–kwantyl', lessonId: '1.8' },
    { label: 'Rozkład jednostajny', lessonId: '3.8' },
    { label: 'Rozkład logarytmiczno-normalny', lessonId: '3.12' },
    { label: 'Rozkłady t, chi-kwadrat i F', lessonId: '3.16' },
    { label: 'Mieszanki rozkładów', lessonId: '3.17' },
    { label: 'Suma wielu składników dąży do dzwonu', lessonId: '6.3' },
    { label: 'Czas klatki i FPS', lessonId: '12.8' },
  ],
};
