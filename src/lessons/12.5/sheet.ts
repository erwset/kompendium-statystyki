/** Lekcja 12.5 — ściąga. */
import type { Sheet } from '../../engine/types';

const PY_MIARY = `import numpy as np
import pandas as pd

# trasa co 0,2 s (build 1.5): chód z zakrętami i postojami
rng = np.random.default_rng(5)
t = np.arange(0, 600.001, 0.2)
kat = np.cumsum(rng.normal(0, 0.35, t.size))           # kierunek marszu skręca
idzie = np.repeat(rng.random(t.size // 25 + 1) > 0.3, 25)[:t.size]  # bloki po 5 s: marsz albo postój
v = 1.4 * idzie
x = np.cumsum(v * np.cos(kat) * 0.2)
z = np.cumsum(v * np.sin(kat) * 0.2)
df = pd.DataFrame({'t': t, 'x': x, 'y': 1.6, 'z': z})

def miary(tt, P, prog=0.2, okno=10):
    d = np.linalg.norm(np.diff(P, axis=0), axis=1)
    dt = np.diff(tt)
    droga = d.sum()
    postoj = dt[d / dt < prog].sum()
    nr = np.floor((tt - tt[0]) / okno).astype(int)
    kret = []
    for k in np.unique(nr):
        i = np.flatnonzero(nr == k)
        prosta = np.linalg.norm(P[i[-1]] - P[i[0]])
        if i.size > 1 and prosta > 1e-9:
            kret.append(d[i[0]:i[-1]].sum() / prosta)
    return round(float(droga), 1), round(float(postoj), 1), round(float(np.mean(kret)), 2)

P = df[['x', 'y', 'z']].to_numpy()
print('co 0,2 s:', miary(t, P))

# wspólny krok 1 s: interpolacja liniowa w chwilach co 1 s
t_new = np.arange(t[0], t[-1] + 1e-9, 1.0)
P1 = np.column_stack([np.interp(t_new, t, df[c]) for c in 'xyz'])
print('po przepróbkowaniu do 1 s:', miary(t_new, P1))

# pułapka: zagęszczenie zapisu 1 s z powrotem do 0,2 s nie oddaje drogi
P02 = np.column_stack([np.interp(t, t_new, P1[:, k]) for k in range(3)])
print('1 s zagęszczone do 0,2 s:', miary(t, P02))`;

const PY_PODOBIENSTWO = `import numpy as np

A = np.array([[0, 0], [1, 0], [2, 0], [3, 0]], float)
B = np.array([[0, 1], [1, 1], [2, 2], [3, 1]], float)
d = np.linalg.norm(A[:, None, :] - B[None, :, :], axis=2)   # odległości wszystkich par

n, m = d.shape
F = np.full((n, m), np.inf)   # Fréchet: najdłuższa smycz po drodze
D = np.full((n, m), np.inf)   # DTW: suma odległości par
L = np.zeros((n, m), int)     # DTW: liczba par
for i in range(n):
    for j in range(m):
        if i == 0 and j == 0:
            F[i, j], D[i, j], L[i, j] = d[0, 0], d[0, 0], 1
            continue
        prev = [(a, b) for a, b in ((i - 1, j - 1), (i - 1, j), (i, j - 1)) if a >= 0 and b >= 0]
        F[i, j] = max(d[i, j], min(F[a, b] for a, b in prev))
        a, b = min(prev, key=lambda p: D[p])
        D[i, j], L[i, j] = D[a, b] + d[i, j], L[a, b] + 1
print('Fréchet:', F[-1, -1])
print('DTW suma:', D[-1, -1], 'par:', L[-1, -1], 'średnio:', D[-1, -1] / L[-1, -1])`;

const SQL_KROK = `-- krok zapisu w danych: mediana odstępu między kolejnymi próbkami sesji, osobno dla buildów
WITH odstepy AS (
  SELECT
    s.build,
    TIMESTAMP_DIFF(p.czas, LAG(p.czas) OVER (PARTITION BY p.sesja_id ORDER BY p.czas), MILLISECOND) AS krok_ms
  FROM \`projekt.stacja.probki_pozycji\` AS p
  JOIN \`projekt.stacja.sesje\` AS s USING (sesja_id)
)
SELECT build, APPROX_QUANTILES(krok_ms, 100)[OFFSET(50)] AS mediana_kroku_ms
FROM odstepy
WHERE krok_ms IS NOT NULL
GROUP BY build;`;

