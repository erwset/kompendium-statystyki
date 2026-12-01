/**
 * Lekcja 8.H8 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python uruchomiony (wydruk w komentarzu); SQL dla BigQuery przejrzany (tabela `wejscia` jest przykładowa).
 */
import { fmtFixed } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { DEMO_YAW, DF, DIRS, RANDOM_COEF } from './model';

const list = (k: 0 | 1): string => `[${DIRS.map((d) => String(d[k])).join(', ')}]`;

export const sheet: CardSheetSpec = {
  words: [
    { name: 'składowe strzałki', formula: '(−sinus kąta poziomego × cosinus kąta pionowego; sinus kąta pionowego; −cosinus kąta poziomego × cosinus kąta pionowego)', note: 'Strzałka ma długość 1. Kąt poziomy 0° to „na wprost”, dodatni to w lewo; kąt pionowy dodatni to w górę.' },
    { name: 'suma strzałek', formula: 'suma składowych wszystkich strzałek, osobno dla każdej składowej', note: `Jej kierunek to średni kierunek. Samych kątów nie dodajemy: średnia z ${DEMO_YAW}° i −${DEMO_YAW}° to 0°, a obaj patrzą do tyłu.` },
    { name: 'R̄ (średnia długość wypadkowej)', formula: 'długość sumy / liczba strzałek', note: '1 — wszystkie strzałki wskazują to samo, blisko 0 — strzałki się znoszą.' },
    { name: 'miara testu Rayleigha (3D)', formula: `${DF} × liczba strzałek × R̄²`, note: `Przy całkiem losowych kierunkach ma rozkład chi-kwadrat o ${DF} stopniach swobody (trzy składowe sumy); stąd wartość p.` },
    { name: 'R̄ losowych kierunków (3D)', formula: `około ${fmtFixed(RANDOM_COEF, 2)} / pierwiastek z liczby strzałek`, note: 'Nie zero: przy skończonej liczbie strzałek suma nigdy nie znosi się idealnie.' },
    { name: 'Z (wersja 2D, tylko kąty poziome)', formula: 'liczba strzałek × R̄²', note: 'Tu strzałki mają dwie składowe (cosinus i sinus kąta poziomego).' },
    {
      name: 'wartość p wersji 2D (przybliżenie)',
      formula: 'e do potęgi (pierwiastek z (1 + 4 × liczba strzałek + 4 × (liczba strzałek² − (liczba strzałek × R̄)²)) − (1 + 2 × liczba strzałek))',
      note: 'e to liczba Eulera, 2,718… Wzór Zara; nie wymaga tablic rozkładu.',
    },
  ],
  symbols: [
    { tex: '\\bar R = \\dfrac{\\lVert \\sum_{i=1}^{n} \\mathbf{u}_i \\rVert}{n}', words: 'R̄ — średnia długość wypadkowej; uᵢ — strzałka długości 1 dla kierunku gracza i; |…| — długość; n — liczba strzałek' },
    { tex: '3 n \\bar R^2 \\sim \\chi^2_3', words: 'przy całkiem losowych kierunkach trzy razy liczba strzałek razy R̄² ma rozkład chi-kwadrat o trzech stopniach swobody' },
  ],
  english: [
    { pl: 'wypadkowa', en: 'resultant vector' },
    { pl: 'średnia długość wypadkowej', en: 'mean resultant length' },
    { pl: 'test Rayleigha', en: 'Rayleigh test' },
    { pl: 'dane osiowe', en: 'axial data' },
    { pl: 'średni kierunek', en: 'mean direction' },
  ],
  python: [
    {
      title: 'R̄, miara i wartość p testu Rayleigha w 3D',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        `yaw = np.radians(${list(0)})  # w poziomie, + = w lewo`,
        `pitch = np.radians(${list(1)})  # w pionie, + = w górę`,
        '',
        'u = np.column_stack([-np.sin(yaw) * np.cos(pitch), np.sin(pitch), -np.cos(yaw) * np.cos(pitch)])  # strzałki długości 1',
        'suma = u.sum(0)',
        'n = len(u)',
        'rbar = np.linalg.norm(suma) / n',
        'miara = 3 * n * rbar**2',
        'p = stats.chi2.sf(miara, 3)',
        'print(round(rbar, 3), round(miara, 2), round(p, 4))  # 0.348 10.9 0.0123',
      ].join('\n'),
      note: 'Wydruk w komentarzu na końcu: R̄, miara, p. Średni kierunek to kierunek wektora `suma`.',
    },
    {
      title: 'Wersja 2D (tylko kąty poziome) i dane osiowe',
      code: [
        'import numpy as np',
        '',
        `yaw = np.radians(${list(0)})  # tylko kąty poziome`,
        '',
        'def rayleigh_2d(kat):',
        '    n = len(kat)',
        '    r = np.hypot(np.cos(kat).sum(), np.sin(kat).sum())      # długość sumy strzałek',
        '    z = r**2 / n                                            # Z = liczba strzałek * R̄²',
        '    p = np.exp(np.sqrt(1 + 4*n + 4*(n**2 - r**2)) - (1 + 2*n))',
        '    return r / n, z, min(p, 1)',
        '',
        'print([round(float(x), 3) for x in rayleigh_2d(yaw)])      # [0.306, 2.809, 0.059]',
        'print([round(float(x), 3) for x in rayleigh_2d(2 * yaw)])  # dane osiowe: kąty podwojone',
      ].join('\n'),
      note: 'Wydruk: R̄, Z, p. Drugi wiersz to dane osiowe: `[0.257, 1.981, 0.138]`. Gotowce: `scipy.stats.circmean(yaw)`, `astropy.stats.rayleightest(yaw)` albo `pingouin.circ_rayleigh(yaw)`.',
    },
  ],
  sql: [
    {
      title: 'R̄ i miara testu Rayleigha z jednego kierunku na gracza (p policz w Pythonie)',
      code: [
        'WITH k AS (',
        '  SELECT uzytkownik, yaw_deg, pitch_deg',
        '  FROM `projekt.stacja.wejscia`',
        "  WHERE strefa = 'arena'",
        '  QUALIFY ROW_NUMBER() OVER (PARTITION BY uzytkownik ORDER BY czas) = 1   -- jeden kierunek na gracza',
        '),',
        'u AS (',
        '  SELECT',
        '    -SIN(yaw_deg * ACOS(-1) / 180) * COS(pitch_deg * ACOS(-1) / 180) AS x,',
        '    SIN(pitch_deg * ACOS(-1) / 180) AS y,',
        '    -COS(yaw_deg * ACOS(-1) / 180) * COS(pitch_deg * ACOS(-1) / 180) AS z',
        '  FROM k',
        '),',
        's AS (SELECT COUNT(*) AS n, SUM(x) AS sx, SUM(y) AS sy, SUM(z) AS sz FROM u)',
        'SELECT',
        '  n,',
        '  SQRT(sx * sx + sy * sy + sz * sz) / n AS rbar,',
        '  3 * (sx * sx + sy * sy + sz * sz) / n AS miara   -- 3 × n × R̄²',
        'FROM s',
      ].join('\n'),
      note: 'Wartość p z rozkładu chi-kwadrat o 3 stopniach swobody policz w Pythonie (`stats.chi2.sf(miara, 3)`). `ACOS(-1)` to liczba pi; kąty w tabeli są w stopniach. Tabela `wejscia` (kierunek patrzenia w chwili przekroczenia wejścia: `uzytkownik`, `strefa`, `czas`, `yaw_deg`, `pitch_deg`) jest pomocnicza, spoza standardowego schematu Stacji: kierunku patrzenia nie ma w tabelach `sesje`, `klatki`, `zdarzenia` ani `probki_pozycji`.',
    },
  ],
  links: [
    { label: 'Dane kołowe i średnia strzałek', lessonId: '0.2' },
    { label: 'Losowy kierunek na sferze', lessonId: '4.17' },
    { label: 'Rozkłady „testowe”: t, chi-kwadrat, F', lessonId: '3.16' },
    { label: 'Wielkość efektu', lessonId: '7.5' },
    { label: 'Statystyka kierunków i danych kołowych', lessonId: '12.9' },
  ],
};
