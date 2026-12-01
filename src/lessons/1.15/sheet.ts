/**
 * Lekcja 1.15 — ściąga: wzory słowne, symbole, terminy PL–EN, Python (numpy, scipy) i SQL (BigQuery), odnośniki.
 *
 * Python: trzy fragmenty — pierwszy tworzy próbki (te same skupiska co w lekcji, generator numpy z ziarnem 1),
 * kolejne z niego korzystają. Kod uruchomiony w tej postaci (numpy 2, scipy 1). Stałe (środki, odchylenia,
 * liczby próbek, granice Areny, boki wokseli, szerokość wygładzania) wstawiane z model.ts.
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany: próbki w `projekt.stacja.probki_pozycji`
 * (kolumny `sesja`, `strefa` jak w lekcjach 0.3 i 2.12, pozycja w `x`, `y`, `z` w metrach). Bez C#.
 */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ARENA, ARENA_SIZE, BALCONY_CLUSTER, BALCONY_FLOOR, BW_DEFAULT, FLOOR_CLUSTER, GRID_STEP, N, PEAK_SHARE, TYPICAL_BW, VOX_MAIN, VOX_SMALL, balconyCount, defaultCloud, voxels, DEFAULT_CLOUD, trueCentroid } from './model';

/** Średnio próbek w zajętym małym wokselu w przebiegu domyślnym. */
const DEF_SMALL_CLOUD = defaultCloud();
const DEF_AVG_SMALL = DEF_SMALL_CLOUD.length / 3 / voxels(DEF_SMALL_CLOUD, VOX_SMALL).occupied;

/** Liczba w kodzie: kropka dziesiętna, bez zbędnych zer. */
const c = (x: number): string => String(Math.round(x * 1e6) / 1e6);
const vec = (v: ArrayLike<number>): string => `[${Array.from(v, c).join(', ')}]`;
/** „x + 4” albo „x - 2” — przesunięcie do narożnika Areny. */
const shift = (name: string, lo: number): string => (lo === 0 ? name : lo < 0 ? `(${name} + ${c(-lo)})` : `(${name} - ${c(lo)})`);

const NB = balconyCount(DEFAULT_CLOUD);
const NA = N - NB;
const BINS = ARENA_SIZE.map((s) => Math.round(s / VOX_MAIN));
const RANGE = `[${[0, 1, 2].map((d) => `(${c(ARENA.min[d])}, ${c(ARENA.max[d])})`).join(', ')}]`;
const C = trueCentroid();
const VOX_COUNT = BINS[0] * BINS[1] * BINS[2];

const PY_DATA = [
  'import numpy as np',
  '',
  'rng = np.random.default_rng(1)',
  `A = rng.normal(${vec(FLOOR_CLUSTER.center)}, ${vec(FLOOR_CLUSTER.sd)}, size=(${NA}, 3))  # podłoga przy wejściu`,
  `B = rng.normal(${vec(BALCONY_CLUSTER.center)}, ${vec(BALCONY_CLUSTER.sd)}, size=(${NB}, 3))  # balkon`,
  'P = np.vstack([A, B])  # kolumny: x, y (wysokość), z',
  '',
  'print("środek ciężkości:", P.mean(axis=0).round(2))',
  'print("odchylenia wzdłuż osi:", P.std(axis=0, ddof=1).round(2))',
  'wariancje, kierunki = np.linalg.eigh(np.cov(P.T))  # rosnąco',
  'print("osie elipsoidy (odchylenia):", np.sqrt(wariancje[::-1]).round(2))',
  'print("kierunek najdłuższej osi:", kierunki[:, -1].round(2))',
].join('\n');

const PY_VOXELS = [
  '# P z poprzedniego fragmentu',
  `liczby, _ = np.histogramdd(P, bins=(${BINS.join(', ')}), range=${RANGE})`,
  'zajete = liczby[liczby > 0]',
  'print("zajęte woksele:", zajete.size, "z", liczby.size)',
  'print("średnio próbek w zajętym:", round(len(P) / zajete.size, 1))',
  'print("odsetek pojedynczych:", round((zajete == 1).mean(), 2))',
].join('\n');

const PY_KDE = [
  '# P z pierwszego fragmentu',
  'from scipy.ndimage import maximum_filter',
  '',
  `h = ${c(BW_DEFAULT)}  # szerokość wygładzania w metrach`,
  `osie = [np.arange(${c(ARENA.min[0])}, ${c(ARENA.max[0] + GRID_STEP[0] / 2)}, ${c(GRID_STEP[0])}),`,
  `        np.arange(${c(ARENA.min[1])}, ${c(ARENA.max[1] + GRID_STEP[1] / 2)}, ${c(GRID_STEP[1])}),`,
  `        np.arange(${c(ARENA.min[2])}, ${c(ARENA.max[2] + GRID_STEP[2] / 2)}, ${c(GRID_STEP[2])})]`,
  'wezly = np.stack(np.meshgrid(*osie, indexing="ij"), axis=-1).reshape(-1, 3)',
  'd2 = ((wezly[:, None, :] - P[None, :, :]) ** 2).sum(axis=2)',
  'gestosc = np.exp(-d2 / (2 * h**2)).sum(axis=1) / (len(P) * (2 * np.pi) ** 1.5 * h**3)',
  'g = gestosc.reshape([len(o) for o in osie])',
  `szczyty = (g == maximum_filter(g, size=3, mode="constant")) & (g > ${c(PEAK_SHARE)} * g.max())`,
  'print("skupiska 3D:", szczyty.sum())',
].join('\n');

