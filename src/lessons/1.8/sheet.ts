/**
 * Lekcja 1.8 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 * Dane w kodzie Pythona to zestawy dwóch buildów z kroków (BUILD_14, BUILD_15), wstawiane z tych samych stałych;
 * wyniki w uwagach liczone tymi samymi funkcjami co kroki. Python uruchomiony w tej postaci (numpy, scipy ≥ 1.11,
 * matplotlib). SQL przejrzany pod składnię BigQuery (tabela `projekt.stacja.klatki` jak w lekcjach 1.2, 1.6 i 7.1:
 * jeden wiersz na klatkę, kolumny `build`, `strefa`, `czas`, `czas_klatki_ms`), lokalnie nieuruchamialny. Bez C#.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BUDGET, BUILD_14, BUILD_15, DIFFS, FLOOR_MS, LEVEL, N, NAME_14, NAME_15, N_BIG, S14, S15, TAIL_MEDIAN_MS, TAIL_SIGMA, countAtMost, interpQuantile, stepQuantile, stepRank } from './model';

const LIST14 = BUILD_14.map((v) => fmtInt(v)).join(', ');
const LIST15 = BUILD_15.map((v) => fmtInt(v)).join(', ');
/** Liczba w kodzie: z kropką dziesiętną. */
const py = (x: number): string => String(x);
const P = fmtInt(LEVEL * 100);
const share14 = countAtMost(S14, BUDGET) / N;
const share15 = countAtMost(S15, BUDGET) / N;
const pct = (x: number): string => `${fmtInt(x * 100)}%`;

const FROM = "FROM `projekt.stacja.klatki`\nWHERE strefa = 'arena'\n  AND build IN ('" + NAME_14 + "', '" + NAME_15 + "')\n  AND DATE(czas) = DATE '2026-11-10'";

