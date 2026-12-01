/**
 * Ściąga lekcji 3.18: wzory słowne, symbole, PL–EN, Python (uruchomiony) i SQL (BigQuery). Bez C#.
 * Odchylenia i kowariancje z danych liczone przez liczbę pozycji (opis zebranych pozycji, karta rozdz. 7): `np.cov(..., bias=True)`, `STDDEV_POP`, `COVAR_POP`.
 */
import { fmtFixed, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { A_X, R95_1, R95_2, R95_3, SD, Z_A, Z_C } from './model';

const f2 = (x: number): string => fmtFixed(x, 2);

export const sheet: Sheet = {
  words: [
    { name: 'współrzędna z', formula: `średnia z + ${fmtNum(Z_A)} × a + ${fmtNum(Z_C)} × c`, note: 'Ogólnie: współrzędna = średnia + suma (mnożnik × wspólny składnik). Wspólne składniki (a, c) wytwarzają pochylenie.' },
    { name: 'korelacja', formula: `wspólna część / (odchylenie x × odchylenie z) = ${fmtNum(A_X)} × ${fmtNum(Z_A)} / (${fmtNum(SD[0])} × ${fmtNum(SD[2])})` },
    { name: 'średnia z przy danym x', formula: 'średnia z + korelacja × (odchylenie z / odchylenie x) × (x − średnia x)' },
    { name: 'odchylenie z w przekroju', formula: 'odchylenie z × √(1 − korelacja²)' },
    { name: 'kwadrat odległości Mahalanobisa (2 wymiary)', formula: '(wynik z x² − 2 × korelacja × wynik z x × wynik z z + wynik z z²) / (1 − korelacja²)' },
    { name: 'granica odległości Mahalanobisa (95%)', formula: `1 wymiar ${f2(R95_1)}, 2 wymiary ${f2(R95_2)}, 3 wymiary ${f2(R95_3)}`, note: 'Kwadrat odległości ma rozkład chi-kwadrat o tylu stopniach swobody, ile jest wymiarów.' },
  ],
  symbols: [
    { tex: '\\mathbf{X} \\sim N(\\boldsymbol\\mu, \\Sigma)', words: 'pogrubienie oznacza wektor (x, y, z naraz), μ to środek chmury, Σ (sigma duże) to macierz kowariancji' },
    { tex: 'd^2 = (\\mathbf{x}-\\boldsymbol\\mu)^\\top \\Sigma^{-1} (\\mathbf{x}-\\boldsymbol\\mu)', words: 'kwadrat odległości po wyprostowaniu chmury' },
    { tex: 'd^2 \\sim \\chi^2_3', words: 'w trzech wymiarach kwadrat odległości ma rozkład chi-kwadrat o 3 stopniach swobody' },
  ],
  english: [
    { pl: 'rozkład normalny wielowymiarowy', en: 'multivariate normal distribution' },
    { pl: 'macierz kowariancji', en: 'covariance matrix' },
    { pl: 'odległość Mahalanobisa', en: 'Mahalanobis distance' },
    { pl: 'rozkład brzegowy', en: 'marginal distribution' },
    { pl: 'elipsoida ufności / rozrzutu', en: 'confidence / covariance ellipsoid' },
    { pl: 'maskowanie', en: 'masking' },
  ],
  python: [
    {
      title: 'Chmura pozycji, odległość Mahalanobisa i granica 95%',
      code: `import numpy as np
from scipy import stats
from scipy.spatial.distance import mahalanobis

sd = np.array([0.8, 0.25, 0.5])
korelacje = np.array([[1, -0.3, 0.8],
                      [-0.3, 1, -0.5],
                      [0.8, -0.5, 1]])
C = korelacje * np.outer(sd, sd)          # macierz kowariancji (x, y, z)
mu = np.array([-7, 1.6, -4])

pozycje = stats.multivariate_normal(mean=mu, cov=C).rvs(400, random_state=7)
print(pozycje.shape)                       # (400, 3)

glitch = mu + np.array([1.2, 0, -0.75])
print(round(mahalanobis(glitch, mu, np.linalg.inv(C)), 2))   # 5.06

for wymiar in (1, 2, 3):
    print(wymiar, round(np.sqrt(stats.chi2(wymiar).ppf(0.95)), 2))
print(round(stats.chi2(3).cdf(2 ** 2), 3))                   # elipsoida 2 odchyleń`,
      note: 'Wydruk: kształt (400, 3); odległość glitcha 5,06; granice 95% 1,96, 2,45 i 2,8; odsetek chmury w elipsoidzie 2 odchyleń 0,739.',
    },
    {
      title: 'Dwie reguły i maskowanie przez skupisko glitchy',
      code: `import numpy as np
from scipy import stats

sd = np.array([0.8, 0.25, 0.5])
korelacje = np.array([[1, -0.3, 0.8], [-0.3, 1, -0.5], [0.8, -0.5, 1]])
C = korelacje * np.outer(sd, sd)
mu = np.array([-7, 1.6, -4])
rng = np.random.default_rng(7)
czyste = rng.multivariate_normal(mu, C, size=400)

def kwadrat_odleglosci(X, srodek, kowariancja):
    d = X - srodek
    return np.einsum('ij,jk,ik->i', d, np.linalg.inv(kowariancja), d)

granica = stats.chi2(3).ppf(0.95)                  # kwadrat granicy 2,80
daleko = kwadrat_odleglosci(czyste, mu, C) > granica
poza_osia = (np.abs(czyste - mu) > 2 * sd).any(axis=1)
print('regula osi:', poza_osia.sum(), 'z', len(czyste))
print('regula odleglosci:', daleko.sum(), 'z', len(czyste))

# 40 glitchy w jednym miejscu, środek i kowariancja z wszystkich albo z czystych danych
glitch = mu + np.array([1.2, 0, -0.75])
skupisko = glitch + rng.normal(0, 0.09, size=(40, 3))
wszystkie = np.vstack([czyste, skupisko])

def ile_oznaczonych(srodek, kowariancja):
    return (kwadrat_odleglosci(skupisko, srodek, kowariancja) > granica).sum()

print('z wszystkich:', ile_oznaczonych(wszystkie.mean(axis=0), np.cov(wszystkie.T, bias=True)), 'z 40')
print('z czystych:  ', ile_oznaczonych(czyste.mean(axis=0), np.cov(czyste.T, bias=True)), 'z 40')

# prosta odporność: odrzucamy 10% najdalszych punktów i liczymy od nowa (kilka razy)
srodek, kowariancja = wszystkie.mean(axis=0), np.cov(wszystkie.T, bias=True)
for _ in range(5):
    d2 = kwadrat_odleglosci(wszystkie, srodek, kowariancja)
    zostaw = wszystkie[d2 <= np.quantile(d2, 0.9)]
    srodek, kowariancja = zostaw.mean(axis=0), np.cov(zostaw.T, bias=True)
print('po odrzuceniu skrajnych:', ile_oznaczonych(srodek, kowariancja), 'z 40')`,
      note: 'Wydruk przy tym ziarnie: reguła osi 33 z 400, reguła odległości 12 z 400; z wszystkich danych 13 z 40 glitchy, z czystych 40 z 40, po odrzuceniu skrajnych 40 z 40. Odporniej (z gotowych narzędzi) robi to `sklearn.covariance.MinCovDet`.',
    },
  ],
  sql: [
    {
      title: 'Średnie, odchylenia i korelacje pozycji w Warsztacie',
      code: `SELECT
  AVG(x) AS sr_x, AVG(y) AS sr_y, AVG(z) AS sr_z,
  STDDEV_POP(x) AS sd_x, STDDEV_POP(y) AS sd_y, STDDEV_POP(z) AS sd_z,
  CORR(x, z) AS kor_xz, CORR(x, y) AS kor_xy, CORR(y, z) AS kor_yz,
  COVAR_POP(x, z) AS kow_xz
FROM \`projekt.stacja.probki_pozycji\`
WHERE strefa = 'warsztat';`,
      note: 'Odchylenia i kowariancja przez liczbę pozycji: opisujemy zebrane pozycje.',
    },
    {
      title: 'Odległość Mahalanobisa na podłodze (x i z) wzorem słownym',
      code: `WITH stan AS (
  SELECT
    AVG(x) AS sr_x, AVG(z) AS sr_z,
    STDDEV_POP(x) AS sd_x, STDDEV_POP(z) AS sd_z,
    CORR(x, z) AS kor
  FROM \`projekt.stacja.probki_pozycji\`
  WHERE strefa = 'warsztat'
),
wyniki_z AS (
  SELECT
    p.sesja_id, p.czas,
    (p.x - s.sr_x) / s.sd_x AS zx,
    (p.z - s.sr_z) / s.sd_z AS zz,
    s.kor
  FROM \`projekt.stacja.probki_pozycji\` AS p
  CROSS JOIN stan AS s
  WHERE p.strefa = 'warsztat'
)
SELECT
  sesja_id, czas,
  (POW(zx, 2) - 2 * kor * zx * zz + POW(zz, 2)) / (1 - POW(kor, 2)) AS kwadrat_odleglosci
FROM wyniki_z
WHERE (POW(zx, 2) - 2 * kor * zx * zz + POW(zz, 2)) / (1 - POW(kor, 2)) > 5.99  -- granica 95% dla 2 wymiarów
ORDER BY kwadrat_odleglosci DESC;`,
      note: 'Dla trzech wymiarów macierz odwracamy w Pythonie (granica 95% kwadratu odległości: 7,81).',
    },
  ],
  links: [
    { label: 'Wynik z i odporne miary', lessonId: '1.6' },
    { label: 'Korelacja', lessonId: '1.10' },
    { label: 'Korelacja rangowa', lessonId: '1.11' },
    { label: 'Elipsoida rozrzutu i woksele', lessonId: '1.15' },
    { label: 'Rozkład łączny, brzegowy i warunkowy', lessonId: '2.13' },
    { label: 'Rozkład normalny', lessonId: '3.9' },
    { label: 'Rozkłady t, chi-kwadrat i F', lessonId: '3.16' },
    { label: 'Mieszanki', lessonId: '3.17' },
    { label: 'Test permutacyjny zależności', lessonId: '8.F3' },
    { label: 'Test Hotellinga i odległość energetyczna', lessonId: '8.H7' },
    { label: 'Regresja liniowa', lessonId: '9.1' },
    { label: 'Mapy gęstości', lessonId: '12.2' },
    { label: 'Jakość danych', lessonId: '12.11' },
  ],
};
