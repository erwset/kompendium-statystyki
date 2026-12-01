/**
 * Lekcja 3.2 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 *
 * Kod Pythona uruchomiono w tej postaci (scipy, numpy, pandas); wyniki z losowaniem (numpy, ziarno 7)
 * zapisane po uruchomieniu w PY_RUN. SQL sprawdzony pod składnię BigQuery, lokalnie nieuruchamialny.
 */
import { fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { awariami } from './scene';
import { DAYS, K_ALARM, N0, N_QUARTER, P0, atLeast, pmf, shareSd, theoryMean, theorySd } from './model';

/** Liczba w kodzie: kropka dziesiętna. */
const code = (x: number): string => String(Number(x.toFixed(4)));
/** Wyniki uruchomienia drugiego programu (numpy, ziarno 7) — nie da się ich policzyć w TypeScripcie. */
const PY_RUN = { seed: 7, mean: 2.9, sd: 1.59, tail: 11 };
const K3 = 3;
const TAIL0 = atLeast(K_ALARM, N0, P0);
const AT_MOST = 2;

const PY_MODEL = `from scipy import stats

X = stats.binom(${N0}, ${code(P0)})                # liczba awarii w próbie ${N0} sesji
print(round(X.pmf(${K3}), 3))                # dokładnie ${K3}
print(round(X.sf(${K_ALARM - 1}), 4))                 # co najmniej ${K_ALARM} = więcej niż ${K_ALARM - 1}
print(round(X.cdf(${AT_MOST}), 3))                # co najwyżej ${AT_MOST}
print(X.mean(), round(X.std(), 3))       # średnia i odchylenie`;

const PY_DATA = `import numpy as np
import pandas as pd
from scipy import stats

rng = np.random.default_rng(seed=${PY_RUN.seed})
proba = pd.DataFrame({
    "dzien": np.repeat(np.arange(${DAYS}), ${N0}),      # ${DAYS} dni po ${N0} sesji
    "awaria": rng.random(${DAYS * N0}) < ${code(P0)},           # maszyna z lekcji 3.1
})
awarie = proba.groupby("dzien")["awaria"].sum()  # liczba awarii w każdym dniu

X = stats.binom(${N0}, ${code(P0)})
print("średnia:", round(awarie.mean(), 2), "wzór:", X.mean())
print("odchylenie:", round(awarie.std(ddof=0), 2), "wzór:", round(X.std(), 2))
print("dni z >= ${K_ALARM}:", (awarie >= ${K_ALARM}).sum(), "wzór:", round(${DAYS} * X.sf(${K_ALARM - 1}), 1))`;

const SQL_DAYS = `WITH dni AS (
  SELECT
    DATE(czas_startu) AS dzien,
    COUNT(*) AS sesje,
    COUNTIF(awaria) AS awarie
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'arena'
    AND w_kontroli
  GROUP BY dzien
)
SELECT
  COUNT(*) AS dni,
  AVG(awarie) AS srednia,
  STDDEV_POP(awarie) AS odchylenie,
  SQRT(${N0} * ${code(P0)} * (1 - ${code(P0)})) AS odchylenie_ze_wzoru,
  COUNTIF(awarie >= ${K_ALARM}) / COUNT(*) AS odsetek_dni_od_${K_ALARM},
  ${code(TAIL0)} AS ze_wzoru_scipy
FROM dni
WHERE sesje = ${N0};`;

const SQL_SHARE = `WITH dni AS (
  SELECT
    DATE(czas_startu) AS dzien,
    COUNT(*) AS sesje,
    COUNTIF(awaria) AS awarie
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'arena'
    AND w_kontroli
  GROUP BY dzien
)
SELECT
  AVG(awarie / sesje) AS sredni_odsetek,
  STDDEV_POP(awarie / sesje) AS odchylenie_odsetka,
  SQRT(${code(P0)} * (1 - ${code(P0)}) / ${N0}) AS odchylenie_odsetka_ze_wzoru
FROM dni
WHERE sesje = ${N0};`;

export const sheet: Sheet = {
  words: [
    { name: 'szansa dokładnie k sukcesów', formula: 'liczba kombinacji (k z n) × p do potęgi k × (1 − p) do potęgi (n − k)', note: `Przy n = ${fmtInt(N0)}, p = ${fmtNum(P0)}, k = ${fmtInt(K3)}: ${fmtFixed(pmf(K3, N0, P0), 3)}. Liczba kombinacji to liczba ścieżek do koszyka k (lekcja 2.8).` },
    { name: 'średnia liczba sukcesów', formula: 'n × p', note: `${fmtInt(N0)} × ${fmtNum(P0)} = ${fmtNum(theoryMean(N0, P0))}.` },
    { name: 'odchylenie liczby sukcesów', formula: 'pierwiastek z (n × p × (1 − p))', note: `Przy n = ${fmtInt(N0)}, p = ${fmtNum(P0)}: ${fmtFixed(theorySd(N0, P0), 3)}. Wariancje ${fmtInt(N0)} niezależnych sesji się dodają.` },
    { name: 'odchylenie odsetka w próbie', formula: 'pierwiastek z (p × (1 − p) / n)', note: `Przy ${fmtInt(N0)} sesjach: ${fmtFixed(shareSd(N0, P0), 3)}. Połowa rozrzutu wymaga ${krotnie(N_QUARTER / N0)} więcej sesji.` },
    { name: 'szansa co najmniej k', formula: 'suma słupków od k do n', note: `Co najmniej ${fmtInt(K_ALARM)} z ${fmtInt(N0)} przy p = ${fmtNum(P0)}: ${fmtFixed(TAIL0, 4)}. W scipy to \`sf(k − 1)\` — uwaga na przesunięcie o 1.` },
  ],
  symbols: [
    { tex: 'X \\sim \\mathrm{Bin}(n, p)', words: 'X ma rozkład dwumianowy: liczba sukcesów w n niezależnych powtórzeniach o szansie p' },
    { tex: 'P(X = k) = \\binom{n}{k}\\, p^k (1-p)^{n-k}', words: 'szansa dokładnie k sukcesów; symbol w nawiasie czytaj „k z n” — liczba kombinacji' },
    { tex: 'E[X] = np', words: 'wartość oczekiwana (średnia w długim biegu) to n razy p' },
    { tex: '\\mathrm{Var}(X) = np(1-p)', words: 'wariancja to n razy p razy (1 − p)' },
  ],
  english: [
    { pl: 'rozkład dwumianowy', en: 'binomial distribution' },
    { pl: 'liczba powtórzeń', en: 'number of trials' },
    { pl: 'liczba sukcesów', en: 'number of successes' },
    { pl: 'ogon', en: 'tail' },
    { pl: 'deska Galtona', en: 'Galton board' },
  ],
  python: [
    {
      title: 'Słupki, ogon, średnia i odchylenie ze wzoru (scipy)',
      code: PY_MODEL,
      note: `Wynik: ${fmtFixed(pmf(K3, N0, P0), 3)}, ${fmtFixed(TAIL0, 4)}, ${fmtFixed(1 - atLeast(AT_MOST + 1, N0, P0), 3)}, ${fmtNum(theoryMean(N0, P0), 1)} i ${fmtFixed(theorySd(N0, P0), 3)}. \`sf(x)\` to szansa wyniku WIĘKSZEGO niż x, więc „co najmniej ${fmtInt(K_ALARM)}” to \`sf(${fmtInt(K_ALARM - 1)})\`.`,
    },
    {
      title: 'Liczba awarii w dziennej próbie z tabeli sesji (pandas)',
      code: PY_DATA,
      note: `Wynik przy ziarnie ${PY_RUN.seed}: średnia ${fmtNum(PY_RUN.mean, 2)} (wzór ${fmtNum(theoryMean(N0, P0), 1)}), odchylenie ${fmtNum(PY_RUN.sd, 2)} (wzór ${fmtNum(theorySd(N0, P0), 2)}), ${fmtInt(PY_RUN.tail)} dni z co najmniej ${awariami(K_ALARM)} (wzór ${fmtNum(DAYS * TAIL0, 1)}). Szybciej: \`rng.binomial(${N0}, ${code(P0)}, size=${DAYS})\` losuje od razu liczby awarii dni. \`std()\` w pandas domyślnie dzieli przez n − 1 — stąd \`ddof=0\`.`,
    },
  ],
  sql: [
    {
      title: 'Liczba awarii w dziennej próbie i odsetek dni od progu',
      code: SQL_DAYS,
      note: `Założenia: jeden wiersz na sesję, \`awaria\` i \`w_kontroli\` typu BOOL (sesja wylosowana do ręcznej kontroli), \`czas_startu\` typu TIMESTAMP. \`COUNTIF\` liczy wiersze, dla których warunek jest prawdziwy. Wzoru dwumianowego w SQL nie trzeba: wartość ze scipy wpisujemy do porównania. \`WHERE sesje = ${fmtInt(N0)}\` zostawia dni z pełną próbą, bo wzór zakłada stałe n.`,
    },
    {
      title: 'Rozrzut odsetka awarii między dniami',
      code: SQL_SHARE,
      note: '`awarie / sesje` w BigQuery daje FLOAT64 (dzielenie `/` nie obcina). Odchylenie odsetka z danych wyraźnie większe niż ze wzoru to znak, że szansa zmienia się między dniami (pułapka 1).',
    },
  ],
  links: [
    { label: 'Zero-jedynkowy: jedna kolumna tak/nie', lessonId: '3.1' },
    { label: 'Liczba kombinacji', lessonId: '2.8' },
    { label: 'Wariancja sumy', lessonId: '2.10' },
    { label: 'Hipergeometryczny: bez zwracania z małej puli', lessonId: '3.4' },
    { label: 'Poissona: rzadkie zdarzenia i nadmierna zmienność', lessonId: '3.5' },
    { label: 'Mapa pokrewieństw: kiedy przybliżenie działa', lessonId: '3.19' },
    { label: 'Test dwumianowy dokładny', lessonId: '8.A5' },
    { label: 'Rozrzut odsetka z próby', lessonId: '6.2' },
  ],
};

