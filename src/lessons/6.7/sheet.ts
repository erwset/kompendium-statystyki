/**
 * Lekcja 6.7 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki. Bez C#.
 * Python uruchomiony w tej postaci (numpy, scipy): quantile_test i rachunek ręczny dają pomiary 184 i 197, progi 72 i 368.
 * SQL przejrzany pod składnię BigQuery (tabela części 6 `projekt.stacja.sesje`, wiersz = sesja), lokalnie nieuruchamialny.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { N, P_MAIN, P_TOP, TAIL, Z, approxRanks, minN, ranksOf } from './model';

const A = approxRanks(N, P_MAIN);
const R = ranksOf(N, P_MAIN);
const p = fmtFixed(P_MAIN / 100, 2);
const q = fmtFixed(1 - P_MAIN / 100, 2);

export const sheet: Sheet = {
  words: [
    { name: 'liczba pomiarów poniżej prawdziwego percentyla', formula: 'rozkład dwumianowy: liczba pomiarów, szansa = ułamek percentyla', note: `Nie zależy od kształtu danych. Dla ${fmtInt(N)} sesji i p95: średnio ${fmtInt(N)} × ${p} = ${fmtInt(A.mean)}, odchylenie = pierwiastek z (${fmtInt(N)} × ${p} × ${q}) = ${fmtFixed(A.sd, 2)}.` },
    { name: 'miejsce dolnej granicy', formula: `liczba × ułamek − ${fmtFixed(Z, 2)} × pierwiastek z (liczba × ułamek × (1 − ułamek))`, note: `Zaokrąglone do całości. Przykład: ${fmtInt(A.mean)} − ${fmtFixed(Z, 2)} × ${fmtFixed(A.sd, 2)} = ${fmtFixed(A.loRaw, 2)} → pomiar nr ${fmtInt(A.lo)}. Dokładnie — z rozkładu dwumianowego (przybliżenie bywa o jedno miejsce obok).` },
    { name: 'miejsce górnej granicy', formula: `liczba × ułamek + ${fmtFixed(Z, 2)} × pierwiastek z (liczba × ułamek × (1 − ułamek)) + 1`, note: `„+ 1”, bo górna granica to pierwszy pomiar nad prawdą. Przykład: ${fmtInt(A.mean)} + ${fmtFixed(Z, 2)} × ${fmtFixed(A.sd, 2)} + 1 = ${fmtFixed(A.hiRaw, 2)} → pomiar nr ${fmtInt(A.hi)}.` },
    { name: 'górna granica istnieje, gdy', formula: `ułamek do potęgi liczby sesji ≤ ${fmtNum(TAIL, 3)}`, note: `Czyli liczba sesji ≥ log(${fmtNum(TAIL, 3)}) / log(ułamek): p95 od ${fmtInt(minN(P_MAIN))}, p99 od ${fmtInt(minN(P_TOP))} sesji.` },
  ],
  symbols: [
    { tex: 'x_{(k)}', words: 'k-ty najmniejszy pomiar w szeregu (statystyka pozycyjna)' },
    { tex: '[\\,x_{(l)},\\; x_{(u)}\\,]', words: 'przedział z pozycji: od pomiaru nr l do pomiaru nr u' },
    { tex: 'P(l \\le B < u) \\ge 0{,}95,\\quad B \\sim \\mathrm{Bin}(n,\\, p)', words: 'l i u dobrane tak, żeby liczba B pomiarów poniżej prawdziwego kwantyla (rozkład dwumianowy dla n pomiarów i szansy p) leżała od l do u − 1 z szansą co najmniej 95%' },
  ],
  english: [
    { pl: 'statystyka pozycyjna', en: 'order statistic' },
    { pl: 'przedział z pozycji', en: 'distribution-free (order-statistic) confidence interval for a quantile' },
    { pl: 'kwantyl', en: 'quantile' },
    { pl: 'ogon', en: 'tail' },
  ],
  python: [
    {
      title: 'Przedział dla p95: scipy i rachunek ręczny',
      code:
        'import numpy as np\n' +
        'from scipy import stats\n\n' +
        'rng = np.random.default_rng(1)\n' +
        'klasa_ms = rng.permutation(np.repeat([25.0, 20.0, 16.0], [500, 900, 600]))\n' +
        'arena = np.round(klasa_ms + rng.normal(0, 2, 2000), 1)      # 2000 sesji Areny (ms)\n' +
        `x = rng.choice(arena, ${N}, replace=False)                     # próba ${N} sesji\n\n` +
        '# 1) gotowa funkcja scipy: przedział dla p95 z pozycji\n' +
        'wynik = stats.quantile_test(x, q=np.percentile(x, 95), p=0.95)\n' +
        'print(wynik.confidence_interval(0.95))   # low=26.5, high=28.8\n\n' +
        '# 2) ręcznie: numery granic z rozkładu dwumianowego\n' +
        'n, p = len(x), 0.95\n' +
        'k = np.arange(n + 1)\n' +
        'cdf = stats.binom.cdf(k, n, p)                 # szansa: najwyżej k pomiarów poniżej prawdy\n' +
        'dolny = int(np.argmax(cdf >= 0.025))           # pierwszy numer z co najmniej 2,5% w lewym ogonie\n' +
        'gorny = int(np.argmax(stats.binom.sf(k, n, p) <= 0.025)) + 1   # pierwszy pomiar nad prawdą\n' +
        `print(dolny, gorny)                            # ${R.lo} ${R.hi}\n` +
        'szereg = np.sort(x)\n' +
        'print(np.percentile(x, 95), szereg[[dolny - 1, gorny - 1]])   # 27.2 [26.5 28.8]\n\n' +
        '# 3) od ilu sesji górna granica istnieje\n' +
        `print(np.ceil(np.log(0.025) / np.log([0.95, 0.99])))   # [${minN(P_MAIN)}. ${minN(P_TOP)}.]`,
      note: '`quantile_test(...).confidence_interval` zwraca od razu granice w ms; rachunek ręczny daje te same dwa pomiary. Wyniki w komentarzach są dla ziarna 1 w kodzie — inne ziarno da inne milisekundy, ale te same numery pomiarów.',
    },
  ],
  sql: [
    {
      title: `Przedział dla p95 czasu klatki z jednego tygodnia (pomiary nr ${fmtInt(R.lo)} i ${fmtInt(R.hi)} przy ${fmtInt(N)} sesjach)`,
      code:
        'WITH tydzien AS (\n' +
        '  SELECT sredni_czas_klatki_ms AS x\n' +
        '  FROM `projekt.stacja.sesje`\n' +
        "  WHERE strefa = 'arena'\n" +
        "    AND DATE(czas_startu) BETWEEN DATE '2026-11-02' AND DATE '2026-11-08'\n" +
        '),\n' +
        'szereg AS (\n' +
        '  SELECT ARRAY_AGG(x ORDER BY x) AS xs, COUNT(*) AS n\n' +
        '  FROM tydzien\n' +
        '),\n' +
        'miejsca AS (\n' +
        '  SELECT xs, n,\n' +
        '    CAST(ROUND(n * 0.95 - 1.96 * SQRT(n * 0.95 * 0.05)) AS INT64) AS l,\n' +
        '    CAST(ROUND(n * 0.95 + 1.96 * SQRT(n * 0.95 * 0.05) + 1) AS INT64) AS u\n' +
        '  FROM szereg\n' +
        ')\n' +
        'SELECT n, l, u,\n' +
        '  xs[OFFSET(l - 1)] AS dolna_ms,\n' +
        '  xs[SAFE_OFFSET(u - 1)] AS gorna_ms   -- NULL: górnej granicy brak (u > n)\n' +
        'FROM miejsca;',
      note: 'Numery z przybliżenia (bywają o jedno miejsce obok dokładnych). `APPROX_QUANTILES` daje percentyl przybliżony — do przedziału potrzebny jest dokładny szereg, więc najpierw zawęź dane (strefa, tydzień), potem sortuj w `ARRAY_AGG`.',
    },
  ],
  links: [
    { label: 'Mediana i percentyle', lessonId: '1.2' },
    { label: 'Szansa „co najmniej raz”', lessonId: '2.6' },
    { label: 'Rozkład dwumianowy', lessonId: '3.2' },
    { label: 'Ile próbek potrzeba', lessonId: '5.20' },
    { label: 'Przedział ufności — co znaczy', lessonId: '6.5' },
    { label: 'Bootstrap', lessonId: '6.8' },
    { label: 'Bootstrap dla danych zależnych', lessonId: '6.9' },
    { label: 'Przedział ufności, predykcji i tolerancji', lessonId: '6.14' },
    { label: 'Test dla percentyli', lessonId: '8.B9' },
  ],
};
