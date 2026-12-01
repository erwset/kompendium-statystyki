/**
 * Lekcja 8.B3 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich (nazwy buildów, tabel) to dane przykładu.
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'błąd standardowy różnicy', formula: 'pierwiastek z (wariancja przed / liczba sesji przed + wariancja po / liczba sesji po)', note: 'Wariancje liczone osobno w każdej grupie (przez liczbę sesji − 1). Dodają się wariancje, nie szumy.' },
    { name: 't Welcha', formula: 'różnica średnich / błąd standardowy różnicy', note: '„Sygnał przez szum”: ile szumów mieści się w różnicy.' },
    { name: 'stopnie swobody Welcha', formula: '(v przed + v po) do kwadratu / (v przed do kwadratu / (liczba sesji przed − 1) + v po do kwadratu / (liczba sesji po − 1)), gdzie v = wariancja / liczba sesji w grupie', note: 'Leżą między liczebnością mniejszej grupy minus 1 a sumą liczebności minus 2.' },
    { name: 'przedział różnicy', formula: 'różnica ± granica rozkładu t × błąd standardowy różnicy' },
    { name: 'd Cohena', formula: 'różnica / odchylenie łączne', note: 'Odchylenie łączne = pierwiastek z (((liczba sesji przed − 1) × wariancja przed + (liczba sesji po − 1) × wariancja po) / (liczba sesji przed + liczba sesji po − 2)).' },
  ],
  symbols: [
    { tex: 't = \\dfrac{\\bar x_2 - \\bar x_1}{\\sqrt{s_1^2/n_1 + s_2^2/n_2}}', words: 't = różnica średnich / pierwiastek z (wariancja przed / liczba sesji przed + wariancja po / liczba sesji po); s₁², s₂² — wariancje z prób' },
    { tex: '\\nu \\approx \\dfrac{(s_1^2/n_1 + s_2^2/n_2)^2}{(s_1^2/n_1)^2/(n_1-1) + (s_2^2/n_2)^2/(n_2-1)}', words: 'ν (ni) — stopnie swobody Welcha' },
  ],
  english: [
    { pl: 'test t Welcha', en: "Welch's t-test (unequal variances t-test)" },
    { pl: 'stopnie swobody Welcha', en: 'Welch–Satterthwaite degrees of freedom' },
    { pl: 'błąd standardowy różnicy', en: 'standard error of the difference' },
    { pl: 'd Cohena', en: "Cohen's d" },
  ],
  python: [
    {
      title: 'Welch w scipy (najpierw jedna wartość na sesję)',
      code: [
        'import pandas as pd',
        'from scipy import stats',
        '',
        "sesje = klatki.groupby('sesja_id')['czas_klatki_ms'].mean().reset_index().merge(tabela_sesje[['sesja_id', 'build']], on='sesja_id')",
        "przed = sesje.loc[sesje.build == '1.4', 'czas_klatki_ms']",
        "po = sesje.loc[sesje.build == '1.5', 'czas_klatki_ms']",
        'r = stats.ttest_ind(po, przed, equal_var=False)',
        'print(r.statistic, r.pvalue, r.df)',
        'print(r.confidence_interval(0.95))',
      ].join('\n'),
      note: '`klatki` to tabela `klatki`, a `tabela_sesje` to tabela `sesje` (stąd `build`). `equal_var=False` to Welch; bez niego scipy liczy test Studenta. Kolejność (po, przed) daje różnicę „po − przed”.',
    },
  ],
  sql: [
    {
      title: 't i stopnie swobody Welcha w BigQuery (p policz w Pythonie: scipy.stats.t.sf)',
      code: [
        'WITH sesje AS (',
        '  SELECT k.sesja_id, s.build, AVG(k.czas_klatki_ms) AS x',
        '  FROM `projekt.stacja.klatki` AS k',
        '  JOIN `projekt.stacja.sesje` AS s USING (sesja_id)',
        "  WHERE s.strefa = 'arena' AND s.build IN ('1.4', '1.5')",
        '  GROUP BY k.sesja_id, s.build',
        '), s AS (',
        '  SELECT build, COUNT(*) AS n, AVG(x) AS srednia, VAR_SAMP(x) AS war',
        '  FROM sesje GROUP BY build',
        ')',
        'SELECT',
        '  (po.srednia - przed.srednia) / SQRT(przed.war / przed.n + po.war / po.n) AS t,',
        '  POW(przed.war / przed.n + po.war / po.n, 2)',
        '    / (POW(przed.war / przed.n, 2) / (przed.n - 1) + POW(po.war / po.n, 2) / (po.n - 1)) AS df',
        'FROM s AS przed, s AS po',
        "WHERE przed.build = '1.4' AND po.build = '1.5'",
      ].join('\n'),
    },
  ],
  links: [
    { label: 'Wariancja sumy', lessonId: '2.10' },
    { label: 'Błąd standardowy', lessonId: '6.2' },
    { label: 'Centralne twierdzenie graniczne', lessonId: '6.3' },
    { label: 'Przedział dla różnicy', lessonId: '6.6' },
    { label: 'Miara testowa i moc', lessonId: '7.3' },
    { label: 'Wielkość efektu', lessonId: '7.5' },
    { label: 'Test a przedział', lessonId: '7.6' },
    { label: 'Założenia testów', lessonId: '7.11' },
    { label: 'Test t dla jednej próby', lessonId: '8.A2' },
    { label: 'Test permutacyjny (dwie grupy)', lessonId: '8.B1' },
    { label: 'Test bootstrapowy (dwie grupy)', lessonId: '8.B2' },
    { label: 'Test t Studenta', lessonId: '8.B4' },
    { label: 'Test Manna–Whitneya', lessonId: '8.B5' },
    { label: 'Czy rozrzut wzrósł? F, Levene, Brown–Forsythe', lessonId: '8.B14' },
    { label: 'Zagrożenia porównań przed/po', lessonId: '11.4' },
  ],
};
