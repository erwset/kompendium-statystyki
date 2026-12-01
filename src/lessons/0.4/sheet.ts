/** Lekcja 0.4 — ściąga: wzory słowne, symbole, terminy, Python i SQL (BigQuery), odnośniki. */
import { fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { FIXED_RANGE, ORIGIN, PROM_MIN, PROM_PCT, WIDTH } from './model';

const a = String(ORIGIN);
const h = String(WIDTH);

export const sheet: Sheet = {
  words: [
    { name: 'liczba koszyków', formula: '(koniec − początek) / szerokość', note: 'Koniec to pierwsza krawędź nad największą wartością.' },
    { name: 'numer koszyka', formula: 'część całkowita z (wartość − początek) / szerokość, plus 1', note: 'Koszyk obejmuje lewą krawędź, prawej nie; wartość równa ostatniej krawędzi trafia do ostatniego koszyka.' },
    { name: 'lewa krawędź koszyka', formula: 'początek + (numer − 1) × szerokość' },
    { name: 'odsetek w koszyku', formula: 'wartości w koszyku / wszystkie wartości', note: 'Grupy różnej wielkości porównuj w odsetkach, na tych samych koszykach.' },
    {
      name: 'garb według reguły z lekcji',
      formula: `słupek wyższy od sąsiadów, przy którym słupki po obu stronach opadają o co najmniej większą z liczb: ${fmtInt(PROM_MIN)} i ${fmtInt(PROM_PCT)}% najwyższego słupka`,
      note: 'Opadanie liczymy, zanim zacznie się wyższy garb albo koniec wykresu (wybitność szczytu).',
    },
  ],
  symbols: [
    { tex: 'k = \\left\\lfloor \\frac{x - a}{h} \\right\\rfloor', words: 'numer koszyka liczony od zera: część całkowita z wartości x minus początek a, podzielone przez szerokość h; nawiasy ⌊ ⌋ znaczą „część całkowita, w dół”' },
    { tex: 'n_k', words: 'liczba wartości w koszyku k (wysokość słupka)' },
    { tex: '\\frac{n_k}{n}', words: 'odsetek w koszyku k: liczba w koszyku podzielona przez liczbę wszystkich wartości n' },
  ],
  english: [
    { pl: 'histogram', en: 'histogram' },
    { pl: 'koszyk', en: 'bin' },
    { pl: 'szerokość koszyka', en: 'bin width' },
    { pl: 'początek koszyków', en: 'bin origin (anchor)' },
    { pl: 'rozkład', en: 'distribution' },
    { pl: 'garb', en: 'peak, hump' },
    { pl: 'rozkład dwugarbny', en: 'bimodal distribution' },
    { pl: 'szum', en: 'noise' },
  ],
  python: [
    {
      title: 'Histogram: koszyki od początku, aż obejmą największą wartość',
      code: `import numpy as np

rng = np.random.default_rng(7)
# 300 sesji z Areny: 40% słaby sprzęt (25 ms), 60% mocny (16 ms), rozrzut 2,5 ms
x = np.where(rng.random(300) < 0.4, 25.0, 16.0) + 2.5 * rng.standard_normal(300)

poczatek, szerokosc = ${a}, ${h}
krawedzie = np.arange(poczatek, x.max() + szerokosc, szerokosc)  # aż obejmą największą wartość
zliczenia, krawedzie = np.histogram(x, bins=krawedzie)
print(len(zliczenia), "koszyków, razem", zliczenia.sum(), "sesji")

# numer koszyka jednej sesji (liczony od 1) i jego lewa krawędź
numer = int(np.floor((x[0] - poczatek) / szerokosc)) + 1
print(round(x[0], 2), "ms → koszyk", numer, "od", poczatek + (numer - 1) * szerokosc, "ms")

odsetek = zliczenia / zliczenia.sum()  # odsetek w koszyku
# rysunek: import matplotlib.pyplot as plt; plt.hist(x, bins=krawedzie)`,
      note: 'Suma zliczeń równa się liczbie sesji: żadna sesja nie wypadła poza koszyki.',
    },
    {
      title: 'Garby według reguły i sprawdzenie, czy kształt przeżywa inne ustawienia',
      code: `from scipy.signal import find_peaks

def garby(x, poczatek, szerokosc):
    """Liczba garbów: wybitność ≥ ${fmtInt(PROM_MIN)} sesje i ≥ ${fmtInt(PROM_PCT)}% najwyższego słupka."""
    kr = np.arange(poczatek, x.max() + szerokosc, szerokosc)
    n, _ = np.histogram(x, bins=kr)
    c = np.concatenate([[0], n, [0]])  # zera z obu stron: koniec wykresu też jest „dołkiem”
    idx, _ = find_peaks(c, prominence=max(${PROM_MIN}, ${PROM_PCT / 100} * c.max()))
    return len(idx)

for h in [0.25, 0.5, 1, 1.5, 2, 3, 4, 8]:          # szerokości
    print(h, [garby(x, ${a} - h * u, h) for u in (0, 0.25, 0.5, 0.75)])  # początki przesunięte o część koszyka`,
      note: 'Przy wąskich koszykach garbów jest kilka–kilkanaście (szum), przy bardzo szerokich jeden (zatarcie), pośrodku dwa przy każdym początku.',
    },
    {
      title: 'Automatyczne szerokości i wartości spoza zakresu',
      code: `# reguły automatyczne — punkt startowy, nie wyrocznia
print(np.diff(np.histogram_bin_edges(x, bins="fd"))[0])    # reguła Freedmana–Diaconisa
print(np.diff(np.histogram_bin_edges(x, bins="auto"))[0])

# uwaga: przy podanym zakresie numpy po cichu pomija wartości spoza niego
n, _ = np.histogram(np.append(x, [48.0, 61.0]), bins=15, range=(${fmtInt(FIXED_RANGE[0])}, ${fmtInt(FIXED_RANGE[1])}))
print(n.sum(), "z", len(x) + 2)  # dwie sesje z zacięciem zniknęły`,
      note: 'Zawsze policz wartości poza zakresem osobno: (x < początek).sum() i (x >= koniec).sum().',
    },
  ],
  sql: [
    {
      title: 'Histogram w BigQuery: lewa krawędź koszyka przez FLOOR',
      code: `DECLARE poczatek FLOAT64 DEFAULT ${a};
DECLARE szerokosc FLOAT64 DEFAULT ${h};

SELECT
  poczatek + szerokosc * CAST(FLOOR((czas_klatki_ms - poczatek) / szerokosc) AS INT64) AS lewa_krawedz,
  COUNT(*) AS sesje,
  COUNT(*) / SUM(COUNT(*)) OVER () AS odsetek
FROM \`projekt.stacja.sesje\`
WHERE strefa = 'arena'
  AND DATE(czas_startu) =DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY)
GROUP BY lewa_krawedz
ORDER BY lewa_krawedz;`,
      note: 'Koszyki bez sesji nie pojawią się w wyniku — na wykresie trzeba je uzupełnić zerami.',
    },
    {
      title: 'To samo przez RANGE_BUCKET i kontrola wartości spoza zakresu',
      code: `SELECT
  RANGE_BUCKET(czas_klatki_ms, GENERATE_ARRAY(${a}, ${fmtInt(FIXED_RANGE[1])}, ${h})) AS koszyk,  -- 0 = poniżej ${a} ms
  COUNT(*) AS sesje
FROM \`projekt.stacja.sesje\`
WHERE strefa = 'arena'
GROUP BY koszyk
ORDER BY koszyk;

SELECT
  COUNTIF(czas_klatki_ms < ${fmtInt(FIXED_RANGE[0])}) AS ponizej,
  COUNTIF(czas_klatki_ms >= ${fmtInt(FIXED_RANGE[1])}) AS powyzej,
  MAX(czas_klatki_ms) AS najdluzszy
FROM \`projekt.stacja.sesje\`
WHERE strefa = 'arena';`,
      note: 'RANGE_BUCKET zwraca 0 dla wartości poniżej pierwszej krawędzi, a wartości od ostatniej krawędzi w górę dostają numer równy liczbie krawędzi.',
    },
  ],
  links: [
    { label: 'Histogram na osi logarytmicznej (długi ogon)', lessonId: '0.5' },
    { label: 'Wartości odstające', lessonId: '1.6' },
    { label: 'Skąd dwa garby: mieszanka grup', lessonId: '1.7' },
    { label: 'Dystrybuanta: porównanie rozkładów bez koszyków', lessonId: '1.8' },
    { label: 'Od histogramu do gęstości', lessonId: '2.11' },
    { label: 'To samo w 3D: rozmiar woksela', lessonId: '5.18' },
  ],
};
