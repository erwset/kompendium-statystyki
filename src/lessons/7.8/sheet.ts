import type { Sheet } from '../../engine/types';

export const sheet: Sheet = {
  words: [
    { name: 'oczekiwane fałszywe alarmy', formula: 'liczba testów × poziom istotności', note: '60 × 0,05 = 3, gdy nic się nie zmienia' },
    { name: 'szansa choć jednego fałszywego', formula: '1 − (1 − poziom istotności)^liczba testów', note: '1 − 0,95^60 = 0,954' },
    { name: 'próg Bonferroniego', formula: 'poziom istotności / liczba testów', note: '0,05 / 60 = 0,000833' },
    { name: 'próg Holma dla k-tego najmniejszego p', formula: 'poziom istotności / (liczba testów − k + 1)', note: 'idziemy od najmniejszego p i stajemy na pierwszym, które nie przechodzi' },
    { name: 'próg Benjaminiego–Hochberga dla k-tego najmniejszego p', formula: 'k / liczba testów × poziom istotności', note: 'ogłaszamy miejsca od 1 do największego k, które przechodzi' },
  ],
  symbols: [
    { tex: 'm', words: 'liczba testów' },
    { tex: 'p_{(k)}', words: 'k-ta najmniejsza wartość p' },
    { tex: '\\mathrm{FWER} = P(V \\ge 1)', words: 'szansa, że liczba fałszywych odkryć V wynosi co najmniej 1' },
    { tex: '\\mathrm{FDR} = E[V / R]', words: 'średni odsetek fałszywych V wśród wszystkich ogłoszonych R (przy R = 0 liczymy 0)' },
  ],
  english: [
    { pl: 'problem wielokrotnych porównań', en: 'multiple comparisons problem' },
    { pl: 'rodzinny odsetek błędów', en: 'family-wise error rate (FWER)' },
    { pl: 'poprawka Bonferroniego', en: 'Bonferroni correction' },
    { pl: 'procedura Holma', en: 'Holm(–Bonferroni) procedure' },
    { pl: 'odsetek fałszywych odkryć', en: 'false discovery rate (FDR)' },
    { pl: 'procedura Benjaminiego–Hochberga', en: 'Benjamini–Hochberg procedure' },
  ],
  python: [
    {
      title: 'Trzy poprawki ręcznie (numpy) i p skorygowane (scipy)',
      code: `import numpy as np
from scipy import stats

p = np.array([0.001, 0.004, 0.006, 0.008, 0.026, 0.029, 0.041, 0.10, 0.34, 0.72])
m, alfa = len(p), 0.05
kolejnosc = np.argsort(p)
p_sort = p[kolejnosc]
k = np.arange(1, m + 1)

bonferroni = p <= alfa / m
holm_przechodzi = p_sort <= alfa / (m - k + 1)
holm_ile = m if holm_przechodzi.all() else np.argmin(holm_przechodzi)   # stop na pierwszym niepowodzeniu
bh_przechodzi = p_sort <= k / m * alfa
bh_ile = k[bh_przechodzi].max() if bh_przechodzi.any() else 0          # największe k, które przechodzi

print(bonferroni.sum(), holm_ile, bh_ile)
print(np.round(stats.false_discovery_control(p, method='bh'), 4))`,
      note: 'Wydruk: 2 3 6, a w drugim wierszu p skorygowane BH: 0,01; 0,02; 0,02; 0,02; 0,0483; 0,0483; 0,0586; 0,125; 0,3778; 0,72 — odkrycie, gdy skorygowane p ≤ 0,05 (sześć pierwszych).',
    },
    {
      title: 'To samo jednym wywołaniem (statsmodels)',
      code: `from statsmodels.stats.multitest import multipletests

p = [0.001, 0.004, 0.006, 0.008, 0.026, 0.029, 0.041, 0.10, 0.34, 0.72]
for metoda in ['bonferroni', 'holm', 'fdr_bh']:
    odrzuc, p_skorygowane, _, _ = multipletests(p, alpha=0.05, method=metoda)
    print(metoda, odrzuc.sum())`,
      note: 'Wydruk: bonferroni 2, holm 3, fdr_bh 6. Poprawki działają też przy testach zależnych od siebie (sąsiednie sektory), ale BH formalnie wymaga, by zależność była słaba albo dodatnia.',
    },
    {
      title: 'Test permutacyjny w każdym sektorze',
      code: `import numpy as np
import pandas as pd
from scipy import stats

rng = np.random.default_rng(7)
# 60 sektorów po 30 sesji przed i 30 po; build nic nie zmienia
df = pd.DataFrame({
    'sektor': np.repeat(np.arange(60), 60),
    'po': np.tile(np.repeat([0, 1], 30), 60),
    'czas_klatki_ms': rng.normal(20, 3.9, 3600),
})

def test_sektora(g):
    przed = g.loc[g.po == 0, 'czas_klatki_ms']
    po = g.loc[g.po == 1, 'czas_klatki_ms']
    wynik = stats.permutation_test((po, przed), lambda a, b: a.mean() - b.mean(),
                                   n_resamples=9999, random_state=1)
    return wynik.pvalue

p = df.groupby('sektor')[['po', 'czas_klatki_ms']].apply(test_sektora)
print((p <= 0.05).sum(), (p <= 0.05 / 60).sum())`,
      note: 'Wydruk przy tym ziarnie: 2 0 — dwa sektory świecą bez poprawki, żaden po Bonferronim.',
    },
  ],
  sql: [
    {
      title: 'Bonferroni, Holm i BH na tabeli wyników',
      code: `WITH uszeregowane AS (
  SELECT
    sektor,
    p,
    ROW_NUMBER() OVER (ORDER BY p) AS k,
    COUNT(*) OVER () AS m
  FROM \`projekt.stacja.testy_sektorow\`
),
progi AS (
  SELECT
    *,
    0.05 / (m - k + 1) AS prog_holma,
    k / m * 0.05 AS prog_bh
  FROM uszeregowane
),
granice AS (
  SELECT
    MIN(IF(p > prog_holma, k, NULL)) AS holm_stop,  -- pierwsze niepowodzenie (NULL = wszystkie przechodzą)
    MAX(IF(p <= prog_bh, k, 0)) AS bh_k             -- największe k pod progiem BH
  FROM progi
)
SELECT
  sektor,
  p,
  k,
  p <= 0.05 / m AS bonferroni,
  k < COALESCE(holm_stop, m + 1) AS holm,
  k <= bh_k AS bh
FROM progi
CROSS JOIN granice
ORDER BY k;`,
      note: 'Dzielenie liczb całkowitych „/” w BigQuery daje liczbę dziesiętną, więc k / m nie obcina do zera.',
    },
  ],
  links: [
    { label: 'Co najmniej raz', lessonId: '2.6' },
    { label: 'Fałszywe alarmy detektora', lessonId: '2.7' },
    { label: 'Co znaczy wartość p', lessonId: '7.2' },
    { label: 'Dwa błędy i moc', lessonId: '7.3' },
    { label: 'Ile sesji potrzeba', lessonId: '7.7' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Porównania po fakcie', lessonId: '8.D4' },
    { label: 'Gorące miejsca z poprawką', lessonId: '8.H5' },
    { label: 'Mapy przed i po', lessonId: '12.4' },
  ],
};
