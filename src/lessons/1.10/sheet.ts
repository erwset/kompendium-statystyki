/**
 * Lekcja 1.10 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 * Dane w pierwszym kodzie Pythona to pięć sesji z kroków (w sztukach obiektów), wstawiane z tych samych stałych;
 * wyniki w uwagach liczone funkcjami z model.ts. Python uruchomiony w tej postaci (seaborn nie jest potrzebny —
 * „górę” liczy numpy.histogram2d). SQL przejrzany pod składnię BigQuery (tabela `projekt.stacja.sesje`
 * jak w lekcjach 1.4 i 1.9, kolumna `obiekty` = średnia liczba obiektów w kadrze w sesji), lokalnie nieuruchamialny. Bez C#.
 */
import { fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { covariance } from '../../stats/describe';
import { DEFAULT_PAIR } from '../../world';
import { BINS, BIG_X_DOMAIN, BIG_Y_DOMAIN, SMALL, SMALL_UNITS, SMALL_X, SMALL_Y, UNIT } from './model';

const xs = SMALL_X.map((v) => v * UNIT);
const py = (a: readonly number[]): string => a.map((v) => String(v)).join(', ');
const covSample = covariance(xs, SMALL_Y, 1);

export const sheet: Sheet = {
  words: [
    { name: 'pole prostokąta', formula: '(x − średnia x) × (y − średnia y)', note: `Sesja 1: (${fmtNum(SMALL_X[0])} − ${fmtNum(SMALL.mx)}) × (${fmtNum(SMALL_Y[0])} − ${fmtNum(SMALL.my)}) = ${fmtNum(SMALL.areas[0])}. Dodatnie, gdy obie wartości leżą po tej samej stronie średnich.` },
    { name: 'kowariancja', formula: 'suma pól ze znakiem / liczba sesji', note: `${fmtNum(SMALL.sumAreas)} / ${fmtInt(SMALL.n)} = ${fmtNum(SMALL.cov)} (setki × ms); w sztukach obiektów ${fmtInt(SMALL_UNITS.cov)}. Ma jednostkę, więc nie mówi o sile.` },
    { name: 'korelacja', formula: 'kowariancja / (odchylenie standardowe x × odchylenie standardowe y)', note: `${fmtNum(SMALL.cov)} / (${fmtNum(SMALL.sx)} × ${fmtNum(SMALL.sy)}) = ${fmtNum(SMALL.r)}. Bez jednostki, zawsze od −1 do 1.` },
    { name: 'korelacja (drugą drogą)', formula: 'średnia z (wynik z x × wynik z y)', note: `Ten sam wynik: (${SMALL.zprod.map((v, k) => (k > 0 && v < 0 ? `(${fmtNum(v)})` : fmtNum(v))).join(' + ')}) / ${fmtInt(SMALL.n)} = ${fmtNum(SMALL.r)}.` },
  ],
  symbols: [
    { tex: '\\mathrm{cov}(x,y) = \\frac{1}{n}\\sum_{i=1}^{n} (x_i - \\bar{x})(y_i - \\bar{y})', words: 'kowariancja = suma pól (x numer i − średnia x) × (y numer i − średnia y) podzielona przez liczbę par n; „średnie pole prostokąta od środka chmury”; kreska nad literą to średnia' },
    { tex: 'r = \\frac{\\mathrm{cov}(x,y)}{s_x\\, s_y}', words: 'korelacja r = kowariancja podzielona przez iloczyn odchyleń standardowych s obu kolumn; „kowariancja w jednostkach odchyleń”' },
    { tex: 'r = \\frac{1}{n}\\sum_{i=1}^{n} z_{x,i}\\, z_{y,i}', words: 'korelacja = średni iloczyn wyników z: z numer i dla x razy z numer i dla y, zsumowane i podzielone przez n' },
  ],
  english: [
    { pl: 'kowariancja', en: 'covariance' },
    { pl: 'korelacja (Pearsona)', en: 'Pearson correlation coefficient' },
    { pl: 'wykres punktowy', en: 'scatter plot' },
    { pl: 'środek chmury', en: 'centroid' },
    { pl: 'zależność liniowa', en: 'linear relationship' },
    { pl: 'czwórka Anscombe’a', en: 'Anscombe’s quartet' },
  ],
  python: [
    {
      title: 'Kowariancja i korelacja pięciu sesji (numpy, scipy, pandas)',
      code:
        'import numpy as np\n' +
        'import pandas as pd\n' +
        'from scipy import stats\n\n' +
        `obiekty = np.array([${py(xs)}])  # obiekty w kadrze, średnio na sesję\n` +
        `czas_klatki_ms = np.array([${py(SMALL_Y)}])\n\n` +
        'print("kowariancja, przez n:", np.cov(obiekty, czas_klatki_ms, ddof=0)[0, 1])\n' +
        'print("kowariancja, przez n - 1:", np.cov(obiekty, czas_klatki_ms)[0, 1])\n' +
        'print("korelacja:", round(np.corrcoef(obiekty, czas_klatki_ms)[0, 1], 4))\n' +
        'print("pearsonr:", round(stats.pearsonr(obiekty, czas_klatki_ms).statistic, 4))\n\n' +
        'z_x = (obiekty - obiekty.mean()) / obiekty.std()\n' +
        'z_y = (czas_klatki_ms - czas_klatki_ms.mean()) / czas_klatki_ms.std()\n' +
        'print("średni iloczyn wyników z:", round(np.mean(z_x * z_y), 4))\n\n' +
        'df = pd.DataFrame({"obiekty": obiekty, "czas_klatki_ms": czas_klatki_ms})\n' +
        'print(df[["obiekty", "czas_klatki_ms"]].corr().round(4))',
      note: `Wynik: kowariancja przez n ${fmtInt(SMALL_UNITS.cov)}, przez n − 1 ${fmtInt(covSample)}; korelacja wszędzie ${fmtNum(SMALL.r)} (Python pisze liczby z kropką). \`np.cov\` domyślnie dzieli przez n − 1, więc kowariancja wychodzi inna niż w lekcji, a korelacja nie: dzielniki się skracają. \`.std()\` w numpy dzieli przez n, jak w lekcji.`,
    },
    {
      title: '„Góra gęstości”: liczba sesji w kratkach',
      code:
        'import numpy as np\n\n' +
        'rng = np.random.default_rng(8)\n' +
        `zx, e = rng.standard_normal((2, ${DEFAULT_PAIR.n}))\n` +
        `obiekty = ${DEFAULT_PAIR.xMean} + ${DEFAULT_PAIR.xSd} * zx\n` +
        `czas_klatki_ms = ${DEFAULT_PAIR.yMean} + ${DEFAULT_PAIR.ySd} * (${DEFAULT_PAIR.strength} * zx + np.sqrt(1 - ${DEFAULT_PAIR.strength}**2) * e)\n` +
        'print("korelacja:", round(np.corrcoef(obiekty, czas_klatki_ms)[0, 1], 2))\n\n' +
        `licznosci, _, _ = np.histogram2d(obiekty, czas_klatki_ms, bins=${BINS}, range=[[${BIG_X_DOMAIN[0] * UNIT}, ${BIG_X_DOMAIN[1] * UNIT}], [${BIG_Y_DOMAIN[0]}, ${BIG_Y_DOMAIN[1]}]])\n` +
        'print(licznosci.astype(int))',
      note: `Ten sam przepis co generator Stacji: prawdziwa korelacja ${fmtNum(DEFAULT_PAIR.strength, 1)}, z próbki wychodzi blisko, ale nie równo. Tablica to wysokości słupków z kroku 7: wiersz = kratka obiektów, kolumna = kratka czasu klatki; duże liczby układają się wzdłuż przekątnej. Ten sam widok z góry jako obrazek: \`seaborn.histplot(x=obiekty, y=czas_klatki_ms, bins=${BINS})\`.`,
    },
  ],
  sql: [
    {
      title: 'Korelacja i kowariancja w każdej strefie',
      code:
        'SELECT\n' +
        '  strefa,\n' +
        '  COUNT(*) AS liczba_sesji,\n' +
        '  CORR(obiekty, czas_klatki_ms) AS korelacja,\n' +
        '  COVAR_POP(obiekty, czas_klatki_ms) AS kowariancja_n,\n' +
        '  COVAR_SAMP(obiekty, czas_klatki_ms) AS kowariancja_n_minus_1\n' +
        'FROM `projekt.stacja.sesje`\n' +
        "WHERE DATE(czas_startu) = DATE '2026-11-10'\n" +
        'GROUP BY strefa\n' +
        'ORDER BY korelacja DESC;',
      note: '`CORR` to korelacja Pearsona. `COVAR_POP` dzieli przez liczbę sesji (jak w lekcji), `COVAR_SAMP` — przez liczbę − 1. Zawsze patrz na `liczba_sesji`: przy kilkunastu sesjach korelacja skacze. Założenia: jeden wiersz na sesję, `obiekty` i `czas_klatki_ms` typu FLOAT64, `czas_startu` typu TIMESTAMP.',
    },
    {
      title: 'Korelacja ręcznie: średni iloczyn wyników z',
      code:
        'WITH z AS (\n' +
        '  SELECT\n' +
        '    strefa,\n' +
        '    SAFE_DIVIDE(obiekty - AVG(obiekty) OVER w, STDDEV_POP(obiekty) OVER w) AS z_obiekty,\n' +
        '    SAFE_DIVIDE(czas_klatki_ms - AVG(czas_klatki_ms) OVER w, STDDEV_POP(czas_klatki_ms) OVER w) AS z_czas\n' +
        '  FROM `projekt.stacja.sesje`\n' +
        "  WHERE DATE(czas_startu) = DATE '2026-11-10'\n" +
        '  WINDOW w AS (PARTITION BY strefa)\n' +
        ')\n' +
        'SELECT\n' +
        '  strefa,\n' +
        '  COUNT(*) AS liczba_sesji,\n' +
        '  AVG(z_obiekty * z_czas) AS korelacja_recznie\n' +
        'FROM z\n' +
        'GROUP BY strefa;',
      note: 'Wynik zgadza się z `CORR`. `STDDEV_POP` dzieli przez liczbę, tak jak wyniki z w lekcji; `SAFE_DIVIDE` zwraca NULL zamiast błędu, gdy w strefie wszystkie wartości są równe (odchylenie 0). `WINDOW w` to nazwane okno — ta sama strefa dla każdej średniej i odchylenia.',
    },
  ],
  links: [
    { label: 'Standaryzacja: wyniki z', lessonId: '1.9' },
    { label: 'Korelacja rangowa: zależności wygięte i odporność na odstające', lessonId: '1.11' },
    { label: 'Paradoks Simpsona: grupy odwracają kierunek', lessonId: '1.14' },
    { label: 'Rozkład łączny dwóch zmiennych', lessonId: '2.13' },
    { label: 'Rozkład normalny wielowymiarowy: chmura i elipsa', lessonId: '3.18' },
    { label: 'Regresja liniowa: nachylenie', lessonId: '9.1' },
    { label: 'Diagnostyka regresji: punkty, które ciągną wynik', lessonId: '9.5' },
    { label: 'Pięć wyjaśnień zależności: przyczyna to tylko jedno', lessonId: '11.1' },
  ],
};

