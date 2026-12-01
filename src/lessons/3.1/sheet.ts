/**
 * Lekcja 3.1 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 *
 * Kod Pythona uruchomiono w tej postaci (scipy, numpy, pandas); wyniki z losowaniem (numpy, ziarno 24)
 * zapisane po uruchomieniu w PY_RUN. SQL sprawdzony pod składnię BigQuery, lokalnie nieuruchamialny.
 * Liczby z lekcji (szanse sprzętu, udziały) wstawiane ze stałych świata.
 */
import { fmtFixed, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CRASH_CHANCE, HARDWARE_SHARES } from '../../world';
import { CRASH_ALL, P0, theorySd, theoryVar } from './model';

/** Liczba w kodzie: kropka dziesiętna. */
const code = (x: number): string => String(Number(x.toFixed(4)));
/** Wyniki uruchomienia drugiego programu (numpy, ziarno 24) — nie da się ich policzyć w TypeScripcie. */
const PY_RUN = { seed: 24, share: 0.151, sd: 0.358, weak: 0.27, mid: 0.134, strong: 0.074 };

/** Przykład z kodu pułapki 2: jedna sesja z awarią (6 min) i trzy bez (18 min), próbka co 10 s. */
const ROWS_DEMO = { crashRows: 6 * 6, okRows: 3 * 18 * 6, sessions: 4, crashes: 1 };

const PY_MODEL = `from scipy import stats

model = stats.bernoulli(${code(P0)})                 # X ~ Bernoulli(p = ${code(P0)})
print(model.mean(), round(model.var(), 4), round(model.std(), 3))`;

const PY_DATA = `import numpy as np
import pandas as pd

rng = np.random.default_rng(seed=${PY_RUN.seed})
sesje = pd.DataFrame({"sprzet": rng.choice(["słaby", "średni", "mocny"], size=1000, p=[${HARDWARE_SHARES.map(code).join(', ')}])})
szansa = sesje["sprzet"].map({"słaby": ${code(CRASH_CHANCE[0])}, "średni": ${code(CRASH_CHANCE[1])}, "mocny": ${code(CRASH_CHANCE[2])}})
sesje["awaria"] = (rng.random(1000) < szansa).astype(int)   # maszyna: liczba < szansa → 1

p = sesje["awaria"].mean()
print("odsetek:", round(p, 3))
print("odchylenie z danych (ddof=0):", round(sesje["awaria"].std(ddof=0), 3))
print("odchylenie ze wzoru:", round((p * (1 - p)) ** 0.5, 3))
print(sesje.groupby("sprzet")["awaria"].mean().round(3))`;

const PY_ROWS = `import pandas as pd

sesje = pd.DataFrame({"sesja": [1, 2, 3, 4], "awaria": [1, 0, 0, 0], "minuty": [6, 18, 18, 18]})
probki = sesje.loc[sesje.index.repeat(sesje["minuty"] * 6), ["sesja"]]   # próbka co 10 s
zlaczone = probki.merge(sesje, on="sesja")

print("AVG po próbkach:", round(zlaczone["awaria"].mean(), 3))
print("AVG po sesjach:", zlaczone.groupby("sesja")["awaria"].first().mean())`;

const SQL_ONE = `SELECT
  COUNT(*) AS sesje,
  AVG(IF(awaria, 1, 0)) AS odsetek,
  STDDEV_POP(IF(awaria, 1, 0)) AS odchylenie,
  SQRT(AVG(IF(awaria, 1, 0)) * (1 - AVG(IF(awaria, 1, 0)))) AS odchylenie_ze_wzoru
FROM \`projekt.stacja.sesje\`
WHERE strefa = 'arena'
  AND sprzet = 'średni';`;

const SQL_HW = `SELECT
  sprzet,
  COUNT(*) AS sesje,
  AVG(IF(awaria, 1, 0)) AS odsetek_awarii
FROM \`projekt.stacja.sesje\`
WHERE strefa = 'arena'
GROUP BY sprzet
ORDER BY sprzet;`;

const SQL_ROWS = `SELECT
  COUNT(*) AS wiersze_probek,
  COUNT(DISTINCT p.sesja) AS sesje,
  AVG(IF(s.awaria, 1, 0)) AS avg_po_probkach,
  SAFE_DIVIDE(COUNT(DISTINCT IF(s.awaria, p.sesja, NULL)), COUNT(DISTINCT p.sesja)) AS odsetek_sesji
FROM \`projekt.stacja.probki_pozycji\` AS p
JOIN \`projekt.stacja.sesje\` AS s
  USING (sesja);`;

