/**
 * Lekcja 8.D2 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python uruchomiono (wydruki w notatkach są prawdziwe); SQL to przykład do skopiowania.
 */
import type { CardSheetSpec } from '../../engine/testCard';

const PYTHON_WELCH = [
  'import numpy as np',
  'import pandas as pd',
  'from scipy import stats',
  '',
  'rng = np.random.default_rng(1)',
  '',
  'def grupa(n, srednia, odch):',
  '    x = rng.normal(size=n)',
  '    return srednia + odch * (x - x.mean()) / x.std(ddof=1)',
  '',
  'sesje = pd.concat([',
  "    pd.DataFrame({'build': b, 'czas_ms': grupa(n, m, s)})",
  "    for b, n, m, s in [('1.5', 20, 19.0, 1.5), ('1.6', 20, 19.4, 1.5), ('1.7-beta', 6, 21.4, 4.0)]",
  '])',
  '',
  'def welch_anova(df, wartosc, grupa):',
  '    g = df.groupby(grupa)[wartosc]',
  '    n, m, v = g.count().to_numpy(), g.mean().to_numpy(), g.var(ddof=1).to_numpy()',
  '    k = len(n)',
  '    w = n / v                                   # waga = liczba sesji / wariancja',
  '    mw = (w * m).sum() / w.sum()                # średnia ważona',
  '    rozrzut = (w * (m - mw) ** 2).sum() / (k - 1)',
  '    skladnik = ((1 - w / w.sum()) ** 2 / (n - 1)).sum()',
  '    F = rozrzut / (1 + 2 * (k - 2) / (k ** 2 - 1) * skladnik)',
  '    df2 = (k ** 2 - 1) / (3 * skladnik)',
  '    return F, df2, stats.f.sf(F, k - 1, df2)',
  '',
  "F, df2, p = welch_anova(sesje, 'czas_ms', 'build')",
  "print(f'F = {F:.2f}, stopnie swobody 2 i {df2:.1f}, p = {p:.3f}')",
  '# wydruk: F = 1.18, stopnie swobody 2 i 12.2, p = 0.340',
].join('\n');

const PYTHON_CHECK = [
  "dwa = sesje[sesje.build != '1.6']",
  "F2, df2_2, p2 = welch_anova(dwa, 'czas_ms', 'build')",
  "t = stats.ttest_ind(dwa.loc[dwa.build == '1.7-beta', 'czas_ms'], dwa.loc[dwa.build == '1.5', 'czas_ms'], equal_var=False)",
  "print(f'F = {F2:.3f}, t^2 = {t.statistic ** 2:.3f}; df {df2_2:.2f} i {t.df:.2f}; p {p2:.3f} i {t.pvalue:.3f}')",
  '# wydruk: F = 2.073, t^2 = 2.073; df 5.43 i 5.43; p 0.205 i 0.205',
].join('\n');

