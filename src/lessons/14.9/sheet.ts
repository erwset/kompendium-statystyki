import type { Sheet } from '../../engine/types';

const PY_EB = `import numpy as np
import pandas as pd
from scipy import stats

rng = np.random.default_rng(149)
n = np.round(np.exp(rng.uniform(np.log(20), np.log(20000), 40))).astype(int)
df = pd.DataFrame({'podejscia': n, 'porazki': rng.binomial(n, rng.beta(30, 70, 40))})

k, n = df.porazki.values, df.podejscia.values
p = k.sum() / n.sum()                                    # średnia wszystkich
tau2 = np.var(k / n, ddof=1) - np.mean(p * (1 - p) / n)  # rozrzut prawdziwy
s = p * (1 - p) / tau2 - 1 if tau2 > 0 else 1e8          # siła przekonania (1e8: brak różnic ponad los)
df['surowo'] = k / n
df['waga'] = n / (n + s)
df['sciagniety'] = (k + p * s) / (n + s)
df['od'], df['do'] = stats.beta.ppf([[.025], [.975]], k + p * s, n - k + (1 - p) * s)
print(round(p, 3), round(s))
print(df.nsmallest(3, 'podejscia').round(3).to_string())   # małe grupy ściągnięte najmocniej`;

const PY_TABLE = `import numpy as np

k = np.array([11, 27, 320, 1110, 5250, 20])        # porażki A–F
n = np.array([20, 60, 800, 3000, 15000, 40])       # podejścia A–F
print(((k + 30) / (n + 100)).round(3))   # wynik ściągnięty przy beta(30, 70)
print((n / (n + 100)).round(3))          # waga`;

const PY_FUNNEL = `import matplotlib.pyplot as plt
import numpy as np

# k, n, p jak w pierwszym fragmencie
siatka = np.geomspace(10, 30000, 200)
pol = 1.96 * np.sqrt(p * (1 - p) / siatka)
plt.semilogx(siatka, p + pol, 'k--', siatka, p - pol, 'k--')
plt.scatter(n, k / n)
plt.axhline(p)
plt.xlabel('liczba podejść')
plt.ylabel('odsetek porażek')
plt.show()`;

const SQL_EB = `WITH g AS (
  SELECT wyzwanie, COUNTIF(porazka) AS k, COUNT(*) AS n
  FROM \`projekt.stacja.podejscia\`
  GROUP BY wyzwanie
),
sr AS (SELECT SUM(k) / SUM(n) AS p FROM g),
par AS (
  SELECT p, p * (1 - p) / (VAR_SAMP(k / n) - AVG(p * (1 - p) / n)) - 1 AS sila
  FROM g CROSS JOIN sr
  GROUP BY p
)
SELECT wyzwanie, n, k / n AS surowo,
  n / (n + sila) AS waga,
  (k + p * sila) / (n + sila) AS sciagniety
FROM g CROSS JOIN par
ORDER BY sciagniety DESC;`;

const SQL_FUNNEL = `WITH g AS (
  SELECT wyzwanie, COUNTIF(porazka) AS k, COUNT(*) AS n
  FROM \`projekt.stacja.podejscia\`
  GROUP BY wyzwanie
),
sr AS (SELECT SUM(k) / SUM(n) AS p FROM g)
SELECT wyzwanie, n, k / n AS surowo,
  p - 1.96 * SQRT(p * (1 - p) / n) AS dolna_granica,
  p + 1.96 * SQRT(p * (1 - p) / n) AS gorna_granica,
  ABS(k / n - p) > 1.96 * SQRT(p * (1 - p) / n) AS poza_lejkiem
FROM g CROSS JOIN sr
ORDER BY n;`;

