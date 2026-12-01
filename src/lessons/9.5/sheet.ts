/**
 * Ściąga 9.5: wzory słowne, symbole, PL–EN, Python (numpy uruchomiony; fragment ze statsmodels to ta sama analiza) i BigQuery.
 * Liczby w notatkach pochodzą z modelu lekcji (uruchomione fragmenty Pythona dają te same wartości).
 */
import { fmtFixed, fmtInt, krotnie } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { COL_R, FULL, IDX_A, IDX_B, LOO, N17, posIn } from './model';
import { cookText, levText, slopeText } from './scene';

const vif = 1 / (1 - COL_R * COL_R);
const lev = (i: number): number => FULL.leverage[posIn(FULL, i)];
const cook = (i: number): number => FULL.cook[posIn(FULL, i)];
/** Liczba tak, jak drukuje ją Python (kropka, minus ASCII). */
const py = (v: number, d: number): string => v.toFixed(d);

export const sheet: Sheet = {
  words: [
    { name: 'dźwignia', formula: '1 / liczba sesji + (x − średnia x)² / suma kwadratów odchyleń x',
      note: `Jak daleko punkt leży od środka chmury w osi x. Sesja A: ${levText(lev(IDX_A))}, sesja B: ${levText(lev(IDX_B))}. Dźwignie wszystkich punktów sumują się do liczby współczynników (dla prostej: 2).` },
    { name: 'wpływ punktu', formula: 'nachylenie ze wszystkimi punktami − nachylenie bez tego punktu',
      note: `Usuwanie po jednym (leave-one-out). Bez A: ${slopeText(LOO[IDX_A].slope)} zamiast ${slopeText(FULL.slope)}. Można też liczyć zmianę wszystkich przewidywań.` },
    { name: 'odległość Cooka', formula: '(reszta standaryzowana)² / liczba współczynników × dźwignia / (1 − dźwignia)',
      note: `Rośnie z resztą i z dźwignią naraz. A: ${cookText(cook(IDX_A))}, B: ${cookText(cook(IDX_B))}. Dla prostej liczba współczynników to 2.` },
    { name: 'czynnik inflacji', formula: '1 / (1 − R² tej kolumny z pozostałych)',
      note: `Dla dwóch kolumn R² to korelacja²: 1 / (1 − ${fmtFixed(COL_R, 2)}²) = ${fmtFixed(vif, 1)}.` },
    { name: 'wzrost błędu standardowego', formula: '√czynnik inflacji',
      note: `Błąd standardowy współczynnika rośnie ${krotnie(Math.sqrt(vif), 1)} (√${fmtFixed(vif, 1)}).` },
  ],
  symbols: [
    { tex: 'h_i = \\frac1n + \\frac{(x_i-\\bar x)^2}{\\sum (x_j-\\bar x)^2}', words: 'dźwignia punktu i: 1 / liczba punktów + (x punktu − średnia x)² / suma kwadratów odchyleń x' },
    { tex: 'D_i = \\frac{e_i^2}{p\\,s^2}\\cdot\\frac{h_i}{(1-h_i)^2}', words: 'odległość Cooka: reszta do kwadratu / (liczba współczynników × odchylenie reszt do kwadratu), razy funkcja dźwigni; p to liczba współczynników, s odchylenie reszt (przez liczba sesji − 2)' },
    { tex: '\\mathrm{VIF}_j = \\frac{1}{1-R_j^2}', words: 'czynnik inflacji kolumny j: 1 / (1 − R² kolumny j opisanej pozostałymi kolumnami)' },
  ],
  english: [
    { pl: 'dźwignia', en: 'leverage' },
    { pl: 'punkt wpływowy', en: 'influential point' },
    { pl: 'wartość odstająca', en: 'outlier' },
    { pl: 'odległość Cooka', en: 'Cook’s distance' },
    { pl: 'niestały rozrzut reszt', en: 'heteroscedasticity' },
    { pl: 'błędy odporne', en: 'heteroscedasticity-consistent (robust) standard errors, HC0–HC3' },
    { pl: 'współliniowość', en: '(multi)collinearity' },
    { pl: 'czynnik inflacji wariancji', en: 'variance inflation factor (VIF)' },
    { pl: 'usuwanie po jednym', en: 'leave-one-out' },
  ],
  python: [
    {
      title: 'Dźwignia, odległość Cooka i usuwanie po jednym (numpy)',
      code:
        'import numpy as np\n\n' +
        'obiekty = np.array([3.0, 3.4, 3.8, 4.0, 4.3, 4.6, 4.9, 5.0, 5.2, 5.5, 5.8, 6.1, 6.4, 6.8, 7.0, 16.0, 5.0])  # setki; dwie ostatnie to sesje A i B\n' +
        'czas_ms = np.array([21.1, 24.5, 23.0, 23.8, 25.8, 22.2, 22.5, 23.3, 20.2, 23.5, 21.5, 24.9, 24.1, 22.7, 21.9, 33.0, 30.0])\n' +
        'n = len(obiekty)\n\n' +
        'nachylenie, przesuniecie = np.polyfit(obiekty, czas_ms, 1)\n' +
        'reszty = czas_ms - (przesuniecie + nachylenie * obiekty)\n\n' +
        'odleglosc = obiekty - obiekty.mean()\n' +
        'dzwignia = 1 / n + odleglosc**2 / (odleglosc**2).sum()\n' +
        's2 = (reszty**2).sum() / (n - 2)  # odchylenie reszt do kwadratu\n' +
        'cook = reszty**2 / (2 * s2) * dzwignia / (1 - dzwignia)**2\n\n' +
        'bez = np.array([np.polyfit(np.delete(obiekty, i), np.delete(czas_ms, i), 1)[0] for i in range(n)])\n\n' +
        'print(round(nachylenie, 3), round(dzwignia[15], 3), round(dzwignia[16], 3))\n' +
        'print(round(cook[15], 1), round(cook[16], 2))\n' +
        'print(round(bez[15], 3), round(bez[16], 3))',
      note: `Wydruk: \`${py(FULL.slope, 3)} ${py(lev(IDX_A), 3)} ${py(lev(IDX_B), 3)}\`, potem \`${py(cook(IDX_A), 1)} ${py(cook(IDX_B), 2)}\`, potem \`${py(LOO[IDX_A].slope, 3)} ${py(LOO[IDX_B].slope, 3)}\`. Ostatnia para to nachylenie bez sesji A i bez sesji B (${fmtInt(N17)} sesji, indeksy od zera).`,
    },
    {
      title: 'To samo ze statsmodels, plus błędy odporne i czynnik inflacji',
      code:
        'import pandas as pd\n' +
        'import statsmodels.formula.api as smf\n' +
        'from statsmodels.stats.outliers_influence import variance_inflation_factor\n' +
        'from statsmodels.graphics.regressionplots import influence_plot\n\n' +
        '# obiekty i czas_ms jak w poprzednim fragmencie\n' +
        'df = pd.DataFrame({"obiekty": obiekty, "czas_klatki_ms": czas_ms})\n' +
        'fit = smf.ols("czas_klatki_ms ~ obiekty", df).fit()\n\n' +
        'infl = fit.get_influence()\n' +
        'dzwignia = infl.hat_matrix_diag        # dźwignia\n' +
        'cook = infl.cooks_distance[0]          # odległość Cooka\n' +
        'dfbetas = infl.dfbetas                 # zmiana każdego współczynnika po usunięciu punktu\n\n' +
        'odporny = fit.get_robustcov_results(cov_type="HC3")   # albo smf.ols(...).fit(cov_type="HC3")\n' +
        'print(odporny.bse)\n\n' +
        '# czynnik inflacji: tabela df2 z kolumnami obiekty i trojkaty (plus kolumna stałych)\n' +
        'X = df2[["obiekty", "trojkaty"]].assign(stala=1.0)\n' +
        'print(variance_inflation_factor(X.values, 0))\n\n' +
        'influence_plot(fit)                    # wykres: reszta, dźwignia i odległość Cooka',
      note: `Wymaga biblioteki statsmodels. hat_matrix_diag to dźwignia z poprzedniego fragmentu, a cooks_distance[0] to jego odległość Cooka (dla sesji A: ${levText(lev(IDX_A))} i ${cookText(cook(IDX_A))}). df2 to tabela sesji z dodatkową kolumną trojkaty.`,
    },
    {
      title: 'Czynnik inflacji z korelacji i z macierzy korelacji (numpy)',
      code:
        'import numpy as np\n\n' +
        `r = ${py(COL_R, 2)}\n` +
        'czynnik_inflacji = 1 / (1 - r**2)\n' +
        'print(round(czynnik_inflacji, 1), round(np.sqrt(czynnik_inflacji), 1))\n\n' +
        '# to samo z danych: czynnik inflacji z odwrotności macierzy korelacji kolumn\n' +
        'rng = np.random.default_rng(5)\n' +
        'obiekty = rng.normal(5, 1.5, 40)\n' +
        'trojkaty = 5 + 0.98 * (obiekty - 5) + 0.2 * rng.normal(0, 1.5, 40)\n' +
        'X = np.column_stack([obiekty, trojkaty])\n' +
        'print(np.round(np.diag(np.linalg.inv(np.corrcoef(X, rowvar=False))), 1))',
      note: `Wydruk: \`${py(vif, 1)} ${py(Math.sqrt(vif), 1)}\`, potem \`[18.6 18.6]\` (korelacja wylosowanych kolumn wyszła nieco niższa niż ${fmtFixed(COL_R, 2)}, więc czynnik też).`,
    },
  ],
  sql: [
    {
      title: 'Dźwignia każdej sesji Areny',
      code:
        'WITH s AS (\n' +
        '  SELECT sesja_id, obiekty / 100 AS x\n' +
        '  FROM `projekt.stacja.sesje`\n' +
        "  WHERE strefa = 'arena' AND obiekty IS NOT NULL\n" +
        '), z AS (\n' +
        '  SELECT sesja_id, x, AVG(x) OVER () AS srednia_x, COUNT(*) OVER () AS liczba_sesji\n' +
        '  FROM s\n' +
        ')\n' +
        'SELECT sesja_id,\n' +
        '  1 / liczba_sesji + POW(x - srednia_x, 2) / SUM(POW(x - srednia_x, 2)) OVER () AS dzwignia\n' +
        'FROM z\n' +
        'ORDER BY dzwignia DESC;',
      note: 'Założenie: jeden wiersz na sesję. Średnie liczy podzapytanie, bo okno nie może stać wewnątrz innego okna. Usuwanie po jednym i odległość Cooka liczy się w Pythonie.',
    },
    {
      title: 'Współliniowość: korelacja kolumn i czynnik inflacji',
      code:
        'SELECT\n' +
        '  CORR(obiekty, trojkaty) AS korelacja,\n' +
        '  1 / (1 - POW(CORR(obiekty, trojkaty), 2)) AS czynnik_inflacji\n' +
        'FROM `projekt.stacja.sesje`\n' +
        "WHERE strefa = 'arena';",
      note: 'CORR pomija wiersze z brakiem w którejkolwiek kolumnie. Wzór dla czynnika inflacji jest dokładny tylko przy dwóch kolumnach; przy większej liczbie kolumn trzeba regresji jednej kolumny na pozostałe.',
    },
  ],
  links: [
    { label: 'Wykres pudełkowy i wartości odstające', lessonId: '1.6' },
    { label: 'Dwie zmienne: rozrzut, kowariancja, korelacja', lessonId: '1.10' },
    { label: 'Przekształcenia', lessonId: '3.20' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Założenia i ich sprawdzanie', lessonId: '7.11' },
    { label: 'Test Durbina–Watsona', lessonId: '8.G3' },
    { label: 'Reszty i R²', lessonId: '9.2' },
    { label: 'Niepewność w regresji', lessonId: '9.3' },
    { label: 'Regresja wieloraka', lessonId: '9.4' },
    { label: 'Regresja kwantylowa', lessonId: '9.10' },
    { label: 'Modele wielopoziomowe', lessonId: '9.11' },
    { label: 'Wygładzanie', lessonId: '9.12' },
  ],
};
