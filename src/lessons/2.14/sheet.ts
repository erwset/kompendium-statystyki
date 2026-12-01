/**
 * Lekcja 2.14 — ściąga: wzory słowne, symbole, terminy PL–EN, kod Python i SQL (BigQuery), odnośniki.
 *
 * Kod Pythona uruchomiono w tej postaci (numpy, scipy); stałe są wstawiane z model.ts, przy obecnych stałych
 * tekst kodu jest dokładnie taki, jaki uruchomiono. Wyniki w uwagach to wydruk z ziarnem 7 (generator numpy —
 * tego nie da się policzyć w TypeScripcie). Trzeci fragment to rachunek referencyjny lekcji (REF w model.ts).
 * SQL jest sprawdzony pod składnię BigQuery, ale nie był uruchamiany.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ALPHA, BAND, FRAME_MEAN, LOG_SD, MEDIAN_MS, N_MAX, N_TASK, REF, STALL_MEAN, STALL_MEDIAN, STALL_MIN_S, WORLDS, roundTo } from './model';
import { sec } from './scene';

const py = (x: number): string => String(x);
/** Liczba do kodu bez śladów arytmetyki zmiennoprzecinkowej (1,2000000000000002 → 1.2). */
const pyR = (x: number): string => String(roundTo(x, 6));
const pyInt = (n: number): string => n.toString().replace(/\B(?=(\d{3})+$)/g, '_');

/** Wydruki z ziarnem 7. */
const PY_RUN = {
  seed: 7,
  framesInBand: 20,
  stallsInBand: 5,
  mean: 1.016,
  median: 0.357,
  share: 0.029,
  trim1: 0.652,
  p999: 61.8,
};

