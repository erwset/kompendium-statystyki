/**
 * Lekcja 3.20 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 *
 * Kod Pythona uruchomiono w tej postaci (numpy, scipy; ziarno 7); wydruki wpisane w notach. SQL przejrzany pod
 * składnię BigQuery, nieuruchamiany; kolumny czas_ladowania_s, liczba_przyciec i przestoj_ms to dodatkowe pola
 * tabeli `projekt.stacja.sesje` (obok ustalonych: build, strefa, klasa_sprzetu).
 */
import { fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { COUNT_MEANS, MED_AFTER, MED_BEFORE, N, SIG_AFTER, SIG_BEFORE, Z95, modelMean, modelP95, sqrtSdExact } from './model';

const BIG = COUNT_MEANS[COUNT_MEANS.length - 1];
/** Przykładowa różnica średnich rang (do noty o szansie). */
const D_RANK = 50;

const PY_MEDIANS = `import numpy as np
from scipy import stats

rng = np.random.default_rng(seed=7)
przed = ${MED_BEFORE} * np.exp(rng.normal(0, ${SIG_BEFORE}, 1000))   # czas ładowania [s], mediana ${fmtNum(MED_BEFORE)} s
po = ${MED_AFTER} * np.exp(rng.normal(0, ${SIG_AFTER}, 1000))     # mediana ${fmtNum(MED_AFTER)} s, większy rozrzut

ln_przed, ln_po = np.log(przed), np.log(po)
print(round(np.exp(ln_przed.mean()), 2), round(stats.gmean(przed), 2))      # średnia geometryczna, dwa sposoby
print(round(przed.mean(), 2), round(np.median(przed), 2))                   # zwykła średnia i mediana
print(round(np.exp(np.median(ln_przed)), 2), round(np.median(przed), 2))   # mediana przechodzi przez logarytm
print(f"{np.exp(ln_po.mean() - ln_przed.mean()) - 1:+.1%}", f"{po.mean() / przed.mean() - 1:+.1%}")  # typowa zmiana kontra zmiana średniej`;

const PY_COUNTS = `import numpy as np
from scipy import stats

rng = np.random.default_rng(seed=7)
przed = ${MED_BEFORE} * np.exp(rng.normal(0, ${SIG_BEFORE}, 1000))
po = ${MED_AFTER} * np.exp(rng.normal(0, ${SIG_AFTER}, 1000))

zliczenia = rng.poisson([[4], [16], [64]], size=(3, 2000))       # przycięcia na sesję w trzech strefach
print(zliczenia.std(axis=1).round(1), np.sqrt(zliczenia).std(axis=1).round(2))   # odchylenie przed i po pierwiastku

rangi = stats.rankdata(np.r_[przed, po])                          # miejsca w szeregu wszystkich ładowań
print(rangi[:1000].mean().round(1), rangi[1000:].mean().round(1))  # średnia ranga przed i po
u = stats.mannwhitneyu(po, przed).statistic                      # liczba par, w których po jest dłuższe
print(round(1 - u / (len(po) * len(przed)), 3))                  # szansa, że losowe po jest krótsze od losowego przed`;

const PY_LOG1P = `import numpy as np

przestoj_przed = np.array([0, 0, 0, 0, 0, 0.4, 0.7, 1.1, 1.5, 2.8])   # czasy przestoju [s]
przestoj_po = np.array([0, 0, 0, 0.1, 0.1, 0.2, 0.2, 0.3, 0.4, 0.6])

for nazwa, jednostka in (("sekundy", 1), ("milisekundy", 1000)):
    a = np.log1p(przestoj_przed * jednostka).mean()
    b = np.log1p(przestoj_po * jednostka).mean()
    print(nazwa, round(a, 3), round(b, 3))`;

const SQL_GMEAN = `SELECT
  build,
  EXP(AVG(LN(czas_ladowania_s))) AS srednia_geometryczna_s,
  AVG(czas_ladowania_s) AS srednia_s,
  APPROX_QUANTILES(czas_ladowania_s, 100)[OFFSET(50)] AS mediana_s,
  APPROX_QUANTILES(czas_ladowania_s, 100)[OFFSET(95)] AS p95_s
FROM \`projekt.stacja.sesje\`
WHERE klasa_sprzetu = 1  -- 0 słaby, 1 średni, 2 mocny
  AND czas_ladowania_s > 0
  AND build IN ('1.4', '1.5')
GROUP BY build
ORDER BY build;`;

const SQL_SQRT = `SELECT
  strefa,
  AVG(liczba_przyciec) AS srednia_przyciec,
  STDDEV_POP(liczba_przyciec) AS odchylenie_przed,
  STDDEV_POP(SQRT(liczba_przyciec)) AS odchylenie_po_pierwiastku
FROM \`projekt.stacja.sesje\`
WHERE build = '1.5'
GROUP BY strefa
ORDER BY srednia_przyciec;`;

const SQL_RANKS = `WITH wszystkie AS (
  SELECT
    build,
    RANK() OVER (ORDER BY czas_ladowania_s) AS ranga
  FROM \`projekt.stacja.sesje\`
  WHERE klasa_sprzetu = 1  -- 0 słaby, 1 średni, 2 mocny
    AND build IN ('1.4', '1.5')
)
SELECT
  build,
  AVG(ranga) AS srednia_ranga
FROM wszystkie
GROUP BY build
ORDER BY build;`;

const SQL_LOG1P = `SELECT
  build,
  AVG(LN(1 + przestoj_ms)) AS srednia_ln_1_plus_ms,        -- UWAGA: wynik zależy od jednostki
  AVG(LN(1 + przestoj_ms / 1000)) AS srednia_ln_1_plus_s,  -- te same dane, inna jedynka
  COUNTIF(przestoj_ms > 0) / COUNT(*) AS odsetek_z_przestojem,
  AVG(przestoj_ms) / 1000 AS sredni_przestoj_s
FROM \`projekt.stacja.sesje\`
GROUP BY build
ORDER BY build;`;

const lnB = Math.log(MED_BEFORE);
const lnA = Math.log(MED_AFTER);
const r3 = (x: number): number => Math.round(x * 1000) / 1000;
const p95ln = r3(lnB) + r3(Z95) * SIG_BEFORE;

export const sheet: Sheet = {
  words: [
    { name: 'percentyl po przekształceniu rosnącym', formula: 'przekształcenie percentyla', note: `Np. p95 logarytmów = ${fmtFixed(p95ln, 3)}, a e do potęgi ${fmtFixed(p95ln, 3)} = ${fmtFixed(modelP95(MED_BEFORE, SIG_BEFORE), 2)} s to p95 w sekundach. Dotyczy mediany, p95, najmniejszej i największej wartości.` },
    { name: 'średnia geometryczna', formula: 'e do potęgi (średnia logarytmów)', note: `Np. e do potęgi ${fmtFixed(lnB, 3)} = ${fmtFixed(Math.exp(r3(lnB)), 2)} s. Dla rozkładu logarytmiczno-normalnego równa się medianie, nie zwykłej średniej (${fmtFixed(modelMean(MED_BEFORE, SIG_BEFORE), 2)} s).` },
    { name: 'zmiana typowej wartości', formula: 'e do potęgi (różnica średnich logarytmów) − 1', note: `Np. e do potęgi (${fmtFixed(lnA, 3)} − ${fmtFixed(lnB, 3)}) − 1 = e do potęgi (${fmtSigned(r3(lnA) - r3(lnB), 3)}) − 1 =${fmtSigned((Math.exp(r3(lnA) - r3(lnB)) - 1) * 100, 0)}%.` },
    { name: 'odchylenie po pierwiastku (zliczenia)', formula: 'odchylenie przed / (2 × pierwiastek ze średniej) ≈ 0,5', note: `Np. ${fmtNum(Math.sqrt(BIG))} / (2 × ${fmtNum(Math.sqrt(BIG))}) = 0,5 przy średniej ${fmtNum(BIG)}. Dokładnie: ${COUNT_MEANS.map((m) => fmtFixed(sqrtSdExact(m), 2)).join(' / ')} przy średnich ${COUNT_MEANS.join(' / ')}.` },
    { name: 'ranga', formula: 'miejsce w szeregu wszystkich wartości, od 1', note: 'Remisy dostają średnią z zajmowanych miejsc.' },
    { name: 'szansa, że losowe B jest mniejsze od losowego A (równe grupy)', formula: '0,5 + (średnia ranga A − średnia ranga B) / (2 × liczba wartości w grupie)', note: `Np. 0,5 + ${fmtInt(D_RANK)} / ${fmtInt(2 * N)} = ${fmtFixed(0.5 + D_RANK / (2 * N), 3)}. Liczone z rang obu grup razem.` },
  ],
  symbols: [
    { tex: 'g(\\mathrm{mediana}(X)) = \\mathrm{mediana}(g(X))', words: 'mediana po przekształceniu rosnącym g = przekształcenie mediany (tak samo każdy percentyl)' },
    { tex: 'E[g(X)] \\ne g(E[X])', words: 'średnia z przekształconych wartości to nie przekształcona średnia (nierówność Jensena: dla logarytmu średnia logarytmów jest mniejsza niż logarytm średniej)' },
    { tex: '\\mathrm{Var}(\\sqrt{X}) \\approx 1/4', words: 'dla zliczeń z rozkładu Poissona wariancja pierwiastka jest bliska jednej czwartej, czyli odchylenie ok. 0,5' },
  ],
  english: [
    { pl: 'przekształcenie', en: 'transformation' },
    { pl: 'przekształcenie monotoniczne', en: 'monotonic transformation' },
    { pl: 'stabilizacja wariancji', en: 'variance stabilization' },
    { pl: 'przekształcenie logarytmiczne', en: 'log transform' },
    { pl: 'log(x + 1)', en: 'log1p' },
    { pl: 'rangi', en: 'ranks' },
    { pl: 'średnia geometryczna', en: 'geometric mean' },
  ],
  python: [
    { title: 'Średnia geometryczna, mediana i typowa zmiana', code: PY_MEDIANS, note: 'Wydruk (ziarno 7, w zapisie polskim): 4,86 i 4,86; 5,21 i 4,87; 4,87 i 4,87; −2,7% i +17,9%. Średnia geometryczna równa się medianie, a zmiana typowej wartości różni się od zmiany średniej.' },
    { title: 'Pierwiastek na zliczeniach i rangi', code: PY_COUNTS, note: 'Wydruk (ziarno 7, w zapisie polskim): [2,0 3,9 7,9] i [0,56 0,49 0,5]; 1 022,9 i 978,1; 0,522. W scipy statistic to liczba par, w których pierwsza próba jest większa (remisy po połowie), stąd 1 − U / (n × m).' },
    { title: 'log(x + 1) z jawną jednostką', code: PY_LOG1P, note: 'Wydruk (w zapisie polskim): sekundy 0,386 i 0,162 (spadek), milisekundy 3,48 i 3,794 (wzrost). Te same dane, odwrotny wniosek: jedynka zależy od jednostki.' },
  ],
  sql: [
    { title: 'Średnia geometryczna, średnia, mediana i p95 dla dwóch buildów', code: SQL_GMEAN, note: 'LN wymaga wartości dodatnich, stąd warunek czas_ladowania_s > 0. APPROX_QUANTILES daje przybliżone percentyle.' },
    { title: 'Odchylenie liczby przycięć przed i po pierwiastku w strefach', code: SQL_SQRT, note: 'STDDEV_POP, bo opisujemy zebrane sesje. Po pierwiastku odchylenia powinny być zbliżone.' },
    { title: 'Średnia ranga w każdym buildzie', code: SQL_RANKS, note: 'RANK() przy remisach daje najniższe miejsce wszystkim równym wartościom; przy ciągłych czasach remisów jest mało.' },
    { title: 'log(x + 1) tylko z komentarzem o jednostce', code: SQL_LOG1P, note: 'Dwie pierwsze kolumny pokazują to samo w milisekundach i sekundach: wniosek może się różnić. Odsetek sesji z przestojem i średni przestój nie zależą od jednostki.' },
  ],
  links: [
    { label: 'Skala logarytmiczna i średnia geometryczna', lessonId: '0.5' },
    { label: 'Ranga i korelacja rangowa', lessonId: '1.11' },
    { label: 'Rozkład Poissona', lessonId: '3.5' },
    { label: 'Rozkład jednostajny (pułapka FPS)', lessonId: '3.8' },
    { label: 'Rozkład logarytmiczno-normalny', lessonId: '3.12' },
    { label: 'Rozkład Pareto', lessonId: '3.13' },
    { label: 'Rozkłady t, chi-kwadrat i F', lessonId: '3.16' },
    { label: 'Wielkość efektu', lessonId: '7.5' },
    { label: 'Test Manna–Whitneya', lessonId: '8.B5' },
    { label: 'Regresja Poissona i uogólnione modele liniowe', lessonId: '9.9' },
    { label: 'Wydajność', lessonId: '12.8' },
    { label: 'Od pytania do metryki', lessonId: '13.1' },
  ],
};