export const sheet: CardSheetSpec = {
  words: [
    { name: 'waga grupy', formula: 'liczba sesji w grupie / wariancja grupy', note: 'Wariancja = odchylenie do kwadratu (przez liczbę sesji − 1). Im pewniejsza średnia, tym większa waga.' },
    { name: 'średnia ważona', formula: 'suma (waga × średnia grupy) / suma wag', note: 'Inaczej: średnia ważona odwrotnością wariancji. To środek, od którego Welch mierzy odległości średnich.' },
    { name: 'rozrzut średnich', formula: 'suma (waga × (średnia grupy − średnia ważona)²) / (liczba grup − 1)', note: 'Pomarańczowe odcinki ze sceny: odległości średnich od średniej ważonej, każda z własną wagą.' },
    { name: 'składnik poprawki', formula: 'suma po grupach: (1 − waga / suma wag)² / (liczba sesji w grupie − 1)', note: 'Oznaczenie λ w symbolach. Rośnie, gdy któraś grupa jest mała i ma małą wagę.' },
    { name: 'F Welcha', formula: 'rozrzut średnich / (1 + 2 × (liczba grup − 2) × składnik poprawki / (liczba grup² − 1))', note: 'Dla dwóch grup poprawka wynosi 1, a F Welcha to t Welcha do kwadratu.' },
    { name: 'stopnie swobody F Welcha', formula: '(liczba grup − 1) i (liczba grup² − 1) / (3 × składnik poprawki)', note: 'Drugi stopień liczony z grup, zwykle dużo mniejszy niż „wszystkie sesje − grupy”.' },
    { name: 'szum średniej grupy, własny', formula: 'odchylenie grupy / pierwiastek z liczby sesji grupy', note: 'Tak liczy każdą grupę osobno Welch (błąd standardowy średniej).' },
    { name: 'szum średniej grupy, wspólny', formula: 'pierwiastek z (średni kwadrat wewnątrz / liczba sesji grupy)', note: 'Tak liczy zwykła analiza wariancji: jeden średni kwadrat wewnątrz dla wszystkich grup.' },
  ],
  symbols: [
    { tex: 'w_j = \\dfrac{n_j}{s_j^2}', words: 'waga grupy j = liczba sesji w grupie j / wariancja grupy j' },
    { tex: '\\tilde x = \\dfrac{\\sum_j w_j \\bar x_j}{\\sum_j w_j}', words: 'średnia ważona = suma (waga × średnia grupy) / suma wag' },
    { tex: 'F_W = \\dfrac{\\sum_j w_j (\\bar x_j - \\tilde x)^2 / (k-1)}{1 + \\dfrac{2(k-2)}{k^2-1}\\,\\Lambda}', words: 'F Welcha = rozrzut średnich / (1 + 2 × (k − 2) × Λ / (k² − 1)); k — liczba grup' },
    { tex: '\\Lambda = \\sum_j \\dfrac{(1 - w_j/W)^2}{n_j - 1}, \\quad \\nu_2 = \\dfrac{k^2-1}{3\\Lambda}', words: 'Λ (lambda) — składnik poprawki, W — suma wag; ν₂ (ni) — drugi stopień swobody' },
  ],
  english: [
    { pl: 'analiza wariancji Welcha', en: "Welch's ANOVA (Welch's F test)" },
    { pl: 'średnia ważona odwrotnością wariancji', en: 'inverse-variance weighted mean' },
    { pl: 'średni kwadrat wewnątrz', en: 'within-group mean square' },
    { pl: 'szum średniej (błąd standardowy)', en: 'standard error of the mean' },
  ],
  python: [
    {
      title: 'Analiza wariancji Welcha ręcznie (pandas + scipy)',
      code: PYTHON_WELCH,
      note: 'Wydruk jest w ostatnim komentarzu kodu. Dane to sesje przeskalowane do dokładnych średnich i odchyleń z lekcji. Gdy masz pakiet pingouin, to samo liczy `pingouin.welch_anova(data=sesje, dv=\'czas_ms\', between=\'build\')`.',
    },
    {
      title: 'Kontrola: dla dwóch grup F Welcha = t Welcha do kwadratu',
      code: PYTHON_CHECK,
      note: 'Dopisz do poprzedniego kodu; wydruk jest w ostatnim komentarzu. Dla dwóch grup F Welcha i t Welcha do kwadratu dają to samo, tak samo stopnie swobody i p.',
    },
  ],
  sql: [
    {
      title: 'Wagi, średnia ważona i rozrzut średnich w BigQuery (F i p policz w Pythonie: scipy.stats.f.sf)',
      code: [
        'WITH g AS (',
        '  SELECT build,',
        '         COUNT(*) AS n,',
        '         AVG(sredni_czas_klatki_ms) AS srednia,',
        '         VAR_SAMP(sredni_czas_klatki_ms) AS wariancja',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'arena'",
        '    AND klasa_sprzetu = 1  -- 0 słaby, 1 średni, 2 mocny',
        "    AND build IN ('1.5', '1.6', '1.7-beta')",
        '  GROUP BY build',
        '), w AS (',
        '  SELECT *, n / wariancja AS waga FROM g',
        '), t AS (',
        '  SELECT SUM(waga) AS suma_wag,',
        '         SUM(waga * srednia) / SUM(waga) AS srednia_wazona,',
        '         COUNT(*) AS grupy',
        '  FROM w',
        ')',
        'SELECT',
        '  ANY_VALUE(t.grupy) AS grupy,',
        '  SUM(w.waga * POW(w.srednia - t.srednia_wazona, 2)) / (ANY_VALUE(t.grupy) - 1) AS rozrzut_srednich,',
        '  SUM(POW(1 - w.waga / t.suma_wag, 2) / (w.n - 1)) AS skladnik_poprawki',
        'FROM w CROSS JOIN t',
      ].join('\n'),
      note: 'Wynik wstaw do wzorów: F = rozrzut_srednich / (1 + 2 × (grupy − 2) × skladnik_poprawki / (grupy² − 1)), drugi stopień swobody = (grupy² − 1) / (3 × skladnik_poprawki).',
    },
  ],
  links: [
    { label: 'Średnia ważona', lessonId: '1.13' },
    { label: 'Założenia testów', lessonId: '7.11' },
    { label: 'Test t Welcha', lessonId: '8.B3' },
    { label: 'Test t Studenta (wariancja łączna)', lessonId: '8.B4' },
    { label: 'Czy rozrzut wzrósł? F, Levene, Brown–Forsythe', lessonId: '8.B14' },
    { label: 'Analiza wariancji jednoczynnikowa', lessonId: '8.D1' },
    { label: 'Porównania po fakcie (Games–Howell)', lessonId: '8.D4' },
  ],
};