const SQL_WSPOLNY = `-- wspólny krok 1 s: pierwsza próbka w każdej sekundzie, potem droga i postój na sesję
WITH co_sekunde AS (
  SELECT sesja_id, czas, x, y, z
  FROM \`projekt.stacja.probki_pozycji\`
  WHERE TRUE
  QUALIFY ROW_NUMBER() OVER (PARTITION BY sesja_id, TIMESTAMP_TRUNC(czas, SECOND) ORDER BY czas) = 1
),
odcinki AS (
  SELECT
    sesja_id,
    SQRT(POW(x - LAG(x) OVER w, 2) + POW(y - LAG(y) OVER w, 2) + POW(z - LAG(z) OVER w, 2)) AS dlugosc_m,
    TIMESTAMP_DIFF(czas, LAG(czas) OVER w, MILLISECOND) / 1000 AS czas_s
  FROM co_sekunde
  WINDOW w AS (PARTITION BY sesja_id ORDER BY czas)
)
SELECT
  sesja_id,
  SUM(dlugosc_m) AS droga_m,
  SUM(IF(dlugosc_m / czas_s < 0.2, czas_s, 0)) AS postoj_s
FROM odcinki
WHERE czas_s > 0          -- pomija pierwszy wiersz sesji (LAG = NULL)
GROUP BY sesja_id;`;

export const sheet: Sheet = {
  words: [
    { name: 'długość drogi', formula: 'suma odległości między kolejnymi próbkami (w 3D)' },
    { name: 'średnia prędkość', formula: 'długość drogi / czas sesji' },
    { name: 'krętość okna', formula: 'droga w oknie / przemieszczenie w oknie', note: '1 = gracz szedł prosto; krętość sesji = średnia z okien' },
    { name: 'czas postoju', formula: 'suma czasu odcinków wolniejszych niż próg postoju' },
    { name: 'wspólny krok', formula: 'co najmniej najrzadszy krok zapisu z porównywanych okresów', note: 'gęstszy zapis przerzedzamy; rzadszego nie zagęszczamy' },
    { name: 'odległość Frécheta', formula: 'najdłuższa smycz przy najlepszym marszu obu tras naprzód' },
    { name: 'dopasowanie DTW', formula: 'suma (albo średnia) odległości par punktów przy najlepszym dopasowaniu' },
  ],
  symbols: [
    { tex: 'L = \\sum_i \\lVert p_{i+1} - p_i \\rVert', words: 'długość drogi: suma długości odcinków między kolejnymi próbkami; ‖·‖ to długość odcinka' },
    { tex: 'T = L_{okno} / \\lVert p_{koniec} - p_{początek} \\rVert', words: 'krętość okna: droga w oknie podzielona przez odległość w linii prostej od początku do końca okna' },
    { tex: '\\delta_F(A, B) = \\min_{\\text{marsze}} \\max_k \\lVert a_{i_k} - b_{j_k} \\rVert', words: 'odległość Frécheta: najmniejsza możliwa najdłuższa smycz' },
  ],
  english: [
    { pl: 'trajektoria', en: 'trajectory' },
    { pl: 'krętość', en: 'tortuosity (sinuosity)' },
    { pl: 'przemieszczenie', en: 'net displacement' },
    { pl: 'czas postoju', en: 'stop (dwell) time' },
    { pl: 'próg postoju', en: 'stop speed threshold' },
    { pl: 'przepróbkowanie', en: 'resampling to a common time step' },
    { pl: 'odległość Frécheta', en: '(discrete) Fréchet distance' },
    { pl: 'dopasowanie DTW', en: 'dynamic time warping' },
  ],
  python: [
    { title: 'Miary trasy i wspólny krok', code: PY_MIARY, note: 'Wydruk (droga [m], postój [s], krętość): co 0,2 s — 497,3; 244,8; 1,87. Po przepróbkowaniu do 1 s — 473,9; 215,0; 1,68. Zapis 1 s zagęszczony do 0,2 s — 473,9; 215,0; 1,71: droga i postój nie wracają. Python drukuje kropkę dziesiętną.' },
    { title: 'Fréchet i DTW własną tablicą', code: PY_PODOBIENSTWO, note: 'Wydruk: Fréchet: 2,0; DTW suma: 5,0 par: 4 średnio: 1,25 (Python drukuje kropkę dziesiętną). Gotowe funkcje: similaritymeasures.frechet_dist i pakiet dtw-python (biblioteki dodatkowe).' },
  ],
  sql: [
    { title: 'Krok zapisu w każdym buildzie', code: SQL_KROK, note: 'Agregat po funkcji okna wymaga podzapytania (tu WITH).' },
    { title: 'Przerzedzenie do 1 s, droga i postój', code: SQL_WSPOLNY, note: 'Pierwsza próbka w sekundzie to pełna sekunda tylko przy równym zapisie; przy nierównym lepiej interpolować w Pythonie.' },
  ],
  links: [
    { label: 'Średnia kontra mediana', lessonId: '1.3' },
    { label: 'Próbkowanie w czasie: częstość i aliasing', lessonId: '5.13' },
    { label: 'Trajektoria z próbek', lessonId: '5.14' },
    { label: 'Próbkowanie okresowe a zdarzeniowe', lessonId: '5.16' },
    { label: 'Jednostka analizy w danych 3D', lessonId: '12.1' },
    { label: 'Przepływy między strefami', lessonId: '12.6' },
    { label: 'Zmiana kroku zapisu pozycji', lessonId: '13.S5' },
  ],
};
