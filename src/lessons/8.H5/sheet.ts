/**
 * Lekcja 8.H5 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python uruchomiony (wydruk w `note`); SQL dla BigQuery przejrzany.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { ALPHA, CELLS, EXAMPLE, MAIN, RAW_COUNT, BH_COUNT, voxelBox } from './model';

const EX_BOX = (() => {
  const b = voxelBox(EXAMPLE);
  const r = (k: 'x' | 'y' | 'z'): string => `${k} od ${fmtNum(b[k][0])} do ${fmtNum(b[k][1])} m`;
  return `${r('x')}, ${r('y')}, ${r('z')}`;
})();

export const sheet: CardSheetSpec = {
  words: [
    { name: 'suma otoczenia', formula: 'suma wartości woksela i jego sąsiadów' },
    { name: 'oczekiwana suma', formula: 'średnia mapy × liczba w otoczeniu', note: 'Tyle dałoby otoczenie z samych przeciętnych wartości.' },
    {
      name: 'rozrzut sumy',
      formula: 'odchylenie mapy (przez liczbę miejsc) × pierwiastek z ((liczba miejsc × liczba w otoczeniu − liczba w otoczeniu do kwadratu) / (liczba miejsc − 1))',
      note: 'Liczba w otoczeniu liczy też sam woksel; w narożniku jest mniejsza niż w środku.',
    },
    { name: 'Gi*', formula: '(suma otoczenia − oczekiwana suma) / rozrzut sumy', note: 'To wynik z otoczenia: o ile rozrzutów suma przekracza to, co dałaby średnia całej mapy.' },
    { name: 'wartość p', formula: 'pole obu ogonów dzwonu: szansa, że przypadek da Gi* co najmniej tak odległe od zera (w którąkolwiek stronę)' },
    { name: 'poprawka Benjaminiego–Hochberga', formula: `k-tą najmniejszą wartość p porównaj z k × ${fmtNum(ALPHA)} / liczba miejsc; ogłoś wszystko do największego k, które przechodzi`, note: `Na naszej mapie ${fmtCount(RAW_COUNT, 'woksel', 'woksele', 'wokseli')} z p < ${fmtNum(ALPHA)} sprowadza do ${fmtInt(BH_COUNT)}.` },
    { name: 'poprawka Bonferroniego', formula: `${fmtNum(ALPHA)} / liczba miejsc dla każdego miejsca`, note: `Przy ${fmtInt(CELLS)} wokselach próg ${fmtFixed(ALPHA / CELLS, 5)}.` },
  ],
  symbols: [
    {
      tex: 'G_i^* = \\dfrac{\\sum_j w_{ij} x_j - \\bar{x} \\sum_j w_{ij}}{S \\sqrt{\\dfrac{n \\sum_j w_{ij}^2 - \\left(\\sum_j w_{ij}\\right)^2}{n-1}}}',
      words: 'x_j — wartość w miejscu j; w_ij = 1, gdy j należy do otoczenia miejsca i (razem z samym i), inaczej 0, więc suma kwadratów wag równa się sumie wag; x̄ — średnia mapy; S — odchylenie mapy z dzielnikiem n; n — liczba miejsc',
    },
  ],
  english: [
    { pl: 'Gi* Getisa–Orda', en: 'Getis–Ord Gi* statistic' },
    { pl: 'gorący punkt', en: 'hotspot' },
    { pl: 'zimny punkt', en: 'cold spot' },
    { pl: 'otoczenie (razem z samym miejscem)', en: 'neighbourhood (including self)' },
    { pl: 'odsetek fałszywych odkryć', en: 'false discovery rate' },
  ],
  python: [
    {
      title: 'Gi* w 63 wokselach i poprawka Benjaminiego–Hochberga',
      code: [
        'import numpy as np',
        'from scipy.stats import norm, false_discovery_control',
        '',
        '# średni czas klatki w 63 wokselach Areny: warstwy od podłogi, w warstwie wiersze z, w wierszu kolumny x',
        'x = np.array([',
        '    14.1, 13.4, 16.9, 17.3, 17.6, 17.4, 18.6, 15.6, 17.0, 16.7, 16.1, 17.3, 19.7, 20.3, 15.1, 15.9, 15.7, 14.8, 14.9, 17.9, 17.8,',
        '    14.8, 14.4, 16.4, 16.7, 16.6, 16.2, 16.1, 16.8, 15.4, 17.5, 15.9, 15.6, 17.8, 17.7, 15.8, 17.2, 16.7, 18.5, 16.6, 17.4, 17.0,',
        '    12.8, 14.7, 15.0, 15.7, 15.9, 15.4, 18.4, 12.9, 15.2, 16.6, 16.9, 15.8, 15.7, 18.7, 17.4, 15.9, 16.0, 16.1, 15.2, 16.3, 17.4])',
        'iy, iz, ix = np.unravel_index(np.arange(63), (3, 3, 7))',
        'c = np.c_[ix, iy, iz]',
        'n = len(x)',
        '',
        'W = (np.abs(c[:, None, :] - c[None, :, :]).sum(2) == 1).astype(float)   # wspólna ściana',
        'Ws = W + np.eye(n)              # otoczenie = woksel i jego sąsiedzi',
        'Wi = Ws.sum(1)                  # liczba w otoczeniu (wagi 0/1, więc suma kwadratów wag = Wi)',
        'S = x.std()                     # odchylenie mapy z dzielnikiem n',
        'G = (Ws @ x - x.mean() * Wi) / (S * np.sqrt((n * Wi - Wi**2) / (n - 1)))',
        'p = 2 * norm.sf(np.abs(G))      # wartość p dwustronnie, z dzwonu',
        "q = false_discovery_control(p, method='bh')   # poprawione p (Benjamini–Hochberg)",
        '',
        'telebim = 13                    # woksel przy telebimie w tej kolejności danych',
        'print(round(G[telebim], 2), (p < 0.05).sum(), (q < 0.05).sum())',
      ].join('\n'),
      note: `Wydruk: ${fmtFixed(MAIN.z[EXAMPLE], 2)} (Gi* woksela przy telebimie), ${fmtInt(RAW_COUNT)} wokseli z p < ${fmtNum(ALPHA)} bez poprawki, ${fmtInt(BH_COUNT)} po poprawce. To samo da statsmodels.stats.multitest.multipletests(p, method='fdr_bh'); gotowy Gi* z p z tasowań: esda.G_Local(x, w, star=True). Woksel przy telebimie (${EX_BOX}) to w tym zapisie indeks 13 (liczony od zera; Gi* = ${fmtFixed(MAIN.z[EXAMPLE], 2)}); w piaskownicy ma numer ${fmtInt(EXAMPLE + 1)}.`,
    },
  ],
  sql: [
    {
      title: 'Gi* w BigQuery: siatka połączona sama ze sobą',
      code: [
        '-- woksele 2 m w Arenie (x od −4, y od 0, z od −10); wartość p i poprawkę liczymy w Pythonie',
        'WITH v AS (',
        '  SELECT CAST(FLOOR((p.x + 4) / 2) AS INT64) AS ix,',
        '         CAST(FLOOR(p.y / 2) AS INT64) AS iy,',
        '         CAST(FLOOR((p.z + 10) / 2) AS INT64) AS iz,',
        '         AVG(k.czas_klatki_ms) AS wartosc',
        '  FROM `projekt.stacja.klatki` AS k',
        '  JOIN `projekt.stacja.probki_pozycji` AS p USING (sesja_id, czas)',
        "  WHERE k.strefa = 'arena'",
        '  GROUP BY ix, iy, iz',
        '),',
        'm AS (',
        '  SELECT AVG(wartosc) AS mu, STDDEV_POP(wartosc) AS s, COUNT(*) AS n',
        '  FROM v',
        '),',
        'o AS (',
        '  SELECT a.ix, a.iy, a.iz, SUM(b.wartosc) AS suma, COUNT(*) AS k',
        '  FROM v AS a',
        '  JOIN v AS b',
        '    ON ABS(a.ix - b.ix) + ABS(a.iy - b.iy) + ABS(a.iz - b.iz) <= 1   -- woksel i jego sąsiedzi ze wspólną ścianą',
        '  GROUP BY a.ix, a.iy, a.iz',
        ')',
        'SELECT o.ix, o.iy, o.iz,',
        '       (o.suma - m.mu * o.k) / (m.s * SQRT((m.n * o.k - o.k * o.k) / (m.n - 1))) AS gi_star',
        'FROM o CROSS JOIN m',
        'ORDER BY ABS(gi_star) DESC;',
      ].join('\n'),
      note: 'Warunek „<= 1” łapie sam woksel (odległość 0) i sąsiadów ze wspólną ścianą (odległość 1). STDDEV_POP liczy odchylenie przez liczbę wokseli, tak jak wzór Gi*.',
    },
  ],
  links: [
    { label: 'czy wolne klatki mają wolnych sąsiadów: I Morana', lessonId: '8.H4' },
    { label: 'poprawki na wielokrotne porównania', lessonId: '7.8' },
    { label: 'gorące punkty i rozmiar woksela', lessonId: '5.18' },
    { label: 'wynik z', lessonId: '1.6' },
    { label: 'mapy gęstości i normalizacja przez czas obecności', lessonId: '12.2' },
    { label: 'niepewność map', lessonId: '12.3' },
    { label: 'skupiska zdarzeń i model z ekspozycją', lessonId: '12.7' },
  ],
};
