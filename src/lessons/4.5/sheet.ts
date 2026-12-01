/**
 * Ściąga 4.5. Fragmenty Pythona uruchomiono w tej postaci (numpy, matplotlib); wydruki w notatkach liczone
 * funkcjami z model.ts. SQL sprawdzony pod składnię BigQuery (lokalnie nie da się go uruchomić).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { A, EDGE, EDGE_AZ, H_LEN, H_SUMSQ, M, M_EXP, N_TRIPLES, RANDU_LAT, SPACING_M, planeValues, randuStates } from './model';

const PV = planeValues(RANDU_LAT.h);
const EX = randuStates(6);
/** matplotlib mierzy azymut od osi pierwszej liczby w stronę drugiej — dopełnienie naszego azymutu do 90°. */
const MPL_AZ = 90 - EDGE_AZ;

export const sheet: Sheet = {
  words: [
    { name: 'trzecia liczba RANDU', formula: `(6 × druga − 9 × pierwsza) modulo 2^${M_EXP}`, note: `Przykład: 6 × ${fmtInt(EX[4])} = ${fmtInt(6 * EX[4])}, 9 × ${fmtInt(EX[3])} = ${fmtInt(9 * EX[3])}, a ${fmtInt(6 * EX[4])} − ${fmtInt(9 * EX[3])} = ${fmtInt(EX[5])} — następny stan RANDU.` },
    { name: '9 × pierwsza − 6 × druga + trzecia (liczby 0–1)', formula: `liczba całkowita od ${fmtInt(PV[0])} do ${fmtInt(PV[PV.length - 1])}`, note: `Każda z ${fmtInt(PV.length)} wartości to jedna płaszczyzna.` },
    { name: 'odstęp płaszczyzn', formula: `krawędź / √(suma kwadratów współczynników) = krawędź / √${fmtInt(H_SUMSQ)}`, note: `Sześcian ${fmtInt(EDGE)} m: ${fmtInt(EDGE)} / ${fmtFixed(H_LEN, 2)} ≈ ${fmtFixed(SPACING_M, 2)} m.` },
    { name: 'liczba płaszczyzn w sześcianie', formula: 'suma współczynników bez znaków − 1', note: `RANDU: 9 + 6 + 1 − 1 = ${fmtInt(RANDU_LAT.planes)}.` },
  ],
  symbols: [
    { tex: 'x_{n+2} \\equiv 6x_{n+1} - 9x_n \\pmod{2^{31}}', words: 'każda liczba to 6 razy poprzednia minus 9 razy przedpoprzednia, na zegarze 2^31' },
    { tex: '9u - 6v + w \\in \\mathbb{Z}', words: 'wynik jest liczbą całkowitą (u, v, w — trzy kolejne liczby 0–1)' },
    { tex: 'd = 1 / \\lVert h \\rVert', words: 'odstęp płaszczyzn to jeden przez długość wektora współczynników h = (9, −6, 1)' },
  ],
  english: [
    { pl: 'struktura kratowa', en: 'lattice structure' },
    { pl: 'płaszczyzny', en: 'hyperplanes' },
    { pl: 'test widmowy (szukanie najkrótszego wektora)', en: 'spectral test' },
    { pl: 'trójki kolejnych liczb', en: 'overlapping 3-tuples' },
    { pl: 'RANDU', en: 'RANDU' },
  ],
  python: [
    {
      title: `Zależność RANDU na ${fmtInt(N_TRIPLES)} trójkach`,
      code: `import numpy as np

x = [1]
for _ in range(${N_TRIPLES + 1}):
    x.append(${A} * x[-1] % 2**${M_EXP})
a, b, c = np.array(x[:-2]), np.array(x[1:-1]), np.array(x[2:])
print(len(a), np.all((9 * a - 6 * b + c) % 2**${M_EXP} == 0))

u = np.array(x) / 2**${M_EXP}
t = np.stack([u[:-2], u[1:-1], u[2:]], axis=1)
k = np.round(9 * t[:, 0] - 6 * t[:, 1] + t[:, 2])
print(np.unique(k).astype(int))`,
      note: `Wypisuje „${N_TRIPLES} True”, a potem ${fmtInt(PV.length)} wartości od ${fmtInt(PV[0])} do ${fmtInt(PV[PV.length - 1])}. Liczby całkowite sprawdzamy na stanach (bez zaokrągleń), a numery płaszczyzn — na liczbach 0–1.`,
    },
    {
      title: 'Wykres 3D w widoku wzdłuż płaszczyzn',
      code: `import numpy as np
import matplotlib.pyplot as plt

x = [1]
for _ in range(${N_TRIPLES + 1}):
    x.append(${A} * x[-1] % 2**${M_EXP})
u = np.array(x) / 2**${M_EXP}

ax = plt.figure().add_subplot(projection='3d', proj_type='ortho')
ax.scatter(u[:-2], u[1:-1], u[2:], s=2)
ax.set_xlabel('pierwsza'); ax.set_ylabel('druga'); ax.set_zlabel('trzecia')
ax.view_init(elev=0, azim=${fmtNum(MPL_AZ, 1).replace(',', '.')})
plt.show()`,
      note: `Widać ${fmtInt(RANDU_LAT.planes)} ukośnych kresek. matplotlib liczy azymut od osi pierwszej liczby, a lekcja od osi drugiej: 90° − ${fmtNum(EDGE_AZ, 1)}° = ${fmtNum(MPL_AZ, 1)}°. Zmień azim, a kreski się rozmyją.`,
    },
  ],
  sql: [
    {
      title: 'Czy wyniki symulatora spełniają zależność RANDU',
      code: `SELECT
  n,
  x,
  MOD(6 * LAG(x, 1) OVER w - 9 * LAG(x, 2) OVER w - x, ${M}) = 0 AS zgodna_z_randu
FROM \`projekt.stacja.wyniki_symulatora\`
WINDOW w AS (ORDER BY n)
ORDER BY n;`,
      note: `n — numer kolejnej liczby, x — stan (0 … ${fmtInt(M - 1)}). Iloczyny są mniejsze niż 2^35, więc mieszczą się w INT64. Dwa pierwsze wiersze dają NULL — nie mają poprzedników.`,
    },
    {
      title: 'Jaki odsetek trójek spełnia zależność',
      code: `SELECT
  COUNTIF(zgodna) / COUNT(zgodna) AS odsetek_zgodnych
FROM (
  SELECT
    MOD(6 * LAG(x, 1) OVER w - 9 * LAG(x, 2) OVER w - x, ${M}) = 0 AS zgodna
  FROM \`projekt.stacja.wyniki_symulatora\`
  WINDOW w AS (ORDER BY n)
);`,
      note: '`COUNT(zgodna)` pomija wiersze z NULL. Dla RANDU wynik to 1 (każda trójka); dla dobrego generatora praktycznie 0.',
    },
  ],
  links: [
    { label: 'Generator liniowy kongruencyjny i pełny okres', lessonId: '4.4' },
    { label: 'PCG: LCG z mieszaniem wyjścia', lessonId: '4.11' },
    { label: 'Jak się bada generator', lessonId: '4.19' },
    { label: 'Próbkowanie w przestrzeni 3D', lessonId: '5.17' },
    { label: 'Monte Carlo', lessonId: '5.24' },
  ],
};
