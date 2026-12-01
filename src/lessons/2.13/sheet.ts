/**
 * Lekcja 2.13 — ściąga: wzory słowne, symbole, terminy PL–EN, kod Python i SQL (BigQuery), odnośniki.
 *
 * Kod Pythona uruchomiono w tej postaci (numpy, pandas); tabela, krawędzie i środki koszyków są wstawiane
 * z model.ts, więc przy obecnych stałych tekst kodu jest dokładnie taki, jaki uruchomiono, a wyniki w uwagach
 * liczone są z tych samych stałych. SQL przejrzany pod składnię BigQuery, nieuruchamiany.
 * Tabela `projekt.stacja.klatki` jak w lekcji 2.11 (strefa, czas_klatki_ms) z dodatkową kolumną awatary_w_kadrze.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { AVATARS, DEP_TABLE, EDGES, K, MIDS, SLOW_BIN, SLOW_MS, colSums, condMean, expectedTable, rowSums, section, shares, slowCount, total } from './model';
import { p2 } from './scene';

const N = total(DEP_TABLE);
const ROWS = rowSums(DEP_TABLE);
const COLS = colSums(DEP_TABLE);
const EXP = expectedTable(DEP_TABLE);
const S0 = slowCount(DEP_TABLE, 0);
const MATRIX = AVATARS.map((a) => `    [${section(DEP_TABLE, 'awatary', a).join(', ')}],`).join('\n');
const W = EDGES[1] - EDGES[0];

const PY_TABLE = `import numpy as np
import pandas as pd

# tabela z lekcji: wiersze = awatary ${AVATARS[0]}–${AVATARS[K - 1]}, kolumny = koszyki czasu ${EDGES[0]}–${EDGES[1]} … ${EDGES[K - 1]}–${EDGES[K]} ms
liczby = np.array([
${MATRIX}
])
krawedzie = [${EDGES.join(', ')}]
srodki = [${MIDS.join(', ')}]
klatki = pd.DataFrame(
    [(a, srodki[k]) for a in range(${K}) for k in range(${K}) for _ in range(liczby[a, k])],
    columns=["awatary", "czas_ms"],
)
klatki["koszyk"] = pd.cut(klatki["czas_ms"], bins=krawedzie, right=False)

lacznie = pd.crosstab(klatki["awatary"], klatki["koszyk"], normalize="all")
przekroje = pd.crosstab(klatki["awatary"], klatki["koszyk"], normalize="index")
print("brzeg czasu:", lacznie.sum(axis=0).round(2).tolist())
print("brzeg awatarów:", lacznie.sum(axis=1).round(2).tolist())
print("przekrój przy ${AVATARS[K - 1]} awatarach:", przekroje.loc[${AVATARS[K - 1]}].round(2).tolist())
print("średnia warunkowa:", klatki.groupby("awatary")["czas_ms"].mean().round(2).tolist())`;

const PY_INDEP = `import numpy as np

liczby = np.array([
${MATRIX}
])
n = liczby.sum()
wiersze = liczby.sum(axis=1)           # klatki z ${AVATARS[0]}, ${AVATARS[1]}, …, ${AVATARS[K - 1]} awatarami
kolumny = liczby.sum(axis=0)           # klatki w każdym koszyku czasu
oczekiwane = np.outer(wiersze, kolumny) / n

wolne = liczby[:, ${SLOW_BIN}:].sum(axis=1)      # klatki > ${SLOW_MS} ms w każdym przekroju
print("szansa > ${SLOW_MS} ms w przekrojach:", (wolne / wiersze).round(3).tolist())
print("${AVATARS[0]} awatarów i > ${SLOW_MS} ms: w danych", wolne[0], "| oczekiwane", oczekiwane[0, ${SLOW_BIN}:].sum())`;

const SQL_TABLE = `WITH pola AS (
  SELECT
    awatary_w_kadrze AS awatary,
    CAST(FLOOR((czas_klatki_ms - ${EDGES[0]}) / ${W}) AS INT64) AS koszyk,
    COUNT(*) AS klatki
  FROM \`projekt.stacja.klatki\`
  WHERE strefa = 'arena'
    AND czas_klatki_ms >= ${EDGES[0]} AND czas_klatki_ms < ${EDGES[K]}
  GROUP BY awatary, koszyk
)
SELECT
  awatary,
  ${EDGES[0]} + ${W} * koszyk AS od_ms,
  klatki,
  klatki / SUM(klatki) OVER () AS szansa_laczna,
  SUM(klatki) OVER (PARTITION BY awatary) / SUM(klatki) OVER () AS brzeg_awatarow,
  SUM(klatki) OVER (PARTITION BY koszyk) / SUM(klatki) OVER () AS brzeg_czasu,
  klatki / SUM(klatki) OVER (PARTITION BY awatary) AS przekroj,
  SUM(klatki) OVER (PARTITION BY awatary) * SUM(klatki) OVER (PARTITION BY koszyk)
    / SUM(klatki) OVER () AS oczekiwane_przy_niezaleznosci
FROM pola
ORDER BY awatary, koszyk;`;

const SQL_MEANS = `SELECT
  awatary_w_kadrze AS awatary,
  COUNT(*) AS klatki,
  ROUND(AVG(czas_klatki_ms), 1) AS sredni_czas_ms,
  ROUND(COUNTIF(czas_klatki_ms > ${SLOW_MS}) / COUNT(*), 3) AS szansa_ponad_${SLOW_MS}_ms
FROM \`projekt.stacja.klatki\`
WHERE strefa = 'arena'
GROUP BY awatary
ORDER BY awatary;`;

const listP = (xs: readonly number[], d = 2): string => xs.map((x) => fmtFixed(x, d)).join(' / ');

export const sheet: Sheet = {
  words: [
    { name: 'szansa łączna pola', formula: 'klatki w polu / wszystkie klatki', note: `W lekcji: ${fmtInt(DEP_TABLE[0])} / ${fmtInt(N)} = ${p2(DEP_TABLE[0] / N)}. Wszystkie pola razem dają 1.` },
    { name: 'szansa brzegowa wartości', formula: 'suma szans łącznych w jej wierszu (albo kolumnie)', note: `To rzut góry na ścianę. Brzeg czasu klatki w lekcji: ${listP(COLS.map((v) => v / N))}.` },
    {
      name: 'szansa warunkowa',
      formula: 'szansa łączna pola / szansa brzegowa przekroju = klatki w polu / klatki w przekroju',
      note: `Przekrój przeskalowany do sumy 1. Przy ${AVATARS[K - 1]} awatarach: ${listP(shares(section(DEP_TABLE, 'awatary', K - 1)))}.`,
    },
    { name: 'warunek niezależności', formula: 'każdy przekrój taki sam jak brzeg; równoważnie: szansa łączna = brzeg wiersza × brzeg kolumny', note: `Sprawdzian w lekcji: przy niezależności pole „${AVATARS[0]} awatarów i > ${SLOW_MS} ms” miałoby ${fmtInt(EXP.slice(SLOW_BIN, K).reduce((x, v) => x + v, 0))} klatek, a w danych ma ${fmtInt(S0.slow)}.` },
    { name: 'średnia warunkowa', formula: 'suma (wartość × szansa warunkowa)', note: `Środki koszyków × szanse przekroju. Przy ${AVATARS[K - 1]} awatarach: ${fmtFixed(condMean(section(DEP_TABLE, 'awatary', K - 1), 'awatary'), 1)} ms, przy ${AVATARS[0]}: ${fmtFixed(condMean(section(DEP_TABLE, 'awatary', 0), 'awatary'), 1)} ms.` },
  ],
  symbols: [
    { tex: 'P(X = x,\\ Y = y)', words: 'szansa łączna: szansa, że X = x i jednocześnie Y = y (przecinek czytaj „i”)' },
    { tex: 'P(X = x) = \\sum_y P(X = x,\\ Y = y)', words: 'brzeg: szansa X = x to suma szans łącznych po wszystkich wartościach y' },
    { tex: 'P(Y = y \\mid X = x) = \\frac{P(X = x,\\ Y = y)}{P(X = x)}', words: 'szansa warunkowa: szansa łączna podzielona przez brzeg przekroju; pionową kreskę czytaj „pod warunkiem”' },
    { tex: 'P(X = x,\\ Y = y) = P(X = x)\\,P(Y = y)', words: 'niezależność: szansa łączna każdego pola = iloczyn brzegów' },
    { tex: 'E[Y \\mid X = x] = \\sum_y y \\cdot P(Y = y \\mid X = x)', words: 'średnia warunkowa: średnia Y w przekroju X = x (E czytaj „wartość oczekiwana”)' },
  ],
  english: [
    { pl: 'rozkład łączny', en: 'joint distribution' },
    { pl: 'rozkład brzegowy', en: 'marginal distribution' },
    { pl: 'rozkład warunkowy', en: 'conditional distribution' },
    { pl: 'średnia warunkowa', en: 'conditional mean (conditional expectation)' },
    { pl: 'tabela liczebności dwóch zmiennych', en: 'contingency table (cross-tabulation)' },
    { pl: 'niezależność', en: 'independence' },
    { pl: 'oczekiwane przy niezależności', en: 'expected counts under independence' },
  ],
  python: [
    {
      title: 'Rozkład łączny, brzegi i przekroje (pandas)',
      code: PY_TABLE,
      note: `\`normalize="all"\` dzieli przez wszystkie klatki (rozkład łączny), \`normalize="index"\` — przez sumę wiersza (przekroje przy każdej liczbie awatarów). Wynik: brzeg czasu ${listP(COLS.map((v) => v / N))}, brzeg awatarów ${listP(ROWS.map((v) => v / N))}, średnie warunkowe ${AVATARS.map((a) => fmtFixed(condMean(section(DEP_TABLE, 'awatary', a), 'awatary'), 2)).join(' / ')}. Na prawdziwych danych zamiast budowania tabeli z liczb wczytaj klatki z kolumnami \`awatary\` i \`czas_ms\`.`,
    },
    {
      title: 'Sprawdzian niezależności: obserwowane i oczekiwane',
      code: PY_INDEP,
      note: `Wynik: ${AVATARS.map((a) => fmtFixed(slowCount(DEP_TABLE, a).slow / slowCount(DEP_TABLE, a).all, 3)).join(' / ')}; pole „${AVATARS[0]} awatarów i > ${SLOW_MS} ms”: w danych ${fmtInt(S0.slow)}, oczekiwane ${fmtInt(EXP.slice(SLOW_BIN, K).reduce((x, v) => x + v, 0))}. \`np.outer\` mnoży każdą sumę wiersza przez każdą sumę kolumny.`,
    },
  ],
  sql: [
    {
      title: 'Tabela łączna z brzegami, przekrojami i oczekiwanymi',
      code: SQL_TABLE,
      note: `\`SUM(klatki) OVER (PARTITION BY awatary)\` to suma wiersza (brzeg), \`OVER (PARTITION BY koszyk)\` — suma kolumny, \`OVER ()\` — wszystkie klatki. Kolumna \`przekroj\` dzieli przez sumę wiersza, nie przez wszystkie klatki. Założenie: \`awatary_w_kadrze\` (INT64) zapisane przy każdej klatce. Pola bez klatek w wyniku się nie pojawią.`,
    },
    {
      title: 'Średnia warunkowa i szansa wolnej klatki w każdym przekroju',
      code: SQL_MEANS,
      note: `\`AVG\` liczy średnią z dokładnych czasów, więc wyjdzie trochę inaczej niż średnia ze środków koszyków. Jeśli \`szansa_ponad_${SLOW_MS}_ms\` rośnie z liczbą awatarów, przekroje się różnią — zmienne są zależne.`,
    },
  ],
  links: [
    { label: 'Dwie zmienne: rozrzut, kowariancja, korelacja', lessonId: '1.10' },
    { label: 'Tabele krzyżowe: procent z wiersza czy z kolumny', lessonId: '1.12' },
    { label: 'Prawdopodobieństwo warunkowe i niezależność', lessonId: '2.4' },
    { label: 'Zmienna losowa i rozkład prawdopodobieństwa', lessonId: '2.9' },
    { label: 'Rozkład normalny wielowymiarowy', lessonId: '3.18' },
    { label: 'Test chi-kwadrat niezależności', lessonId: '8.D8' },
    { label: 'Regresja: średnia warunkowa jako linia', lessonId: '9.1' },
    { label: 'Pięć wyjaśnień zależności', lessonId: '11.1' },
  ],
};
