/**
 * Lekcja 2.9 — ściąga: wzory słowne, te same wzory w symbolach, terminy PL–EN, kod Python i SQL, odnośniki.
 *
 * Kod Pythona został uruchomiony w tej postaci (numpy, pandas, scipy); SQL jest sprawdzony pod składnię BigQuery,
 * ale lokalnie nie da się go uruchomić. Tabela szans w kodzie jest wstawiana z tych samych stałych co lekcja;
 * przy obecnych stałych tekst kodu jest dokładnie taki, jaki uruchomiono. Ziarno 7 to dane przykładu.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CRASH_P, DAY_SESSIONS, EXTREME_ALT, TABLE, contributions, expected, withExtreme } from './model';
import { bledow, ev, pr } from './scene';

const E = expected(TABLE);
/** Liczba w kodzie: kropka dziesiętna, dwa miejsca („0.50”). */
const code2 = (x: number): string => x.toFixed(2);
const PY_DICT = `{${TABLE.values.map((v, k) => `${v}: ${code2(TABLE.probs[k])}`).join(', ')}}`;
const PY_VALUES = `[${TABLE.values.join(', ')}]`;
const PY_PROBS = `[${TABLE.probs.map(code2).join(', ')}]`;
const PY_VALUES_ALT = `[${withExtreme(TABLE, EXTREME_ALT).values.join(', ')}]`;

/**
 * Wynik uruchomienia kodu z losowaniem (numpy, ziarno 7, 5 000 sesji) — tego nie da się policzyć w TypeScripcie,
 * więc to stałe zapisane po uruchomieniu.
 */
const PY_RUN = { seed: 7, n: 5000, shares: [0.511, 0.284, 0.157, 0.047], mean: 0.88 };

