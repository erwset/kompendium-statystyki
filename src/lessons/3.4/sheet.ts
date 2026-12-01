/**
 * Lekcja 3.4 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 *
 * Kod Pythona uruchomiono w tej postaci (scipy, numpy, pandas); wyniki z losowaniem (numpy, ziarno 7)
 * zapisane po uruchomieniu w PY_RUN. SQL sprawdzony pod składnię BigQuery, lokalnie nieuruchamialny.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { K0, K_BAR, K_TAIL, N0, P0, REPS, binAtLeast, binPmf, binSd, factor, hyperAtLeast, hyperPmf, hyperSd, meanOf, n0 } from './model';

/** Wyniki uruchomienia drugiego programu (numpy, ziarno 7) — nie da się ich policzyć w TypeScripcie. */
const PY_RUN = { seed: 7, without: { mean: 4.04, sd: 1.47, tail: 0.16 }, with: { mean: 3.88, sd: 1.76, tail: 0.172 } };

const PY_MODEL = `from scipy import stats

# uwaga: w scipy M = pula, n = wyróżnione w puli, N = próba
X = stats.hypergeom(M=${N0}, n=${K0}, N=${n0})
B = stats.binom(${n0}, ${K0} / ${N0})
print(round(X.pmf(${K_BAR}), 3), round(B.pmf(${K_BAR}), 3))    # dokładnie ${K_BAR} z awarią
print(round(X.sf(${K_TAIL - 1}), 3), round(B.sf(${K_TAIL - 1}), 3))      # co najmniej ${K_TAIL} = więcej niż ${K_TAIL - 1}
print(X.mean(), round(X.std(), 3), round(B.std(), 3))`;

const PY_DATA = `import numpy as np
import pandas as pd

rng = np.random.default_rng(seed=${PY_RUN.seed})
sesje = pd.DataFrame({"sesja_id": np.arange(${N0}), "awaria": np.arange(${N0}) < ${K0}})
awaria = sesje["awaria"].to_numpy()

bez = np.array([awaria[rng.choice(${N0}, size=${n0}, replace=False)].sum() for _ in range(${REPS})])
ze = np.array([awaria[rng.choice(${N0}, size=${n0}, replace=True)].sum() for _ in range(${REPS})])
for nazwa, x in [("bez zwracania", bez), ("ze zwracaniem", ze)]:
    print(nazwa, round(x.mean(), 2), round(x.std(), 2), (x >= ${K_TAIL}).mean())`;

const SQL_WITHOUT = `-- jeden przegląd: ${n0} różnych sesji z wczorajszego Warsztatu
SELECT
  COUNT(*) AS sesje,
  COUNTIF(awaria) AS awarie
FROM (
  SELECT sesja_id, awaria
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'warsztat'
    AND DATE(czas_startu) = DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY)
  ORDER BY RAND()
  LIMIT ${n0}
);`;

const SQL_WITH = `-- ${n0} losowań ze zwracaniem: ta sama sesja może trafić się kilka razy
WITH pula AS (
  SELECT sesja_id, awaria, ROW_NUMBER() OVER (ORDER BY sesja_id) - 1 AS nr
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'warsztat'
    AND DATE(czas_startu) = DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY)
),
losowania AS (
  SELECT los, CAST(FLOOR(RAND() * (SELECT COUNT(*) FROM pula)) AS INT64) AS nr
  FROM UNNEST(GENERATE_ARRAY(1, ${n0})) AS los
)
SELECT
  COUNT(*) AS losowania,
  COUNT(DISTINCT p.sesja_id) AS rozne_sesje,
  COUNTIF(p.awaria) AS awarie
FROM losowania AS l
JOIN pula AS p USING (nr);`;

const SDH = hyperSd(N0, K0, n0);
const SDB = binSd(N0, K0, n0);

