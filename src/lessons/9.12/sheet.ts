/** Ściąga 9.12: wzory słowne, symbole, PL–EN, Python (numpy, scipy, statsmodels) i SQL (BigQuery). Bez C#. */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BASE_AFTER, BASE_BEFORE, KNOTS_MORE, N, SPAN0, X_ASK, X_MAX, weightOf } from './model';

const LOCAL_CODE = `import numpy as np
from scipy.interpolate import make_lsq_spline

rng = np.random.default_rng(912)
n = 240
metr = rng.uniform(0, 200, n)
czas = 12 + 0.04 * metr + 6 * np.exp(-((metr - 130) / 15) ** 2) + rng.normal(0, 2, n)


def lokalna_regresja(x, y, x0, udzial=0.15):
    k = int(udzial * len(x))                         # liczba próbek w oknie
    idx = np.argsort(np.abs(x - x0))[:k]             # k najbliższych próbek
    odl = np.abs(x[idx] - x0)
    wzgl = odl / odl.max()                           # 0 w środku okna, 1 na jego brzegu
    waga = (1 - wzgl ** 3) ** 3                      # waga trójkubiczna
    X = np.column_stack([np.ones(k), x[idx] - x0])
    W = np.diag(waga)
    b = np.linalg.solve(X.T @ W @ X, X.T @ W @ y[idx])  # prosta o najmniejszej sumie waga * odstęp^2
    return b[0]                                      # wartość prostej w x0


siatka = np.arange(0, 201)
krzywa = np.array([lokalna_regresja(metr, czas, m) for m in siatka])
print(round(krzywa[130], 1))                         # wysokość krzywej przy 130 m

wezly = np.linspace(0, 200, 9)[1:-1]                 # 7 węzłów co 25 m: 25, 50, ..., 175
t = np.r_[[0] * 4, wezly, [200] * 4]
kol = np.argsort(metr)
sklejana = make_lsq_spline(metr[kol], czas[kol], t, k=3)
print(round(float(sklejana(130)), 1))                # krzywa sklejana przy 130 m`;

const STATSMODELS_CODE = `import pandas as pd
import statsmodels.formula.api as smf
from statsmodels.nonparametric.smoothers_lowess import lowess

df = pd.DataFrame({"metr": metr, "czas_klatki_ms": czas})   # metr i czas z poprzedniego fragmentu

gladka = lowess(df.czas_klatki_ms, df.metr, frac=0.15, it=0)  # pary (metr, krzywa), posortowane po metrze
print(gladka[:3])

fit = smf.ols("czas_klatki_ms ~ bs(metr, knots=(25, 50, 75, 100, 125, 150, 175), degree=3)", df).fit()
print(fit.predict(pd.DataFrame({"metr": [130]})))             # krzywa sklejana przy 130 m`;

const CUBE = 0.5 ** 3, BASE = 1 - CUBE;

