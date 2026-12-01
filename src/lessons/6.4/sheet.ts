/**
 * Lekcja 6.4 — ściąga: wzory słowne, symbole, terminy PL–EN, Python, SQL (BigQuery), odnośniki.
 *
 * Kod Python uruchomiono w tej postaci (numpy, ziarno 4); wyniki z uruchomienia stoją w PY_RUN.
 * SQL sprawdzony pod składnię BigQuery, nieuruchamiany. Liczby w kodzie wstawiane ze stałych lekcji.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ARENA_CENTER, ARENA_X, ARENA_Z, CLUSTER_SD, DAYS, N0, OFFSET, SCATTER_SD, SCATTER_SHARE, SHRINK, meanBiasLimit, truthAt } from './model';

const TRUTH = truthAt(OFFSET);
/** Liczba w kodzie Pythona/SQL: „4.0”, „-7.0”, „0.5”. */
const code = (x: number): string => (Number.isInteger(x) ? x.toFixed(1) : String(x));
const codeInt = (x: number): string => String(x);

/** Wynik uruchomienia kodu Python (numpy, ziarno 4): [obciążenie, rozrzut, błąd łączny] i błąd łączny A, C przy n. */
const PY_RUN = {
  A: [0.01, 0.53, 0.53],
  B: [0.01, 0.38, 0.38],
  C: [0.5, 0.27, 0.57],
  byN: [
    [5, 0.77, 0.64],
    [10, 0.5, 0.56],
    [100, 0.16, 0.51],
    [1000, 0.06, 0.51],
  ],
};

const PY_MAIN =
  'import numpy as np\n\n' +
  'rng = np.random.default_rng(4)\n' +
  `prawda = np.array([${code(TRUTH[0])}, ${code(TRUTH[1])}])          # środek usterki (x, z), m\n` +
  `srodek_areny = np.array([${code(ARENA_CENTER[0])}, ${code(ARENA_CENTER[1])}])\n` +
  `dni, n = ${codeInt(DAYS)}, ${codeInt(N0)}\n\n` +
  'def dzien(n):\n' +
  `    p = rng.normal(prawda, ${code(CLUSTER_SD)}, (n, 2))                  # zdarzenia przy usterce\n` +
  `    for i in np.flatnonzero(rng.random(n) < ${code(SCATTER_SHARE)}):       # rozproszone, w granicach Areny\n` +
  '        while True:\n' +
  `            q = rng.normal(prawda, ${code(SCATTER_SD)})\n` +
  `            if ${codeInt(ARENA_X[0])} <= q[0] <= ${codeInt(ARENA_X[1])} and ${codeInt(ARENA_Z[0])} <= q[1] <= ${codeInt(ARENA_Z[1])}:\n` +
  '                p[i] = q\n' +
  '                break\n' +
  '    return p\n\n' +
  'p = np.array([dzien(n) for _ in range(dni)])            # dni × n × 2\n' +
  'est = {\n' +
  '    "A średnia": p.mean(axis=1),\n' +
  '    "B mediana": np.median(p, axis=1),\n' +
  `    "C pół na pół": ${code(1 - SHRINK)} * p.mean(axis=1) + ${code(SHRINK)} * srodek_areny,\n` +
  '}\n' +
  'for nazwa, e in est.items():\n' +
  '    obc = np.linalg.norm(e.mean(axis=0) - prawda)\n' +
  '    rozrzut = np.sqrt(np.mean(np.sum((e - e.mean(axis=0)) ** 2, axis=1)))\n' +
  '    rmse = np.sqrt(np.mean(np.sum((e - prawda) ** 2, axis=1)))\n' +
  '    print(f"{nazwa}: obciążenie {obc:.2f}, rozrzut {rozrzut:.2f}, błąd łączny {rmse:.2f} m")';

const PY_N =
  'def blad_laczny(e):\n' +
  '    return np.sqrt(np.mean(np.sum((e - prawda) ** 2, axis=1)))\n\n' +
  `for n in [${PY_RUN.byN.map((r) => codeInt(r[0])).join(', ')}]:\n` +
  '    p = np.array([dzien(n) for _ in range(300)])\n' +
  '    a = p.mean(axis=1)\n' +
  `    c = ${code(1 - SHRINK)} * a + ${code(SHRINK)} * srodek_areny\n` +
  '    print(f"n = {n}: A {blad_laczny(a):.2f} m, C {blad_laczny(c):.2f} m")';