export const sheet: Sheet = {
  words: [
    { name: 'granica lejka', formula: 'średnia ± 1,96 × pierwiastek z (średnia × (1 − średnia) / liczba podejść)' },
    { name: 'średni rozrzut losowy', formula: 'średnia × (1 − średnia) × średnia z (1 / liczba podejść)' },
    { name: 'rozrzut prawdziwy', formula: 'rozrzut widoczny − średni rozrzut losowy', note: 'rozrzut widoczny = wariancja odsetków grup, liczona przez (liczba grup − 1)' },
    { name: 'siła przekonania', formula: 'średnia × (1 − średnia) / rozrzut prawdziwy − 1', note: 'rozrzut prawdziwy ≤ 0 → siła nieskończona, wszystko do średniej' },
    { name: 'porażki wirtualne', formula: 'średnia × siła przekonania' },
    { name: 'wynik ściągnięty', formula: '(porażki + porażki wirtualne) / (podejścia + siła przekonania)' },
    { name: 'wynik ściągnięty', formula: 'waga × wynik grupy + (1 − waga) × średnia wszystkich' },
    { name: 'waga', formula: 'podejścia / (podejścia + siła przekonania)', note: 'przy 20 podejściach i sile 100: 0,167; przy 15 000: 0,993' },
  ],
  symbols: [
    { tex: '\\hat p_j^{EB} = \\frac{x_j + \\alpha}{n_j + \\alpha + \\beta}', words: 'wynik ściągnięty grupy j: x — porażki, n — podejścia, α — porażki wirtualne, β — sukcesy wirtualne' },
    { tex: 'B_j = \\frac{n_j}{n_j + \\alpha + \\beta}', words: 'waga grupy j' },
    { tex: '\\alpha + \\beta = \\frac{\\bar p(1-\\bar p)}{\\tau^2} - 1', words: 'siła przekonania; p z kreską — średnia wszystkich, τ² — rozrzut prawdziwych odsetków' },
  ],
  english: [
    { pl: 'wykres lejkowy', en: 'funnel plot' },
    { pl: 'ściąganie do średniej', en: 'shrinkage' },
    { pl: 'empiryczny Bayes', en: 'empirical Bayes' },
    { pl: 'siła przekonania', en: 'prior strength (pseudo-counts, α + β)' },
    { pl: 'rozkład beta–dwumianowy', en: 'beta-binomial distribution' },
  ],
  python: [
    { title: 'Empiryczny Bayes dla odsetków porażek', code: PY_EB, note: 'Wydruk: średnia 0,271 i siła 65, potem trzy najmniejsze wyzwania — np. 21 podejść: surowo 0,238, waga 0,243, ściągnięty 0,263 (przedział 0,176–0,360). Python drukuje kropkę dziesiętną.' },
    { title: 'Tabela A–F przy beta(30, 70)', code: PY_TABLE, note: 'Wydruk (A–F): wyniki ściągnięte 0,342; 0,356; 0,389; 0,368; 0,35; 0,357 oraz wagi 0,167; 0,375; 0,889; 0,968; 0,993; 0,286.' },
    { title: 'Wykres lejkowy', code: PY_FUNNEL, note: 'Rysuje kulki wyzwań, linię średniej i dwie przerywane granice lejka na osi logarytmicznej.' },
  ],
  sql: [
    { title: 'Ranking ściągnięty w jednym zapytaniu', code: SQL_EB, note: 'Tabela `podejscia`: wiersz = jedno podejście (`wyzwanie`, `porazka` BOOL). Gdy mianownik siły wyjdzie ≤ 0, grupy nie różnią się ponad los — wtedy pokaż średnią zamiast dzielić.' },
    { title: 'Granice lejka dla każdego wyzwania', code: SQL_FUNNEL },
  ],
  links: [
    { label: 'Regresja do średniej', lessonId: '9.7' },
    { label: 'Podejście bayesowskie w pigułce', lessonId: '6.12' },
    { label: 'Rozkład beta', lessonId: '3.15' },
    { label: 'Modele wielopoziomowe', lessonId: '9.11' },
    { label: 'Komu zmiana pomogła: efekty zróżnicowane', lessonId: '14.20' },
    { label: 'Metaanaliza: łączenie wielu testów i buildów', lessonId: '14.25' },
  ],
};
