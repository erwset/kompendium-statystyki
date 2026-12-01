/**
 * Lekcja 8.H4 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python uruchomiony (wydruk w `note`); SQL dla BigQuery przejrzany.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { CELLS } from './model';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'odchylenie', formula: 'wartość − średnia całej mapy' },
    { name: 'średnia sąsiadów', formula: 'suma wartości sąsiadów / liczba sąsiadów' },
    { name: 'I Morana', formula: 'suma (odchylenie × średnie odchylenie sąsiadów) / suma kwadratów odchyleń', note: 'To nachylenie prostej przez zero na wykresie Morana. Dodatnie — sąsiedzi podobni; bliskie zera — przypadek; ujemne — sąsiedzi przeciwni.' },
    { name: 'I bez związku', formula: '−1 / (liczba miejsc − 1)', note: `Środek tasowań; przy ${fmtInt(CELLS)} wokselach ${fmtFixed(-1 / (CELLS - 1), 3)}.` },
    { name: 'z', formula: '(I − I bez związku) / odchylenie I przy tasowaniu' },
    { name: 'wartość p z tasowań', formula: '(tasowania z I co najmniej tak daleko od środka + 1) / (tasowania + 1)' },
    { name: 'efektywna liczebność (górna granica)', formula: 'liczba miejsc × (1 − I) / (1 + I)', note: 'Skrót z lekcji 10.2 dla szeregu czasowego. Na siatce 2D/3D (więcej sąsiadów) zawyża liczbę niezależnych miejsc, czasem kilkakrotnie: traktuj go jako „co najwyżej”. Dokładniej: liczba miejsc² / suma korelacji wszystkich par miejsc (lekcja 5.19).' },
  ],
  symbols: [
    {
      tex: 'I = \\dfrac{n}{S_0} \\cdot \\dfrac{\\sum_i \\sum_j w_{ij} z_i z_j}{\\sum_i z_i^2}',
      words: 'z_i — odchylenie miejsca i od średniej; w_ij — waga pary (tu 1 / liczba sąsiadów miejsca i, 0 dla nie-sąsiadów); S₀ — suma wszystkich wag (tu równa liczbie miejsc n, więc ułamek n / S₀ = 1)',
    },
    { tex: 'E(I) = -\\dfrac{1}{n-1}', words: 'średnie I przy przypadkowym ułożeniu wartości; n — liczba miejsc' },
  ],
  english: [
    { pl: 'I Morana', en: "Moran's I" },
    { pl: 'sąsiedztwo (macierz wag)', en: 'spatial weights matrix' },
    { pl: 'średnia sąsiadów', en: 'spatial lag' },
    { pl: 'wykres Morana', en: 'Moran scatterplot' },
    { pl: 'autokorelacja przestrzenna', en: 'spatial autocorrelation' },
  ],
  python: [
    {
      title: 'I Morana na siatce wokseli i tasowanie',
      code: [
        'import numpy as np',
        '',
        '# średni czas klatki w 63 wokselach Areny: warstwy od podłogi, w warstwie wiersze z, w wierszu kolumny x',
        'x = np.array([',
        '    14.1, 13.4, 16.9, 17.3, 17.6, 17.4, 18.6, 15.6, 17.0, 16.7, 16.1, 17.3, 19.7, 20.3, 15.1, 15.9, 15.7, 14.8, 14.9, 17.9, 17.8,',
        '    14.8, 14.4, 16.4, 16.7, 16.6, 16.2, 16.1, 16.8, 15.4, 17.5, 15.9, 15.6, 17.8, 17.7, 15.8, 17.2, 16.7, 18.5, 16.6, 17.4, 17.0,',
        '    12.8, 14.7, 15.0, 15.7, 15.9, 15.4, 18.4, 12.9, 15.2, 16.6, 16.9, 15.8, 15.7, 18.7, 17.4, 15.9, 16.0, 16.1, 15.2, 16.3, 17.4])',
        'iy, iz, ix = np.unravel_index(np.arange(63), (3, 3, 7))   # ta sama kolejność co w danych',
        'c = np.c_[ix, iy, iz]',
        '',
        'W = (np.abs(c[:, None, :] - c[None, :, :]).sum(2) == 1).astype(float)  # wspólna ściana',
        'W /= W.sum(1, keepdims=True)                                           # waga = 1 / liczba sąsiadów',
        'z = x - x.mean()',
        'I = z @ W @ z / (z @ z)',
        '',
        'rng = np.random.default_rng(1)',
        'perm = [rng.permutation(z) for _ in range(9999)]',
        'I_perm = np.array([q @ W @ q / (q @ q) for q in perm])',
        'p = ((np.abs(I_perm + 1/62) >= abs(I + 1/62)).sum() + 1) / (len(perm) + 1)',
        'print(round(I, 3), round(I_perm.mean(), 3), round(I_perm.std(), 3), p)',
      ].join('\n'),
      note: 'Wydruk: I = 0,452; średnie I z tasowań −0,016, ich odchylenie 0,082; p = 0,0001. Gotowe narzędzia: pakiety libpysal (wagi, np. lat2W dla siatki 2D) i esda (esda.Moran(x, w).p_sim).',
    },
  ],
  sql: [
    {
      title: 'I Morana w BigQuery: siatka połączona sama ze sobą',
      code: [
        '-- woksele 2 m w Arenie (x od −4, y od 0, z od −10); tasowania liczymy już w Pythonie',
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
        'm AS (SELECT AVG(wartosc) AS srednia FROM v),',
        's AS (',
        '  SELECT a.wartosc, AVG(b.wartosc) AS srednia_sasiadow',
        '  FROM v AS a',
        '  JOIN v AS b',
        '    ON ABS(a.ix - b.ix) + ABS(a.iy - b.iy) + ABS(a.iz - b.iz) = 1   -- wspólna ściana',
        '  GROUP BY a.ix, a.iy, a.iz, a.wartosc',
        ')',
        'SELECT SUM((s.wartosc - m.srednia) * (s.srednia_sasiadow - m.srednia))',
        '       / SUM(POW(s.wartosc - m.srednia, 2)) AS moran_i',
        'FROM s CROSS JOIN m;',
      ].join('\n'),
      note: 'Każdy woksel z co najmniej jednym sąsiadem pojawia się w s raz, więc mianownik to suma kwadratów odchyleń całej mapy.',
    },
  ],
  links: [
    { label: 'autokorelacja przestrzenna i efektywna liczebność', lessonId: '5.19' },
    { label: 'skrót n × (1 − r) / (1 + r) dla szeregu czasowego', lessonId: '10.2' },
    { label: 'korelacja i wykres punktowy', lessonId: '1.10' },
    { label: 'test Mantela', lessonId: '8.F5' },
    { label: 'gdzie leżą obszary: Gi* Getisa–Orda', lessonId: '8.H5' },
    { label: 'ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'niepewność map', lessonId: '12.3' },
  ],
};