export const sheet: Sheet = {
  words: [
    { name: 'odsetek ≤ x', formula: 'liczba pomiarów nie większych niż x / liczba pomiarów', note: `Wysokość schodków nad x. Build ${NAME_14} przy ${fmtFixed(BUDGET, 1)} ms: ${fmtInt(countAtMost(S14, BUDGET))} / ${fmtInt(N)} = ${fmtFixed(share14, 2)}.` },
    { name: 'odsetek ponad progiem', formula: '1 − odsetek ≤ progu', note: `Build ${NAME_14}: ${pct(1 - share14)}, build ${NAME_15}: ${pct(1 - share15)} klatek ponad ${fmtFixed(BUDGET, 1)} ms.` },
    {
      name: 'percentyl ze schodków',
      formula: 'najmniejszy pomiar, przy którym odsetek ≤ x osiąga zadany poziom',
      note: `Miejsce w szeregu = sufit z (liczba pomiarów × poziom): ${fmtInt(N)} × ${fmtFixed(LEVEL, 2)} = ${fmtInt(stepRank(N, LEVEL))}, więc p${P} buildu ${NAME_14} = ${fmtInt(stepRank(N, LEVEL))}. pomiar = ${fmtInt(stepQuantile(S14, LEVEL))} ms. Bez interpolacji: interpolacja z lekcji 1.2 daje ${fmtFixed(interpQuantile(S14, LEVEL), 2)} ms.`,
    },
    { name: 'punkt QQ', formula: '(i-ty najmniejszy z pierwszego zbioru, i-ty najmniejszy z drugiego zbioru)', note: 'Nad przekątną: drugi zbiór większy w tym miejscu szeregu. Równolegle do przekątnej: przesunięcie; stromiej: większy rozrzut; zagięcie na końcu: ogon.' },
    { name: 'punkt QQ względem dzwonu', formula: '(kwantyl dzwonu o tej samej średniej i odchyleniu na pozycji (i − 0,5) / n, i-ty najmniejszy pomiar)', note: 'Prawy koniec odbija w górę: długi ogon. Końce spłaszczone do środka: krótkie ogony.' },
  ],
  symbols: [
    { tex: '\\hat{F}_n(x) = \\frac{1}{n}\\,\\#\\{i : x_i \\le x\\}', words: 'odsetek pomiarów nie większych od x; # znaczy „liczba”, n — liczba pomiarów' },
    { tex: '\\hat{F}_n^{-1}(p)', words: 'percentyl ze schodków dla poziomu p: najmniejszy pomiar, przy którym odsetek ≤ x sięga p' },
    { tex: '\\left(x_{(i)},\\ y_{(i)}\\right)', words: 'punkt QQ: i-ty najmniejszy pomiar w pierwszym i w drugim zbiorze' },
  ],
  english: [
    { pl: 'dystrybuanta empiryczna', en: 'empirical CDF (ECDF)' },
    { pl: 'schodki', en: 'step function' },
    { pl: 'wykres kwantyl–kwantyl', en: 'Q–Q plot' },
    { pl: 'przekątna', en: 'identity line (y = x)' },
    { pl: 'krótki ogon', en: 'light tail' },
    { pl: 'najbliższe miejsce', en: 'nearest rank (inverted CDF)' },
  ],
  python: [
    {
      title: 'Odsetek w budżecie i percentyl ze schodków (numpy, scipy)',
      code:
        'import numpy as np\n' +
        'from scipy import stats\n\n' +
        `build_14 = np.array([${LIST14}])\n` +
        `build_15 = np.array([${LIST15}])\n` +
        `budzet_ms = ${py(BUDGET)}\n\n` +
        `for nazwa, x in [("${NAME_14}", build_14), ("${NAME_15}", build_15)]:\n` +
        '    w_budzecie = np.searchsorted(np.sort(x), budzet_ms, side="right") / len(x)\n' +
        `    p${P} = np.percentile(x, ${P}, method="inverted_cdf")\n` +
        `    print(nazwa, "odsetek <=", budzet_ms, ":", w_budzecie, "ponad:", round(1 - w_budzecie, 2), "p${P} ze schodków:", p${P})\n\n` +
        'print("scipy, build 1.4:", stats.ecdf(build_14).cdf.evaluate(budzet_ms))\n' +
        `print("p${P} z interpolacji, build 1.4:", round(np.percentile(build_14, ${P}), 2))`,
      note: `Wynik: build ${NAME_14} — ${fmtFixed(share14, 1)} i ${fmtFixed(1 - share14, 1)}, p${P} ze schodków ${fmtInt(stepQuantile(S14, LEVEL))}; build ${NAME_15} — ${fmtFixed(share15, 1)} i ${fmtFixed(1 - share15, 1)}, p${P} ${fmtInt(stepQuantile(S15, LEVEL))}; scipy ${fmtFixed(share14, 1)}; interpolacja ${fmtFixed(interpQuantile(S14, LEVEL), 2)}. Python pisze liczby z kropką. \`method="inverted_cdf"\` to odczyt ze schodków; \`stats.ecdf\` wymaga scipy ≥ 1.11.`,
    },
    {
      title: 'Wykres kwantyl–kwantyl: dwa buildy i pomiary względem dzwonu',
      code:
        'import numpy as np\n' +
        'import matplotlib.pyplot as plt\n' +
        'from scipy import stats\n\n' +
        `build_14 = np.array([${LIST14}])\n` +
        `build_15 = np.array([${LIST15}])\n` +
        'print("różnice par:", np.sort(build_15) - np.sort(build_14))\n\n' +
        'rng = np.random.default_rng(7)\n' +
        `czas_klatki_ms = np.round(${py(FLOOR_MS)} + rng.lognormal(np.log(${py(TAIL_MEDIAN_MS)}), ${py(TAIL_SIGMA)}, size=${py(N_BIG)}), 1)  # długi ogon\n\n` +
        'fig, (lewy, prawy) = plt.subplots(1, 2, figsize=(9, 4))\n' +
        'lewy.plot(np.sort(build_14), np.sort(build_15), "o")\n' +
        'lewy.plot([10, 45], [10, 45], color="gray")  # przekątna y = x\n' +
        'lewy.set_xlabel("build 1.4 (ms)")\n' +
        'lewy.set_ylabel("build 1.5 (ms)")\n' +
        '(kwantyle_dzwonu, pomiary), _ = stats.probplot(czas_klatki_ms, dist="norm", plot=prawy)\n' +
        'plt.show()',
      note: `Różnice par: ${DIFFS.map((d) => fmtInt(d)).join(', ')} ms. \`probplot\` kładzie na osi poziomej kwantyle dzwonu w odchyleniach od średniej (nie w ms) i dorysowuje prostą; prawy koniec chmury odbija nad nią w górę — długi ogon. Pozycje liczy przybliżeniem Fillibena, a lekcja (i − 0,5) / n; na wykresie różnica jest niewidoczna.`,
    },
  ],
  sql: [
    {
      title: 'Odsetek klatek w budżecie i ponad nim, osobno dla każdego buildu',
      code:
        'SELECT\n' +
        '  build,\n' +
        '  COUNT(*) AS liczba_pomiarow,\n' +
        `  COUNTIF(czas_klatki_ms <= ${py(BUDGET)}) / COUNT(*) AS odsetek_w_budzecie,\n` +
        `  COUNTIF(czas_klatki_ms > ${py(BUDGET)}) / COUNT(*) AS odsetek_ponad_budzetem\n` +
        FROM +
        '\nGROUP BY build\nORDER BY build;',
      note: '`/` w BigQuery zwraca FLOAT64. Założenia: jeden wiersz na klatkę, `czas_klatki_ms` typu FLOAT64, `build` typu STRING, `czas` typu TIMESTAMP.',
    },
    {
      title: `Schodki i p${P} ze schodków`,
      code:
        'WITH schodki AS (\n' +
        '  SELECT\n' +
        '    build,\n' +
        '    czas_klatki_ms,\n' +
        '    CUME_DIST() OVER (PARTITION BY build ORDER BY czas_klatki_ms) AS odsetek_do_x\n' +
        '  ' +
        FROM.replace(/\n/g, '\n  ') +
        '\n)\n' +
        'SELECT\n' +
        '  build,\n' +
        `  MIN(czas_klatki_ms) AS p${P}_ze_schodkow\n` +
        'FROM schodki\n' +
        `WHERE odsetek_do_x >= ${py(LEVEL)}\n` +
        'GROUP BY build\nORDER BY build;',
      note: `\`CUME_DIST\` to wysokość schodków w każdym pomiarze: odsetek wierszy buildu z czasem nie większym niż ten (równe wartości dostają ten sam, najwyższy odsetek). Najmniejszy czas z odsetkiem ≥ ${fmtFixed(LEVEL, 2)} to p${P} ze schodków — bez interpolacji, jak \`method="inverted_cdf"\`.`,
    },
    {
      title: 'Pary do wykresu kwantyl–kwantyl',
      code:
        'WITH szereg AS (\n' +
        '  SELECT\n' +
        '    build,\n' +
        '    czas_klatki_ms,\n' +
        '    ROW_NUMBER() OVER (PARTITION BY build ORDER BY czas_klatki_ms) AS miejsce\n' +
        '  ' +
        FROM.replace(/\n/g, '\n  ') +
        '\n)\n' +
        'SELECT\n' +
        '  a.miejsce,\n' +
        `  a.czas_klatki_ms AS build_${NAME_14.replace('.', '_')}_ms,\n` +
        `  b.czas_klatki_ms AS build_${NAME_15.replace('.', '_')}_ms,\n` +
        '  b.czas_klatki_ms - a.czas_klatki_ms AS roznica_ms\n' +
        'FROM szereg AS a\n' +
        'JOIN szereg AS b\n' +
        '  ON a.miejsce = b.miejsce\n' +
        `WHERE a.build = '${NAME_14}'\n` +
        `  AND b.build = '${NAME_15}'\n` +
        'ORDER BY a.miejsce;',
      note: 'Działa przy równych liczbach pomiarów w obu buildach. Przy różnych: `APPROX_QUANTILES(czas_klatki_ms, 100)` w każdym buildzie i złączenie po `OFFSET` — wtedy pary to percentyle 0, 1, …, 100 obu zbiorów.',
    },
    {
      title: 'Pary QQ przy różnych liczbach pomiarów',
      code:
        'WITH kwantyle AS (\n' +
        '  SELECT\n' +
        '    build,\n' +
        '    APPROX_QUANTILES(czas_klatki_ms, 100) AS q\n' +
        '  ' +
        FROM.replace(/\n/g, '\n  ') +
        '\n  GROUP BY build\n' +
        ')\n' +
        'SELECT\n' +
        '  pozycja AS percentyl,\n' +
        `  qa AS build_${NAME_14.replace('.', '_')}_ms,\n` +
        `  b.q[OFFSET(pozycja)] AS build_${NAME_15.replace('.', '_')}_ms\n` +
        'FROM kwantyle AS a\n' +
        'CROSS JOIN kwantyle AS b\n' +
        'CROSS JOIN UNNEST(a.q) AS qa WITH OFFSET AS pozycja\n' +
        `WHERE a.build = '${NAME_14}'\n` +
        `  AND b.build = '${NAME_15}'\n` +
        'ORDER BY pozycja;',
      note: '`APPROX_QUANTILES(x, 100)` daje 101 wartości: minimum, percentyle 1…99 i maksimum, w przybliżeniu. Szybkie na miliardach wierszy; dokładne liczby daje poprzednie zapytanie.',
    },
  ],
  links: [
    { label: 'Mediana i percentyle: interpolacja i najbliższe miejsce', lessonId: '1.2' },
    { label: 'Kształt rozkładu: skośność i ciężkość ogona', lessonId: '1.7' },
    { label: 'Dzwon (rozkład normalny) i QQ względem dzwonu', lessonId: '3.9' },
    { label: 'Odwracanie dystrybuanty: losowanie ze schodków', lessonId: '4.16' },
    { label: 'Test Kołmogorowa–Smirnowa: największa odległość schodków', lessonId: '5.23' },
    { label: 'Przedziały dla percentyli', lessonId: '6.7' },
    { label: 'Czy build naprawdę coś zmienił: test permutacyjny', lessonId: '7.1' },
    { label: 'Porównanie percentyli dwóch grup', lessonId: '8.B9' },
  ],
};
