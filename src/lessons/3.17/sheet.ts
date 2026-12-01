/**
 * Lekcja 3.17 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 *
 * Oba programy Pythona uruchomiono w tej postaci (numpy, scipy). Pierwszy liczy wzory (wydruk = liczby z model.ts),
 * drugi dopasowuje mieszankę bez kolumny grupy prostą pętlą (to samo robi sklearn GaussianMixture); jego wydruk
 * przy ziarnie numpy 7 zapisany w EM_RUN. SQL przejrzany pod składnię BigQuery, nieuruchamiany.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import { normalSf } from '../../stats/dist';
import type { Sheet } from '../../engine/types';
import { ARENA, BUDGET, M_STRONG, M_WEAK, N, P95, Q_AVG, Q_MIX, SD, SESSION_X, W_WEAK, mixSf, responsibility } from './model';

/** Wydruk drugiego programu (ziarno numpy 7): waga, środki, odchylenie z dopasowania i prawdziwy udział. */
const EM_RUN = { seed: 7, w: 0.41, m1: 25.1, m2: 16.0, sd: 2.01, truthW: 0.41 };
const dot = (x: number, d = 2): string => String(Math.round(x * 10 ** d) / 10 ** d);
const SF = mixSf(ARENA, BUDGET);
const WEAK_ABOVE = (W_WEAK * normalSf(BUDGET, M_WEAK, SD)) / SF;

const PY_FORMULAS = `import numpy as np
from scipy import stats, optimize

w = ${dot(W_WEAK)}                                    # waga słabego sprzętu
slaby, mocny = stats.norm(${dot(M_WEAK)}, ${dot(SD)}), stats.norm(${dot(M_STRONG)}, ${dot(SD)})

def krzywa(x):                             # wysokość krzywej całości
    return w * slaby.pdf(x) + (1 - w) * mocny.pdf(x)

def ponizej(x):                            # dystrybuanta całości
    return w * slaby.cdf(x) + (1 - w) * mocny.cdf(x)

print(round(1 - ponizej(${BUDGET}), 3))           # szansa powyżej budżetu ${BUDGET} ms
print(round(w * slaby.sf(${BUDGET}) / (1 - ponizej(${BUDGET})), 3))  # udział słabego wśród przekraczających
print(round(w * slaby.pdf(${SESSION_X}) / krzywa(${SESSION_X}), 2))        # sesja ${SESSION_X} ms: szansa słabego
p95 = optimize.brentq(lambda x: ponizej(x) - ${dot(P95)}, 0, 60)
print(round(p95, 1), round(w * slaby.ppf(${dot(P95)}) + (1 - w) * mocny.ppf(${dot(P95)}), 1))`;

const PY_FIT = `import numpy as np
from scipy import stats

rng = np.random.default_rng(${EM_RUN.seed})
slaby = rng.random(${N}) < ${dot(W_WEAK)}             # ukryta kolumna, której tabela nie ma
ms = np.where(slaby, rng.normal(${dot(M_WEAK)}, ${dot(SD)}, ${N}), rng.normal(${dot(M_STRONG)}, ${dot(SD)}, ${N}))

w, m1, m2, sd = 0.5, ms.max(), ms.min(), ms.std()   # start: środki na skrajach
for _ in range(200):
    a = w * stats.norm.pdf(ms, m1, sd)       # waga × wysokość składnika 1
    b = (1 - w) * stats.norm.pdf(ms, m2, sd)
    r = a / (a + b)                          # przynależność każdej sesji (krok 6)
    w, m1, m2 = r.mean(), (r * ms).sum() / r.sum(), ((1 - r) * ms).sum() / (1 - r).sum()
    sd = np.sqrt((r * (ms - m1) ** 2 + (1 - r) * (ms - m2) ** 2).mean())
print(round(w, 2), round(m1, 1), round(m2, 1), round(sd, 2))
print(round(slaby.mean(), 2))               # prawdziwy udział słabych w tej próbie`;

const SQL_SPLIT = `SELECT
  klasa_sprzetu,  -- 0 słaby, 1 średni, 2 mocny
  COUNT(*) / SUM(COUNT(*)) OVER () AS waga,
  AVG(sredni_czas_klatki_ms) AS srednia_ms,
  VAR_POP(sredni_czas_klatki_ms) AS wariancja_w_grupie,
  COUNTIF(sredni_czas_klatki_ms > ${BUDGET}) / COUNT(*) AS odsetek_ponad_budzetem
FROM \`projekt.stacja.sesje\`
WHERE strefa = 'arena'
GROUP BY klasa_sprzetu;`;

const SQL_CHECK = `WITH grupy AS (
  SELECT
    klasa_sprzetu,
    COUNT(*) / SUM(COUNT(*)) OVER () AS waga,
    COUNTIF(sredni_czas_klatki_ms > ${BUDGET}) / COUNT(*) AS odsetek
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'arena'
  GROUP BY klasa_sprzetu
)
SELECT
  (SELECT SUM(waga * odsetek) FROM grupy) AS ze_skladania_grup,
  (SELECT COUNTIF(sredni_czas_klatki_ms > ${BUDGET}) / COUNT(*)
   FROM \`projekt.stacja.sesje\`
   WHERE strefa = 'arena') AS z_calosci;`;

