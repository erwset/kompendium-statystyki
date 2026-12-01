/**
 * Ściąga 4.17. Fragmenty Pythona uruchomiono w tej postaci (numpy 2, scipy ≥ 1.11, ziarno 7); notatki
 * podają ich prawdziwy wydruk. SQL sprawdzony pod składnię BigQuery (lokalnie nie da się go uruchomić).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ACCEPT, BINS, CONE, HALF, MIDDLE_FRAC, N, R, anglesCapFrac, capFrac, cosDeg } from './model';

const COS_TXT = fmtFixed(cosDeg(CONE), 3);

export const sheet: Sheet = {
  words: [
    { name: 'promień punktu w kuli', formula: 'promień kuli × ∛u', note: `∛u to pierwiastek sześcienny z liczby u z 0–1. Albo odrzucanie z sześcianu: przyjmujemy π / 6 ≈ ${fmtPct(ACCEPT, 1)} rzutów.` },
    { name: 'wysokość losowego kierunku', formula: '2 × u₁ − 1', note: 'Równomiernie od −1 do 1 (twierdzenie Archimedesa o pasie sfery).' },
    { name: 'kąt wokół pionu', formula: '360° × u₂' },
    { name: 'promień poziomy kierunku', formula: '√(1 − wysokość²)', note: 'Kierunek = (promień poziomy × cos kąta, wysokość, promień poziomy × sin kąta).' },
    { name: 'część kierunków w stożku o kącie a wokół osi', formula: '(1 − cos a) / 2', note: `Świetlik ${fmtInt(CONE)}°: (1 − ${COS_TXT}) / 2 ≈ ${fmtPct(capFrac(CONE), 2)}.` },
    { name: 'punkt w trójkącie ABC', formula: 'A + u × (B − A) + v × (C − A)', note: 'Gdy u + v > 1, najpierw u zastąp przez 1 − u, a v przez 1 − v.' },
  ],
  symbols: [
    { tex: 'r = R\\,U^{1/3}', words: 'promień punktu w kuli to promień kuli razy pierwiastek sześcienny z liczby losowej z 0–1' },
    { tex: 'z = 2U_1 - 1,\\quad \\varphi = 2\\pi U_2', words: 'wysokość równomiernie od −1 do 1, kąt wokół osi równomiernie' },
    { tex: '\\Omega / 4\\pi = (1 - \\cos\\alpha)/2', words: 'kąt bryłowy stożka jako część pełnej sfery (α — kąt stożka)' },
    { tex: 'P = A + U(B - A) + V(C - A)', words: 'punkt w trójkącie z dwóch liczb losowych U, V (z odbiciem, gdy U + V > 1)' },
  ],
  english: [
    { pl: 'losowy kierunek', en: 'random (isotropic) direction' },
    { pl: 'punkt na sferze', en: 'uniform point on the sphere' },
    { pl: 'kąt bryłowy', en: 'solid angle' },
    { pl: 'twierdzenie Archimedesa o pasie sfery', en: "Archimedes' hat-box theorem" },
    { pl: 'punkt w trójkącie', en: 'uniform point in a triangle (barycentric sampling)' },
    { pl: 'siatka nawigacyjna', en: 'navigation mesh' },
  ],
  python: [
    {
      title: 'Losowe kierunki i ich sprawdzenie',
      code: `import numpy as np

rng = np.random.default_rng(7)
n = ${N}
v = rng.normal(size=(n, 3))
v /= np.linalg.norm(v, axis=1, keepdims=True)
print(np.histogram(v[:, 2], bins=10, range=(-1, 1))[0])
print(np.mean(v[:, 2] > np.cos(np.radians(${CONE}))))`,
      note: `Wydruk: słupki [189 200 184 202 208 187 216 190 230 194] — równe co do losowego rozrzutu; udział w stożku ${fmtInt(CONE)}° to 0,069 (z rachunku ${fmtFixed(capFrac(CONE), 3)}).`,
    },
    {
      title: `Punkt w kuli o promieniu ${fmtInt(R)} m`,
      code: `import numpy as np

rng = np.random.default_rng(7)
n = ${N}
v = rng.normal(size=(n, 3))
v /= np.linalg.norm(v, axis=1, keepdims=True)
p = v * ${R} * rng.random(n)[:, None] ** (1/3)
print(np.mean(np.linalg.norm(p, axis=1) < ${fmtNum(HALF).replace(',', '.')}))`,
      note: `Wydruk: 0,1205 (z rachunku ${fmtFixed((HALF / R) ** 3, 3)} — jedna ósma).`,
    },
    {
      title: 'scipy: gotowy losowy kierunek kontra losowe kąty',
      code: `import numpy as np
from scipy import stats

rng = np.random.default_rng(7)
v = stats.uniform_direction(3).rvs(${N}, random_state=rng)
katy = rng.uniform(0, np.pi, ${N})
print(np.mean(v[:, 2] > np.cos(np.radians(${CONE}))), np.mean(katy < np.radians(${CONE})))`,
      note: `Wydruk: 0,069 i 0,1555 — losowe kąty od bieguna dają ok. ${krotnie(anglesCapFrac(CONE) / capFrac(CONE))} za dużo kierunków w stożku.`,
    },
    {
      title: 'Punkt w trójkącie z odbiciem',
      code: `import numpy as np

rng = np.random.default_rng(7)
A, B, C = np.array([-3.5, 2.2]), np.array([3.5, 2.6]), np.array([0.6, -3.0])
u, v = rng.random(${N}), rng.random(${N})
odbij = u + v > 1
u[odbij], v[odbij] = 1 - u[odbij], 1 - v[odbij]
p = A + u[:, None] * (B - A) + v[:, None] * (C - A)
w = np.column_stack([1 - u - v, u, v])   # wagi wierzchołków
print(np.mean((w < 0.5).all(axis=1)))     # trójkąt środkowy`,
      note: `Wydruk: 0,2565 (z rachunku ${fmtNum(MIDDLE_FRAC)}).`,
    },
  ],
  sql: [
    {
      title: 'Histogram wysokości kierunków patrzenia',
      code: `-- kierunek_z: składowa pionowa wektora jednostkowego (od −1 do 1)
SELECT
  LEAST(CAST(FLOOR((kierunek_z + 1) / 0.2) AS INT64), 9) AS koszyk,
  COUNT(*) AS liczba
FROM \`projekt.stacja.kierunki\`
GROUP BY koszyk
ORDER BY koszyk;`,
      note: `Przy równomiernych kierunkach ${fmtInt(BINS)} koszyków ma podobne liczebności; wysokie skrajne koszyki zdradzają losowanie kątów.`,
    },
    {
      title: `Udział kierunków w świetliku ${fmtInt(CONE)}°`,
      code: `SELECT
  COUNTIF(kierunek_z > COS(${CONE} * ACOS(-1) / 180)) / COUNT(*) AS udzial
FROM \`projekt.stacja.kierunki\`;`,
      note: `Przy równomiernych kierunkach ok. ${fmtFixed(capFrac(CONE), 3)}.`,
    },
  ],
  links: [
    { label: 'Prawdopodobieństwo geometryczne', lessonId: '2.12' },
    { label: 'Dlaczego LCG zawodzi: płaszczyzny', lessonId: '4.5' },
    { label: 'Z bitów na liczbę z zakresu', lessonId: '4.13' },
    { label: 'Z jednostajnego na dowolny rozkład', lessonId: '4.16' },
    { label: 'Ciągi o niskiej rozbieżności i szum niebieski', lessonId: '4.18' },
    { label: 'Próbkowanie w przestrzeni 3D', lessonId: '5.17' },
    { label: 'Monte Carlo', lessonId: '5.24' },
    { label: 'Kierunki', lessonId: '12.9' },
  ],
};
