/**
 * Lekcja 8.E2 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Wydruki Pythona sprawdzone na danych lekcji (scipy).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { ALPHA, APPROX_C, GAPS, N, SPEC_MEAN, critical, ksTest, lessonData } from './model';

const R = ksTest(lessonData());
const LIST = GAPS.map((v) => fmtInt(v)).join(', ');

export const sheet: CardSheetSpec = {
  words: [
    { name: 'schodek po i-tym punkcie', formula: 'i / liczba punktów', note: `Przy ${fmtInt(N)} odstępach każdy stopień ma ${fmtNum(1 / N, 2)}.` },
    { name: 'odstęp nad krzywą', formula: 'i / liczba punktów − szansa ze specyfikacji w i-tym punkcie' },
    { name: 'odstęp pod krzywą', formula: 'szansa ze specyfikacji w i-tym punkcie − (i − 1) / liczba punktów' },
    { name: 'D', formula: 'największy ze wszystkich odstępów nad krzywą i pod krzywą', note: `Podawaj z miejscem: „D = ${fmtFixed(R.statistic, 3)} przy ${fmtInt(GAPS[0])} s”. Między punktami odstęp jest mniejszy niż przy skokach, więc wystarczy sprawdzić punkty danych.` },
    {
      name: `granica ${fmtPct(ALPHA)} (przybliżenie dla dużych n)`,
      formula: `${fmtNum(APPROX_C, 2)} / pierwiastek z liczby punktów`,
      note: `Dla małych n dokładnie z tablicy: przy ${fmtInt(N)} punktach ${fmtFixed(critical(N).d, 3)} zamiast ${fmtFixed(APPROX_C / Math.sqrt(N), 3)}.`,
    },
    { name: 'krzywa', formula: 'rozkład z parametrami ustalonymi z góry (nie z tych samych danych)', note: `Wykładniczy ze średnią ${fmtInt(SPEC_MEAN)} s: szansa odstępu ≤ x = 1 − e^(−x / ${fmtInt(SPEC_MEAN)}).` },
  ],
  symbols: [
    { tex: 'D = \\max_x \\left| F_n(x) - F(x) \\right|', words: 'D = największa po wszystkich x różnica bez znaku między schodkami a krzywą' },
    { tex: 'F_n', words: 'dystrybuanta empiryczna — schodki danych (zob. 1.8)' },
    { tex: 'F', words: 'dystrybuanta zakładanego rozkładu — krzywa ustalona z góry' },
    { tex: '\\max_x', words: '„największe po wszystkich x”' },
  ],
  english: [
    { pl: 'test Kołmogorowa–Smirnowa dla jednej próby', en: 'one-sample Kolmogorov–Smirnov test' },
    { pl: 'rozkład ustalony z góry', en: 'fully specified distribution' },
    { pl: 'dystrybuanta empiryczna', en: 'ECDF (empirical cumulative distribution function)' },
    { pl: 'rozkład wykładniczy', en: 'exponential distribution' },
  ],
  python: [
    {
      title: 'KS względem rozkładu ze specyfikacji (dane lekcji)',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        `odstepy = np.array([${LIST}])`,
        `spec = stats.expon(scale=${fmtInt(SPEC_MEAN)})  # wykładniczy, średnia ${fmtInt(SPEC_MEAN)} s`,
        "r = stats.ks_1samp(odstepy, spec.cdf, method='exact')",
        'print(round(r.statistic, 3), round(r.pvalue, 3), r.statistic_location)',
        'print(round(stats.kstwo.ppf(0.95, len(odstepy)), 3))  # granica 5%',
      ].join('\n'),
      note: `Wydruk: \`0.33 0.019 12.0\` i \`0.294\` — D, wartość p (dokładnie), miejsce największego odstępu i granica ${fmtPct(ALPHA)}.`,
    },
    {
      title: 'Skrót i schodki do wykresu',
      code: [
        `print(round(stats.kstest(odstepy, 'expon', args=(0, ${fmtInt(SPEC_MEAN)})).pvalue, 3))  # args = (początek, średnia)`,
        'e = stats.ecdf(odstepy)',
        'print(e.cdf.probabilities[:3])',
      ].join('\n'),
      note: 'Wydruk: `0.019` i `[0.05 0.1  0.15]` — wysokości pierwszych trzech stopni schodków.',
    },
  ],
  sql: [
    {
      title: 'D dla odstępów między zrzutami w Arenie (wartość p policz w Pythonie)',
      code: [
        'WITH z AS (',
        '  SELECT e.sesja_id, e.czas',
        '  FROM `projekt.stacja.zdarzenia` AS e',
        '  JOIN `projekt.stacja.sesje` AS s USING (sesja_id)',
        "  WHERE e.typ = 'zrzut' AND s.strefa = 'arena'",
        '), o AS (',
        '  SELECT TIMESTAMP_DIFF(czas, LAG(czas) OVER (PARTITION BY sesja_id ORDER BY czas), MILLISECOND) / 1000 AS x',
        '  FROM z',
        '), r AS (',
        '  SELECT x,',
        '    ROW_NUMBER() OVER (ORDER BY x) AS i,',
        '    COUNT(*) OVER () AS n,',
        `    1 - EXP(-x / ${fmtInt(SPEC_MEAN)}) AS f`,
        '  FROM o',
        '  WHERE x IS NOT NULL',
        ')',
        'SELECT MAX(GREATEST(i / n - f, f - (i - 1) / n)) AS d, ANY_VALUE(n) AS n',
        'FROM r;',
      ].join('\n'),
      note: 'Pierwszy zrzut sesji nie ma poprzednika (LAG daje NULL) — odpada w WHERE. Odstępy liczone w milisekundach, żeby nie zaokrąglać do pełnych sekund (założenie ciągłości). Wartość p: `scipy.stats.kstwo.sf(d, n)`.',
    },
  ],
  links: [
    { label: 'Dystrybuanta empiryczna (schodki)', lessonId: '1.8' },
    { label: 'Proces Poissona', lessonId: '3.6' },
    { label: 'Rozkład wykładniczy', lessonId: '3.10' },
    { label: 'Statystyka Kołmogorowa–Smirnowa', lessonId: '5.23' },
    { label: 'Założenia testów', lessonId: '7.11' },
    { label: 'Test Kołmogorowa–Smirnowa dla dwóch prób', lessonId: '8.B8' },
    { label: 'Test chi-kwadrat zgodności', lessonId: '8.E1' },
    { label: 'Test Andersona–Darlinga (czulszy na ogony)', lessonId: '8.E3' },
    { label: 'Normalność z parametrami z danych (Lilliefors)', lessonId: '8.E4' },
  ],
};
