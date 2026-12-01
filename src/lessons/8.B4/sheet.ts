/**
 * Lekcja 8.B4 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich (ziarno, nazwy buildów i tabel) to dane przykładu.
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'wariancja łączna', formula: '((liczba sesji przed − 1) × wariancja przed + (liczba sesji po − 1) × wariancja po) / (liczba sesji przed + liczba sesji po − 2)', note: 'Średnia wariancji ważona stopniami swobody; pierwiastek z niej to odchylenie łączne.' },
    { name: 'błąd standardowy Studenta', formula: 'pierwiastek z (wariancja łączna × (1 / liczba sesji przed + 1 / liczba sesji po))' },
    { name: 't Studenta', formula: 'różnica średnich / błąd standardowy Studenta', note: 'Stopnie swobody: liczba sesji przed + liczba sesji po − 2.' },
    { name: 'błąd standardowy Studenta przy równych liczebnościach', formula: 'pierwiastek z ((wariancja przed + wariancja po) / liczba sesji w każdej grupie)', note: 'To dokładnie błąd standardowy Welcha, więc oba testy dają wtedy to samo t.' },
  ],
  symbols: [
    { tex: 's_p^2 = \\dfrac{(n_1-1)s_1^2 + (n_2-1)s_2^2}{n_1+n_2-2}', words: 'wariancja łączna = średnia wariancji ważona stopniami swobody; n₁, n₂ — liczby sesji, s₁², s₂² — wariancje grup, s_p — odchylenie łączne' },
    { tex: 't = \\dfrac{\\bar x_2 - \\bar x_1}{s_p\\sqrt{1/n_1 + 1/n_2}}', words: 't = różnica średnich / (odchylenie łączne × pierwiastek z (1 / liczba sesji przed + 1 / liczba sesji po))' },
  ],
  english: [
    { pl: 'test t Studenta', en: "Student's t-test (pooled-variance t-test)" },
    { pl: 'wariancja łączna', en: 'pooled variance' },
    { pl: 'równość wariancji', en: 'homoscedasticity (equal variances)' },
    { pl: 'test t Welcha', en: "Welch's t-test (unequal-variances t-test)" },
  ],
  python: [
    {
      title: 'Student i Welch w scipy (jedna wartość na sesję)',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'rng = np.random.default_rng(6)',
        'przed = rng.normal(20.9, 3.0, 40)   # średni czas klatki, jedna wartość na sesję',
        'po = rng.normal(18.5, 6.0, 25)',
        '',
        'student = stats.ttest_ind(po, przed)                    # equal_var=True (domyślnie)',
        'welch = stats.ttest_ind(po, przed, equal_var=False)',
        'print(round(student.statistic, 2), round(student.pvalue, 3), student.df)',
        'print(round(welch.statistic, 2), round(welch.pvalue, 3), round(welch.df, 1))',
        '',
        'n1, n2 = len(przed), len(po)',
        'war_laczna = ((n1 - 1) * przed.var(ddof=1) + (n2 - 1) * po.var(ddof=1)) / (n1 + n2 - 2)',
        'print(round(war_laczna, 2))',
      ].join('\n'),
      note: 'Wydruk dla tego ziarna: t Studenta −2,15, p 0,035, stopnie swobody 63; t Welcha −1,88, p 0,07, stopnie swobody 32,1; wariancja łączna 18,51. Uwaga: `scipy.stats.ttest_ind` domyślnie liczy Studenta (`equal_var=True`); Welch wymaga `equal_var=False`. W R `t.test` domyślnie liczy Welcha, więc przy przenoszeniu kodu między językami sprawdzaj ustawienie domyślne.',
    },
  ],
  sql: [
    {
      title: 'Wariancja łączna, t Studenta i t Welcha obok siebie (BigQuery; p policz w Pythonie: scipy.stats.t.sf)',
      code: [
        'WITH sesje_buildow AS (',
        '  SELECT build,',
        '         COUNT(*) AS n,',
        '         AVG(sredni_czas_klatki_ms) AS srednia,',
        '         VAR_SAMP(sredni_czas_klatki_ms) AS war',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'arena' AND build IN ('1.4', '1.5')",
        '  GROUP BY build',
        '), pary AS (',
        '  SELECT po.srednia - przed.srednia AS roznica,',
        '         przed.n AS n_przed, po.n AS n_po,',
        '         przed.war AS war_przed, po.war AS war_po,',
        '         ((przed.n - 1) * przed.war + (po.n - 1) * po.war) / (przed.n + po.n - 2) AS war_laczna',
        '  FROM sesje_buildow AS przed, sesje_buildow AS po',
        "  WHERE przed.build = '1.4' AND po.build = '1.5'",
        ')',
        'SELECT roznica,',
        '       war_laczna,',
        '       roznica / SQRT(war_laczna * (1 / n_przed + 1 / n_po)) AS t_studenta,',
        '       roznica / SQRT(war_przed / n_przed + war_po / n_po) AS t_welcha',
        'FROM pary;',
      ].join('\n'),
      note: 'Rozbieżność między t_studenta a t_welcha to sygnał, że rozrzuty i liczebności buildów się różnią.',
    },
  ],
  links: [
    { label: 'Wariancja i odchylenie standardowe', lessonId: '1.4' },
    { label: 'Dlaczego dzielimy przez n − 1', lessonId: '1.5' },
    { label: 'Średnia ważona', lessonId: '1.13' },
    { label: 'Dwa rodzaje błędów i moc', lessonId: '7.3' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Założenia i ich sprawdzanie', lessonId: '7.11' },
    { label: 'Test t Welcha', lessonId: '8.B3' },
    { label: 'Czy rozrzut się różni? F, Levene, Brown–Forsythe', lessonId: '8.B14' },
    { label: 'Analiza wariancji jednoczynnikowa', lessonId: '8.D1' },
  ],
};
