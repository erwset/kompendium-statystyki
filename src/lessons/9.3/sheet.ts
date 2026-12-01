/**
 * Ściąga 9.3: wzory słowne, symbole, PL–EN, Python (scipy i numpy uruchomione; statsmodels — ta sama analiza), BigQuery.
 */
import type { Sheet } from '../../engine/types';

export const sheet: Sheet = {
  words: [
    { name: 'odchylenie reszt', formula: '√(suma kwadratów reszt / (liczba sesji − 2))', note: 'Minus 2, bo nachylenie i przesunięcie wzięliśmy z tych samych danych. Taras: √(43,42 / 10) = 2,084 ms.' },
    { name: 'błąd standardowy nachylenia', formula: 'odchylenie reszt / √(suma kwadratów odchyleń x)', note: 'Taras: 2,084 / 8,382 = 0,249. Maleje przy mniejszym szumie, większej liczbie sesji i szerszym zakresie x.' },
    { name: 'przedział nachylenia', formula: 'nachylenie ± mnożnik t × błąd standardowy', note: 'Mnożnik t dla (liczba sesji − 2) stopni swobody; Taras: 0,599 ± 2,228 × 0,249.' },
    { name: 't', formula: 'nachylenie / błąd standardowy', note: 'Taras: 0,599 / 0,249 = 2,41; wartość p 0,037. Zero poza przedziałem ⇔ p < 0,05.' },
    { name: 'połowa pasa ufności przy x', formula: 'mnożnik t × odchylenie reszt × √(1 / liczba sesji + (x − średnia x)² / suma kwadratów odchyleń x)', note: 'Dotyczy średniego wyniku przy x. Najwęższa w środku chmury.' },
    { name: 'połowa przedziału predykcji przy x', formula: 'mnożnik t × odchylenie reszt × √(1 + 1 / liczba sesji + (x − średnia x)² / suma kwadratów odchyleń x)', note: 'Dotyczy pojedynczej sesji: „1 +” to jej własny szum, którego więcej sesji nie usunie.' },
  ],
  symbols: [
    { tex: '\\mathrm{SE}(b_1) = \\frac{s}{\\sqrt{\\sum (x_i-\\bar x)^2}}', words: 'błąd standardowy nachylenia = odchylenie reszt / √(suma kwadratów odchyleń x)' },
    { tex: 's = \\sqrt{\\frac{\\sum e_i^2}{n-2}}', words: 'odchylenie reszt: suma kwadratów reszt przez (liczba − 2), pod pierwiastkiem' },
    { tex: 'b_1 \\pm t_{n-2} \\cdot \\mathrm{SE}(b_1)', words: 'przedział nachylenia: nachylenie ± mnożnik t (n − 2 stopni swobody) × błąd standardowy' },
    { tex: '\\hat y_0 \\pm t\\, s \\sqrt{1 + \\frac1n + \\frac{(x_0-\\bar x)^2}{\\sum (x_i-\\bar x)^2}}', words: 'przedział predykcji przy x₀; bez „1 +” — pas ufności prostej' },
  ],
  english: [
    { pl: 'błąd standardowy nachylenia', en: 'standard error of the slope' },
    { pl: 'pas ufności prostej', en: 'confidence band for the mean response' },
    { pl: 'przedział predykcji', en: 'prediction interval' },
    { pl: 'niepewność nachylenia', en: 'slope uncertainty' },
    { pl: 'bootstrap par', en: 'pairs (case) bootstrap' },
    { pl: 'stopnie swobody reszt', en: 'residual degrees of freedom (n − 2)' },
  ],
  python: [
    {
      title: 'Nachylenie, błąd standardowy i przedział (scipy)',
      code:
        'import numpy as np\n' +
        'from scipy import stats\n\n' +
        'obiekty = np.array([2, 3, 3, 4, 5, 5, 6, 7, 7, 8, 9, 10])  # setki\n' +
        'czas_ms = np.array([11.8, 14.3, 8.5, 10.3, 10.4, 11.4, 12.8, 13.8, 9.7, 16.1, 14.2, 16.1])\n\n' +
        'r = stats.linregress(obiekty, czas_ms)\n' +
        't = stats.t.ppf(0.975, df=len(obiekty) - 2)\n' +
        'print(round(r.slope, 3), round(r.stderr, 3), round(r.pvalue, 3))\n' +
        'print(round(r.slope - t * r.stderr, 3), round(r.slope + t * r.stderr, 3))',
      note: 'Wydruk: `0.599 0.249 0.037`, potem `0.045 1.153` (lekcja pokazuje 0,044 i 1,154, bo liczy z zaokrąglonych 0,599 i 0,555).',
    },
    {
      title: 'Bootstrap par',
      code:
        'import numpy as np\n\n' +
        'obiekty = np.array([2, 3, 3, 4, 5, 5, 6, 7, 7, 8, 9, 10])\n' +
        'czas_ms = np.array([11.8, 14.3, 8.5, 10.3, 10.4, 11.4, 12.8, 13.8, 9.7, 16.1, 14.2, 16.1])\n\n' +
        'rng = np.random.default_rng(7)\n' +
        'n = len(obiekty)\n' +
        'idx = rng.integers(0, n, (10_000, n))          # numery sesji: całe pary\n' +
        'idx = idx[[len(set(obiekty[i])) > 1 for i in idx]]   # pomiń próby z jednym x\n' +
        'nachylenia = np.array([np.polyfit(obiekty[i], czas_ms[i], 1)[0] for i in idx])\n' +
        'print(np.percentile(nachylenia, [2.5, 97.5]).round(3))\n' +
        'print(round((nachylenia <= 0).mean(), 3))',
      note: 'Wydruk przy ziarnie 7: `[0.057 1.104]`, potem `0.019`. Przy wielu próbkach na sesję losuj identyfikatory sesji, nie wiersze.',
    },
    {
      title: 'Pas ufności i przedział predykcji (statsmodels)',
      code:
        'import pandas as pd\n' +
        'import statsmodels.formula.api as smf\n\n' +
        '# df: jeden wiersz na sesję, kolumny obiekty (setki), sredni_czas_klatki_ms\n' +
        'fit = smf.ols("sredni_czas_klatki_ms ~ obiekty", df).fit()\n' +
        'print(fit.conf_int())                  # przedziały przesunięcia i nachylenia\n' +
        'p = fit.get_prediction(pd.DataFrame({"obiekty": [9]})).summary_frame(alpha=0.05)\n' +
        'print(p[["mean", "mean_ci_lower", "mean_ci_upper", "obs_ci_lower", "obs_ci_upper"]])',
      note: 'Kolumny `mean_ci_*` to pas ufności prostej (średni czas), `obs_ci_*` — przedział predykcji (jedna sesja).',
    },
  ],
  sql: [
    {
      title: 'Model z wartościami p (BigQuery ML)',
      code:
        'CREATE OR REPLACE MODEL `projekt.stacja.taras_obiekty`\n' +
        'OPTIONS (\n' +
        "  MODEL_TYPE = 'LINEAR_REG',\n" +
        "  INPUT_LABEL_COLS = ['sredni_czas_klatki_ms'],\n" +
        '  CALCULATE_P_VALUES = TRUE,\n' +
        "  CATEGORY_ENCODING_METHOD = 'DUMMY_ENCODING'\n" +
        ') AS\n' +
        'SELECT obiekty / 100 AS obiekty_setki, sredni_czas_klatki_ms\n' +
        'FROM `projekt.stacja.sesje`\n' +
        "WHERE strefa = 'taras';\n\n" +
        'SELECT processed_input, weight, standard_error, p_value\n' +
        'FROM ML.ADVANCED_WEIGHTS(MODEL `projekt.stacja.taras_obiekty`);',
      note: 'Jeden wiersz na sesję Tarasu; obiekty w setkach. Zakładamy kolumnę `obiekty` (średnia liczba obiektów w kadrze w sesji).',
    },
    {
      title: 'Nachylenie i błąd standardowy ręcznie',
      code:
        'WITH d AS (\n' +
        '  SELECT obiekty / 100 AS x, sredni_czas_klatki_ms AS y\n' +
        '  FROM `projekt.stacja.sesje`\n' +
        "  WHERE strefa = 'taras'\n" +
        '),\n' +
        'prosta AS (\n' +
        '  SELECT COVAR_SAMP(x, y) / VAR_SAMP(x) AS nachylenie,\n' +
        '         AVG(y) - COVAR_SAMP(x, y) / VAR_SAMP(x) * AVG(x) AS przesuniecie,\n' +
        '         VAR_SAMP(x) * (COUNT(*) - 1) AS suma_kw_odch_x,\n' +
        '         COUNT(*) AS liczba\n' +
        '  FROM d\n' +
        ')\n' +
        'SELECT p.nachylenie,\n' +
        '       SQRT(SUM(POW(d.y - p.przesuniecie - p.nachylenie * d.x, 2)) / (p.liczba - 2))\n' +
        '         / SQRT(p.suma_kw_odch_x) AS blad_standardowy\n' +
        'FROM d CROSS JOIN prosta AS p\n' +
        'GROUP BY p.nachylenie, p.suma_kw_odch_x, p.liczba;',
      note: 'Bootstrap rób w Pythonie na danych zagregowanych do sesji (jeden wiersz = jedna sesja).',
    },
  ],
  links: [
    { label: 'Bootstrap', lessonId: '6.8' },
    { label: 'Bootstrap grupowy', lessonId: '6.9' },
    { label: 'Przedział predykcji', lessonId: '6.14' },
    { label: 'Co znaczy wartość p', lessonId: '7.2' },
    { label: 'Test i przedział', lessonId: '7.6' },
    { label: 'Brak dowodu to nie dowód braku', lessonId: '7.12' },
    { label: 'Regresja liniowa', lessonId: '9.1' },
    { label: 'Reszty i R²', lessonId: '9.2' },
    { label: 'Błędy odporne', lessonId: '9.5' },
    { label: 'Dane w grupach', lessonId: '9.11' },
    { label: 'Test korelacji', lessonId: '8.F1' },
  ],
};