export const sheet: Sheet = {
  words: [
    { name: 'średnia kolumny tak/nie', formula: 'liczba jedynek / liczba wierszy = odsetek', note: 'Zera nic nie dodają do sumy, każda jedynka dodaje 1. `AVG` na takiej kolumnie to odsetek.' },
    { name: 'wariancja', formula: 'odsetek × (1 − odsetek)', note: `Dzielenie przez liczbę wierszy (\`STDDEV_POP\`, \`ddof=0\`). Przy odsetku ${fmtNum(P0)}: ${fmtNum(P0)} × ${fmtNum(1 - P0)} = ${fmtFixed(theoryVar(P0), 4)}.` },
    { name: 'odchylenie standardowe', formula: 'pierwiastek z (odsetek × (1 − odsetek))', note: `Przy odsetku ${fmtNum(P0)}: ${fmtFixed(theorySd(P0), 3)}. Wynika z odsetka — nie niesie nowej informacji.` },
    { name: 'kiedy rozrzut największy', formula: `przy odsetku ${fmtNum(0.5)}`, note: `Wtedy odchylenie = ${fmtNum(theorySd(0.5))}. Przy odsetku 0 albo 1 odchylenie = 0. Odsetki p i 1 − p dają to samo.` },
    { name: 'dopasowanie rozkładu zero-jedynkowego', formula: 'p = liczba jedynek / liczba wierszy', note: 'Jedno działanie: parametr to odsetek jedynek w danych.' },
  ],
  symbols: [
    { tex: 'X \\sim \\mathrm{Bernoulli}(p)', words: 'X ma rozkład zero-jedynkowy z parametrem p: przyjmuje 1 z szansą p albo 0' },
    { tex: 'P(X = 1) = p,\\quad P(X = 0) = 1 - p', words: 'szansa jedynki to p, szansa zera to 1 − p' },
    { tex: 'E[X] = p', words: 'wartość oczekiwana X (średnia w długim biegu) równa się p' },
    { tex: '\\mathrm{Var}(X) = p\\,(1 - p)', words: 'wariancja X to p razy (1 − p)' },
  ],
  english: [
    { pl: 'rozkład zero-jedynkowy', en: 'Bernoulli distribution' },
    { pl: 'sukces (wynik 1)', en: 'success' },
    { pl: 'parametr', en: 'parameter' },
    { pl: 'rozkład teoretyczny', en: 'theoretical distribution' },
    { pl: 'dopasowanie rozkładu', en: 'distribution fitting' },
    { pl: 'powtórzenie (jedna decyzja maszyny)', en: 'trial' },
  ],
  python: [
    { title: 'Model ze wzoru (scipy)', code: PY_MODEL, note: `Wynik: ${fmtNum(P0)}, ${fmtFixed(theoryVar(P0), 4)}, ${fmtFixed(theorySd(P0), 3)} — średnia, wariancja i odchylenie bez żadnych danych.` },
    {
      title: 'Kolumna awarii z danych i rozbicie według sprzętu (pandas)',
      code: PY_DATA,
      note: `Wynik przy ziarnie ${PY_RUN.seed}: odsetek ${fmtFixed(PY_RUN.share, 3)}, oba odchylenia ${fmtFixed(PY_RUN.sd, 3)}; według sprzętu ${fmtFixed(PY_RUN.weak, 3)} / ${fmtFixed(PY_RUN.mid, 3)} / ${fmtFixed(PY_RUN.strong, 3)} (słaby / średni / mocny). Odsetek ogółem leży blisko ${fmtFixed(CRASH_ALL, 4)}, a kolumna sama nie zdradza, że szanse są różne (pułapka 1). Uwaga: \`std()\` w pandas domyślnie dzieli przez n − 1 — stąd \`ddof=0\`.`,
    },
    { title: 'Wiersz = próbka zaniża odsetek (pułapka 2)', code: PY_ROWS, note: `Wynik: ${fmtNum(ROWS_DEMO.crashRows / (ROWS_DEMO.crashRows + ROWS_DEMO.okRows), 3)} po próbkach i ${fmtNum(ROWS_DEMO.crashes / ROWS_DEMO.sessions, 3)} po sesjach. Sesja z awarią jest krótsza, więc ma mniej wierszy.` },
  ],
  sql: [
    { title: 'Odsetek i odchylenie kolumny awaria', code: SQL_ONE, note: 'Założenie: `awaria` typu BOOL, więc `IF(awaria, 1, 0)` robi z niej 0/1. `STDDEV_POP` dzieli przez liczbę wierszy; `STDDEV` (czyli `STDDEV_SAMP`) — przez liczbę wierszy − 1. Dwie ostatnie kolumny dają tę samą liczbę.' },
    { title: 'Odsetek awarii według sprzętu (pułapka 1)', code: SQL_HW, note: 'Jedna kolumna 0/1 nie mówi, czy szansa jest wspólna. Rozbicie według cechy, która może ją zmieniać, to pokazuje.' },
    { title: 'Wiersze próbek a sesje (pułapka 2)', code: SQL_ROWS, note: '`avg_po_probkach` to odsetek wierszy, nie sesji. `odsetek_sesji` liczy każdą sesję raz: `COUNT(DISTINCT …)` sprowadza dane do poziomu sesji.' },
  ],
  links: [
    { label: 'Częstość i szansa: maszyna, która powtarza', lessonId: '2.1' },
    { label: 'Wariancja i odchylenie standardowe', lessonId: '1.4' },
    { label: 'Co jest jednym wierszem', lessonId: '0.3' },
    { label: 'Dwumianowy: suma kolumn tak/nie', lessonId: '3.2' },
    { label: 'Geometryczny: czekanie na pierwszą jedynkę', lessonId: '3.3' },
    { label: 'Beta: niepewność co do odsetka', lessonId: '3.15' },
  ],
};
