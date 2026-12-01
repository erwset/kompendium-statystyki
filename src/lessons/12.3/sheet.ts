import { fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CELLS, TYPICAL } from './model';
import { pct2 } from './scene';

const PY = `import numpy as np

rng = np.random.default_rng(1)
S, C, N = 40, 84, 300                      # sesje, komórki 1 m, próbki na sesję
P = np.zeros((S, C))
for s in range(S):
    tlo = rng.choice(C, 12, replace=False)  # 12 komórek tła każdej sesji
    P[s, tlo] = rng.dirichlet(np.full(12, 1.5))
    a = rng.beta(1.5, 13.5)                 # konsola: średnio 10% czasu
    P[s] *= 1 - a
    P[s, 48] += a
P[0] *= 0.2
P[0, 70] += 0.8                             # jedna sesja stoi w kącie
counts = np.array([rng.multinomial(N, p) for p in P])

U = counts / counts.sum(1, keepdims=True)   # wiersz = sesja, udziały komórek
mapa = U.mean(axis=0)                       # mapa „każda sesja tyle samo”
idx = rng.integers(0, S, (2000, S))         # 2000 prób po 40 sesji ze zwracaniem
boots = U[idx].mean(axis=1)                 # 2000 map bootstrapowych × 84 komórki
blad = boots.std(axis=0, ddof=1)
lo, hi = np.percentile(boots, [2.5, 97.5], axis=0)
rep = (boots >= 2 / C).mean(axis=0)
for k in (48, 70):                          # konsola, kąt
    print(k, round(mapa[k] * 100, 2), round(lo[k] * 100, 2), round(hi[k] * 100, 2), round(rep[k], 2))
# 48 12.11 9.22 15.65 1.0
# 70 2.8 0.25 7.16 0.59`;

const SQL = `WITH k AS (
  SELECT sesja_id,
         CAST(FLOOR(x + 4) AS INT64) AS ix,     -- Arena: x od -4 do 10, z od -10 do -4
         CAST(FLOOR(z + 10) AS INT64) AS iz,
         COUNT(*) AS n
  FROM \`projekt.stacja.probki_pozycji\`
  WHERE strefa = 'arena'
  GROUP BY 1, 2, 3
),
u AS (   -- udział komórki w czasie sesji (jak w 12.2)
  SELECT *, n / SUM(n) OVER (PARTITION BY sesja_id) AS udzial
  FROM k
),
w AS (   -- waga sesji w powtórzeniu b: liczba z rozkładu Poissona(1) z hasza (przybliżenie bootstrapu)
  SELECT s.sesja_id, b,
         CASE WHEN r < 0.3679 THEN 0 WHEN r < 0.7358 THEN 1 WHEN r < 0.9197 THEN 2
              WHEN r < 0.9810 THEN 3 WHEN r < 0.9963 THEN 4 ELSE 5 END AS waga
  FROM (SELECT DISTINCT sesja_id FROM u) AS s
  CROSS JOIN UNNEST(GENERATE_ARRAY(1, 200)) AS b
  CROSS JOIN UNNEST([ABS(MOD(FARM_FINGERPRINT(CONCAT(CAST(s.sesja_id AS STRING), '-', CAST(b AS STRING))), 1000000)) / 1000000]) AS r
),
t AS (SELECT b, SUM(waga) AS suma_wag FROM w GROUP BY b),
mapy AS (   -- mapa bootstrapowa = suma ważonych udziałów / suma wag
  SELECT b, ix, iz, SUM(w.waga * u.udzial) / ANY_VALUE(t.suma_wag) AS wartosc
  FROM u
  JOIN w USING (sesja_id)
  JOIN t USING (b)
  GROUP BY 1, 2, 3
)
SELECT ix, iz,
       APPROX_QUANTILES(wartosc, 40)[OFFSET(1)] AS dolna,    -- 2,5. percentyl
       APPROX_QUANTILES(wartosc, 40)[OFFSET(39)] AS gorna,   -- 97,5. percentyl
       COUNTIF(wartosc >= 2 / 84) / 200 AS powtarzalnosc
FROM mapy
GROUP BY 1, 2;`;

