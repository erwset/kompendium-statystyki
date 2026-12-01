/**
 * Lekcja 6.11 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki. Bez C#.
 * Python uruchomiony w tej postaci (numpy 2.2, scipy 1.18): wyniki w komentarzach są z tego przebiegu.
 * SQL przejrzany pod składnię BigQuery (tabela części 6 `projekt.stacja.zdarzenia`), lokalnie nieuruchamialny.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BETA, FIT, LOAD_MEAN, LOAD_VAR, N_LOAD, OUTLIER, SHARE_MEAN, SHARE_VAR } from './model';

const f2 = (x: number): string => fmtFixed(x, 2);

export const sheet: Sheet = {
  words: [
    {
      name: 'metoda momentów',
      formula: 'średnia rozkładu = średnia danych  i  wariancja rozkładu = wariancja danych → rozwiąż na parametry',
      note: 'Wariancję danych licz przez liczbę pomiarów (moment), nie przez liczbę − 1.',
    },
    { name: 'gamma: skala', formula: 'wariancja / średnia', note: `Doczyty: ${f2(LOAD_VAR)} / ${f2(LOAD_MEAN)} = ${fmtFixed(FIT.scale, 3)} s.` },
    { name: 'gamma: kształt', formula: 'średnia² / wariancja', note: `Doczyty: ${f2(LOAD_MEAN * LOAD_MEAN)} / ${f2(LOAD_VAR)} = ${f2(FIT.shape)}.` },
    { name: 'beta: wspólny czynnik a + b', formula: 'średnia × (1 − średnia) / wariancja − 1', note: `Udziały: ${f2(SHARE_MEAN)} × ${f2(1 - SHARE_MEAN)} / ${fmtFixed(SHARE_VAR, 3)} − 1 = ${fmtInt(BETA.sum)}.` },
    { name: 'beta: a', formula: 'średnia × (a + b)', note: `Udziały: a = ${f2(SHARE_MEAN)} × ${fmtInt(BETA.sum)} = ${fmtInt(BETA.a)}.` },
    { name: 'beta: b', formula: '(1 − średnia) × (a + b)', note: `Udziały: b = ${f2(1 - SHARE_MEAN)} × ${fmtInt(BETA.sum)} = ${fmtInt(BETA.b)}.` },
    { name: 'beta: warunek', formula: 'wariancja < średnia × (1 − średnia)', note: 'Inaczej a + b nie wychodzi dodatnie i żadna beta nie ma takiej średniej i wariancji.' },
  ],
  symbols: [
    { tex: '\\mathrm{E}[X] = \\bar{x}, \\qquad \\mathrm{Var}[X] = s^2', words: 'wartość oczekiwana rozkładu (E[X]) równa średniej z danych (x z kreską), wariancja rozkładu (Var[X]) równa wariancji z danych (s², liczonej przez n)' },
    { tex: 'k\\theta = \\bar{x}, \\quad k\\theta^2 = s^2 \\;\\Rightarrow\\; \\hat\\theta = s^2 / \\bar{x}, \\quad \\hat k = \\bar{x}^2 / s^2', words: 'gamma o kształcie k i skali θ (theta); daszek nad literą oznacza oszacowanie z danych' },
    { tex: '\\hat a + \\hat b = \\frac{\\bar{x}(1-\\bar{x})}{s^2} - 1', words: 'beta: wspólny czynnik z średniej i wariancji udziałów' },
  ],
  english: [
    { pl: 'metoda momentów', en: 'method of moments' },
    { pl: 'moment', en: 'moment' },
    { pl: 'kształt / skala', en: 'shape / scale' },
    { pl: 'dopasowanie', en: 'fit' },
    { pl: 'największa wiarygodność', en: 'maximum likelihood' },
  ],
  python: [
    {
      title: `Gamma dla ${fmtInt(N_LOAD)} doczytów: momenty, wiarygodność, zerwany doczyt`,
      code:
        'import numpy as np\n' +
        'from scipy import stats\n\n' +
        'rng = np.random.default_rng(2)\n' +
        `x = rng.gamma(shape=3, scale=0.8, size=${N_LOAD})        # ${N_LOAD} doczytów (s)\n\n` +
        'm, v = x.mean(), x.var()                          # numpy dzieli przez n — jak moment\n' +
        'k, theta = m**2 / v, v / m                        # metoda momentów\n' +
        'print(round(k, 2), round(theta, 3))               # 3.14 0.779\n\n' +
        'k_mle, _, theta_mle = stats.gamma.fit(x, floc=0)  # największa wiarygodność\n' +
        'print(round(k_mle, 2), round(theta_mle, 3))       # 3.39 0.722\n\n' +
        '# szansa doczytu dłuższego niż 5 s z obu dopasowań\n' +
        'print(round(stats.gamma.sf(5, k, scale=theta), 3),\n' +
        '      round(stats.gamma.sf(5, k_mle, scale=theta_mle), 3))   # 0.053 0.048\n\n' +
        `# jeden zerwany doczyt ${fmtInt(OUTLIER)} s\n` +
        `y = np.append(x, ${fmtInt(OUTLIER)}.0)\n` +
        'print(round(y.mean()**2 / y.var(), 2),\n' +
        '      round(stats.gamma.fit(y, floc=0)[0], 2))     # 0.72 1.99',
      note: '`x.var()` w numpy dzieli przez liczbę pomiarów; `pandas.Series.var()` domyślnie przez liczbę − 1 — wtedy dopisz `ddof=0`. `floc=0` przypina początek rozkładu w zerze, tak jak w gammie z lekcji 3.11.',
    },
    {
      title: 'Beta dla udziałów ukończonych zadań',
      code:
        'u = rng.beta(3, 2, size=400)                      # udział ukończonych zadań 400 użytkowników\n' +
        'm, v = u.mean(), u.var()\n' +
        'c = m * (1 - m) / v - 1                           # wspólny czynnik a + b\n' +
        'a, b = m * c, (1 - m) * c\n' +
        'print(round(c, 2), round(a, 2), round(b, 2))      # 4.24 2.49 1.75',
      note: 'Ciąg dalszy poprzedniego fragmentu (ten sam `rng`). Gdy `c` wyjdzie zero albo mniej, beta nie pasuje — dane to zwykle mieszanka dwóch typów użytkowników.',
    },
  ],
  sql: [
    {
      title: 'Gamma dla doczytów w jednym zapytaniu',
      code:
        'WITH momenty AS (\n' +
        '  SELECT\n' +
        '    COUNT(*) AS n,\n' +
        '    AVG(dlugosc_s) AS m,\n' +
        '    VAR_POP(dlugosc_s) AS v      -- dzieli przez n, jak moment\n' +
        '  FROM `projekt.stacja.zdarzenia`  -- dlugosc_s: długość doczytu w sekundach (kolumna spoza wspólnego schematu)\n' +
        "  WHERE typ = 'doczyt'\n" +
        ')\n' +
        'SELECT\n' +
        '  n, m, v,\n' +
        '  m * m / v AS ksztalt,\n' +
        '  v / m AS skala\n' +
        'FROM momenty;',
      note: 'To cała metoda — dlatego przydaje się tam, gdzie nie ma Pythona. `VARIANCE` i `VAR_SAMP` dzielą przez liczbę − 1. Najpierw sprawdź `MAX(dlugosc_s)`: jeden zerwany doczyt zmienia wynik.',
    },
  ],
  links: [
    { label: 'Wariancja i odchylenie', lessonId: '1.4' },
    { label: 'Wartości odstające', lessonId: '1.6' },
    { label: 'Rozkład gamma', lessonId: '3.11' },
    { label: 'Rozkład beta', lessonId: '3.15' },
    { label: 'Mieszanki', lessonId: '3.17' },
    { label: 'Dobry estymator', lessonId: '6.4' },
    { label: 'Największa wiarygodność', lessonId: '6.10' },
  ],
};
