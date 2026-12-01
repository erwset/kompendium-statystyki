import type { Sheet } from '../../engine/types';

const PY_FIT = `import numpy as np
from scipy.stats import genpareto

rng = np.random.default_rng(3)
# nagranie: ciało logarytmiczno-normalne + 0,5% przycięć = 50 ms + nadwyżka z rozkładu uogólnionego Pareto
n = 50_000
ft = rng.lognormal(np.log(16.4), 0.2, n)
przyciecia = rng.random(n) < 0.005
ft[przyciecia] = 50 + genpareto.rvs(0.2, scale=15, size=przyciecia.sum(), random_state=rng)

prog = 50
exc = ft[ft > prog] - prog                       # nadwyżki ponad próg
xi, _, sigma = genpareto.fit(exc, floc=0)        # kształt i skala (największa wiarygodność)
zeta = len(exc) / len(ft)                        # udział klatek ponad próg
na_milion = 1e6 * zeta * genpareto.sf(200 - prog, xi, scale=sigma)
print(len(exc), round(xi, 3), round(sigma, 2), round(na_milion, 1))`;

const PY_BOOT = `# ciąg dalszy (rng, ft, exc, zeta, prog z kodu powyżej)
# bootstrap: w każdym przelosowaniu losujemy liczbę przekroczeń i nadwyżki, potem dopasowujemy od nowa
wyniki = []
for _ in range(200):
    k = rng.binomial(len(ft), zeta)
    ex = rng.choice(exc, k)
    xi_b, _, s_b = genpareto.fit(ex, floc=0)
    wyniki.append(1e6 * (k / len(ft)) * genpareto.sf(200 - prog, xi_b, scale=s_b))
print(np.percentile(wyniki, [2.5, 97.5]).round(1))`;

const PY_LEVEL = `# ciąg dalszy (ft, prog, xi, sigma, zeta z kodu powyżej)
from scipy.stats import genextreme

# poziom raz na N klatek z modelu ogona
N = 10_000
poziom = prog + sigma / xi * ((zeta * N) ** xi - 1)

# to samo z maksimów bloków po 1000 klatek (w scipy c = −kształt)
bm = ft[:len(ft) // 1000 * 1000].reshape(-1, 1000).max(axis=1)
c, loc, skala = genextreme.fit(bm)
raz_na_milion = genextreme.isf(1 / 1000, c, loc, skala)   # 1000 bloków = milion klatek
print(round(poziom, 1), round(-c, 3), round(raz_na_milion, 1))`;

const SQL_SHARE = `-- udział klatek ponad próg i średnia nadwyżka, build 1.8 w Tunelu
SELECT
  COUNTIF(k.czas_klatki_ms > 50) / COUNT(*) AS udzial_ponad_prog,
  AVG(IF(k.czas_klatki_ms > 50, k.czas_klatki_ms - 50, NULL)) AS srednia_nadwyzka_ms
FROM \`projekt.stacja.klatki\` AS k
JOIN \`projekt.stacja.sesje\` AS s USING (sesja_id)
WHERE s.build = '1.8' AND k.strefa = 'tunel';`;

const SQL_EXCESS = `-- same nadwyżki do dopasowania w Pythonie (genpareto.fit(nadwyzki, floc=0))
SELECT k.czas_klatki_ms - 50 AS nadwyzka
FROM \`projekt.stacja.klatki\` AS k
JOIN \`projekt.stacja.sesje\` AS s USING (sesja_id)
WHERE s.build = '1.8' AND k.strefa = 'tunel' AND k.czas_klatki_ms > 50;`;

const SQL_PLOT = `-- wykres średniej nadwyżki: próg od 30 do 100 ms co 10 ms
SELECT
  prog,
  COUNTIF(k.czas_klatki_ms > prog) AS przekroczen,
  AVG(IF(k.czas_klatki_ms > prog, k.czas_klatki_ms - prog, NULL)) AS srednia_nadwyzka_ms
FROM \`projekt.stacja.klatki\` AS k
JOIN \`projekt.stacja.sesje\` AS s USING (sesja_id)
CROSS JOIN UNNEST(GENERATE_ARRAY(30, 100, 10)) AS prog
WHERE s.build = '1.8' AND k.strefa = 'tunel'
GROUP BY prog
ORDER BY prog;`;

