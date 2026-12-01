// Lekcja 10.2 — ściąga.
import type { Sheet } from '../../engine/types';

const PY_MAIN = `import numpy as np

rng = np.random.default_rng(7)
phi, rozrzut, n = 0.95, 0.8, 1440
x = np.empty(n)
x[0] = rng.normal(0, rozrzut)
for t in range(1, n):
    x[t] = phi * x[t - 1] + rng.normal(0, rozrzut * np.sqrt(1 - phi**2))
x += 20  # średni czas klatki [ms] z każdej minuty doby

d = x - x.mean()
r = np.array([d[:-k] @ d[k:] for k in range(1, 121)]) / (d @ d)
koniec = np.argmax(r <= 0) if (r <= 0).any() else len(r)
efekt = 1 + 2 * r[:koniec].sum()   # suma do pierwszej niedodatniej
n_eff = len(x) / efekt
pol = 1.96 * x.std(ddof=1) / np.sqrt(n_eff)
print(round(r[0], 2), round(efekt, 1), round(n_eff, 1))
print(round(x.mean(), 2), round(pol, 3))`;

const PY_BLOCKS = `# ciąg dalszy: ten sam szereg x
bloki = x.reshape(144, 10).mean(axis=1)   # średnie 10-minutowe
co30 = x[::30]                            # przerzedzanie: co 30. minuta
print(len(bloki), round(bloki.std(ddof=1), 2), len(co30))`;

const SQL_ACF = `-- autokorelacja przy opóźnieniach 1–120 minut, jedna doba Areny
WITH minuty AS (
  SELECT TIMESTAMP_TRUNC(czas, MINUTE) AS minuta, AVG(czas_klatki_ms) AS ms
  FROM \`projekt.stacja.klatki\`
  WHERE strefa = 'arena' AND DATE(czas) = '2026-03-02'
  GROUP BY minuta
),
odchylenia AS (
  SELECT minuta, ms - AVG(ms) OVER () AS o
  FROM minuty
)
SELECT
  k AS opoznienie,
  SUM(a.o * b.o) / (SELECT SUM(o * o) FROM odchylenia) AS autokorelacja
FROM odchylenia AS a
CROSS JOIN UNNEST(GENERATE_ARRAY(1, 120)) AS k
JOIN odchylenia AS b
  ON b.minuta = TIMESTAMP_ADD(a.minuta, INTERVAL k MINUTE)
GROUP BY k
ORDER BY k;`;

const SQL_BLOCKS = `-- średnie 10-minutowe i zapis co 30 minut
WITH minuty AS (
  SELECT TIMESTAMP_TRUNC(czas, MINUTE) AS minuta, AVG(czas_klatki_ms) AS ms
  FROM \`projekt.stacja.klatki\`
  WHERE strefa = 'arena' AND DATE(czas) = '2026-03-02'
  GROUP BY minuta
)
SELECT
  TIMESTAMP_BUCKET(minuta, INTERVAL 10 MINUTE) AS blok,
  AVG(ms) AS srednia_bloku
FROM minuty
GROUP BY blok
ORDER BY blok;

-- przerzedzanie: tylko minuty 0 i 30 każdej godziny
-- SELECT minuta, ms FROM minuty WHERE MOD(EXTRACT(MINUTE FROM minuta), 30) = 0`;

export const sheet: Sheet = {
  words: [
    { name: 'efekt schematu szeregu', formula: '1 + 2 × suma autokorelacji (od opóźnienia 1 do pierwszej niedodatniej)' },
    { name: 'efektywna liczebność', formula: 'liczba punktów / efekt schematu' },
    { name: 'efektywna liczebność przy pamięci gasnącej jak potęgi (skrót)', formula: 'liczba punktów × (1 − autokorelacja(1)) / (1 + autokorelacja(1))' },
    { name: 'uczciwy błąd średniej', formula: 'odchylenie / pierwiastek z efektywnej liczebności', note: 'Przedział: średnia ± 1,96 × uczciwy błąd.' },
    { name: 'autokorelacja przy zapisie co k-ty punkt', formula: 'autokorelacja(1) do potęgi k', note: 'Tylko dla pamięci gasnącej jak potęgi jednej liczby (bezwładność).' },
  ],
  symbols: [
    { tex: 'n_{\\text{eff}} = \\frac{n}{1 + 2\\sum_{k\\ge1} \\rho_k}', words: 'efektywna liczebność = liczba punktów przez efekt schematu (1 + 2 × suma autokorelacji)' },
    { tex: '\\rho_k = \\phi^k', words: 'autokorelacja przy opóźnieniu k = pamięć do potęgi k' },
    { tex: '\\mathrm{SE} = s / \\sqrt{n_{\\text{eff}}}', words: 'błąd standardowy średniej = odchylenie przez pierwiastek z efektywnej liczebności' },
  ],
  english: [
    { pl: 'efektywna liczebność', en: 'effective sample size' },
    { pl: 'efekt schematu', en: 'design effect (variance inflation)' },
    { pl: 'bezwładność', en: 'persistence' },
    { pl: 'przerzedzanie', en: 'thinning' },
    { pl: 'średnia z bloku', en: 'block mean' },
    { pl: 'autokorelacja, opóźnienie, korelogram', en: 'autocorrelation, lag, correlogram' },
  ],
  python: [
    { title: 'Szereg minut, korelogram, efekt schematu i uczciwy przedział', code: PY_MAIN, note: 'Wydruk: `0.96 48.6 29.6` i `19.72 0.307`. Liczby z jednej doby są chwiejne: prawda to efekt schematu 39 i efektywna liczebność 36,9.' },
    { title: 'Bloki 10-minutowe i zapis co 30 minut', code: PY_BLOCKS, note: 'Wydruk: `144 0.79 48`. Przedział z bloków licz z efektywnej liczebności, nie z 144.' },
  ],
  sql: [
    { title: 'Korelogram jednej doby (opóźnienia 1–120 minut)', code: SQL_ACF, note: 'Mianownik to suma kwadratów odchyleń całej doby, jak w 8.G2. Efektywną liczebność policz z wyniku w Pythonie.' },
    { title: 'Średnie 10-minutowe i przerzedzanie', code: SQL_BLOCKS },
  ],
  links: [
    { label: 'Efekt schematu i efektywna liczebność', lessonId: '5.8' },
    { label: 'Próbkowanie w czasie: częstość i aliasing', lessonId: '5.13' },
    { label: 'Próbkowanie okresowe a zdarzeniowe', lessonId: '5.16' },
    { label: 'Bootstrap blokowy', lessonId: '6.9' },
    { label: 'Założenia i ich sprawdzanie', lessonId: '7.11' },
    { label: 'Test autokorelacji i test Ljunga–Boxa', lessonId: '8.G2' },
    { label: 'Składniki szeregu', lessonId: '10.1' },
    { label: 'Wygładzanie i opóźnienie', lessonId: '10.3' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
  ],
};
