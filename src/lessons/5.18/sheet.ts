/** Lekcja 5.18 — ściąga: wzory słowne, symbole, PL–EN, Python (numpy, scipy) i SQL (BigQuery), odnośniki. */
import { fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BG_COUNT, SMALL, VOLUME, bgPerM3, meanPerVoxel } from './model';

const f = (x: number): string => fmtNum(x, 3);

export const sheet: Sheet = {
  words: [
    { name: 'średnio w wokselu', formula: 'zdarzenia / objętość obszaru × objętość woksela', note: `Tło: ${fmtInt(BG_COUNT)} / ${fmtInt(VOLUME)} = ${f(bgPerM3())} na m³; woksel ${f(SMALL)} m: ${f(bgPerM3())} × ${f(SMALL ** 3)} = ${f(meanPerVoxel(SMALL))}.` },
    { name: 'gęstość z poprawką na brzeg', formula: 'zdarzenia w wokselu / objętość woksela wewnątrz strefy', note: `Woksel w połowie poza strefą z ${fmtInt(bgPerM3() / 2)} zdarzeniem: ${fmtInt(bgPerM3() / 2)} / ${f(0.5)} = ${f(bgPerM3())} na m³.` },
    { name: 'szansa, że największy z N wokseli ma co najmniej k', formula: '1 − (szansa, że woksel ma najwyżej k − 1) do potęgi N', note: 'Z tego typowe maksimum tła: mediana i wartość 95%.' },
    { name: 'gorący punkt prawdziwy', formula: 'ponad typowym maksimum tła przy dwóch rozmiarach woksela i dwóch przesunięciach siatki', note: 'Stosunek do średniej o niczym nie przesądza — rośnie sam, gdy woksel maleje.' },
  ],
  symbols: [
    { tex: '\\lambda', words: 'średnia liczba zdarzeń na m³' },
    { tex: '\\lambda a^3', words: 'średnio w wokselu o boku a' },
    { tex: 'P(\\max \\ge k) = 1 - F(k-1)^N', words: 'szansa, że największy z N wokseli ma co najmniej k; F — dystrybuanta rozkładu Poissona (szansa „najwyżej tyle”)' },
  ],
  english: [
    { pl: 'gorący punkt', en: 'hotspot' },
    { pl: 'problem zmiennej jednostki', en: 'modifiable areal unit problem, MAUP' },
    { pl: 'efekt brzegu', en: 'edge effect' },
    { pl: 'woksel', en: 'voxel' },
    { pl: 'typowe maksimum tła', en: 'expected maximum under the null (background)' },
  ],
  python: [
    {
      title: 'Mapa wokseli przy dwóch rozmiarach i dwóch przesunięciach',
      code: `import numpy as np
from scipy.stats import poisson

rng = np.random.default_rng(7)
tlo = rng.uniform([-4, 0, -10], [10, 2, -4], size=(336, 3))          # 2 na m³
d = rng.normal(size=(40, 3))
d /= np.linalg.norm(d, axis=1, keepdims=True)
skupisko = np.array([6, 0.5, -7]) + 0.5 * np.cbrt(rng.uniform(size=(40, 1))) * d
xyz = np.vstack([tlo, skupisko])

def krawedzie(lo, hi, a, s):
    start = lo + s - a if s > 0 else lo                              # przesunięta siatka zaczyna się przed ścianą
    return np.arange(start, hi + a - 1e-9, a)

def mapa(xyz, a, s=0.0):
    bins = [krawedzie(-4, 10, a, s), krawedzie(0, 2, a, 0), krawedzie(-10, -4, a, s)]
    liczby, _ = np.histogramdd(xyz, bins=bins)
    return liczby

def typowe_maksimum(srednia, n_wokseli):
    k, mediana = 0, None
    while True:
        p = poisson.cdf(k, srednia) ** n_wokseli                         # szansa(maks. <= k)
        if mediana is None and p >= 0.5:
            mediana = k
        if p >= 0.95:
            return mediana, k
        k += 1

for a in (0.5, 1, 2):
    srednia = 336 / 168 * a ** 3
    tm = typowe_maksimum(srednia, 168 / a ** 3)
    print(a, int(mapa(xyz, a).max()), int(mapa(xyz, a, a / 2).max()), tm)`,
      note: 'Wydruk (ziarno 7), kolejno: rozmiar, najgorętszy woksel bez przesunięcia, z przesunięciem o pół woksela, typowe maksimum (mediana, 95%). Woksele 0,5 m: 8, 10, (3, 4); 1 m: 15, 42, (7, 8); 2 m: 39, 41, (24, 28). Przy 1 m przesunięcie o pół woksela podnosi najgorętszy woksel z 15 do 42 — to samo skupisko, inne cięcie.',
    },
    {
      title: 'Objętość woksela wewnątrz strefy (poprawka na brzeg)',
      code: `import numpy as np

def wewnatrz(kraw, lo, hi):
    # długość części każdego przedziału, która leży w [lo, hi]
    return np.clip(np.minimum(kraw[1:], hi) - np.maximum(kraw[:-1], lo), 0, None)

a, s = 1.0, 0.5
kx = np.arange(-4 + s - a, 10 + a - 1e-9, a)
ky = np.arange(0, 2 + a - 1e-9, a)
kz = np.arange(-10 + s - a, -4 + a - 1e-9, a)
objetosc = wewnatrz(kx, -4, 10)[:, None, None] * wewnatrz(ky, 0, 2)[None, :, None] * wewnatrz(kz, -10, -4)[None, None, :]
wartosci, ile = np.unique(objetosc, return_counts=True)
print(wartosci, ile)
# gęstość z poprawką = liczby / objetosc  (liczby z np.histogramdd na tych samych krawędziach)`,
      note: 'Wydruk: objętości wewnątrz 0,25; 0,5 i 1 m³ oraz liczby takich wokseli — 8 narożnych, 72 połówkowe, 130 pełnych.',
    },
  ],
  sql: [
    {
      title: 'Liczba przycięć w wokselach (bok @a, przesunięcie @sx, @sz)',
      code: `SELECT
  CAST(FLOOR((x - (-4 + @sx)) / @a) AS INT64) AS i,
  CAST(FLOOR(y / @a) AS INT64) AS j,
  CAST(FLOOR((z - (-10 + @sz)) / @a) AS INT64) AS k,
  COUNT(*) AS n
FROM \`projekt.stacja.zdarzenia\`
WHERE typ = 'przyciecie'
  AND x BETWEEN -4 AND 10 AND y BETWEEN 0 AND 2 AND z BETWEEN -10 AND -4  -- warstwa graczy Areny
GROUP BY i, j, k
ORDER BY n DESC;`,
      note: 'Uruchom dla dwóch rozmiarów @a i dwóch przesunięć (0 i @a / 2). Gorący punkt, który znika przy innym ustawieniu, to szum siatki.',
    },
    {
      title: 'Typowe maksimum tła: ile wokseli przekracza próg',
      code: `WITH woksele AS (
  SELECT
    CAST(FLOOR((x + 4) / 0.5) AS INT64) AS i,
    CAST(FLOOR(y / 0.5) AS INT64) AS j,
    CAST(FLOOR((z + 10) / 0.5) AS INT64) AS k,
    COUNT(*) AS n
  FROM \`projekt.stacja.zdarzenia\`
  WHERE typ = 'przyciecie'
    AND x BETWEEN -4 AND 10 AND y BETWEEN 0 AND 2 AND z BETWEEN -10 AND -4
  GROUP BY i, j, k
)
SELECT COUNTIF(n > 3) AS ponad_typowe_maksimum, MAX(n) AS najwiekszy
FROM woksele;`,
      note: 'Próg 3 to typowe maksimum tła dla wokseli 0,5 m przy 2 przycięciach na m³ (policz go w Pythonie dla swojej średniej i liczby wokseli).',
    },
  ],
  links: [
    { label: 'Histogram i szerokość koszyka', lessonId: '0.4' },
    { label: 'Mapy gęstości w 3D', lessonId: '1.15' },
    { label: 'Proces Poissona w przestrzeni', lessonId: '3.6' },
    { label: 'Próbkowanie w przestrzeni 3D', lessonId: '5.17' },
    { label: 'Autokorelacja przestrzenna', lessonId: '5.19' },
    { label: 'Wiele porównań naraz', lessonId: '7.8' },
    { label: 'Mapy i normalizacja', lessonId: '12.2' },
    { label: 'Skupiska w przestrzeni', lessonId: '12.7' },
  ],
};