export const sheet: Sheet = {
  words: [
    { name: 'nadwyżka', formula: 'czas klatki − próg', note: 'tylko dla klatek ponad progiem' },
    { name: 'szansa przekroczenia x', formula: 'udział ponad próg × (1 + kształt × (x − próg) / skala) do potęgi (−1 / kształt)', note: 'x ≥ próg; dla kształtu 0 ogon jest wykładniczy' },
    { name: 'liczba na milion', formula: 'szansa przekroczenia × 1 000 000' },
    { name: 'poziom raz na N', formula: 'próg + skala / kształt × ((udział ponad próg × N) do potęgi kształt − 1)', note: 'tylko gdy udział ponad próg × N ≥ 1, inaczej poziom wypadłby poniżej progu' },
    { name: 'średnia nadwyżka ponad progiem u', formula: '(skala + kształt × (u − próg)) / (1 − kształt)', note: 'prosta, gdy model pasuje; u to dowolny próg nie niższy niż wybrany' },
  ],
  symbols: [
    { tex: 'P(X > x) = \\zeta_u \\left(1 + \\xi \\, \\frac{x - u}{\\sigma}\\right)^{-1/\\xi}', words: 'szansa przekroczenia x = udział ponad próg × (1 + kształt × (x − próg) / skala) do potęgi (−1 / kształt); u to próg, ζ udział ponad próg, ξ kształt (ξ > 0 ogon ciężki, ξ = 0 wykładniczy, ξ < 0 ogon z końcem), σ skala' },
    { tex: 'x_N = u + \\frac{\\sigma}{\\xi}\\left[(N \\zeta_u)^{\\xi} - 1\\right]', words: 'poziom raz na N = próg + skala / kształt × ((udział ponad próg × N) do potęgi kształt − 1)' },
  ],
  english: [
    { pl: 'przekroczenie progu', en: 'threshold exceedance (peaks over threshold, POT)' },
    { pl: 'rozkład uogólniony Pareto', en: 'generalized Pareto distribution (GPD)' },
    { pl: 'maksimum z bloku', en: 'block maximum' },
    { pl: 'rozkład wartości skrajnych', en: 'generalized extreme value distribution (GEV)' },
    { pl: 'poziom zwrotu', en: 'return level' },
    { pl: 'wykres średniej nadwyżki', en: 'mean excess plot' },
    { pl: 'kształt ogona', en: 'shape parameter (tail index)' },
    { pl: 'skala', en: 'scale parameter' },
  ],
  python: [
    { title: 'Dopasowanie ogona i szansa ponad 200 ms', code: PY_FIT, note: 'Wydruk: `255 0.198 14.65 19.0`, czyli 255 przekroczeń, kształt 0,198, skala 14,65 ms i 19,0 klatek ponad 200 ms na milion. Prawdziwa wartość w tym świecie to 20,6.' },
    { title: 'Przedział z bootstrapu', code: PY_BOOT, note: 'Wydruk: `[ 4.5 42.4]`, czyli środkowe 95% przelosowań to od 4,5 do 42,4 na milion.' },
    { title: 'Poziom raz na N klatek i maksima z bloków', code: PY_LEVEL, note: 'Wydruk: `137.2 0.2 349.6`. Raz na 10 000 klatek zdarza się ok. 137 ms; z maksimów bloków wychodzi kształt 0,2 i poziom raz na milion klatek ok. 350 ms.' },
  ],
  sql: [
    { title: 'Udział ponad próg i średnia nadwyżka', code: SQL_SHARE, note: '`COUNT(*)` liczy wszystkie klatki, `AVG(IF(…, NULL))` pomija klatki poniżej progu.' },
    { title: 'Nadwyżki do dopasowania w Pythonie', code: SQL_EXCESS },
    { title: 'Wykres średniej nadwyżki dla wielu progów', code: SQL_PLOT },
  ],
  links: [
    { label: 'Rozkład Pareto i prawa potęgowe', lessonId: '3.13' },
    { label: 'Mediana i percentyle', lessonId: '1.2' },
    { label: 'Przedziały dla mediany i percentyli', lessonId: '6.7' },
    { label: 'Bootstrap', lessonId: '6.8' },
    { label: 'Największa wiarygodność', lessonId: '6.10' },
    { label: 'Wartość gracza w czasie (przedłużanie poza dane)', lessonId: '14.8' },
    { label: 'Przycięcia jako zdarzenia', lessonId: '12.8' },
    { label: 'Próbkowanie rzadkich zdarzeń i reguła trzech', lessonId: '5.10' },
    { label: 'Testy „nie gorzej niż”', lessonId: '7.12' },
  ],
};
