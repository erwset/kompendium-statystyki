import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ALPHA, DAYS, NAIVE_INDEP, OFFLINE, SEQ_BOUND } from './model';

const A = fmtNum(ALPHA);
const classic = OFFLINE.classic.map(([k, r]) => `${fmtInt(k)} → ${fmtPct(r, 1)}`).join(', ');

export const sheet: Sheet = {
  words: [
    { name: 'fałszywe alarmy przy jednym spojrzeniu', formula: 'poziom istotności', note: `${A}, czyli ${fmtPct(ALPHA)}` },
    { name: 'fałszywe alarmy przy wielu spojrzeniach ze stałym progiem', formula: 'więcej niż poziom istotności, ale mniej niż 1 − (1 − poziom istotności)^liczba spojrzeń', note: `spojrzenia dzielą dane, więc są powiązane; ${fmtInt(DAYS)} codziennych spojrzeń: ok. ${fmtPct(OFFLINE.rates[4], 1)}, a nie ${fmtPct(NAIVE_INDEP / 100)}; gdy obie grupy rosną po równo (układ klasyczny): ${classic}` },
    { name: 'próg Bonferroniego na spojrzenia', formula: 'poziom istotności / liczba spojrzeń', note: `${A} / ${fmtInt(DAYS)} = ${fmtNum(ALPHA / DAYS, 4)}; bezpieczny, ale za surowy (łącznie ok. ${fmtPct(OFFLINE.bonf, 1)})` },
    { name: 'próg testu sekwencyjnego', formula: 'próg przy każdym spojrzeniu dobrany z góry tak, żeby łącznie wyszedł poziom istotności', note: `tu ${fmtInt(DAYS)} spojrzeń → ok. ${fmtNum(SEQ_BOUND, 4)}` },
    { name: 'miara testowa w dniu d', formula: 'różnica średnich do dnia d / błąd standardowy różnicy do dnia d' },
  ],
  symbols: [
    { tex: 'P(\\exists\\, d \\le 20:\\ p_d < 0{,}05 \\mid H_0) \\approx 0{,}22', words: 'szansa, że istnieje dzień d (do 20.), w którym p spadnie poniżej 0,05, gdy efektu nie ma' },
    { tex: 'Z_d', words: 'miara testowa w dniu d' },
    { tex: 'p_d', words: 'wartość p policzona wieczorem w dniu d' },
  ],
  english: [
    { pl: 'podglądanie wyników', en: 'peeking (optional stopping)' },
    { pl: 'test sekwencyjny', en: 'sequential test (group sequential design)' },
    { pl: 'granica sekwencyjna', en: "sequential boundary (Pocock, O'Brien–Fleming)" },
    { pl: 'wydawanie poziomu istotności', en: 'alpha spending' },
  ],
  python: [
    {
      title: 'Symulacja podglądania i stała granica sekwencyjna (numpy, scipy)',
      code: `import numpy as np
from scipy import stats

rng = np.random.default_rng(7)
swiaty, dni, n_przed, n_dzien, sd = 20_000, 20, 800, 40, 3.88

# build nic nie zmienia: obie grupy z tej samej Areny (średnia 20,05 ms)
przed = rng.normal(20.05, sd / np.sqrt(n_przed), swiaty)          # średnia 800 sesji „przed”
dzien = rng.normal(20.05, sd / np.sqrt(n_dzien), (swiaty, dni))   # średnia 40 sesji każdego dnia
n_po = n_dzien * np.arange(1, dni + 1)
srednia_po = dzien.cumsum(axis=1) / np.arange(1, dni + 1)         # „po” do dziś
z = (srednia_po - przed[:, None]) / (sd * np.sqrt(1 / n_przed + 1 / n_po))
p = 2 * stats.norm.sf(np.abs(z))

print((p[:, -1] < 0.05).mean())          # jedno spojrzenie, dzień 20
print((p < 0.05).any(axis=1).mean())     # codziennie, stop przy pierwszym p < 0,05

# stała granica sekwencyjna: próg, przy którym łącznie wychodzi 5% (bisekcja)
lo, hi = 0.0001, 0.05
for _ in range(30):
    prog = (lo + hi) / 2
    if (p < prog).any(axis=1).mean() > 0.05:
        hi = prog
    else:
        lo = prog
print(round(prog, 4))`,
      note: 'Wydruk (po polsku): 0,0496; 0,21615; 0,009 — jedno spojrzenie ok. 5%, codziennie ok. 22%, granica ok. 0,009. Gotowe narzędzia do testów sekwencyjnych są w osobnych bibliotekach; wystarczy wiedzieć, że istnieją.',
    },
  ],
  sql: [
    {
      title: 'Test „przed kontra po do dziś” dla każdego dnia',
      code: `-- Ten wykres wolno oglądać tylko z granicą sekwencyjną ustaloną przed wdrożeniem.
WITH przed AS (
  SELECT
    COUNT(*) AS n_przed,
    AVG(sredni_czas_klatki_ms) AS srednia_przed,
    VAR_SAMP(sredni_czas_klatki_ms) AS war_przed
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'arena' AND build = '1.5'
),
dni AS (
  SELECT
    dzien,
    COUNT(*) AS n,
    SUM(sredni_czas_klatki_ms) AS suma,
    SUM(sredni_czas_klatki_ms * sredni_czas_klatki_ms) AS suma_kw
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'arena' AND build = '1.6'
  GROUP BY dzien
),
do_dzis AS (
  SELECT
    dzien,
    SUM(n) OVER w AS n_po,
    SUM(suma) OVER w AS suma_po,
    SUM(suma_kw) OVER w AS suma_kw_po
  FROM dni
  WINDOW w AS (ORDER BY dzien ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)
),
miary AS (
  SELECT
    dzien,
    n_po,
    suma_po / n_po - srednia_przed AS roznica_ms,
    SAFE_DIVIDE(suma_po / n_po - srednia_przed,
      SQRT(war_przed / n_przed + SAFE_DIVIDE(suma_kw_po - suma_po * suma_po / n_po, n_po - 1) / n_po)) AS miara_testowa
  FROM do_dzis
  CROSS JOIN przed
)
SELECT
  dzien,
  n_po,
  roznica_ms,
  miara_testowa,
  ABS(miara_testowa) > 2.61 AS alarm_sekwencyjny  -- granica p < 0,0091 przy 20 spojrzeniach
FROM miary
ORDER BY dzien;`,
      note: 'Kolumna „alarm_sekwencyjny” to jedyna decyzja, jaką wolno odczytać przy codziennym patrzeniu. Porównanie z 1,96 (p < 0,05) co wieczór to podglądanie.',
    },
  ],
  links: [
    { label: 'Co najmniej raz', lessonId: '2.6' },
    { label: 'Wartość p — czym jest, a czym nie', lessonId: '7.2' },
    { label: 'Planowanie: moc, liczebność, najmniejszy wykrywalny efekt', lessonId: '7.7' },
    { label: 'Wiele porównań naraz', lessonId: '7.8' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Wykrywanie anomalii', lessonId: '10.6' },
    { label: 'Jak wdrażać, żeby dało się wnioskować', lessonId: '11.15' },
  ],
};