const AREA = '`projekt.stacja.probki_pozycji`';
/** Bok woksela w SQL z kropką i jednym miejscem („1.0”) — zmień, żeby zmienić bok. */
const VOX_SQL = VOX_MAIN.toFixed(1);

const SQL_CENTER = [
  'SELECT',
  '  COUNT(*) AS probki,',
  '  AVG(x) AS srodek_x, AVG(y) AS srodek_y, AVG(z) AS srodek_z,',
  '  STDDEV_SAMP(x) AS odch_x, STDDEV_SAMP(y) AS odch_y, STDDEV_SAMP(z) AS odch_z,',
  '  COVAR_SAMP(x, y) AS kow_xy, COVAR_SAMP(y, z) AS kow_yz, COVAR_SAMP(x, z) AS kow_xz',
  `FROM ${AREA}`,
  "WHERE strefa = 'arena';",
].join('\n');

const SQL_VOXELS = [
  'SELECT',
  `  CAST(FLOOR(${shift('x', ARENA.min[0])} / ${VOX_SQL}) AS INT64) AS wx,`,
  `  CAST(FLOOR(${shift('y', ARENA.min[1])} / ${VOX_SQL}) AS INT64) AS wy,`,
  `  CAST(FLOOR(${shift('z', ARENA.min[2])} / ${VOX_SQL}) AS INT64) AS wz,`,
  '  COUNT(*) AS probki,',
  '  COUNT(DISTINCT sesja) AS sesje',
  `FROM ${AREA}`,
  "WHERE strefa = 'arena'",
  'GROUP BY wx, wy, wz',
  'ORDER BY probki DESC;',
].join('\n');

const SQL_LEVELS = [
  'SELECT',
  `  COUNTIF(y > ${c(BALCONY_FLOOR)}) / COUNT(*) AS udzial_balkonu`,
  `FROM ${AREA}`,
  "WHERE strefa = 'arena';",
].join('\n');

