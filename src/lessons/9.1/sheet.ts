/**
 * Ściąga 9.1. Python uruchomiony w tej postaci (numpy, scipy, matplotlib); wydruki w uwagach.
 * SQL przejrzany pod składnię BigQuery (tabela `projekt.stacja.sesje`, kolumna `obiekty` jak w 1.10,
 * czas klatki jako `sredni_czas_klatki_ms` według ustaleń spójności). Bez C#.
 */
import { fmtFixed, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { mean, pearson, sd } from '../../stats/describe';
import { UNIT, X5, Y5, fit, sse } from './model';

const F = fit(X5, Y5), MX = mean(X5), MY = mean(Y5), R = pearson(X5, Y5), SX = sd(X5, 0), SY = sd(Y5, 0);
const P1 = F.intercept + F.slope * X5[0];
const py = (a: readonly number[]): string => a.join(', ');

export const sheet: Sheet = {
  words: [
    { name: 'przewidywanie', formula: 'przesunięcie + nachylenie × x', note: `Sesja 1: ${fmtFixed(F.intercept, 2)} + ${fmtFixed(F.slope, 2)} × ${fmtNum(X5[0])} = ${fmtFixed(P1, 2)} ms.` },
    { name: 'odstęp', formula: 'y − przewidywanie', note: `Sesja 1: ${fmtNum(Y5[0])} − ${fmtFixed(P1, 2)} = ${fmtFixed(Y5[0] - P1, 2)} ms. Pionowa odległość punktu od prostej.` },
    { name: 'suma kwadratów odstępów', formula: 'suma (odstęp²)', note: `Na dnie (prosta regresji) ${fmtFixed(F.sse, 2)}; prosta pozioma na wysokości średniej: ${fmtFixed(sse(X5, Y5, MY, 0), 2)}.` },
    { name: 'nachylenie', formula: 'suma (odchylenie x × odchylenie y) / suma (odchylenie x)²', note: `${fmtNum(F.sxy)} / ${fmtNum(F.sxx)} = ${fmtFixed(F.slope, 2)} ms na 100 obiektów.` },
    { name: 'nachylenie (drugą drogą)', formula: 'korelacja × odchylenie y / odchylenie x', note: `${fmtNum(R, 2)} × ${fmtNum(SY)} / ${fmtNum(SX)} = ${fmtFixed(R * SY / SX, 2)}. Równe korelacji tylko przy równych odchyleniach.` },
    { name: 'przesunięcie', formula: 'średnia y − nachylenie × średnia x', note: `${fmtNum(MY)} − ${fmtFixed(F.slope, 2)} × ${fmtNum(MX)} = ${fmtFixed(F.intercept, 2)} ms. Dlatego prosta przechodzi przez środek chmury.` },
  ],
  symbols: [
    { tex: '\\hat{y} = b_0 + b_1 x', words: 'przewidywanie (y z daszkiem) = przesunięcie b zero + nachylenie b jeden razy x; daszek nad literą oznacza wartość wyliczoną, nie zmierzoną (lekcja 0.1)' },
    { tex: '\\mathrm{SSE}(b_0,b_1) = \\sum_{i} (y_i - b_0 - b_1 x_i)^2', words: 'suma kwadratów odstępów dla dowolnej prostej: dla każdej sesji i odejmij przewidywanie od y, podnieś do kwadratu, dodaj wszystko' },
    { tex: 'b_1 = \\frac{\\sum (x_i-\\bar x)(y_i-\\bar y)}{\\sum (x_i-\\bar x)^2}', words: 'nachylenie = suma iloczynów odchyleń od średnich / suma kwadratów odchyleń x; kreska nad literą to średnia' },
    { tex: 'b_0 = \\bar y - b_1 \\bar x', words: 'przesunięcie = średnia y − nachylenie × średnia x' },
  ],
  english: [
    { pl: 'regresja liniowa', en: 'linear regression' },
    { pl: 'prosta regresji', en: 'regression line' },
    { pl: 'nachylenie', en: 'slope' },
    { pl: 'przesunięcie', en: 'intercept' },
    { pl: 'przewidywanie', en: 'prediction (fitted value)' },
    { pl: 'metoda najmniejszych kwadratów', en: 'ordinary least squares (OLS)' },
    { pl: 'suma kwadratów odstępów', en: 'sum of squared errors (SSE)' },
    { pl: 'miska błędu', en: 'error (loss) surface' },
    { pl: 'zmienna objaśniająca / objaśniana', en: 'predictor / outcome (response)' },
  ],
  python: [
    {
      title: 'Prosta regresji trzema sposobami',
      code:
        'import numpy as np\nfrom scipy import stats\n\n' +
        `obiekty = np.array([${py(X5.map((v) => v * UNIT))}])\nczas_ms = np.array([${py(Y5)}])\nx = obiekty / 100  # setki obiektów\n\n` +
        'b1, b0 = np.polyfit(x, czas_ms, 1)\nprint(round(b1, 2), round(b0, 2))\n\n' +
        'fit = stats.linregress(x, czas_ms)\nprint(round(fit.slope, 2), round(fit.intercept, 2))\n\n' +
        '# ręcznie, wzorami słownymi\ndx, dy = x - x.mean(), czas_ms - czas_ms.mean()\nb1 = (dx * dy).sum() / (dx ** 2).sum()\nb0 = czas_ms.mean() - b1 * x.mean()\n' +
        'sse = ((czas_ms - (b0 + b1 * x)) ** 2).sum()\nprint(b1, b0, round(sse, 2))',
      note: 'Wydruk: trzy razy `0.85 13.75`, w ostatnim wierszu jeszcze `5.55` (suma kwadratów na dnie).',
    },
    {
      title: 'Miska błędu na siatce',
      code:
        'import numpy as np\nimport matplotlib.pyplot as plt\n\n' +
        `x = np.array([${py(X5)}])\ny = np.array([${py(Y5)}])\n` +
        "b0, b1 = np.meshgrid(np.linspace(6, 21, 61), np.linspace(-0.5, 2, 51), indexing='ij')\n" +
        'sse = ((y[None, None, :] - b0[..., None] - b1[..., None] * x) ** 2).sum(-1)\n' +
        'i, j = np.unravel_index(sse.argmin(), sse.shape)\nprint(b0[i, j], round(b1[i, j], 2), round(sse[i, j], 2))\n\n' +
        "ax = plt.figure().add_subplot(projection='3d')\nax.plot_surface(b0, b1, np.minimum(sse, 60), cmap='Blues')\n" +
        "ax.set_xlabel('przesunięcie'); ax.set_ylabel('nachylenie'); ax.set_zlabel('suma kwadratów')\nplt.show()",
      note: 'Wydruk: `13.75 0.85 5.55` — najniższy węzeł siatki to dno policzone wzorami. Sufit 60 jak w lekcji.',
    },
    {
      title: 'Prosta czasu od obiektów i prosta obiektów od czasu',
      code:
        'import numpy as np\n\nrng = np.random.default_rng(1)\nn = 200\nzx, e = rng.normal(size=n), rng.normal(size=n)\n' +
        'obiekty = 500 + 100 * zx\nczas_ms = 20 + 4 * (0.7 * zx + np.sqrt(1 - 0.7**2) * e)\nx = obiekty / 100\n\n' +
        'b1, b0 = np.polyfit(x, czas_ms, 1)   # czas od obiektów\nc1, c0 = np.polyfit(czas_ms, x, 1)   # obiekty od czasu\n' +
        'print(round(b1, 2), round(b0, 2), round(1 / c1, 2))',
      note: 'Wydruk przy tym ziarnie numpy: `2.91 5.18 5.54`. Druga prosta, przeliczona na ms na 100 obiektów, jest prawie dwa razy stromsza (pułapka 1).',
    },
  ],
  sql: [
    {
      title: 'Nachylenie i przesunięcie wzorami słownymi',
      code:
        'SELECT\n  COUNT(DISTINCT sesja_id) AS liczba_sesji,\n' +
        '  COVAR_POP(obiekty / 100, sredni_czas_klatki_ms) / VAR_POP(obiekty / 100) AS nachylenie,\n' +
        '  AVG(sredni_czas_klatki_ms)\n    - COVAR_POP(obiekty / 100, sredni_czas_klatki_ms) / VAR_POP(obiekty / 100) * AVG(obiekty / 100) AS przesuniecie\n' +
        "FROM `projekt.stacja.sesje`\nWHERE strefa = 'arena';",
      note: 'Kowariancja / wariancja x to ten sam iloraz co suma iloczynów odchyleń / suma kwadratów odchyleń x (oba dzielone przez liczbę sesji, więc dzielnik się skraca). Założenie: jeden wiersz na sesję, bez braków w obu kolumnach.',
    },
    {
      title: 'To samo w BigQuery ML',
      code:
        'CREATE OR REPLACE MODEL `projekt.stacja.czas_od_obiektow`\n' +
        "OPTIONS (model_type = 'LINEAR_REG', input_label_cols = ['sredni_czas_klatki_ms'], data_split_method = 'NO_SPLIT') AS\n" +
        "SELECT obiekty / 100 AS obiekty_setki, sredni_czas_klatki_ms\nFROM `projekt.stacja.sesje`\nWHERE strefa = 'arena';\n\n" +
        'SELECT processed_input, weight\nFROM ML.WEIGHTS(MODEL `projekt.stacja.czas_od_obiektow`);',
      note: 'Wiersz `__INTERCEPT__` to przesunięcie, wiersz `obiekty_setki` to nachylenie. `NO_SPLIT` — bez tego BigQuery ML przy większych tabelach odkłada część wierszy do oceny i dopasowuje prostą do reszty.',
    },
  ],
  links: [
    { label: 'Korelacja i wykres punktowy', lessonId: '1.10' },
    { label: 'Reszty i R²', lessonId: '9.2' },
    { label: 'Niepewność w regresji', lessonId: '9.3' },
    { label: 'Regresja wieloraka', lessonId: '9.4' },
    { label: 'Diagnostyka', lessonId: '9.5' },
    { label: 'Regresja do średniej', lessonId: '9.7' },
    { label: 'Regresja kwantylowa', lessonId: '9.10' },
  ],
};
