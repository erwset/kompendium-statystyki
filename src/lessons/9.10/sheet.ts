/** Ściąga 9.10: wzory słowne, symbole, PL–EN, Python (numpy, scipy, statsmodels) i SQL (BigQuery). Bez C#. */
import { fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BUDGET, N, TAIL_N } from './model';

const FIT_CODE = `import numpy as np
from scipy.optimize import linprog

rng = np.random.default_rng(7)
n = 400
obiekty = rng.uniform(2, 10, n)                                   # setki obiektów w kadrze
czas = 10 + obiekty + rng.normal(size=n) * 0.5 * obiekty          # szum rośnie z obiektami


def strata_kwantylowa(reszty, tau):
    # nad linią (reszta > 0) odstęp waży tau, pod linią 1 - tau
    return np.where(reszty >= 0, tau * reszty, (tau - 1) * reszty).sum()


def regresja_kwantylowa(x, y, tau):
    # zmienne: przesunięcie, nachylenie, odstępy nad linią (u) i pod linią (v)
    # minimalizujemy tau * suma(u) + (1 - tau) * suma(v) przy y = a + b * x + u - v
    m = len(x)
    koszt = np.r_[0, 0, np.full(m, tau), np.full(m, 1 - tau)]
    rownania = np.c_[np.ones(m), x, np.eye(m), -np.eye(m)]
    granice = [(None, None)] * 2 + [(0, None)] * (2 * m)
    wynik = linprog(koszt, A_eq=rownania, b_eq=y, bounds=granice, method="highs")
    return wynik.x[0], wynik.x[1]


for tau in (0.05, 0.5, 0.95):
    a, b = regresja_kwantylowa(obiekty, czas, tau)
    nad = (czas > a + b * obiekty).sum()
    strata = strata_kwantylowa(czas - (a + b * obiekty), tau)
    print(tau, round(a, 2), round(b, 2), nad, round(strata, 1))

a, b = regresja_kwantylowa(obiekty, czas, 0.95)
print(round((${BUDGET} - a) / b * 100))   # obiekty, przy których p95 dochodzi do budżetu ${BUDGET} ms`;

const STATSMODELS_CODE = `import numpy as np
import pandas as pd
import statsmodels.formula.api as smf

rng = np.random.default_rng(7)
df = pd.DataFrame({"obiekty": rng.uniform(2, 10, 400)})
df["czas_klatki_ms"] = 10 + df.obiekty + rng.normal(size=400) * 0.5 * df.obiekty

fit = smf.quantreg("czas_klatki_ms ~ obiekty", df).fit(q=0.95)
print(fit.params)                                    # przesunięcie i nachylenie linii p95
print(fit.conf_int())                                # przedziały współczynników

wachlarz = {q: smf.quantreg("czas_klatki_ms ~ obiekty", df).fit(q=q).params["obiekty"] for q in (0.05, 0.5, 0.95)}
print(wachlarz)                                      # nachylenie dla p5, mediany i p95

print((df.czas_klatki_ms > fit.fittedvalues).mean()) # odsetek sesji nad linią, ma być bliski 0,05`;