export const sheet: Sheet = {
  words: [
    { name: 'okno przy punkcie', formula: '(udział × liczba wszystkich próbek) próbek najbliższych punktowi', note: `Na przykład ${fmtFixed(SPAN0, 2)} × ${fmtInt(N)} = ${fmtInt(SPAN0 * N)} próbek. Udział to szerokość wygładzania.` },
    { name: 'waga próbki', formula: '(1 − (odległość / największa odległość w oknie)³)³', note: `W połowie okna: ${fmtNum(0.5, 1)} × ${fmtNum(0.5, 1)} × ${fmtNum(0.5, 1)} = ${fmtNum(CUBE, 3)}, 1 − ${fmtNum(CUBE, 3)} = ${fmtNum(BASE, 3)}, ${fmtNum(BASE, 3)} × ${fmtNum(BASE, 3)} × ${fmtNum(BASE, 3)} = ${fmtFixed(weightOf(0.5), 2)}. Na brzegu okna waga to 0.` },
    { name: 'lokalna prosta', formula: 'prosta o najmniejszej sumie (waga × odstęp²) po próbkach z okna', note: 'To zwykła metoda najmniejszych kwadratów, tylko z wagami.' },
    { name: 'wartość krzywej w punkcie', formula: 'wartość lokalnej prostej w tym punkcie', note: 'Krzywa to te wartości dla każdego metra.' },
    { name: 'krzywa sklejana', formula: 'wielomian trzeciego stopnia + suma po węzłach (współczynnik × (metr − węzeł)³ dla metrów za węzłem)', note: 'Współczynniki dobiera metoda najmniejszych kwadratów.' },
    { name: 'liczba współczynników krzywej sklejanej', formula: '4 + liczba węzłów', note: 'Wielomian trzeciego stopnia ma cztery współczynniki, każdy węzeł dokłada jeden.' },
    { name: 'odstęp między równo rozłożonymi węzłami', formula: 'długość Tunelu / (liczba węzłów + 1)', note: `Na przykład ${fmtInt(X_MAX)} / (${KNOTS_MORE} + 1) = ${fmtNum(X_MAX / (KNOTS_MORE + 1), 1)} m.` },
    { name: `tło przy ${X_ASK} m`, formula: `0,5 × wysokość krzywej przy ${BASE_BEFORE} m + 0,5 × wysokość krzywej przy ${BASE_AFTER} m`, note: 'Środek krzywej przed garbem i za garbem; garb to wysokość krzywej przy garbie minus tło.' },
  ],
  symbols: [
    { tex: 'w_i = \\left(1 - \\left|\\frac{x_i - x_0}{h}\\right|^3\\right)^3', words: 'waga trójkubiczna próbki i: x_i to jej metr, x₀ metr punktu, h największa odległość w oknie' },
    { tex: '\\hat f(x_0) = \\hat a + \\hat b \\cdot 0 = \\hat a, \\quad (\\hat a, \\hat b) = \\arg\\min \\sum w_i (y_i - a - b(x_i - x_0))^2', words: 'wartość krzywej w x₀ to przesunięcie lokalnej prostej; prostą wybieramy tak, by suma (waga × odstęp²) była najmniejsza; y_i to czas klatki próbki' },
    { tex: 'f(x) = \\sum_{d=0}^{3} c_d x^d + \\sum_k c_k (x - \\kappa_k)_+^3', words: 'krzywa sklejana: wielomian trzeciego stopnia plus po jednym składniku na węzeł; κ to węzły, a (·)₊ to zero przed węzłem' },
  ],
  english: [
    { pl: 'wygładzanie', en: 'smoothing (scatterplot smoother)' },
    { pl: 'lokalna regresja', en: 'local regression (LOESS, LOWESS)' },
    { pl: 'szerokość wygładzania', en: 'span / bandwidth' },
    { pl: 'krzywa sklejana', en: 'spline (cubic regression spline, B-spline)' },
    { pl: 'węzeł', en: 'knot' },
    { pl: 'wagi trójkubiczne', en: 'tricube weights' },
    { pl: 'uogólniony model addytywny (tylko nazwa)', en: 'generalized additive model (GAM)' },
  ],
  python: [
    {
      title: 'Lokalna regresja od zera i krzywa sklejana (numpy, scipy)',
      code: LOCAL_CODE,
      note: 'Wydruk: `23.1` i `22.6` (ziarno 912; to jedne próbki, wynik skacze o dziesiąte części ms). Funkcja `lokalna_regresja` robi dokładnie kroki z lekcji: okno, wagi, ważona prosta, jej wartość w punkcie. Węzły krzywej sklejanej leżą co 25 m.',
    },
    {
      title: 'To samo w statsmodels (lowess i krzywa sklejana z patsy)',
      code: STATSMODELS_CODE,
      note: 'Wymaga pakietu statsmodels (nie ma go w numpy ani scipy); fragment uzupełnia poprzedni (zmienne `metr` i `czas`). `lowess(..., frac=0.15, it=0)` odpowiada lokalnej regresji ze stopniem 1 i wagami trójkubicznymi. Wykres: `plt.plot(siatka, krzywa)`.',
    },
  ],
  sql: [
    {
      title: 'Średnia po odcinkach Tunelu i okno ruchome (BigQuery)',
      code: "WITH odcinki AS (\n  SELECT\n    CAST(FLOOR(metr_od_wejscia / 5) * 5 AS INT64) AS odcinek,  -- kolumna spoza ustalonego schematu; zakładamy, że jest w tabeli\n    AVG(czas_klatki_ms) AS sr,\n    COUNT(*) AS n\n  FROM `projekt.stacja.klatki`\n  WHERE strefa = 'tunel'\n  GROUP BY odcinek\n)\nSELECT\n  odcinek,\n  sr,\n  n,\n  AVG(sr) OVER (ORDER BY odcinek ROWS BETWEEN 3 PRECEDING AND 3 FOLLOWING) AS sr_gladka\nFROM odcinki\nORDER BY odcinek;",
      note: 'W SQL nie ma lokalnej regresji. To przybliżenie lokalną średnią: średnia po odcinkach po 5 m, potem średnia krocząca z 7 odcinków (okno z lekcji 1.16, z jej wadą na brzegach Tunelu, gdzie jest tylko z jednej strony). Każdy wiersz `klatki` to jedna próbka, więc `COUNT(*)` liczy próbki. Właściwe wygładzanie liczymy w Pythonie.',
    },
    {
      title: 'Próbki z Tunelu do Pythona',
      code: "SELECT\n  metr_od_wejscia AS metr,  -- kolumna spoza ustalonego schematu\n  czas_klatki_ms\nFROM `projekt.stacja.klatki`\nWHERE strefa = 'tunel'\nORDER BY metr;",
      note: 'Wynik wczytaj do pandas (`client.query(...).to_dataframe()`) i wygładź jak w ściądze Pythona.',
    },
  ],
  links: [
    { label: 'Opis danych przestrzennych (szerokość wygładzania)', lessonId: '1.15' },
    { label: 'Opis danych w czasie (średnia krocząca, okno)', lessonId: '1.16' },
    { label: 'Dobry estymator (obciążenie i rozrzut)', lessonId: '6.4' },
    { label: 'Regresja liniowa', lessonId: '9.1' },
    { label: 'Reszty i R²', lessonId: '9.2' },
    { label: 'Regresja wieloraka', lessonId: '9.4' },
    { label: 'Przeuczenie i walidacja krzyżowa', lessonId: '9.13' },
    { label: 'Składniki szeregu (rozkład STL z LOESS)', lessonId: '10.1' },
    { label: 'Wygładzanie i opóźnienie', lessonId: '10.3' },
  ],
};