const DAILY =
  'dzienne AS (\n' +
  '  SELECT\n' +
  '    DATE(ts) AS dzien,\n' +
  '    COUNT(*) AS liczba,\n' +
  '    AVG(x) AS a_x,\n' +
  '    AVG(z) AS a_z,\n' +
  '    APPROX_QUANTILES(x, 2)[OFFSET(1)] AS b_x,\n' +
  '    APPROX_QUANTILES(z, 2)[OFFSET(1)] AS b_z\n' +
  '  FROM `projekt.stacja.zdarzenia`\n' +
  "  WHERE typ = 'przyciecie'\n" +
  `    AND x BETWEEN ${codeInt(ARENA_X[0])} AND ${codeInt(ARENA_X[1])}\n` +
  `    AND z BETWEEN ${codeInt(ARENA_Z[0])} AND ${codeInt(ARENA_Z[1])}\n` +
  '  GROUP BY dzien\n' +
  ')';

const SQL_DAILY =
  '-- Trzy przepisy na środek usterki, jeden wynik na dzień\n' +
  `WITH ${DAILY}\n` +
  'SELECT\n' +
  '  dzien, liczba,\n' +
  '  a_x, a_z,\n' +
  '  b_x, b_z,\n' +
  `  ${code(1 - SHRINK)} * a_x + ${code(SHRINK)} * ${code(ARENA_CENTER[0])} AS c_x,\n` +
  `  ${code(1 - SHRINK)} * a_z + ${code(SHRINK)} * (${code(ARENA_CENTER[1])}) AS c_z\n` +
  'FROM dzienne\n' +
  'ORDER BY dzien;';

const SQL_SCORE =
  '-- Ocena przepisów A i B względem pozycji usterki potwierdzonej przez testerów\n' +
  `DECLARE prawda_x FLOAT64 DEFAULT ${code(TRUTH[0])};\n` +
  `DECLARE prawda_z FLOAT64 DEFAULT ${code(TRUTH[1])};\n\n` +
  `WITH ${DAILY}\n` +
  'SELECT\n' +
  '  COUNT(*) AS liczba_dni,\n' +
  '  SQRT(POW(AVG(a_x) - prawda_x, 2) + POW(AVG(a_z) - prawda_z, 2)) AS obciazenie_a,\n' +
  '  SQRT(AVG(POW(a_x - prawda_x, 2) + POW(a_z - prawda_z, 2))) AS blad_laczny_a,\n' +
  '  SQRT(POW(AVG(b_x) - prawda_x, 2) + POW(AVG(b_z) - prawda_z, 2)) AS obciazenie_b,\n' +
  '  SQRT(AVG(POW(b_x - prawda_x, 2) + POW(b_z - prawda_z, 2))) AS blad_laczny_b\n' +
  'FROM dzienne;';

const run = (r: number[]): string => `obciążenie ${fmtFixed(r[0], 2)}, rozrzut ${fmtFixed(r[1], 2)}, błąd łączny ${fmtFixed(r[2], 2)} m`;