export const sheet: Sheet = {
  words: [
    { name: 'średnia bieżąca po n pomiarach', formula: 'suma pierwszych n pomiarów / n', note: 'Liczona od nowa po każdym kolejnym pomiarze.' },
    { name: 'udział największego', formula: 'największy pomiar / suma wszystkich pomiarów', note: `W lekcji: czas klatki — ułamek promila, przestój — zwykle ok. ${fmtPct(REF.shareMedian, 1)}, czasem kilkadziesiąt procent.` },
    { name: 'prawo wielkich liczb', formula: 'średnia bieżąca zbliża się do wartości oczekiwanej — o ile ta istnieje', note: 'Tempo zależy od ogona: przy ciężkim ogonie nawet bardzo duża próba bywa za mała.' },
    {
      name: 'wartość oczekiwana przestoju',
      formula: 'wykładnik ogona × najkrótszy przestój / (wykładnik ogona − 1)',
      note: `W lekcji: ${fmtNum(ALPHA)} × ${fmtNum(STALL_MIN_S)} / (${fmtNum(ALPHA)} − 1) = ${fmtNum(STALL_MEAN)} s. Przy wykładniku 1 lub mniejszym nie istnieje (jest nieskończona).`,
    },
  ],
  symbols: [
    { tex: '\\bar{X}_n = \\frac{X_1 + X_2 + \\dots + X_n}{n}', words: '„kreska nad X”: średnia z n pomiarów — suma pierwszych n podzielona przez n' },
    { tex: '\\bar{X}_n \\to E[X]', words: 'średnia z n pomiarów zmierza do wartości oczekiwanej, gdy n rośnie' },
    { tex: 'E[X] = \\infty', words: 'wartość oczekiwana nieskończona: średniej nie ma do czego zbiegać' },
    { tex: '\\alpha', words: 'alfa — wykładnik ogona: im mniejszy, tym cięższy ogon' },
  ],
  english: [
    { pl: 'średnia bieżąca', en: 'running (cumulative) mean' },
    { pl: 'prawo wielkich liczb', en: 'law of large numbers (LLN)' },
    { pl: 'ciężki ogon', en: 'heavy tail' },
    { pl: 'wykładnik ogona', en: 'tail index' },
    { pl: 'średnia ucinana', en: 'trimmed mean' },
  ],
  python: [
    {
      title: `Średnia bieżąca: ${fmtInt(WORLDS)} światów czasu klatki i przestojów`,
      code: `import numpy as np

rng = np.random.default_rng(${PY_RUN.seed})
n, swiaty = ${pyInt(N_MAX)}, ${WORLDS}
# czas klatki [ms]: mediana ${py(MEDIAN_MS)}, rozrzut logarytmów ${py(LOG_SD)}
klatki = ${py(MEDIAN_MS)} * np.exp(${py(LOG_SD)} * rng.standard_normal((swiaty, n)))
# czas przestoju [s]: najkrótszy ${py(STALL_MIN_S)} s, wykładnik ogona ${py(ALPHA)}
# (ten kształt nazywa się rozkładem Pareto — lekcja 3.13)
przestoje = ${py(STALL_MIN_S)} * (1 - rng.random((swiaty, n))) ** (-1 / ${py(ALPHA)})

# średnia bieżąca po k pomiarach = suma pierwszych k / k
k = np.arange(1, n + 1)
biezaca_klatki = np.cumsum(klatki, axis=1) / k
biezaca_przestoje = np.cumsum(przestoje, axis=1) / k

prawda_klatki = ${py(MEDIAN_MS)} * np.exp(${py(LOG_SD)}**2 / 2)  # wartość oczekiwana: ${fmtFixed(FRAME_MEAN, 2).replace(',', '.')} ms
prawda_przestoje = ${py(ALPHA)} * ${py(STALL_MIN_S)} / (${py(ALPHA)} - 1)  # ${pyR(STALL_MEAN)} s
for nazwa, b, prawda in [("klatki", biezaca_klatki, prawda_klatki),
                         ("przestoje", biezaca_przestoje, prawda_przestoje)]:
    koniec = b[:, -1] / prawda
    print(f"{nazwa}: w pasie ±10%: {np.sum(np.abs(koniec - 1) <= ${py(BAND)})} z {swiaty}, "
          f"poniżej prawdy: {np.sum(koniec < 1)}")`,
      note: `Wydruk z ziarnem ${PY_RUN.seed}: klatki — w pasie ${fmtInt(PY_RUN.framesInBand)} z ${fmtInt(WORLDS)}, przestoje — ${fmtInt(PY_RUN.stallsInBand)} z ${fmtInt(WORLDS)}. Pełne tablice to ok. ${fmtInt((WORLDS * N_MAX * 8) / 1e6)} MB każda; przy większych danych licz średnią bieżącą tylko w wybranych punktach.`,
    },
    {
      title: 'Diagnostyka ogona: udział największego, mediana, średnia ucinana',
      code: `import numpy as np
from scipy import stats

# ten kształt nazywa się rozkładem Pareto (lekcja 3.13)
rozklad = stats.pareto(b=${py(ALPHA)}, scale=${py(STALL_MIN_S)})
x = rozklad.rvs(size=${pyInt(N_MAX)}, random_state=np.random.default_rng(${PY_RUN.seed}))

print(f"średnia {x.mean():.3f} s (wartość oczekiwana {rozklad.mean():.3f})")
print(f"mediana {np.median(x):.3f} s (prawdziwa {rozklad.median():.3f})")
print(f"udział największego w sumie: {x.max() / x.sum():.1%}")
print(f"średnia ucinana (po 1% z każdej strony): {stats.trim_mean(x, 0.01):.3f} s")
print(f"percentyl 99,9: {np.percentile(x, 99.9):.1f} s")`,
      note: `Wydruk z ziarnem ${PY_RUN.seed}: średnia ${sec(PY_RUN.mean, 3)} (prawda ${sec(STALL_MEAN, 3)}) — jak w kroku 4, zaniżona; mediana ${sec(PY_RUN.median, 3)} (prawdziwa ${sec(STALL_MEDIAN, 3)}); udział największego ${fmtPct(PY_RUN.share, 1)}; średnia ucinana ${sec(PY_RUN.trim1, 3)}; percentyl 99,9 — ${sec(PY_RUN.p999, 1)}. \`stats.trim_mean\` ucina z obu stron; samo górne ucięcie to \`np.sort(x)[:-k].mean()\`.`,
    },
    {
      title: `Rachunek referencyjny: ${fmtInt(REF.worlds)} światów po ${fmtInt(N_MAX)} przestojów`,
      code: `import numpy as np

rng = np.random.default_rng(7)
swiaty, n = ${pyInt(REF.worlds)}, ${pyInt(N_MAX)}
# porcjami po 100 światów, żeby nie trzymać w pamięci 400 mln liczb naraz
srednie = np.concatenate([
    (${py(STALL_MIN_S)} * (1 - rng.random((100, n))) ** (-1 / ${py(ALPHA)})).mean(axis=1)
    for _ in range(swiaty // 100)
])
print(f"w pasie ±10%: {np.mean(np.abs(srednie / ${pyR(STALL_MEAN)} - 1) <= ${py(BAND)}):.0%}")
print(f"poniżej prawdy: {np.mean(srednie < ${pyR(STALL_MEAN)}):.0%}")
print("5% i 95% średnich:", np.round(np.quantile(srednie, [0.05, 0.95]), 2))`,
      note: `Wydruk: w pasie ${fmtPct(REF.inBand)}, poniżej prawdy ${fmtPct(REF.below)}, środkowe ${fmtPct(1 - 2 * REF.qLevel)} średnich między ${sec(REF.q05)} a ${sec(REF.q95)}. Liczy się kilkanaście sekund. Z n = ${fmtInt(N_TASK)} i ${fmtInt(REF.worlds10k)} światami: w pasie ${fmtPct(REF.inBand10k)}, poniżej ${fmtPct(REF.below10k)}.`,
    },
  ],
  sql: [
    {
      title: 'Średnia bieżąca czasu przestoju',
      code: `SELECT
  czas_zdarzenia,
  czas_trwania_s,
  COUNT(*) OVER biezace AS liczba_pomiarow,
  AVG(czas_trwania_s) OVER biezace AS srednia_biezaca_s
FROM \`projekt.stacja.zdarzenia\`
WHERE typ = 'przestoj'
WINDOW biezace AS (ORDER BY czas_zdarzenia ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)
ORDER BY czas_zdarzenia;`,
      note: 'Okno „od początku do bieżącego wiersza” daje średnią ze wszystkich przestojów zebranych do danej chwili. Skok w kolumnie `srednia_biezaca_s` wskazuje przestój, który sam przesunął średnią.',
    },
    {
      title: 'Diagnostyka ogona: przestoje kontra klatki',
      code: `SELECT
  'przestoj' AS wskaznik,
  COUNT(*) AS pomiary,
  AVG(czas_trwania_s) AS srednia,
  APPROX_QUANTILES(czas_trwania_s, 2)[OFFSET(1)] AS mediana,
  APPROX_QUANTILES(czas_trwania_s, 1000)[OFFSET(999)] AS p99_9,
  MAX(czas_trwania_s) / SUM(czas_trwania_s) AS udzial_najwiekszego
FROM \`projekt.stacja.zdarzenia\`
WHERE typ = 'przestoj'
UNION ALL
SELECT
  'klatka',
  COUNT(*),
  AVG(czas_klatki_ms),
  APPROX_QUANTILES(czas_klatki_ms, 2)[OFFSET(1)],
  APPROX_QUANTILES(czas_klatki_ms, 1000)[OFFSET(999)],
  MAX(czas_klatki_ms) / SUM(czas_klatki_ms)
FROM \`projekt.stacja.klatki\`
WHERE strefa = 'arena';`,
      note: `Gdy \`udzial_najwiekszego\` to kilka procent i więcej, średnia z tej próby może jeszcze mocno skoczyć — raportuj medianę i wysokie percentyle. Dla czasu klatki udział to ułamek promila i średnia jest bezpieczna.`,
    },
  ],
  links: [
    { label: 'Częstość i prawo wielkich liczb', lessonId: '2.1' },
    { label: 'Wartość oczekiwana', lessonId: '2.9' },
    { label: 'Średnia kontra mediana, średnia ucinana', lessonId: '1.3' },
    { label: 'Wartości odstające — usunąć czy zostawić', lessonId: '1.6' },
    { label: 'Kształt rozkładu i ciężki ogon', lessonId: '1.7' },
    { label: 'Rozkład Pareto i prawa potęgowe', lessonId: '3.13' },
    { label: 'Przekształcenia: logarytm i średnia z logarytmów', lessonId: '3.20' },
    { label: 'Centralne twierdzenie graniczne — kiedy nie zachodzi', lessonId: '6.3' },
  ],
};