export const sheet: Sheet = {
  words: [
    { name: 'środek ciężkości', formula: '(średnia x; średnia y; średnia z)', note: `Każda średnia = suma tej współrzędnej / liczba próbek. Może wypaść tam, gdzie nikt nie stoi: w lekcji wysokość ${fmtNum(1 - NB / N, 1)} × ${fmtNum(FLOOR_CLUSTER.center[1], 1)} + ${fmtNum(NB / N, 1)} × ${fmtNum(BALCONY_CLUSTER.center[1], 1)} = ${fmtNum(C[1], 1)} m — w powietrzu.` },
    { name: 'półoś elipsoidy rozrzutu', formula: 'liczba odchyleń × odchylenie wzdłuż osi głównej (osie główne = kierunki największego i najmniejszego rozrzutu)', note: 'Odchylenia wzdłuż osi głównych liczy program z macierzy kowariancji (pierwiastki z wartości własnych). Dwa skupiska wyglądają w niej jak jedno wydłużone.' },
    { name: 'liczba wokseli', formula: '(długość / bok) × (wysokość / bok) × (szerokość / bok)', note: `Arena przy boku ${fmtNum(VOX_MAIN)} m: (${fmtInt(ARENA_SIZE[0])} / ${fmtNum(VOX_MAIN)}) × (${fmtInt(ARENA_SIZE[1])} / ${fmtNum(VOX_MAIN)}) × (${fmtInt(ARENA_SIZE[2])} / ${fmtNum(VOX_MAIN)}) = ${fmtInt(VOX_COUNT)}.` },
    { name: 'średnio próbek w zajętym wokselu', formula: 'liczba próbek / liczba zajętych wokseli', note: `Gdy wychodzi niewiele ponad 1 (w lekcji ${fmtNum(DEF_AVG_SMALL, 1)} przy boku ${fmtNum(VOX_SMALL, 2)} m), większość zajętych wokseli ma jedną próbkę i mapa to szum.` },
    { name: 'gęstość jądrowa w punkcie', formula: 'suma wysokości dzwonków wszystkich próbek w tym punkcie / liczba próbek' },
    { name: 'szerokość wygładzania', formula: 'mniejsza niż ok. połowa odstępu między skupiskami, większa niż odstęp między sąsiednimi próbkami', note: `W lekcji dwa piętra ${fmtNum(BALCONY_CLUSTER.center[1] - FLOOR_CLUSTER.center[1])} m od siebie: dwa skupiska zwykle przy ${fmtNum(TYPICAL_BW[0])}–${fmtNum(TYPICAL_BW[1])} m.` },
  ],
  symbols: [
    { tex: '\\bar{\\mathbf{p}} = \\frac{1}{n}\\sum_{i=1}^{n} \\mathbf{p}_i', words: 'środek ciężkości: suma pozycji wszystkich próbek podzielona przez ich liczbę n; pogrubione p to trzy współrzędne naraz (x, y, z), p z indeksem i to pozycja i-tej próbki' },
    { tex: '\\Sigma', words: 'macierz kowariancji: tabela 3 × 3 — na przekątnej rozrzuty osi x, y, z, poza nią kowariancje par osi. Uwaga: ta sama grecka litera co znak sumy, ale tu stoi sama i znaczy coś innego' },
    { tex: '\\hat{f}(\\mathbf{p}) = \\frac{1}{n h^3}\\sum_{i=1}^{n} K\\left(\\frac{\\mathbf{p} - \\mathbf{p}_i}{h}\\right)', words: 'gęstość jądrowa w punkcie p: daszek nad f znaczy „oszacowanie z danych”; K to dzwonek, h to szerokość wygładzania (h do sześcianu, bo dzwonek rozkłada się w trzech wymiarach); suma po wszystkich próbkach, podzielona przez ich liczbę n' },
  ],
  english: [
    { pl: 'środek ciężkości', en: 'centroid' },
    { pl: 'elipsoida rozrzutu', en: 'covariance (confidence) ellipsoid' },
    { pl: 'macierz kowariancji', en: 'covariance matrix' },
    { pl: 'osie główne', en: 'principal axes' },
    { pl: 'woksel', en: 'voxel' },
    { pl: 'gęstość jądrowa', en: 'kernel density estimate (KDE)' },
    { pl: 'szerokość wygładzania', en: 'bandwidth' },
    { pl: 'mapa ciepła', en: 'heatmap' },
  ],
  python: [
    { title: 'Środek ciężkości i osie elipsoidy', code: PY_DATA, note: `Próbki jak w lekcji: ${fmtInt(NA)} z podłogi i ${fmtInt(NB)} z balkonu. \`np.linalg.eigh\` zwraca wariancje wzdłuż osi głównych rosnąco — pierwiastki to odchylenia. Zwrot kierunku osi jest dowolny: wszystkie współrzędne mogą wyjść z przeciwnym znakiem.` },
    { title: 'Woksele', code: PY_VOXELS, note: `\`histogramdd\` liczy próbki w ${fmtInt(VOX_COUNT)} wokselach o boku ${fmtNum(VOX_MAIN)} m. Zmień \`bins\`, żeby zmienić bok.` },
    {
      title: 'Gęstość jądrowa 3D i liczba skupisk',
      code: PY_KDE,
      note: `Skupisko = węzeł, w którym gęstość jest nie mniejsza niż u sąsiadów (sześcian 3 × 3 × 3 węzłów) i większa niż ${fmtPct(PEAK_SHARE)} najwyższej — jak w lekcji. Gotowe \`scipy.stats.gaussian_kde\` też działa, ale jego \`bw_method\` to mnożnik odchyleń danych, a nie szerokość w metrach; \`sklearn.neighbors.KernelDensity(bandwidth=${c(BW_DEFAULT)})\` bierze metry.`,
    },
  ],
  sql: [
    { title: 'Środek ciężkości, odchylenia i kowariancje', code: SQL_CENTER },
    { title: 'Woksele: próbki i różne sesje', code: SQL_VOXELS, note: '`COUNT(DISTINCT sesja)` mówi, ile różnych sesji przeszło przez woksel (gracz z kilkoma sesjami liczy się kilka razy, lekcja 1.13); `COUNT(*)` mówi, ile czasu spędzono tam razem (pułapka 1). Wygładzanie licz poza SQL, w Pythonie, na tych zliczeniach.' },
    { title: 'Udział czasu na balkonie', code: SQL_LEVELS },
  ],
  links: [
    { label: 'Histogram: koszyki i szum', lessonId: '0.4' },
    { label: 'Kształt rozkładu: dwa garby i średnia między nimi', lessonId: '1.7' },
    { label: 'Dwie zmienne: rozrzut, kowariancja, korelacja', lessonId: '1.10' },
    { label: 'Rozkład normalny wielowymiarowy i jego elipsoida', lessonId: '3.18' },
    { label: 'Próbkowanie w przestrzeni 3D', lessonId: '5.17' },
    { label: 'Rozmiar woksela, przesunięcie siatki i efekt brzegu', lessonId: '5.18' },
    { label: 'Mapy gęstości znormalizowane przez sesje i czas', lessonId: '12.2' },
    { label: 'Niepewność mapy', lessonId: '12.3' },
    { label: 'Porównanie map przed/po', lessonId: '12.4' },
  ],
};