export const sheet: Sheet = {
  words: [
    { name: 'estymator', formula: 'przepis: próba → jedna liczba (oszacowanie)', note: 'Ocenia się przepis, nie pojedynczy wynik: trzeba wielu prób albo symulacji.' },
    { name: 'obciążenie', formula: 'środek wyników z wielu prób − prawda', note: 'Na płaszczyźnie: odległość środka grupy strzałów od prawdy.' },
    { name: 'rozrzut', formula: 'pierwiastek ze średniego kwadratu odległości wyniku od środka wyników', note: 'To błąd standardowy z lekcji 6.2; na płaszczyźnie liczony w dwóch osiach naraz.' },
    { name: 'błąd łączny', formula: 'pierwiastek ze średniego kwadratu odległości wyniku od prawdy = pierwiastek z (obciążenie² + rozrzut²)', note: 'Bez pierwiastka to średni kwadrat błędu (MSE), z pierwiastkiem RMSE — w tych samych jednostkach co dane.' },
    { name: 'zgodność', formula: 'przy rosnącej próbie wyniki przepisu skupiają się coraz ciaśniej wokół prawdy', note: 'Wystarcza, żeby błąd łączny malał do zera (obciążenie → 0 i rozrzut → 0), ale to nie jest warunek konieczny. Przepis ściągający do stałego punktu nie jest zgodny: jego błąd łączny zatrzymuje się na przesunięciu.' },
  ],
  symbols: [
    { tex: '\\theta', words: '„theta” — prawda, której szukamy (tu: środek usterki)' },
    { tex: '\\hat{\\theta}', words: '„theta z daszkiem” — oszacowanie z jednej próby' },
    { tex: '\\operatorname{bias}(\\hat{\\theta}) = E(\\hat{\\theta}) - \\theta', words: 'obciążenie = średnia oszacowań z bardzo wielu prób minus prawda' },
    { tex: '\\operatorname{MSE} = \\operatorname{bias}^2 + \\operatorname{Var}(\\hat{\\theta})', words: 'średni kwadrat błędu = obciążenie do kwadratu + wariancja oszacowań (rozrzut do kwadratu)' },
    { tex: '\\operatorname{RMSE} = \\sqrt{\\operatorname{MSE}}', words: 'błąd łączny w jednostkach danych = pierwiastek ze średniego kwadratu błędu' },
  ],
  english: [
    { pl: 'estymator', en: 'estimator' },
    { pl: 'błąd łączny', en: 'root mean squared error (RMSE)' },
    { pl: 'błąd łączny do kwadratu (średni kwadrat błędu)', en: 'mean squared error (MSE)' },
    { pl: 'zgodność', en: 'consistency' },
    { pl: 'nieobciążony', en: 'unbiased' },
    { pl: 'estymator ściągający', en: 'shrinkage estimator' },
    { pl: 'odporny (na wartości odstające)', en: 'robust' },
  ],
  python: [
    {
      title: `Trzy przepisy na ${fmtInt(DAYS)} symulowanych dniach (numpy)`,
      code: PY_MAIN,
      note: `Wynik: A — ${run(PY_RUN.A)}; B — ${run(PY_RUN.B)}; C — ${run(PY_RUN.C)}. Liczby różnią się od lekcji o setne, bo numpy losuje inne dni. Prawda jest znana tylko dlatego, że dane pochodzą z generatora (${fmtPct(SCATTER_SHARE)} rozproszonych zdarzeń).`,
    },
    {
      title: 'Zgodność: błąd łączny przy rosnącej liczbie zdarzeń',
      code: PY_N,
      note: `Dopisz pod poprzednim kodem. Wynik: ${PY_RUN.byN.map((r) => `n = ${fmtInt(r[0])}: A ${fmtFixed(r[1], 2)}, C ${fmtFixed(r[2], 2)} m`).join('; ')}. A schodzi do ok. ${fmtFixed(meanBiasLimit(), 3)} m, a nie do zera (ściana Areny ucina rozproszone zdarzenia niesymetrycznie wokół usterki), C zatrzymuje się na ok. ${fmtNum(SHRINK * OFFSET, 1)} m.`,
    },
  ],
  sql: [
    {
      title: 'Dzienne strzały trzech przepisów',
      code: SQL_DAILY,
      note: '`APPROX_QUANTILES(x, 2)[OFFSET(1)]` to przybliżona mediana: dzieli wartości na dwie równe części i bierze granicę między nimi. Filtr `BETWEEN` zostawia zdarzenia z podłogi Areny.',
    },
    {
      title: 'Obciążenie i błąd łączny względem pozycji z testów',
      code: SQL_SCORE,
      note: 'Prawdę wpisujesz z niezależnego źródła (pozycja potwierdzona przez testerów). Bez niej SQL policzy tylko rozrzut, a przesunięcia nie zobaczy żadne zapytanie.',
    },
  ],
  links: [
    { label: 'Tarcza: błąd losowy i obciążenie', lessonId: '5.2' },
    { label: 'Rozkład z prób', lessonId: '6.1' },
    { label: 'Błąd standardowy', lessonId: '6.2' },
    { label: 'Średnia ucinana: przepis odporny na skrajności', lessonId: '1.3' },
    { label: 'Środek chmury pozycji', lessonId: '1.15' },
    { label: 'Największa wiarygodność: inny sposób budowania przepisu', lessonId: '6.10' },
    { label: 'Przeuczenie: ten sam kompromis obciążenie–rozrzut', lessonId: '9.13' },
  ],
};
