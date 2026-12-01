/**
 * Lekcja 1.1 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 * Dane w kodzie to zestaw 10 sesji z kroków (HALL) i sesja testera, wstawiane z tych samych stałych.
 * Python uruchomiony w tej postaci; wyniki w uwagach liczone z tych samych stałych. SQL sprawdzony pod składnię
 * BigQuery, lokalnie nieuruchamialny. Kodu C# lekcja nie ma.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { EXTRA, HALL, TRAP_NULLS, countBelow, meanOf, runningMeans, total } from './model';

const N = HALL.length;
const LIST = HALL.map((v) => fmtInt(v)).join(', ');
const ALL = [...HALL, EXTRA];
const M0 = meanOf(HALL);
const M1 = meanOf(ALL);
const RM = runningMeans(ALL);
const NULL_MEAN = total(HALL) / (N + TRAP_NULLS);
const PY_NONES = Array(TRAP_NULLS).fill('None').join(', ');

export const sheet: Sheet = {
  words: [
    { name: 'średnia', formula: 'suma / liczba', note: `Na przykład ${fmtInt(total(HALL))} / ${fmtInt(N)} = ${fmtNum(M0, 2)} min.` },
    { name: 'odchylenie od średniej', formula: 'wartość − średnia', note: 'Suma odchyleń od średniej zawsze wynosi 0 — dlatego średnia jest punktem równowagi.' },
    { name: 'zmiana średniej po zmianie jednej wartości', formula: 'zmiana tej wartości / liczba wartości' },
    {
      name: 'średnia bieżąca (po dołożeniu wartości)',
      formula: 'nowa średnia = stara średnia + (nowa wartość − stara średnia) / nowa liczba',
      note: `Na przykład ${fmtNum(M0, 2)} + (${fmtInt(EXTRA)} − ${fmtNum(M0, 2)}) / ${fmtInt(N + 1)} = ${fmtNum(M1, 2)} min. Wystarczy pamiętać starą średnią i liczbę wartości.`,
    },
  ],
  symbols: [
    { tex: '\\bar{x}', words: 'średnia z x' },
    { tex: 'x_i - \\bar{x}', words: 'odchylenie wartości numer i od średniej' },
    { tex: '\\sum_i (x_i - \\bar{x}) = 0', words: 'odchylenia od średniej sumują się do zera' },
    { tex: '\\bar{x}_n = \\bar{x}_{n-1} + \\frac{x_n - \\bar{x}_{n-1}}{n}', words: 'średnia po n wartościach = średnia po n − 1 wartościach + (wartość numer n − ta średnia) / n' },
  ],
  english: [
    { pl: 'średnia', en: 'mean' },
    { pl: 'odchylenie od średniej', en: 'deviation from the mean' },
    { pl: 'średnia bieżąca', en: 'running mean (cumulative mean)' },
    { pl: 'wartość odstająca', en: 'outlier' },
    { pl: 'punkt równowagi', en: 'balance point' },
  ],
  python: [
    {
      title: 'Średnia, odchylenia i średnia bieżąca (numpy)',
      code:
        'import numpy as np\n\n' +
        `dlugosc_min = np.array([${LIST}])  # Hol, kolejność zapisu\n` +
        'print("średnia:", dlugosc_min.mean())\n' +
        'print("suma odchyleń:", (dlugosc_min - dlugosc_min.mean()).sum())\n\n' +
        `z_testerem = np.append(dlugosc_min, ${fmtInt(EXTRA)})\n` +
        'biezaca = np.cumsum(z_testerem) / np.arange(1, len(z_testerem) + 1)\n' +
        'print("średnia bieżąca:", np.round(biezaca, 2))\n' +
        'print("krótszych od średniej:", (z_testerem < z_testerem.mean()).sum(), "z", len(z_testerem))',
      note: `Wynik: średnia ${fmtFixed(M0, 1)}, suma odchyleń ${fmtFixed(0, 1)}, średnia bieżąca od ${fmtNum(RM[0], 2)} do ${fmtNum(RM[RM.length - 1], 2)} (ostatnia liczba po sesji testera), krótszych od średniej ${fmtInt(countBelow(ALL, M1))} z ${fmtInt(ALL.length)}. Python pisze liczby z kropką.`,
    },
    {
      title: 'Średnia bieżąca w strumieniu, bez listy',
      code:
        'srednia, n = 0.0, 0\n' +
        `for x in [${[...HALL, EXTRA].map((v) => fmtInt(v)).join(', ')}]:  # sesje przychodzą po kolei\n` +
        '    n += 1\n' +
        '    srednia += (x - srednia) / n\n' +
        '    print(n, round(srednia, 2))',
      note: `Pamiętamy tylko dwie liczby: średnią i licznik. Po ${fmtInt(N)} sesjach wychodzi ${fmtNum(RM[N - 1], 2)}, po sesji testera ${fmtNum(M1, 2)} — tak samo jak z pełnej listy.`,
    },
    {
      title: 'Braki danych: pomijać czy zero (pandas)',
      code:
        'import pandas as pd\n\n' +
        `sesje = pd.DataFrame({"dlugosc_min": [${LIST}, ${PY_NONES}]})\n` +
        'print("pomija NaN:", round(sesje["dlugosc_min"].mean(), 2))\n' +
        'print("NaN jako 0:", round(sesje["dlugosc_min"].fillna(0).mean(), 2))',
      note: `Wynik: ${fmtNum(M0, 2)} i ${fmtNum(NULL_MEAN, 2)}. \`mean()\` pomija braki, \`fillna(0)\` wlicza je jako sesje trwające 0 min (pułapka 2).`,
    },
  ],
  sql: [
    {
      title: 'Średnia długość sesji w Holu: z brakami i bez',
      code:
        'SELECT\n' +
        '  COUNT(*) AS wszystkie_wiersze,\n' +
        '  COUNT(dlugosc_min) AS z_dlugoscia,\n' +
        '  AVG(dlugosc_min) AS srednia,                      -- pomija NULL\n' +
        '  AVG(COALESCE(dlugosc_min, 0)) AS srednia_z_zerami  -- pułapka: NULL jako 0\n' +
        'FROM `projekt.stacja.sesje`\n' +
        "WHERE strefa = 'hol'\n" +
        "  AND DATE(czas_startu) = DATE '2026-11-10';",
      note: 'Założenia: jeden wiersz na sesję, `dlugosc_min` typu FLOAT64 (NULL, gdy długość się nie zapisała), `czas_startu` typu TIMESTAMP.',
    },
    {
      title: 'Średnia bieżąca w kolejności startu sesji',
      code:
        'SELECT\n' +
        '  czas_startu,\n' +
        '  dlugosc_min,\n' +
        '  AVG(dlugosc_min) OVER (\n' +
        '    ORDER BY czas_startu\n' +
        '    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW\n' +
        '  ) AS srednia_biezaca\n' +
        'FROM `projekt.stacja.sesje`\n' +
        "WHERE strefa = 'hol'\n" +
        "  AND DATE(czas_startu) = DATE '2026-11-10'\n" +
        'ORDER BY czas_startu;',
      note: 'Okno od pierwszego wiersza do bieżącego: w każdym wierszu średnia wszystkich sesji, które zaczęły się do tej chwili.',
    },
    {
      title: 'Ile sesji jest krótszych od średniej',
      code:
        'WITH hol AS (\n' +
        '  SELECT dlugosc_min, AVG(dlugosc_min) OVER () AS srednia\n' +
        '  FROM `projekt.stacja.sesje`\n' +
        "  WHERE strefa = 'hol'\n" +
        "    AND DATE(czas_startu) = DATE '2026-11-10'\n" +
        '    AND dlugosc_min IS NOT NULL\n' +
        ')\n' +
        'SELECT\n' +
        '  COUNTIF(dlugosc_min < srednia) AS krotszych,\n' +
        '  COUNT(*) AS wszystkich,\n' +
        '  ROUND(COUNTIF(dlugosc_min < srednia) / COUNT(*), 3) AS odsetek_krotszych\n' +
        'FROM hol;',
      note: 'Przy długim ogonie odsetek wychodzi zwykle wyraźnie ponad połowę — znak, że średnia nie opisuje typowej sesji (pułapka 1).',
    },
  ],
  links: [
    { label: 'Wzór średniej i oszacowanie', lessonId: '0.1' },
    { label: 'Mediana i percentyle: miara typowej sesji', lessonId: '1.2' },
    { label: 'Średnia kontra mediana: co wpisać do raportu', lessonId: '1.3' },
    { label: 'Rozrzut: odchylenia podniesione do kwadratu', lessonId: '1.4' },
    { label: 'Wartości odstające: jak je wykryć i co z nimi zrobić', lessonId: '1.6' },
    { label: 'Średnia ważona', lessonId: '1.13' },
    { label: 'Wartość oczekiwana jako punkt podparcia', lessonId: '2.9' },
    { label: 'Średnia bieżąca przy ciężkim ogonie', lessonId: '2.14' },
  ],
};