export const sheet: Sheet = {
  words: [
    { name: 'typowa komórka', formula: '100% / liczba komórek', note: `100% / ${fmtInt(CELLS)} = ${pct2(TYPICAL)}` },
    { name: 'błąd komórki', formula: 'odchylenie standardowe wartości komórki w mapach bootstrapowych' },
    { name: 'przedział 95%', formula: 'od 2,5. do 97,5. percentyla wartości komórki w mapach bootstrapowych' },
    { name: 'powtarzalność gorącego punktu', formula: 'mapy bootstrapowe z komórką nad progiem / wszystkie mapy' },
    { name: 'szansa, że sesja trafi do próby bootstrapowej', formula: '1 − (1 − 1 / liczba sesji) do potęgi liczba sesji', note: 'od kilkudziesięciu sesji w górę ok. 63%' },
    { name: 'mapa ostrożna', formula: 'dolna granica przedziału w każdej komórce', note: 'nad typową komórką = „co najmniej tyle”, ale przy wielu komórkach naraz kilka przejdzie przypadkiem' },
  ],
  symbols: [
    { tex: 'u_c^{*(b)}', words: 'wartość komórki c w b-tej mapie bootstrapowej (gwiazdka = „z próby bootstrapowej”)' },
    { tex: 'R_c = \\frac{1}{B}\\sum_b \\mathbf{1}[u_c^{*(b)} \\ge t]', words: 'powtarzalność komórki c: odsetek z B map, w których komórka przekracza próg t (𝟏[…] = 1, gdy warunek prawdziwy, inaczej 0)' },
  ],
  english: [
    { pl: 'mapa niepewności', en: 'uncertainty map' },
    { pl: 'mapa ostrożna (dolna granica)', en: 'lower-bound map' },
    { pl: 'powtarzalność gorącego punktu', en: 'hotspot reproducibility (stability)' },
    { pl: 'bootstrap grupowy', en: 'cluster bootstrap' },
    { pl: 'przedział percentylowy', en: 'percentile interval' },
  ],
  python: [{ title: 'Mapa niepewności: bootstrap po sesjach', code: PY, note: 'Wiersz = komórka, wartość, dolna i górna granica (w %), powtarzalność. Konsola: wąski rękaw wysoko; kąt jednej sesji: od prawie zera do ponad 7%.' }],
  sql: [
    {
      title: 'Bootstrap mapy w BigQuery (wagi Poissona)',
      code: SQL,
      note: 'Kosztowne: wiersze × 200 powtórzeń. Każda komórka odwiedzona przez jakąkolwiek sesję ma wiersz w każdym powtórzeniu (wartość 0, gdy jej sesje dostały wagę 0), ale komórek, których nie odwiedził nikt, w wyniku nie ma wcale. APPROX_QUANTILES daje percentyle w przybliżeniu, a wagi Poissona dają w każdym powtórzeniu losową liczbę sesji, nie dokładnie tyle co w danych. Zwykle lepiej wyeksportować udziały (sesje × komórki) i zrobić bootstrap w Pythonie.',
    },
  ],
  links: [
    { label: 'Rozmiar woksela i gorący punkt z szumu', lessonId: '5.18' },
    { label: 'Bootstrap', lessonId: '6.8' },
    { label: 'Bootstrap dla danych zależnych', lessonId: '6.9' },
    { label: 'Wiele porównań naraz', lessonId: '7.8' },
    { label: 'Test Getisa–Orda', lessonId: '8.H5' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
    { label: 'Mapy gęstości', lessonId: '12.2' },
    { label: 'Porównanie map przed/po', lessonId: '12.4' },
  ],
};
