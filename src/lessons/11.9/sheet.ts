import { fmtFixed, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ARENA_SD, DAYS, DONORS, EFFECT, GAL, MIX_GAL, MIX_TUN, T0, TUN, expected, meanOf, rnd } from './model';

const f2 = (x: number): string => fmtFixed(x, 2);
const EXP = expected();
const G0 = EXP.donors[GAL][0], T0V = EXP.donors[TUN][0];
const NO_CHANGE = rnd(meanOf(EXP.truth, T0, DAYS), 2), REL = rnd((EFFECT / NO_CHANGE) * 100, 1);
const UNITS = DONORS.length + 1;

const PY_FIT = `import numpy as np
from scipy.optimize import minimize

rng = np.random.default_rng(5)
dzien = np.arange(84)                                    # dzień 0 = poniedziałek, wdrożenie w dniu 56
rytm = np.array([-0.4, -0.4, -0.4, -0.4, 0, 0.8, 0.8])[dzien % 7]

def szum(sd, phi=0.3):                                   # szum z pamięcią sąsiednich dni
    x = np.zeros(84)
    for t in range(84):
        x[t] = (phi * x[t - 1] + np.sqrt(1 - phi**2) * sd * rng.normal()) if t else sd * rng.normal()
    return x

dawcy = {'galeria': 18 + 0.04 * dzien, 'tunel': 24 - 0.03 * dzien, 'hol': 12.5 + 0 * dzien,
         'warsztat': 16 - 0.02 * dzien, 'taras': 15 + 0.01 * dzien}
D = np.column_stack([v + rytm + szum(0.15) for v in dawcy.values()])
arena = 0.6 * dawcy['galeria'] + 0.4 * dawcy['tunel'] + rytm + szum(0.3) - 1.0 * (dzien >= 56)

t0 = 56
def wagi(y, X):                                          # wagi nieujemne, suma 1, dopasowanie tylko przed
    J = X.shape[1]
    return minimize(lambda w: ((y[:t0] - X[:t0] @ w) ** 2).sum(), np.full(J, 1 / J), bounds=[(0, 1)] * J,
                    constraints={'type': 'eq', 'fun': lambda w: w.sum() - 1}, method='SLSQP').x

w = wagi(arena, D)
sobowtor = D @ w
luka = arena - sobowtor
print('wagi:', {k: round(float(x), 2) for k, x in zip(dawcy, w)})
print('błąd dopasowania przed:', f'{np.sqrt((luka[:t0] ** 2).mean()):.2f}')
print('efekt:', f'{luka[t0:].mean():.2f}')
print('efekt względny:', f'{luka[t0:].sum() / sobowtor[t0:].sum():.1%}')`;

const PY_PLACEBO = `def stosunek(y, X):                                      # błąd po / błąd przed
    g = y - X @ wagi(y, X)
    return np.sqrt((g[t0:] ** 2).mean()) / np.sqrt((g[:t0] ** 2).mean())

stosunki = {'arena': stosunek(arena, D)}
for j, nazwa in enumerate(dawcy):                        # każdy dawca udaje Arenę, sobowtór z pozostałych
    stosunki[nazwa] = stosunek(D[:, j], np.delete(D, j, axis=1))
mocniejsze = sum(v >= stosunki['arena'] for k, v in stosunki.items() if k != 'arena')
print({k: f'{v:.2f}' for k, v in stosunki.items()})
print('p placebo:', f'{(1 + mocniejsze) / len(stosunki):.2f}')`;

const PY_IMPACT = `import pandas as pd
from causalimpact import CausalImpact                    # pip install tfcausalimpact

df = pd.DataFrame({'arena': arena, 'hol': D[:, 2], 'galeria': D[:, 0], 'tunel': D[:, 1]})
ci = CausalImpact(df, [0, 55], [56, 83])                 # pierwsza kolumna to strefa ze zmianą
print(ci.summary())`;

const DNI = `-- dzienna średnia każdej strefy: kolumny to Arena i dawcy (84 dni od poniedziałku 2026-04-06, wdrożenie 2026-06-01)
WITH dni AS (
  SELECT
    dzien,
    AVG(IF(strefa = 'arena', sredni_czas_klatki_ms, NULL)) AS arena,
    AVG(IF(strefa = 'galeria', sredni_czas_klatki_ms, NULL)) AS galeria,
    AVG(IF(strefa = 'tunel', sredni_czas_klatki_ms, NULL)) AS tunel,
    AVG(IF(strefa = 'hol', sredni_czas_klatki_ms, NULL)) AS hol,
    AVG(IF(strefa = 'warsztat', sredni_czas_klatki_ms, NULL)) AS warsztat,
    AVG(IF(strefa = 'taras', sredni_czas_klatki_ms, NULL)) AS taras
  FROM \`projekt.stacja.sesje\`
  WHERE dzien BETWEEN DATE '2026-04-06' AND DATE '2026-06-28'
  GROUP BY dzien
)`;
const SQL_MATRIX = `${DNI}
SELECT *
FROM dni
ORDER BY dzien;`;
const SQL_EFFECT = `${DNI},
luki AS (
  SELECT dzien, arena - (0.6 * galeria + 0.4 * tunel) AS luka   -- sobowtór z gotowymi wagami
  FROM dni
)
SELECT
  SQRT(AVG(IF(dzien < DATE '2026-06-01', POW(luka, 2), NULL))) AS blad_dopasowania_przed_ms,
  AVG(IF(dzien >= DATE '2026-06-01', luka, NULL)) AS efekt_ms
FROM luki;`;

