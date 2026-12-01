/**
 * Lekcja 8.C0 — ściąga. Kod Python i SQL to przykłady do skopiowania; dane w Pythonie to tabela 12 graczy z lekcji.
 */
import type { Sheet } from '../../engine/types';
import { FIXED, POST, PRE } from './model';

const py = (xs: readonly number[]): string => `[${xs.map((v) => v.toFixed(1)).join(', ')}]`;
const r = (x: number, d: number): string => String(Math.round(x * 10 ** d) / 10 ** d);

export const sheet: Sheet = {
  words: [
    { name: 'różnica w parze', formula: 'pomiar po − pomiar przed (dla tej samej jednostki)' },
    { name: 'wariancja różnicy', formula: 'wariancja przed + wariancja po − 2 × kowariancja przed–po', note: 'Przy korelacji 0 kowariancja znika i wariancja różnicy to suma wariancji; przy wysokiej korelacji prawie cały rozrzut się znosi.' },
    { name: 'kowariancja przed–po', formula: 'korelacja przed–po × odchylenie przed × odchylenie po' },
    { name: 'test par', formula: 'test t jednej próby na różnicach, wartość odniesienia 0', note: 'Szum par = odchylenie różnic / pierwiastek z liczby jednostek; liczba jednostek − 1 stopni swobody.' },
  ],
  symbols: [
    { tex: 'd_i = y_i - x_i', words: '„d i” — różnica dla jednostki numer i: pomiar po (y) minus pomiar przed (x)' },
    { tex: '\\mathrm{Var}(D) = \\mathrm{Var}(X) + \\mathrm{Var}(Y) - 2\\,\\mathrm{Cov}(X, Y)', words: '„Var” — wariancja, „Cov” — kowariancja; X — pomiary przed, Y — pomiary po, D — różnice' },
  ],
  english: [
    { pl: 'dane sparowane', en: 'paired data' },
    { pl: 'różnica w parze', en: 'within-pair difference' },
    { pl: 'zmienność między jednostkami', en: 'between-unit variability' },
    { pl: 'test grup', en: 'two-sample test' },
    { pl: 'test t dla par', en: 'paired t-test' },
  ],
  python: [
    {
      title: 'Pary kontra grupy w pandas i scipy',
      code: [
        'import pandas as pd',
        'from scipy import stats',
        '',
        `przed = ${py(PRE)}`,
        `po = ${py(POST)}`,
        '# w praktyce: tabela sesje (wiersz = sesja); tu jedna sesja na gracza w każdym buildzie',
        'sesje = pd.DataFrame({',
        "    'uzytkownik': [f'g{i:02d}' for i in range(1, 13)] * 2,",
        "    'build': ['1.4'] * 12 + ['1.5'] * 12,",
        "    'sredni_czas_klatki_ms': przed + po,",
        '})',
        '# jeden wiersz na gracza, kolumny = buildy; dropna() zostawia tylko graczy z parą',
        "t = sesje.groupby(['uzytkownik', 'build'])['sredni_czas_klatki_ms'].mean().unstack().dropna()",
        "d = t['1.5'] - t['1.4']                                   # różnice w parach",
        'print(round(d.mean(), 2), round(d.std(), 4))              # std() w pandas: przez (n − 1)',
        "g = stats.ttest_ind(t['1.5'], t['1.4'], equal_var=False)  # test grup (Welch)",
        "p = stats.ttest_rel(t['1.5'], t['1.4'])                   # test par",
        'print(round(g.statistic, 2), round(g.pvalue, 2))',
        'print(round(p.statistic, 2), round(p.pvalue, 4))',
        "print(round(t['1.4'].corr(t['1.5']), 3))",
      ].join('\n'),
      note: `Wydruk: \`${r(FIXED.change, 2)} ${r(FIXED.sdDiff, 4)}\`, \`${r(FIXED.tGroups, 2)} ${r(FIXED.pGroups, 2)}\`, \`${r(FIXED.tPairs, 2)} ${r(FIXED.pPairs, 4)}\`, \`${r(FIXED.r, 3)}\`. Kolejność (po, przed) daje różnicę „po − przed”.`,
    },
  ],
  sql: [
    {
      title: 'Pary graczy przed i po buildzie w BigQuery',
      code: [
        'WITH g AS (',
        '  SELECT',
        '    uzytkownik,',
        "    AVG(IF(build = '1.4', sredni_czas_klatki_ms, NULL)) AS przed,",
        "    AVG(IF(build = '1.5', sredni_czas_klatki_ms, NULL)) AS po",
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'arena' AND build IN ('1.4', '1.5')",
        '  GROUP BY uzytkownik',
        "  HAVING COUNTIF(build = '1.4') > 0 AND COUNTIF(build = '1.5') > 0  -- tylko gracze z parą",
        ')',
        'SELECT',
        '  COUNT(*) AS liczba_graczy,',
        '  AVG(po - przed) AS srednia_roznica,',
        '  STDDEV_SAMP(po - przed) AS odch_roznic,',
        '  STDDEV_SAMP(przed) AS odch_przed,',
        '  STDDEV_SAMP(po) AS odch_po,',
        '  CORR(przed, po) AS korelacja,',
        '  AVG(po - przed) / (STDDEV_SAMP(po - przed) / SQRT(COUNT(*))) AS t_par',
        'FROM g;',
      ].join('\n'),
      note: 'Jeden wiersz na gracza (uzytkownik), nie na sesję. Wartość p z t_par i liczby graczy − 1 stopni swobody policz w Pythonie (scipy.stats.t.sf).',
    },
  ],
  links: [
    { label: 'Co jest jednostką (jednym wierszem)', lessonId: '0.3' },
    { label: 'Kowariancja i korelacja', lessonId: '1.10' },
    { label: 'Wariancja sumy i różnicy', lessonId: '2.10' },
    { label: 'Test t dla jednej próby', lessonId: '8.A2' },
    { label: 'Test t Welcha (test grup)', lessonId: '8.B3' },
    { label: 'Test t dla par', lessonId: '8.C1' },
    { label: 'Test Wilcoxona dla par', lessonId: '8.C2' },
    { label: 'Test znaków dla par', lessonId: '8.C3' },
    { label: 'Test permutacyjny dla par', lessonId: '8.C4' },
    { label: 'Test McNemara', lessonId: '8.C5' },
    { label: 'Zagrożenia porównań przed/po', lessonId: '11.4' },
    { label: 'Pary i korekta pomiarem sprzed zmiany', lessonId: '11.13' },
  ],
};