export const sheet: Sheet = {
  words: [
    { name: 'strata kwantylowa', formula: 'rząd kwantyla × suma odstępów nad linią + (1 − rząd kwantyla) × suma odstępów pod linią', note: 'Rząd kwantyla to na przykład 0,95 dla p95. Odstęp to różnica czasu klatki sesji i linii.' },
    { name: 'sesje nad linią na dnie straty', formula: 'najwyżej (1 − rząd kwantyla) × liczba sesji', note: `Dla p95 przy ${fmtInt(N)} sesjach najwyżej ${fmtInt(TAIL_N)}, zwykle ${fmtInt(TAIL_N - 1)} lub ${fmtInt(TAIL_N)}, bo linia przechodzi dokładnie przez 2 sesje.` },
    { name: 'zmiana straty po podniesieniu linii o 1 ms', formula: '−rząd kwantyla × sesje nad linią + (1 − rząd kwantyla) × sesje pod linią', note: 'Bez przechodzenia przez sesje. Dla 30 sesji nad linią i 370 pod nią: −0,95 × 30 + 0,05 × 370 = −10, więc linię opłaca się podnosić.' },
    { name: 'strata dla mediany', formula: 'połowa × suma wartości bezwzględnych odstępów', note: 'Linia o najmniejszej stracie to mediana (dla stałej linii) albo prosta medianowa.' },
    { name: 'regresja kwantylowa', formula: 'prosta o najmniejszej stracie kwantylowej' },
    { name: 'obiekty (setki) przy budżecie', formula: '(budżet − przesunięcie linii p95) / nachylenie linii p95', note: `Na przykład (${fmtInt(BUDGET)} − 10,0) / 1,8 = 8,33 setki, czyli 833 obiekty. Wynik poza zakresem danych jest tylko ekstrapolacją.` },
  ],
  symbols: [
    { tex: '\\rho_\\tau(u) = u\\,(\\tau - \\mathbb{1}[u<0])', words: 'strata dla jednego odstępu u (czas klatki sesji − linia): τ × u nad linią i (τ − 1) × u pod linią, czyli zawsze nieujemna; τ (tau) to rząd kwantyla, np. 0,95 dla p95' },
    { tex: '\\min_{b_0,b_1} \\sum_i \\rho_\\tau(y_i - b_0 - b_1 x_i)', words: 'szukamy przesunięcia b₀ i nachylenia b₁ o najmniejszej sumie strat po wszystkich sesjach; y to czas klatki sesji, x liczba obiektów w kadrze' },
    { tex: 'Q_y(\\tau \\mid x) = b_0 + b_1 x', words: 'kwantyl rzędu τ czasu klatki przy x obiektach = przesunięcie + nachylenie × x' },
  ],
  english: [
    { pl: 'regresja kwantylowa', en: 'quantile regression' },
    { pl: 'strata kwantylowa', en: 'quantile (pinball, check) loss' },
    { pl: 'regresja medianowa', en: 'median (least absolute deviations, LAD) regression' },
    { pl: 'kwantyl warunkowy', en: 'conditional quantile' },
    { pl: 'budżet wydajności', en: 'performance budget' },
    { pl: 'nachylenie, przesunięcie', en: 'slope, intercept' },
  ],
  python: [
    {
      title: 'Regresja kwantylowa dla p5, mediany i p95 (numpy, scipy)',
      code: FIT_CODE,
      note: 'Wydruk: `0.05 9.67 0.21 379 115.0`, `0.5 10.07 0.94 199 462.4`, `0.95 10.79 1.66 19 119.1`, na końcu `856`. Kolumny wydruku: kwantyl, przesunięcie, nachylenie, sesje nad linią, strata. Nad linią p95 leży 19 z 400 sesji, a granica budżetu wychodzi przy 856 obiektach (to inne losowanie niż w lekcji, więc liczby się różnią).',
    },
    {
      title: 'To samo w statsmodels (przedziały współczynników i wachlarz)',
      code: STATSMODELS_CODE,
      note: 'Wymaga pakietu statsmodels (nie ma go w numpy ani scipy). `conf_int()` daje przedziały współczynników; dla własnej niepewności prostej p95 dobry jest też bootstrap par z lekcji 9.3. Odpowiednik w scikit-learn: `QuantileRegressor(quantile=0.95, alpha=0)`.',
    },
  ],
  sql: [
    {
      title: 'P95 i średnia w koszykach obiektów (Galeria)',
      code: "SELECT\n  DIV(obiekty, 200) * 200 AS koszyk_obiektow,  -- obiekty: liczba obiektów w kadrze sesji, jak w lekcjach 9.4 i 9.6\n  COUNT(DISTINCT sesja_id) AS sesje,\n  AVG(sredni_czas_klatki_ms) AS srednia_ms,\n  APPROX_QUANTILES(sredni_czas_klatki_ms, 100)[OFFSET(95)] AS p95_ms\nFROM `projekt.stacja.sesje`\nWHERE strefa = 'galeria'\nGROUP BY koszyk_obiektow\nORDER BY koszyk_obiektow;",
      note: 'BigQuery ML nie ma regresji kwantylowej, więc w SQL przybliżamy ją koszykami; sam model dopasuj w Pythonie na danych pobranych z BigQuery. `APPROX_QUANTILES(x, 100)[OFFSET(95)]` to przybliżony 95. percentyl.',
    },
    {
      title: 'Odsetek sesji ponad budżet w koszykach',
      code: `SELECT\n  DIV(obiekty, 200) * 200 AS koszyk_obiektow,\n  COUNT(*) AS sesje,\n  COUNTIF(sredni_czas_klatki_ms > ${BUDGET}) AS ponad_budzet,\n  SAFE_DIVIDE(COUNTIF(sredni_czas_klatki_ms > ${BUDGET}), COUNT(*)) AS odsetek_ponad_budzet\nFROM \`projekt.stacja.sesje\`\nWHERE strefa = 'galeria'\nGROUP BY koszyk_obiektow\nORDER BY koszyk_obiektow;`,
      note: `Budżet p95 jest dotrzymany w koszyku, gdy odsetek sesji ponad ${fmtInt(BUDGET)} ms nie przekracza 5%. Każda sesja to jeden wiersz, więc \`COUNT(*)\` liczy sesje.`,
    },
  ],
  links: [
    { label: 'Percentyl, kwantyl i mediana', lessonId: '1.2' },
    { label: 'Test dla percentyli i regresja kwantylowa', lessonId: '8.B9' },
    { label: 'Regresja liniowa (suma kwadratów odstępów)', lessonId: '9.1' },
    { label: 'Reszty i R² (lejek)', lessonId: '9.2' },
    { label: 'Niepewność w regresji (bootstrap par)', lessonId: '9.3' },
    { label: 'Diagnostyka (niestały rozrzut reszt)', lessonId: '9.5' },
    { label: 'Regresja do średniej (wybór według wyniku)', lessonId: '9.7' },
    { label: 'Przedział predykcji', lessonId: '6.14' },
  ],
};
