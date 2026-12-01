/**
 * Lekcja 1.4 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 * Dane w kodzie Pythona to zestawy Holu i Areny z kroków (wstawiane z tych samych stałych); wyniki w uwagach
 * liczone funkcją spreadOf. Python uruchomiony w tej postaci. SQL przejrzany pod składnię BigQuery
 * (tabela `projekt.stacja.sesje` jak w lekcjach 0.4 i 1.1), lokalnie nieuruchamialny. Bez C#.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ARENA, HOL, HOL_ERR, S_ARENA, S_ERR, S_HOL } from './model';
import { fx } from './scene';

const py = (xs: readonly number[]): string => xs.map((v) => fmtInt(v)).join(', ');
const f3 = (x: number): string => fmtFixed(x, 3);

export const sheet: Sheet = {
  words: [
    { name: 'rozstęp', formula: 'największa wartość − najmniejsza wartość', note: `Hol: ${fx(S_HOL.max)} − ${fx(S_HOL.min)} = ${fx(S_HOL.range)} ms. Zależy tylko od dwóch skrajnych wartości.` },
    { name: 'wariancja', formula: 'suma kwadratów odchyleń od średniej / liczba wartości', note: `Hol: ${fx(S_HOL.sumSq)} / ${fmtInt(S_HOL.n)} = ${fx(S_HOL.variance)} ms². Jednostka do kwadratu.` },
    { name: 'odchylenie standardowe', formula: 'pierwiastek z wariancji', note: `Hol: pierwiastek z ${fx(S_HOL.variance)} = ${fx(S_HOL.sd)} ms — „typowa odległość od średniej”. Z dzieleniem przez liczbę − 1 wychodzi trochę więcej (lekcja 1.5).` },
    { name: 'IQR', formula: 'p75 − p25', note: `Hol: ${fx(S_HOL.q3)} − ${fx(S_HOL.q1)} = ${fx(S_HOL.iqr)} ms. Szerokość środkowej połowy danych.` },
    { name: 'MAD', formula: 'mediana z odległości od mediany (bez znaku)', note: `Hol: odległości ${S_HOL.dists.map((v) => fx(v)).join(', ')} → mediana ${fx(S_HOL.mad)} ms.` },
  ],
  symbols: [
    { tex: 's_n^2 = \\frac{1}{n}\\sum_{i=1}^{n} (x_i-\\bar{x})^2', words: 'wariancja = suma kwadratów (wartość i − średnia) podzielona przez liczbę wartości n; „średni kwadrat odchylenia”; małe n przy s przypomina, że dzielimy przez liczbę wartości (samo s² od lekcji 1.5 oznacza wersję przez (liczba − 1))' },
    { tex: 's_n = \\sqrt{s_n^2}', words: 'odchylenie standardowe = pierwiastek z wariancji (tej dzielonej przez liczbę wartości)' },
    { tex: '\\mathrm{IQR} = Q_3 - Q_1', words: 'IQR = trzeci kwartyl (p75) − pierwszy kwartyl (p25)' },
    { tex: '\\mathrm{MAD} = \\mathrm{mediana}\\left(|x_i - \\tilde{x}|\\right)', words: 'MAD = mediana odległości wartości od mediany; pionowe kreski znaczą „bez znaku” (wartość bezwzględna), a falka nad x to mediana' },
  ],
  english: [
    { pl: 'rozrzut', en: 'spread, dispersion' },
    { pl: 'rozstęp', en: 'range' },
    { pl: 'wariancja', en: 'variance' },
    { pl: 'odchylenie standardowe', en: 'standard deviation (SD)' },
    { pl: 'rozstęp międzykwartylowy', en: 'interquartile range (IQR)' },
    { pl: 'MAD', en: 'median absolute deviation' },
    { pl: 'wartość bezwzględna', en: 'absolute value' },
  ],
  python: [
    {
      title: 'Pięć miar rozrzutu (numpy, scipy)',
      code:
        'import numpy as np\n' +
        'from scipy import stats\n\n' +
        `hol = np.array([${py(HOL)}])  # średni czas klatki sesji, ms\n` +
        `arena = np.array([${py(ARENA)}])\n` +
        'for nazwa, x in [("Hol", hol), ("Arena", arena)]:\n' +
        '    print(nazwa,\n' +
        '          "rozstęp:", np.ptp(x),\n' +
        '          "wariancja:", np.var(x),        # dzieli przez n\n' +
        '          "odchylenie:", np.std(x),       # dzieli przez n\n' +
        '          "IQR:", stats.iqr(x),\n' +
        '          "MAD:", stats.median_abs_deviation(x))',
      note: `Wynik: Hol — rozstęp ${fx(S_HOL.range)}, wariancja ${fx(S_HOL.variance)}, odchylenie ${fx(S_HOL.sd)}, IQR ${fx(S_HOL.iqr)}, MAD ${fx(S_HOL.mad)}; Arena — ${fx(S_ARENA.range)}, ${fx(S_ARENA.variance)}, ${fx(S_ARENA.sd)}, ${fx(S_ARENA.iqr)}, ${fx(S_ARENA.mad)} (Python pisze liczby z kropką). \`np.var\` i \`np.std\` dzielą przez n; \`ddof=1\` — przez n − 1. \`median_abs_deviation\` bez \`scale\` daje surowe MAD, jak w lekcji.`,
    },
    {
      title: 'Kto przeżyje błędny zapis; numpy a pandas',
      code:
        'import numpy as np\n' +
        'import pandas as pd\n' +
        'from scipy import stats\n\n' +
        `zly = np.array([${py(HOL_ERR)}])\n` +
        'print("odchylenie:", round(np.std(zly), 2), "IQR:", stats.iqr(zly), "MAD:", stats.median_abs_deviation(zly))\n' +
        `hol = pd.Series([${py(HOL)}])\n` +
        'print("numpy:", round(np.std(hol.to_numpy()), 3), "pandas:", round(hol.std(), 3), "pandas ddof=0:", round(hol.std(ddof=0), 3))',
      note: `Wynik: odchylenie ${fx(S_ERR.sd)}, IQR ${fx(S_ERR.iqr)}, MAD ${fx(S_ERR.mad)}; numpy ${f3(S_HOL.sd)}, pandas ${f3(Math.sqrt(S_HOL.sumSq / (S_HOL.n - 1)))}, pandas z \`ddof=0\` ${f3(S_HOL.sd)}. \`Series.std()\` domyślnie dzieli przez n − 1 (pułapka 2).`,
    },
  ],
  sql: [
    {
      title: 'Odchylenie i IQR w każdej strefie',
      code:
        'SELECT\n' +
        '  strefa,\n' +
        '  COUNT(*) AS liczba_sesji,\n' +
        '  AVG(czas_klatki_ms) AS srednia,\n' +
        '  MAX(czas_klatki_ms) - MIN(czas_klatki_ms) AS rozstep,\n' +
        '  VAR_POP(czas_klatki_ms) AS wariancja_n,\n' +
        '  STDDEV_POP(czas_klatki_ms) AS odchylenie_n,\n' +
        '  STDDEV_SAMP(czas_klatki_ms) AS odchylenie_n_minus_1,\n' +
        '  APPROX_QUANTILES(czas_klatki_ms, 4)[OFFSET(3)]\n' +
        '    - APPROX_QUANTILES(czas_klatki_ms, 4)[OFFSET(1)] AS iqr_przybl\n' +
        'FROM `projekt.stacja.sesje`\n' +
        "WHERE DATE(czas_startu) = DATE '2026-11-10'\n" +
        'GROUP BY strefa\n' +
        'ORDER BY odchylenie_n DESC;',
      note: '`STDDEV_POP` i `VAR_POP` dzielą przez n, `STDDEV_SAMP` (i jego skrót `STDDEV`) oraz `VAR_SAMP` — przez n − 1. `APPROX_QUANTILES(x, 4)` daje pięć liczb: minimum, kwartyle i maksimum; `OFFSET(3)` to p75, `OFFSET(1)` to p25. To przybliżenie — dokładny kwartyl daje `PERCENTILE_CONT` (lekcja 1.2).',
    },
    {
      title: 'MAD dwoma przebiegami',
      code:
        'WITH dane AS (\n' +
        '  SELECT strefa, czas_klatki_ms\n' +
        '  FROM `projekt.stacja.sesje`\n' +
        "  WHERE DATE(czas_startu) = DATE '2026-11-10'\n" +
        '),\n' +
        'z_mediana AS (\n' +
        '  SELECT\n' +
        '    strefa,\n' +
        '    czas_klatki_ms,\n' +
        '    PERCENTILE_CONT(czas_klatki_ms, 0.5) OVER (PARTITION BY strefa) AS mediana\n' +
        '  FROM dane\n' +
        '),\n' +
        'odleglosci AS (\n' +
        '  SELECT\n' +
        '    strefa,\n' +
        '    PERCENTILE_CONT(ABS(czas_klatki_ms - mediana), 0.5) OVER (PARTITION BY strefa) AS mad\n' +
        '  FROM z_mediana\n' +
        ')\n' +
        'SELECT DISTINCT strefa, mad\n' +
        'FROM odleglosci\n' +
        'ORDER BY mad DESC;',
      note: 'Pierwszy przebieg liczy medianę strefy, drugi — medianę odległości od niej bez znaku (`ABS`). `PERCENTILE_CONT` działa tylko z `OVER`, więc `DISTINCT` zostawia jeden wiersz na strefę. Założenia: jeden wiersz na sesję, `czas_klatki_ms` typu FLOAT64, `czas_startu` typu TIMESTAMP.',
    },
  ],
  links: [
    { label: 'Mediana i percentyle: skąd kwartyle', lessonId: '1.2' },
    { label: 'Dlaczego dzielimy przez n − 1', lessonId: '1.5' },
    { label: 'Wykres pudełkowy i wartości odstające', lessonId: '1.6' },
    { label: 'Standaryzacja: ile odchyleń od średniej', lessonId: '1.9' },
    { label: 'Porównanie rozrzutów dwóch grup', lessonId: '8.B14' },
    { label: 'Średni FPS i rozrzut czasów klatki', lessonId: '12.8' },
  ],
};