export const sheet: Sheet = {
  words: [
    {
      name: 'wartość oczekiwana',
      formula: 'suma po wszystkich wartościach (wartość × jej szansa)',
      note: `W lekcji: ${TABLE.values.map((v, k) => `${fmtInt(v)} × ${pr(TABLE.probs[k])}`).join(' + ')} = ${ev(E)} błędu na sesję. To punkt równowagi belki, na której stoją masy-szanse.`,
    },
    {
      name: 'wkład wartości',
      formula: 'wartość × szansa',
      note: `W lekcji: ${contributions(TABLE).map(ev).join('; ')}. Rzadka, ale duża wartość może dawać tyle samo co częsta i mała.`,
    },
    {
      name: 'szansa z danych',
      formula: 'liczba sesji z daną wartością / liczba wszystkich sesji',
      note: 'Tabela takich szans to rozkład prawdopodobieństwa; szanse sumują się do 1.',
    },
    {
      name: 'oczekiwana liczba w n sesjach',
      formula: 'n × wartość oczekiwana na sesję',
      note: `W lekcji: ${fmtInt(DAY_SESSIONS)} × ${ev(E)} = ${fmtInt(DAY_SESSIONS * E)} błędów dziennie.`,
    },
    {
      name: 'wartość oczekiwana zmiennej tak/nie (0 albo 1)',
      formula: 'szansa „tak”',
      note: `Awaria z szansą ${pr(CRASH_P)}: 0 × ${pr(1 - CRASH_P)} + 1 × ${pr(CRASH_P)} = ${pr(CRASH_P)}.`,
    },
  ],
  symbols: [
    { tex: 'X', words: 'zmienna losowa — tu liczba błędów w sesji' },
    { tex: 'P(X = x)', words: `szansa, że X wyniesie x (np. P(X = ${fmtInt(TABLE.values[2])}) to szansa, że sesja ma ${bledow(TABLE.values[2])})` },
    { tex: 'E[X] = \\sum_x x \\cdot P(X = x)', words: 'wartość oczekiwana X = dodaj po wszystkich wartościach x: x razy szansa x; E czytaj „wartość oczekiwana”, Σ — „suma”' },
    { tex: 'E[X_1 + \\dots + X_n] = n \\cdot E[X]', words: 'oczekiwana suma n sesji = n razy wartość oczekiwana jednej sesji (X₁ … Xₙ to liczby błędów kolejnych sesji)' },
  ],
  english: [
    { pl: 'zmienna losowa', en: 'random variable' },
    { pl: 'rozkład prawdopodobieństwa', en: 'probability distribution (probability mass function)' },
    { pl: 'wartość oczekiwana', en: 'expected value (expectation, mean)' },
    { pl: 'najczęstsza wartość (dominanta)', en: 'mode' },
    { pl: 'wkład wartości', en: 'contribution (x · p)' },
    { pl: 'średnia ważona', en: 'weighted mean' },
    { pl: 'zmienna zero-jedynkowa', en: 'indicator (Bernoulli) variable' },
  ],
  python: [
    {
      title: 'Wartość oczekiwana z tabeli szans',
      code: `import numpy as np

tabela = ${PY_DICT}   # liczba błędów w sesji → szansa
assert abs(sum(tabela.values()) - 1) < 1e-9      # szanse muszą dawać razem 1

oczekiwana = sum(x * p for x, p in tabela.items())
print(f"wartość oczekiwana: {oczekiwana:.2f} błędu na sesję")

wartosci = np.array(list(tabela.keys()))
szanse = np.array(list(tabela.values()))
print("to samo przez np.dot:", round(float(np.dot(wartosci, szanse)), 2))
print("wkłady:", np.round(wartosci * szanse, 2))
print("oczekiwane błędy przy ${DAY_SESSIONS} sesjach:", round(${DAY_SESSIONS} * oczekiwana))`,
      note: `Wynik: wartość oczekiwana ${ev(E)}, wkłady ${contributions(TABLE).map((x) => fmtNum(x, 1)).join('; ')} i ${fmtInt(DAY_SESSIONS * E)} błędów (Python pisze liczby z kropką dziesiętną).`,
    },
    {
      title: 'Rozkład i wartość oczekiwana z danych sesji (pandas)',
      code: `import numpy as np
import pandas as pd

rng = np.random.default_rng(seed=${PY_RUN.seed})
sesje = pd.DataFrame({"bledy": rng.choice(${PY_VALUES}, size=${PY_RUN.n}, p=${PY_PROBS})})

rozklad = sesje["bledy"].value_counts(normalize=True).sort_index()   # wartość → szansa z danych
print(rozklad.round(3))
z_rozkladu = (rozklad.index * rozklad).sum()
print(f"z rozkładu: {z_rozkladu:.3f}, średnia z danych: {sesje['bledy'].mean():.3f}")`,
      note: `Szanse z danych: ${PY_RUN.shares.map((p) => fmtFixed(p, 3)).join('; ')} — blisko tabeli, ale nie równo, bo sesje są losowane. Obie drogi dają to samo: ${fmtFixed(PY_RUN.mean, 3)}. Wartość oczekiwana z rozkładu danych to po prostu średnia z danych. W prawdziwych danych kolumna \`bledy\` pochodzi z logów sesji.`,
    },
    {
      title: 'Rozkład jako obiekt scipy',
      code: `from scipy import stats

bledy = stats.rv_discrete(values=(${PY_VALUES}, ${PY_PROBS}))
print("wartość oczekiwana:", round(bledy.mean(), 2))
print("wartość oczekiwana przy serii ${EXTREME_ALT} błędów:", round(stats.rv_discrete(values=(${PY_VALUES_ALT}, ${PY_PROBS})).mean(), 2))`,
      note: `Wynik: ${fmtNum(E, 1)} i ${fmtNum(expected(withExtreme(TABLE, EXTREME_ALT)), 1)}. \`rv_discrete\` sprawdza, czy szanse sumują się do 1, i zgłasza błąd, gdy nie.`,
    },
  ],
  sql: [
    {
      title: 'Rozkład liczby błędów i wartość oczekiwana',
      code: `WITH rozklad AS (
  SELECT
    bledy,
    COUNT(*) / SUM(COUNT(*)) OVER () AS szansa
  FROM \`projekt.stacja.sesje\`
  WHERE DATE(czas_startu) = DATE '2026-11-10'
  GROUP BY bledy
)
SELECT
  SUM(bledy * szansa) AS wartosc_oczekiwana,
  SUM(szansa) AS suma_szans
FROM rozklad;`,
      note: 'Założenia: jeden wiersz na sesję, kolumna `bledy` (INT64) z liczbą błędów w sesji, `czas_startu` typu TIMESTAMP. `SUM(COUNT(*)) OVER ()` to liczba wszystkich sesji, więc `szansa` to udział sesji z daną liczbą błędów. `suma_szans` powinna wyjść 1.',
    },
    {
      title: 'To samo wprost: średnia i wkłady',
      code: `SELECT
  bledy,
  COUNT(*) AS sesje,
  ROUND(COUNT(*) / SUM(COUNT(*)) OVER (), 3) AS szansa,
  ROUND(bledy * COUNT(*) / SUM(COUNT(*)) OVER (), 3) AS wklad,
  ROUND(SUM(bledy * COUNT(*)) OVER () / SUM(COUNT(*)) OVER (), 3) AS srednia_z_danych
FROM \`projekt.stacja.sesje\`
WHERE DATE(czas_startu) = DATE '2026-11-10'
GROUP BY bledy
ORDER BY bledy;`,
      note: 'Suma kolumny `wklad` równa się `srednia_z_danych`, czyli `AVG(bledy)` po wszystkich sesjach. Wiersz z największym wkładem pokazuje, skąd bierze się najwięcej błędów — nie musi to być najczęstsza wartość.',
    },
  ],
  links: [
    { label: 'Średnia jako punkt równowagi', lessonId: '1.1' },
    { label: 'Średnia kontra mediana', lessonId: '1.3' },
    { label: 'Średnia ważona', lessonId: '1.13' },
    { label: 'Rozrzut zmiennej losowej', lessonId: '2.10' },
    { label: 'Kiedy średnia się nie uspokaja', lessonId: '2.14' },
    { label: 'Rozkład zero-jedynkowy', lessonId: '3.1' },
  ],
};