export const sheet: Sheet = {
  words: [
    { name: 'sobowtór dnia', formula: 'suma (waga dawcy × wartość dawcy tego dnia), wagi ≥ 0, suma wag = 1', note: `Dzień 0 bez szumu: ${fmtNum(MIX_GAL, 1)} × ${fmtNum(G0, 1)} + ${fmtNum(MIX_TUN, 1)} × ${fmtNum(T0V, 1)} = ${f2(rnd(MIX_GAL * G0 + MIX_TUN * T0V, 2))} ms` },
    { name: 'błąd dopasowania przed', formula: 'pierwiastek ze średniej (obserwowane − sobowtór)² w dniach przed', note: `Własny szum Areny (rozrzut ${fmtNum(ARENA_SD, 1)} ms) daje błąd około ${fmtNum(ARENA_SD, 1)} ms nawet przy idealnych wagach` },
    { name: 'efekt', formula: 'średnia (obserwowane − sobowtór) w dniach po', note: `bez szumu w generatorze: ${f2(EFFECT)} ms` },
    { name: 'efekt względny', formula: 'suma efektów / suma sobowtóra po', note: `bez szumu: ${fmtFixed(EFFECT, 1)} / ${f2(NO_CHANGE)} = ${fmtFixed(REL, 1)}%` },
    { name: 'stosunek błędów', formula: 'błąd po / błąd przed' },
    { name: 'p placebo', formula: '(1 + liczba dawców ze stosunkiem ≥ stosunek prawdziwego) / (1 + liczba dawców)', note: `przy ${DONORS.length} dawcach najmniej 1 / ${UNITS} = ${f2(1 / UNITS)}` },
  ],
  symbols: [
    { tex: '\\hat y^{(0)}_t = \\sum_j w_j y_{jt}, \\quad w_j \\ge 0, \\quad \\sum_j w_j = 1', words: 'sobowtór jako średnia ważona dawców: wartość sobowtóra w dniu t to suma po dawcach j (waga dawcy × jego wartość tego dnia), wagi nieujemne i sumujące się do 1' },
    { tex: '\\min_w \\sum_{t < t_0} \\left(y_t - \\sum_j w_j y_{jt}\\right)^2', words: 'wagi to te, przy których suma kwadratów różnicy między Areną a sobowtórem w dniach przed wdrożeniem (t < t₀) jest najmniejsza' },
  ],
  english: [
    { pl: 'syntetyczna grupa kontrolna', en: 'synthetic control' },
    { pl: 'sobowtór', en: 'synthetic counterpart' },
    { pl: 'dawca', en: 'donor (donor pool)' },
    { pl: 'błąd dopasowania', en: 'pre-period RMSPE' },
    { pl: 'placebo w przestrzeni', en: 'in-space placebo' },
    { pl: 'CausalImpact', en: 'Bayesian structural time series' },
  ],
  python: [
    { title: 'Wagi sobowtóra i efekt', code: PY_FIT, note: 'Wydruk: `wagi: {\'galeria\': 0.58, \'tunel\': 0.42, \'hol\': 0.0, \'warsztat\': 0.0, \'taras\': 0.0}`, `błąd dopasowania przed: 0.30`, `efekt: -1.02`, `efekt względny: -4.8%` (prawdziwy efekt w symulacji: −1,0). Wagi dobiera się tylko po dniach przed (`y[:t0]`).' },
    { title: 'Placebo w przestrzeni (ciąg dalszy)', code: PY_PLACEBO, note: 'Wydruk: stosunki `arena 3.60`, `galeria 2.89`, `tunel 0.29`, `hol 1.21`, `warsztat 1.71`, `taras 0.82`, potem `p placebo: 0.17`, czyli najmniej, ile przy pięciu dawcach można dostać.' },
    { title: 'To samo pakietem CausalImpact (ciąg dalszy)', code: PY_IMPACT, note: 'Wymaga pakietu tfcausalimpact. Pierwsza kolumna to strefa ze zmianą, reszta to dawcy; tabela wyników podaje efekt średni, skumulowany i względny z przedziałem z modelu. Ten fragment nie był tu uruchamiany.' },
  ],
  sql: [
    { title: 'Macierz dawców: jedna kolumna na strefę', code: SQL_MATRIX, note: 'Wiersz to dzień, kolumny to dzienne średnie Areny i pięciu dawców; z tej tabeli wagi dobiera się w Pythonie na dniach przed wdrożeniem.' },
    { title: 'Sobowtór z gotowymi wagami: błąd przed i efekt', code: SQL_EFFECT, note: 'Wagi 0,6 i 0,4 wpisane na sztywno; błąd liczony na dniach przed 2026-06-01, efekt na dniach od tej daty.' },
  ],
  links: [
    { label: 'Średnia ważona i średnia ze średnich', lessonId: '1.13' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Świat, którego nie widać', lessonId: '11.2' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
    { label: 'Różnica w różnicach', lessonId: '11.8' },
    { label: 'Sprawdziany wiarygodności', lessonId: '11.14' },
  ],
};