export const sheet: Sheet = {
  words: [
    {
      name: 'szansa k wyróżnionych w próbie',
      formula: '(liczba wyborów k z K) × (liczba wyborów n − k z N − K) / (liczba wyborów n z N)',
      note: `N — wielkość puli, K — wyróżnione w puli, n — wielkość próby. Przy ${fmtInt(N0)}, ${fmtInt(K0)}, ${fmtInt(n0)} i k = ${fmtInt(K_BAR)}: ${fmtFixed(hyperPmf(K_BAR, N0, K0, n0), 3)} (dwumianowy: ${fmtFixed(binPmf(K_BAR, n0, P0), 3)}).`,
    },
    { name: 'średnia liczba wyróżnionych', formula: 'n × K / N', note: `Ta sama co w dwumianowym: ${fmtInt(n0)} × ${fmtInt(K0)} / ${fmtInt(N0)} = ${fmtNum(meanOf(N0, K0, n0), 2)}.` },
    {
      name: 'odchylenie liczby wyróżnionych',
      formula: 'pierwiastek z (n × p × (1 − p)) × pierwiastek z ((N − n) / (N − 1)), gdzie p = K / N',
      note: `Pierwszy czynnik to odchylenie dwumianowe (${fmtFixed(SDB, 3)}), drugi — czynnik części puli (${fmtFixed(factor(N0, n0), 3)}). Wynik: ${fmtFixed(SDH, 3)}. Nazwa tego czynnika: lekcja 5.3.`,
    },
    { name: 'szansa co najmniej k', formula: 'suma słupków od k do najmniejszej z liczb n i K', note: `Co najmniej ${fmtInt(K_TAIL)} z ${fmtInt(n0)} przy puli ${fmtInt(N0)} i ${fmtInt(K0)} wyróżnionych: ${fmtFixed(hyperAtLeast(K_TAIL, N0, K0, n0), 3)} (dwumianowy: ${fmtFixed(binAtLeast(K_TAIL, n0, P0), 3)}). W scipy \`sf(k − 1)\`.` },
  ],
  symbols: [
    { tex: 'X \\sim \\mathrm{Hypergeom}(N, K, n)', words: 'X — liczba wyróżnionych w próbie n elementów wylosowanych bez zwracania z puli N elementów, w której K jest wyróżnionych' },
    { tex: 'P(X = k) = \\frac{\\binom{K}{k}\\binom{N-K}{n-k}}{\\binom{N}{n}}', words: 'szansa k wyróżnionych: wybory k z K razy wybory n − k z N − K, przez wybory n z N; symbol w nawiasie czytaj „k z K”' },
    { tex: 'E[X] = n\\frac{K}{N}', words: 'średnia: n razy K przez N' },
    { tex: '\\mathrm{SD}(X) = \\sqrt{n p (1-p)}\\,\\sqrt{\\frac{N-n}{N-1}}, \\quad p = \\frac{K}{N}', words: 'odchylenie: dwumianowe razy czynnik części puli' },
  ],
  english: [
    { pl: 'losowanie bez zwracania', en: 'sampling without replacement' },
    { pl: 'losowanie ze zwracaniem', en: 'sampling with replacement' },
    { pl: 'rozkład hipergeometryczny', en: 'hypergeometric distribution' },
    { pl: 'pula (skończona)', en: 'finite population' },
  ],
  python: [
    {
      title: 'Słupek, ogon, średnia i odchylenie ze wzoru (scipy)',
      code: PY_MODEL,
      note: `Wynik: ${fmtFixed(hyperPmf(K_BAR, N0, K0, n0), 3)} i ${fmtFixed(binPmf(K_BAR, n0, P0), 3)}; ${fmtFixed(hyperAtLeast(K_TAIL, N0, K0, n0), 3)} i ${fmtFixed(binAtLeast(K_TAIL, n0, P0), 3)}; ${fmtNum(meanOf(N0, K0, n0), 1)}, ${fmtFixed(SDH, 3)} i ${fmtFixed(SDB, 3)}. Używaj nazwanych argumentów: w scipy \`M\` to pula, \`n\` to wyróżnione, a \`N\` to próba — odwrotnie niż w wielu podręcznikach.`,
    },
    {
      title: 'Przeglądy z losowaniem bez zwracania i ze zwracaniem (numpy)',
      code: PY_DATA,
      note: `Wynik przy ziarnie ${PY_RUN.seed}: bez zwracania średnia ${fmtNum(PY_RUN.without.mean, 2)}, odchylenie ${fmtNum(PY_RUN.without.sd, 2)}, odsetek „co najmniej ${fmtInt(K_TAIL)}” ${fmtNum(PY_RUN.without.tail, 3)}; ze zwracaniem ${fmtNum(PY_RUN.with.mean, 2)}, ${fmtNum(PY_RUN.with.sd, 2)}, ${fmtNum(PY_RUN.with.tail, 3)}. \`replace=False\` to losowanie bez zwracania; \`std()\` w numpy dzieli przez n.`,
    },
  ],
  sql: [
    {
      title: 'Przegląd bez zwracania: ORDER BY RAND() i LIMIT',
      code: SQL_WITHOUT,
      note: 'Założenia: jeden wiersz na sesję, `awaria` typu BOOL, `czas_startu` typu TIMESTAMP. Jedno uruchomienie = jedna próba bez powtórzeń: każdy wiersz pojawia się najwyżej raz. `RAND()` nie przyjmuje ziarna, więc każde uruchomienie daje inną próbę.',
    },
    {
      title: 'Losowanie ze zwracaniem: tablica losowych numerów',
      code: SQL_WITH,
      note: '`GENERATE_ARRAY` daje numery losowań, każde losuje numer wiersza puli (`CAST(FLOOR(RAND() * liczba) AS INT64)`). Ta sama sesja może się powtórzyć — `rozne_sesje` bywa mniejsze niż liczba losowań.',
    },
  ],
  links: [
    { label: 'Dwumianowy: losowanie ze zwracaniem', lessonId: '3.2' },
    { label: 'Liczba kombinacji', lessonId: '2.8' },
    { label: 'Prosta próba losowa: nazwa czynnika części puli', lessonId: '5.3' },
    { label: 'Podpróbka z dużej bazy', lessonId: '5.21' },
    { label: 'Test permutacyjny: tasowanie etykiet', lessonId: '7.1' },
    { label: 'Test dokładny Fishera', lessonId: '8.B12' },
  ],
};
