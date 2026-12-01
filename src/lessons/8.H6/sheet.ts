/**
 * Lekcja 8.H6 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python uruchomiony (wydruk w `note`); SQL dla BigQuery przejrzany.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { AFTER, BEFORE, RESAMPLES, colSums, exact, totalOf } from './model';

const ABS = colSums(AFTER).reduce((a, v, k) => a + Math.abs(v - colSums(BEFORE)[k]), 0);
const SUM_PCT = (100 * ABS) / totalOf(BEFORE);
const rows = (g: readonly (readonly number[])[]): string => g.map((r) => `[${r.join(', ')}]`).join(', ');

export const sheet: CardSheetSpec = {
  words: [
    { name: 'udział komórki', formula: 'próbki w komórce / wszystkie próbki grupy', note: 'Przy różnie długich sesjach: średnia z udziałów sesji (każda sesja waży tyle samo).' },
    { name: 'przesunięty ruch', formula: 'połowa sumy |udział po − udział przed|', note: `Dane kroków: 0,5 × ${fmtFixed(SUM_PCT, 1)} = ${fmtFixed(SUM_PCT / 2, 1)}%. Czytanie: tyle procent czasu trzeba przestawić, żeby jedna mapa stała się drugą.` },
    { name: 'p z tasowania sesji', formula: '(tasowania sesji co najmniej tak skrajne + 1) / (tasowania + 1)' },
    { name: 'p strefy z poprawką maksimum', formula: 'odsetek tasowań, w których największa |różnica| na mapie ≥ |różnica strefy|' },
    { name: 'masa skupiska', formula: 'suma |różnic| sąsiadujących komórek ponad progiem (tego samego znaku)' },
    { name: 'p skupiska', formula: 'odsetek tasowań, w których największa masa skupiska na mapie ≥ masa tego skupiska' },
  ],
  symbols: [
    { tex: 'TV = \\tfrac{1}{2} \\sum_k \\lvert p_k^{\\text{po}} - p_k^{\\text{przed}} \\rvert', words: 'TV — przesunięty ruch („całkowita zmienność”, total variation distance); p_k — udział komórki k w mapie grupy; Σ — suma po wszystkich komórkach' },
  ],
  english: [
    { pl: 'mapa udziałów', en: 'normalized density map' },
    { pl: 'przesunięty ruch', en: 'total variation distance' },
    { pl: 'poprawka maksimum', en: 'max-statistic (maxT) correction' },
    { pl: 'poprawka skupiskowa', en: 'cluster-based permutation correction' },
    { pl: 'masa skupiska', en: 'cluster mass' },
    { pl: 'tasowanie sesji', en: 'permutation of sessions (cluster-level permutation)' },
  ],
  python: [
    {
      title: 'Przesunięty ruch, tasowanie sesji i poprawka maksimum',
      code: [
        'import numpy as np',
        '',
        `przed = np.array([${rows(BEFORE)}])`,
        `po = np.array([${rows(AFTER)}])`,
        'counts = np.vstack([przed, po])                     # wiersz = sesja, kolumny: hol, galeria, warsztat, taras, tunel, arena',
        'S = counts / counts.sum(1, keepdims=True)           # udziały każdej sesji',
        'lab = np.r_[np.zeros(12, bool), np.ones(12, bool)]  # True = sesja po wdrożeniu',
        '',
        'def roznice(lab):',
        '    return S[lab].mean(0) - S[~lab].mean(0)          # mapa po − mapa przed',
        '',
        'def tv(lab):',
        '    return 0.5 * np.abs(roznice(lab)).sum()          # przesunięty ruch',
        '',
        'rng = np.random.default_rng(1)',
        `tasowania = [rng.permutation(lab) for _ in range(${RESAMPLES})]   # całe sesje zamieniają etykiety`,
        'obs = tv(lab)',
        'perm = np.array([tv(l) for l in tasowania])',
        'p = ((perm >= obs - 1e-12).sum() + 1) / (len(perm) + 1)',
        'print(round(obs, 4), round(perm.mean(), 3), round(p, 4))',
        '',
        '# poprawka maksimum: w każdym tasowaniu największa |różnica| z sześciu stref',
        'd = roznice(lab)',
        'mx = np.array([np.abs(roznice(l)).max() for l in tasowania])',
        'p_max = ((mx[:, None] >= np.abs(d) - 1e-12).sum(0) + 1) / (len(mx) + 1)',
        'print(np.round(100 * d, 1), np.round(p_max, 3))',
      ].join('\n'),
      note: `Wydruk: przesunięty ruch 0,1431, średnia tasowań 0,08, p = 0,0155; różnice stref (pp) 2,5 / −11,9 / −1,1 / 10,4 / −1,2 / 1,4; p z poprawką maksimum 0,962 / 0,004 / 0,998 / 0,022 / 0,998 / 0,996. Inne ziarno daje trochę inne p z tasowań; wszystkie ${fmtInt(exact().splits)} podziałów — itertools.combinations(range(24), 12).`,
    },
    {
      title: 'Poprawka skupiskowa: największa masa skupiska na siatce',
      code: [
        'import numpy as np',
        'from scipy import ndimage',
        '',
        'def najwieksza_masa(d_siatka, prog=0.01):',
        '    best = 0.0',
        '    for czesc in (d_siatka >= prog, d_siatka <= -prog):  # osobno wzrost i ubytek',
        '        etykiety, n = ndimage.label(czesc)               # sąsiedzi przez ścianę',
        '        if n:',
        '            best = max(best, ndimage.sum(np.abs(d_siatka), etykiety, range(1, n + 1)).max())',
        '    return best',
        '',
        '# Taras 5 × 3 komórek (od północy), różnice udziałów po − przed jako ułamki',
        'taras = np.array([[0.2, 0.1, 0.0], [0.1, -0.3, 0.2], [0.4, 0.1, 0.3], [1.2, 0.9, 1.1], [2.6, 2.3, 2.4]]) / 100',
        'print(round(100 * najwieksza_masa(taras), 2))',
      ].join('\n'),
      note: 'Wydruk: 9,6 (pięć komórek południowego końca, w punktach procentowych). W tasowaniu liczymy najwieksza_masa dla każdego podziału sesji i porównujemy z masą skupiska z danych.',
    },
  ],
  sql: [
    {
      title: 'Mapy udziałów: średnia z udziałów sesji (z zerami)',
      code: [
        'WITH sesje AS (',
        '  SELECT sesja_id, build',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE build IN ('1.5', '1.6')",
        '),',
        'siatka AS (   -- każda sesja × każda strefa, żeby strefy bez próbek dostały zero',
        '  SELECT s.sesja_id, s.build, st AS strefa',
        '  FROM sesje AS s',
        "  CROSS JOIN UNNEST(['hol', 'galeria', 'warsztat', 'taras', 'tunel', 'arena']) AS st",
        '),',
        'liczby AS (',
        '  SELECT sesja_id, strefa, COUNT(*) AS probki',
        '  FROM `projekt.stacja.probki_pozycji`',
        '  WHERE sesja_id IN (SELECT sesja_id FROM sesje)',
        '  GROUP BY sesja_id, strefa',
        '),',
        'udzialy AS (',
        '  SELECT g.sesja_id, g.build, g.strefa,',
        '         COALESCE(l.probki, 0) / SUM(COALESCE(l.probki, 0)) OVER (PARTITION BY g.sesja_id) AS udzial',
        '  FROM siatka AS g',
        '  LEFT JOIN liczby AS l USING (sesja_id, strefa)',
        ')',
        'SELECT build, strefa, AVG(udzial) AS udzial_mapy, COUNT(DISTINCT sesja_id) AS sesje',
        'FROM udzialy',
        'GROUP BY build, strefa',
        'ORDER BY strefa, build;',
      ].join('\n'),
      note: 'Tabelę udziałów sesji (udzialy) eksportuj do Pythona — tam tasujemy całe sesje. Tasowanie w SQL (ROW_NUMBER po FARM_FINGERPRINT dla każdego tasowania) jest kosztowne i ma sens tylko dla małych tabel.',
    },
    {
      title: 'Przesunięty ruch z dwóch map',
      code: [
        '-- mapy z poprzedniego zapytania zapisane jako tabela',
        'SELECT 0.5 * SUM(ABS(po.udzial_mapy - przed.udzial_mapy)) AS przesuniety_ruch',
        'FROM `projekt.stacja.mapy_udzialow` AS przed',
        'JOIN `projekt.stacja.mapy_udzialow` AS po USING (strefa)',
        "WHERE przed.build = '1.5' AND po.build = '1.6';",
      ].join('\n'),
    },
  ],
  links: [
    { label: 'tasowanie etykiet i wartość p', lessonId: '7.1' },
    { label: 'próbki jednej sesji są do siebie podobne', lessonId: '5.8' },
    { label: 'wiele porównań', lessonId: '7.8' },
    { label: 'mapy gęstości i woksele', lessonId: '1.15' },
    { label: 'zależne próbki z jednej sesji', lessonId: '12.1' },
    { label: 'mapy gęstości w praktyce', lessonId: '12.2' },
    { label: 'iloraz map i ekspozycja', lessonId: '12.4' },
    { label: 'porównania przed i po w kohortach', lessonId: '11.11' },
  ],
};
