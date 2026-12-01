/**
 * Lekcja 5.3 — ściąga: wzory słowne, symbole, terminy PL–EN, Python, SQL (BigQuery), odnośniki.
 *
 * Kod Python uruchomiono w tej postaci (numpy 2, pandas, ziarno 2026); wyniki stoją w PY_RUN.
 * SQL sprawdzony pod składnię BigQuery, nieuruchamiany; tabela `projekt.stacja.sesje` (wiersz = sesja).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CODE_SEED, FRACTION_MATTERS, POP_N, SAMPLE_N, TRUE_MEAN, TRUE_SD, fpc, seMean } from './model';

/** Wynik uruchomienia kodu Python (numpy, ziarno 2026) — tego nie da się policzyć w TypeScripcie. */
const PY_RUN = { mean: 14.96, se: 0.369, distinct: 87, pandasDistinct: 100, simWith: 0.393, simWithout: 0.351 };

const PY_MAIN =
  'import numpy as np\n\n' +
  `rng = np.random.default_rng(${CODE_SEED})\n` +
  `# czasy zadania ${fmtInt(POP_N)} sesji Warsztatu (min); na prawdziwych danych wczytaj kolumnę z tabeli\n` +
  `czas = rng.lognormal(np.log(10), 0.3, ${POP_N})\n` +
  `czas = ${TRUE_MEAN} + ${TRUE_SD} * (czas - czas.mean()) / czas.std(ddof=1)  # średnia ${fmtFixed(TRUE_MEAN, 1)}, odchylenie ${fmtFixed(TRUE_SD, 1)}\n` +
  `N, n = len(czas), ${SAMPLE_N}\n\n` +
  'idx = rng.choice(N, size=n, replace=False)  # prosta próba losowa bez zwracania\n' +
  'proba = czas[idx]\n' +
  'f = n / N                                    # frakcja próbkowania\n' +
  'poprawka = np.sqrt(1 - f)\n' +
  'blad = proba.std(ddof=1) / np.sqrt(n) * poprawka\n' +
  'print("średnia z próby:", round(proba.mean(), 2), "| błąd standardowy:", round(blad, 3))\n\n' +
  'idx_ze = rng.choice(N, size=n)               # domyślnie replace=True!\n' +
  'print("różnych sesji ze zwracaniem:", len(np.unique(idx_ze)), "z", n)';

const PY_PANDAS =
  'import pandas as pd\n\n' +
  'sesje = pd.DataFrame({"sesja_id": np.arange(N), "czas_zadania_min": czas})\n' +
  `proba_df = sesje.sample(n=n, random_state=${CODE_SEED})  # pandas: domyślnie bez zwracania\n` +
  'print("pandas — różnych sesji:", proba_df["sesja_id"].nunique())\n\n' +
  '# sprawdzenie wzoru symulacją\n' +
  'sr_ze = [czas[rng.choice(N, n)].mean() for _ in range(2000)]\n' +
  'sr_bez = [czas[rng.choice(N, n, replace=False)].mean() for _ in range(2000)]\n' +
  `print("rozrzut średnich ze zwracaniem:", round(np.std(sr_ze), 3), "| wzór:", round(${TRUE_SD} / np.sqrt(n), 3))\n` +
  `print("rozrzut średnich bez zwracania:", round(np.std(sr_bez), 3), "| wzór:", round(${TRUE_SD} / np.sqrt(n) * poprawka, 3))`;

const WHERE = "WHERE strefa = 'warsztat'\n  AND zadanie_ukonczone\n  AND DATE(czas_startu) = DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY)";

const SQL_RAND =
  `-- prosta próba losowa ${fmtInt(SAMPLE_N)} sesji Warsztatu z wczoraj (bez zwracania)\n` +
  'SELECT sesja_id, czas_zadania_min\n' +
  'FROM `projekt.stacja.sesje`\n' +
  `${WHERE}\n` +
  'ORDER BY RAND()\n' +
  `LIMIT ${SAMPLE_N};`;

const SQL_HASH =
  '-- ta sama próba przy każdym uruchomieniu: kolejność ze skrótu identyfikatora i soli\n' +
  'SELECT sesja_id, czas_zadania_min\n' +
  'FROM `projekt.stacja.sesje`\n' +
  `${WHERE}\n` +
  "ORDER BY FARM_FINGERPRINT(CONCAT(CAST(sesja_id AS STRING), 'proba-2026-11'))\n" +
  `LIMIT ${SAMPLE_N};`;

const SQL_SE =
  '-- średnia z próby i błąd standardowy z poprawką na skończoną populację\n' +
  'WITH populacja AS (\n' +
  '  SELECT sesja_id, czas_zadania_min\n' +
  '  FROM `projekt.stacja.sesje`\n' +
  `  ${WHERE.replace(/\n/g, '\n  ')}\n` +
  '),\n' +
  'proba AS (\n' +
  "  SELECT * FROM populacja\n" +
  "  ORDER BY FARM_FINGERPRINT(CONCAT(CAST(sesja_id AS STRING), 'proba-2026-11'))\n" +
  `  LIMIT ${SAMPLE_N}\n` +
  ')\n' +
  'SELECT\n' +
  '  AVG(czas_zadania_min) AS srednia,\n' +
  '  STDDEV_SAMP(czas_zadania_min) / SQRT(COUNT(*))\n' +
  '    * SQRT(1 - COUNT(*) / (SELECT COUNT(*) FROM populacja)) AS blad_standardowy\n' +
  'FROM proba;';

const SE0 = seMean(TRUE_SD, SAMPLE_N);
const FPC = fpc(SAMPLE_N, POP_N);