export const sheet: Sheet = {
  words: [
    { name: 'krzywa całości', formula: 'suma (waga grupy × krzywa grupy)' },
    { name: 'szansa powyżej progu', formula: 'suma (waga grupy × szansa powyżej progu w grupie)' },
    { name: 'średnia całości', formula: 'suma (waga grupy × średnia grupy)' },
    { name: 'wariancja całości', formula: 'średnia wariancja w grupach + rozrzut środków grup', note: 'Dla dwóch grup rozrzut środków = waga pierwszej × waga drugiej × (różnica środków)².' },
    { name: 'szansa grupy przy danej wartości', formula: 'waga grupy × wysokość krzywej grupy w tej wartości / wysokość krzywej całości w tej wartości', note: 'Wzór Bayesa z wysokościami krzywych zamiast szans.' },
    { name: 'percentyl całości', formula: 'wartość, przy której suma (waga grupy × dystrybuanta grupy) osiąga zadany poziom', note: 'Nie ważona średnia percentyli grup.' },
  ],
  symbols: [
    { tex: 'f(x) = \\sum_k w_k f_k(x)', words: 'krzywa całości w punkcie x to suma po składnikach k: waga składnika (w_k) razy jego krzywa (f_k)' },
    { tex: 'F(x) = \\sum_k w_k F_k(x)', words: 'dystrybuanta całości to suma dystrybuant składników z wagami' },
    { tex: '\\mathrm{Var}(X) = E[\\mathrm{Var}(X \\mid G)] + \\mathrm{Var}(E[X \\mid G])', words: 'G — grupa; wariancja całości = średnia wariancja w grupach + wariancja średnich grup' },
  ],
  english: [
    { pl: 'mieszanka', en: 'mixture' },
    { pl: 'składnik mieszanki', en: 'mixture component' },
    { pl: 'waga składnika', en: 'mixing weight (mixture weight)' },
    { pl: 'zmienność wewnątrz grup', en: 'within-group variance' },
    { pl: 'zmienność między grupami', en: 'between-group variance' },
    { pl: 'przynależność do składnika', en: 'membership (responsibility)' },
  ],
  python: [
    {
      title: 'Krzywa, szansa progu, przynależność i p95 mieszanki',
      code: PY_FORMULAS,
      note: `Wydruk (w zapisie polskim): ${fmtFixed(SF, 3)}; ${fmtFixed(WEAK_ABOVE, 3)}; ${fmtFixed(responsibility(ARENA, 0, SESSION_X), 2)}; ${fmtFixed(Q_MIX, 1)} i ${fmtFixed(Q_AVG, 1)}. Ostatnia para: prawdziwy p95 całości i (błędna) ważona średnia p95 grup.`,
    },
    {
      title: 'Dopasowanie mieszanki bez kolumny grupy',
      code: PY_FIT,
      note: `Wydruk przy ziarnie ${EM_RUN.seed} (w zapisie polskim): waga ${fmtFixed(EM_RUN.w, 2)}, środki ${fmtFixed(EM_RUN.m1, 1)} i ${fmtFixed(EM_RUN.m2, 1)} ms, odchylenie ${fmtFixed(EM_RUN.sd, 2)} ms; prawdziwy udział słabych ${fmtFixed(EM_RUN.truthW, 2)}. Pętla na zmianę liczy przynależność sesji (jak w kroku „Odpowiedź 2: czyje to sesje”) i z niej wagi oraz środki. To samo robi sklearn.mixture.GaussianMixture(n_components=2): pola weights_, means_ i metoda predict_proba.`,
    },
  ],
  sql: [
    { title: 'Rozbicie według grupy: wagi, średnie, wariancje, odsetki', code: SQL_SPLIT, note: 'VAR_POP: wariancja tych sesji, przez liczbę sesji w grupie.' },
    { title: 'Sprawdzenie: suma (waga × odsetek) = odsetek całości', code: SQL_CHECK, note: `Obie kolumny wyjdą równe — to prawdopodobieństwo całkowite. Dla sesji powyżej ${fmtInt(BUDGET)} ms w Arenie wzór daje ${fmtFixed(SF, 3)}.` },
  ],
  links: [
    { label: 'Kształt rozkładu', lessonId: '1.7' },
    { label: 'Średnia ważona i średnia ze średnich', lessonId: '1.13' },
    { label: 'Paradoks Simpsona', lessonId: '1.14' },
    { label: 'Prawdopodobieństwo całkowite', lessonId: '2.5' },
    { label: 'Wzór Bayesa', lessonId: '2.7' },
    { label: 'Rozkład geometryczny i ujemny dwumianowy', lessonId: '3.3' },
    { label: 'Rozkład Poissona', lessonId: '3.5' },
    { label: 'Rozkład normalny', lessonId: '3.9' },
    { label: 'Rozkład gamma i Erlanga', lessonId: '3.11' },
    { label: 'Rozkład Weibulla', lessonId: '3.14' },
    { label: 'Rozkład normalny wielowymiarowy', lessonId: '3.18' },
    { label: 'Więcej niż dwie grupy', lessonId: '8.D' },
    { label: 'Wyrównywanie składu', lessonId: '11.11' },
    { label: 'Rozkład zmiany metryki', lessonId: '11.12' },
    { label: 'Jakość danych', lessonId: '12.11' },
  ],
};
