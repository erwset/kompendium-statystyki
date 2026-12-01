/**
 * Lekcja 1.11 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 * Dane w pierwszym kodzie Pythona to sześć sesji z kroków (SIX_X, SIX_Y), wstawiane z tych samych stałych;
 * wyniki w uwagach liczone tymi samymi funkcjami co kroki. Python uruchomiony w tej postaci (numpy, scipy, pandas).
 * SQL przejrzany pod składnię BigQuery (tabela `projekt.stacja.sesje` jak w lekcjach 1.1 i 1.10: jeden wiersz na
 * sesję, kolumny `sesja_id`, `strefa`, `czas_startu`, `obiekty` — średnia liczba obiektów w kadrze, `czas_klatki_ms`),
 * lokalnie nieuruchamialny. Bez C#.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { kendallTauB, pearson, ranks } from '../../stats/describe';
import { CURVATURE, FRAME_BASE_MS, FRAME_PART_MS, N_BIG, N_SIX, OBJ, SIX_X, SIX_Y, STRENGTH, pairCounts, spearmanShortcut } from './model';

const SIX = spearmanShortcut(SIX_X, SIX_Y);
const py = (xs: readonly number[]): string => xs.map((v) => String(v)).join(', ');
const r3 = (v: number): string => fmtFixed(v, 3);
const PAIRS = (N_SIX * (N_SIX - 1)) / 2;
const PC = pairCounts(SIX_X, SIX_Y);
const TIE = [3, 4];
/** Przykład remisu w kodzie: dwie równe wartości na miejscach 2 i 3. */
const TIE_DEMO = [12, 15, 15, 20];
/** Przykład dużej tabeli dla złączenia par. */
const BIG_T = 10000;

const FROM = "  FROM `projekt.stacja.sesje`\n  WHERE strefa = 'arena'\n    AND DATE(czas_startu) = DATE '2026-11-10'\n";