export const sheet: Sheet = {
  words: [
    { name: 'frakcja próbkowania', formula: 'liczebność próby / liczebność populacji', note: `W lekcji: ${fmtInt(SAMPLE_N)} / ${fmtInt(POP_N)} = ${fmtNum(SAMPLE_N / POP_N, 4)}.` },
    {
      name: 'błąd standardowy średniej',
      formula: 'odchylenie standardowe / pierwiastek z liczebności próby',
      note: `W lekcji: ${fmtFixed(TRUE_SD, 1)} / √${fmtInt(SAMPLE_N)} = ${fmtFixed(SE0, 3)} min. Tak przy losowaniu ze zwracaniem albo z bardzo dużej populacji.`,
    },
    { name: 'poprawka na skończoną populację', formula: 'pierwiastek z (1 − frakcja próbkowania)', note: `W lekcji: pierwiastek z (1 − ${fmtNum(SAMPLE_N / POP_N, 4)}) = ${fmtFixed(FPC, 3)}. Przy frakcji poniżej ok. ${fmtPct(FRACTION_MATTERS[0])} prawie 1 — można ją pominąć.` },
    {
      name: 'błąd standardowy bez zwracania',
      formula: 'błąd standardowy średniej × poprawka na skończoną populację',
      note: `W lekcji: ${fmtFixed(SE0, 3)} × ${fmtFixed(FPC, 3)} = ${fmtFixed(SE0 * FPC, 3)} min. Przy próbie z całej populacji wynosi zero.`,
    },
  ],
  symbols: [
    { tex: 'N,\\; n', words: 'liczebność populacji i liczebność próby' },
    { tex: 'f = \\dfrac{n}{N}', words: 'frakcja próbkowania = liczebność próby / liczebność populacji' },
    { tex: 'S', words: 'odchylenie standardowe populacji (dzielone przez N − 1)' },
    { tex: '\\bar{y}', words: '„y z kreską” — średnia z próby' },
    { tex: '\\mathrm{SE}(\\bar{y}) = \\dfrac{S}{\\sqrt{n}}\\,\\sqrt{1 - f}', words: 'błąd standardowy średniej z próby = odchylenie / pierwiastek z n × pierwiastek z (1 − frakcja)' },
  ],
  english: [
    { pl: 'prosta próba losowa', en: 'simple random sample (SRS)' },
    { pl: 'losowanie ze zwracaniem', en: 'sampling with replacement' },
    { pl: 'losowanie bez zwracania', en: 'sampling without replacement' },
    { pl: 'frakcja próbkowania', en: 'sampling fraction' },
    { pl: 'poprawka na skończoną populację', en: 'finite population correction (FPC)' },
    { pl: 'błąd standardowy', en: 'standard error' },
  ],
  python: [
    {
      title: 'Prosta próba losowa i błąd z poprawką (numpy)',
      code: PY_MAIN,
      note: `Wynik: średnia z próby ${fmtNum(PY_RUN.mean, 2)} min, błąd standardowy ${fmtFixed(PY_RUN.se, 3)} min; ze zwracaniem ${fmtInt(PY_RUN.distinct)} różnych sesji na ${fmtInt(SAMPLE_N)} losowań. Błąd liczony z odchylenia w próbie, więc różni się trochę od ${fmtFixed(SE0 * FPC, 3)} ze wzoru z prawdziwym odchyleniem. Zwróć uwagę na \`replace=False\`: domyślne \`rng.choice\` losuje ze zwracaniem.`,
    },
    {
      title: 'pandas i sprawdzenie symulacją',
      code: PY_PANDAS,
      note: `Dopisz pod poprzednim kodem. Wynik: pandas daje ${fmtInt(PY_RUN.pandasDistinct)} różnych sesji (\`DataFrame.sample\` domyślnie bez zwracania); rozrzut średnich ${fmtFixed(PY_RUN.simWith, 3)} wobec wzoru ${fmtFixed(SE0, 3)} i ${fmtFixed(PY_RUN.simWithout, 3)} wobec ${fmtFixed(SE0 * FPC, 3)}.`,
    },
  ],
  sql: [
    {
      title: 'Prosta próba losowa w BigQuery',
      code: SQL_RAND,
      note: '`ORDER BY RAND()` tasuje wiersze, `LIMIT` bierze pierwsze — to losowanie bez zwracania. `RAND()` nie przyjmuje ziarna, więc każde uruchomienie daje inną próbę.',
    },
    {
      title: 'Wersja powtarzalna (skrót zamiast RAND)',
      code: SQL_HASH,
      note: '`FARM_FINGERPRINT` daje z identyfikatora i soli stałą „losową” liczbę: ta sama sól — ta sama próba. Zmień sól, gdy potrzebujesz nowej próby, i zapisz ją razem z wynikiem.',
    },
    {
      title: 'Średnia i błąd standardowy z poprawką',
      code: SQL_SE,
      note: '`COUNT(*) / (SELECT COUNT(*) FROM populacja)` to frakcja próbkowania; dzielenie `/` w BigQuery daje liczbę zmiennoprzecinkową.',
    },
  ],
  links: [
    { label: 'Tasowanie (Fisher–Yates)', lessonId: '4.14' },
    { label: 'Losowanie bez zwracania i ze strumienia', lessonId: '4.15' },
    { label: 'Populacja, próba, operat', lessonId: '5.1' },
    { label: 'Błąd losowy i obciążenie', lessonId: '5.2' },
    { label: 'Ile próbek potrzeba', lessonId: '5.20' },
    { label: 'Podpróbka z dużej bazy', lessonId: '5.21' },
    { label: 'Rozkład z prób', lessonId: '6.1' },
    { label: 'Błąd standardowy: skąd pierwiastek', lessonId: '6.2' },
  ],
};