export const sheet: Sheet = {
  words: [
    { name: 'ranga', formula: 'miejsce wartości w szeregu od najmniejszej (remis → średnia z zajmowanych miejsc)', note: `Czas klatki ${SIX_Y.map(fmtInt).join(', ')} ms → rangi ${Array.from(SIX.ry, fmtInt).join(', ')}. Dwie równe wartości na miejscach ${fmtInt(TIE[0])} i ${fmtInt(TIE[1])} dostają po ${fmtNum((TIE[0] + TIE[1]) / 2, 1)}.` },
    { name: 'korelacja Spearmana', formula: 'korelacja z lekcji 1.10 policzona na rangach obu kolumn' },
    {
      name: 'Spearman (skrót bez remisów)',
      formula: '1 − 6 × suma kwadratów różnic rang / (liczba × (liczba² − 1))',
      note: `${fmtInt(N_SIX)} sesji: 1 − 6 × ${fmtInt(SIX.sumSq)} / (${fmtInt(N_SIX)} × ${fmtInt(N_SIX * N_SIX - 1)}) = ${r3(SIX.value)}. Z remisami licz korelację na rangach wprost.`,
    },
    { name: 'korelacja Kendalla', formula: '(pary zgodne − pary niezgodne) / liczba par', note: `${fmtInt(N_SIX)} sesji: ${fmtInt(PC.concordant)} zgodnych, ${fmtCount(PC.discordant, 'niezgodna', 'niezgodne', 'niezgodnych')}, ${fmtInt(PAIRS)} par → ${r3(kendallTauB(SIX_X, SIX_Y))}. Przy remisach programy biorą wariant tau-b z poprawką w mianowniku.` },
    { name: 'liczba par', formula: 'liczba × (liczba − 1) / 2', note: `${fmtInt(N_SIX)} sesji → ${fmtInt(PAIRS)} par; ${fmtInt(N_BIG)} sesji → ${fmtInt((N_BIG * (N_BIG - 1)) / 2)} par.` },
  ],
  symbols: [
    { tex: 'R(x_i)', words: 'ranga wartości x_i: jej miejsce w szeregu od najmniejszej' },
    { tex: '\\rho_s = 1 - \\frac{6 \\sum d_i^2}{n(n^2-1)}', words: 'Spearman bez remisów: d_i — różnica rang sesji i, n — liczba sesji, Σ — suma po wszystkich sesjach' },
    { tex: '\\tau = \\frac{C - D}{n(n-1)/2}', words: 'Kendall: C — liczba par zgodnych, D — liczba par niezgodnych, mianownik — liczba wszystkich par' },
  ],
  english: [
    { pl: 'ranga', en: 'rank' },
    { pl: 'korelacja Spearmana', en: 'Spearman’s rho' },
    { pl: 'korelacja Kendalla', en: 'Kendall’s tau' },
    { pl: 'para zgodna / niezgodna', en: 'concordant / discordant pair' },
    { pl: 'zależność monotoniczna', en: 'monotonic relationship' },
    { pl: 'remis', en: 'tie' },
  ],
  python: [
    {
      title: `Rangi i trzy korelacje: ${fmtInt(N_SIX)} sesji z lekcji (scipy)`,
      code:
        'import numpy as np\n' +
        'from scipy import stats\n\n' +
        `obiekty_tys = np.array([${py(SIX_X)}])\n` +
        `czas_klatki_ms = np.array([${py(SIX_Y)}])\n\n` +
        'print("rangi czasu:", stats.rankdata(czas_klatki_ms))\n' +
        `print("remis:", stats.rankdata([${py(TIE_DEMO)}]))  # równe wartości dostają średnie miejsce\n` +
        'print("Pearson:", round(stats.pearsonr(obiekty_tys, czas_klatki_ms).statistic, 3))\n' +
        'print("Spearman:", round(stats.spearmanr(obiekty_tys, czas_klatki_ms).statistic, 3))\n' +
        'print("Kendall:", round(stats.kendalltau(obiekty_tys, czas_klatki_ms).statistic, 3))',
      note: `Wynik: rangi ${Array.from(SIX.ry, (v) => fmtNum(v, 1)).join(', ')}; remis ${Array.from(ranks(TIE_DEMO), (v) => fmtNum(v, 1)).join('; ')}; Pearson ${r3(pearson(SIX_X, SIX_Y))}, Spearman ${r3(SIX.value)}, Kendall ${r3(kendallTauB(SIX_X, SIX_Y))} (Python pisze liczby z kropką). \`kendalltau\` liczy domyślnie wariant tau-b z poprawką na remisy; bez remisów to zwykłe (zgodne − niezgodne) / liczba par.`,
    },
    {
      title: 'Cała tabela sesji: pandas',
      code:
        'import numpy as np\n' +
        'import pandas as pd\n\n' +
        'rng = np.random.default_rng(7)\n' +
        `n = ${N_BIG}\n` +
        'zx, e = rng.standard_normal(n), rng.standard_normal(n)\n' +
        `ukryte = ${STRENGTH} * zx + np.sqrt(1 - ${STRENGTH} ** 2) * e\n` +
        'sesje = pd.DataFrame({\n' +
        `    "obiekty": ${OBJ.mean * 1000} + ${OBJ.sd * 1000} * zx,\n` +
        `    "czas_klatki_ms": ${FRAME_BASE_MS} + ${FRAME_PART_MS} * np.exp(${CURVATURE} * ukryte - ${CURVATURE} ** 2 / 2),  # krzywa rosnąca\n` +
        '})\n\n' +
        'for metoda in ["pearson", "spearman", "kendall"]:\n' +
        '    print(metoda, round(sesje["obiekty"].corr(sesje["czas_klatki_ms"], method=metoda), 2))',
      note: 'Ten sam przepis co świat lekcji, ale inny generator liczb losowych, więc inne liczby. Wzór wyniku zostaje: Pearson wyraźnie poniżej Spearmana, Kendall poniżej Spearmana (inna skala). `df.corr(method="spearman")` liczy całą macierz naraz.',
    },
  ],
  sql: [
    {
      title: 'Spearman w BigQuery: rangi ze średnim miejscem, potem CORR',
      code:
        'WITH rangi AS (\n' +
        '  SELECT\n' +
        '    RANK() OVER (ORDER BY obiekty)\n' +
        '      + (COUNT(*) OVER (PARTITION BY obiekty) - 1) / 2 AS ranga_obiekty,\n' +
        '    RANK() OVER (ORDER BY czas_klatki_ms)\n' +
        '      + (COUNT(*) OVER (PARTITION BY czas_klatki_ms) - 1) / 2 AS ranga_klatka\n' +
        FROM +
        '    AND obiekty IS NOT NULL\n' +
        '    AND czas_klatki_ms IS NOT NULL\n' +
        ')\n' +
        'SELECT\n' +
        '  CORR(ranga_obiekty, ranga_klatka) AS spearman,\n' +
        '  COUNT(*) AS sesji\n' +
        'FROM rangi;',
      note: 'BigQuery nie ma gotowej funkcji Spearmana. `RANK()` daje remisom najniższe miejsce, a nie średnie — dodatek „(liczba równych − 1) / 2” to poprawia. `/` w BigQuery zawsze zwraca FLOAT64. Puste wartości trzeba odfiltrować przed rangami.',
    },
    {
      title: 'Kendall w BigQuery: pary zgodne i niezgodne (tylko małe tabele)',
      code:
        'WITH s AS (\n' +
        '  SELECT sesja_id, obiekty AS x, czas_klatki_ms AS y\n' +
        FROM +
        '),\n' +
        'pary AS (\n' +
        '  SELECT SIGN(b.x - a.x) * SIGN(b.y - a.y) AS kierunek\n' +
        '  FROM s AS a\n' +
        '  JOIN s AS b ON a.sesja_id < b.sesja_id\n' +
        ')\n' +
        'SELECT\n' +
        '  COUNTIF(kierunek > 0) AS zgodne,\n' +
        '  COUNTIF(kierunek < 0) AS niezgodne,\n' +
        '  COUNT(*) AS wszystkie_pary,\n' +
        '  (COUNTIF(kierunek > 0) - COUNTIF(kierunek < 0)) / COUNT(*) AS kendall_bez_poprawki\n' +
        'FROM pary;',
      note: `Złączenie tabeli ze sobą daje liczba × (liczba − 1) / 2 wierszy: przy ${fmtInt(BIG_T)} sesji to ${fmtInt((BIG_T * (BIG_T - 1)) / 2)}. Na dużych tabelach licz Kendalla w Pythonie albo na próbie. Bez remisów wynik to tau Kendalla; przy remisach różni się od tau-b.`,
    },
  ],
  links: [
    { label: 'Miejsce w szeregu i mediana', lessonId: '1.2' },
    { label: 'Kowariancja i korelacja', lessonId: '1.10' },
    { label: 'Przekształcenia (logarytm, rangi)', lessonId: '3.20' },
    { label: 'Testy korelacji Spearmana i Kendalla', lessonId: '8.F2' },
    { label: 'Regresja liniowa: o ile rośnie klatka', lessonId: '9.1' },
    { label: 'Regresja kwantylowa', lessonId: '9.10' },
    { label: 'scipy.stats.spearmanr', url: 'https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.spearmanr.html' },
    { label: 'scipy.stats.kendalltau', url: 'https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.kendalltau.html' },
  ],
};
