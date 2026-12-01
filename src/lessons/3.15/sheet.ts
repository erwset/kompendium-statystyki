/**
 * Lekcja 3.15 — ściąga: wzory słowne, symbole, PL–EN, Python i SQL (BigQuery), odnośniki. Bez C#.
 * Python uruchomiony w tej postaci (numpy, scipy); wydruki liczone z modelu albo wpisane po uruchomieniu (numpy, ziarno 1).
 * SQL przejrzany pod składnię BigQuery (lokalnie nieuruchamialny); tabela `projekt.stacja.sesje`, kolumna `przyciecie` (BOOL).
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { A0, B0, HITS, ORDER, SESSIONS, THRESHOLD, WORLDS, summary } from './model';

const S = summary(A0, B0);
const f3 = (x: number): string => String(Math.round(x * 1000) / 1000);
const order = ORDER.join(', ');

const PY_THEORY = `from scipy import stats

a, b = 1 + ${HITS}, 1 + ${SESSIONS - HITS}          # płaski start + przycięcia + sesje gładkie
krzywa = stats.beta(a, b)
print(round(krzywa.mean(), 3))               # średnia krzywej: ${f3(S.mean)}
print(round(krzywa.std(), 3))                # odchylenie krzywej: ${f3(S.sd)}
print(round(krzywa.cdf(${THRESHOLD}), 3))              # szansa, że odsetek jest poniżej progu: ${f3(S.below)}
print(krzywa.ppf([0.05, 0.95]).round(3))     # środkowe 90% pola: [${f3(S.lo)} ${f3(S.hi)}]
print(round((a - 1) / (a + b - 2), 3))       # szczyt (a, b > 1): ${f3(S.mode ?? 0)}`;

const PY_MACHINE = `import numpy as np

rng = np.random.default_rng(1)
p = rng.random(${String(WORLDS).replace(/\B(?=(\d{3})+(?!\d))/g, '_')})              # prawdziwy odsetek w każdym świecie
k = rng.binomial(${SESSIONS}, p)                # przycięcia w ${SESSIONS} sesjach każdego świata
zostaly = p[k == ${HITS}]                   # światy zgodne z naszymi danymi
print(len(zostaly), round(zostaly.mean(), 3), round((zostaly > ${THRESHOLD}).mean(), 3))
# ziarno 1 wypisuje: 4869 0.183 0.194 (zachowane światy, średnia ich odsetków, część powyżej progu)`;

const PY_UPDATE = `sesje = [${order}]   # 1 = przycięcie
a, b = 1, 1                                  # płaski start
for x in sesje:
    a += x
    b += 1 - x
print(a, b)                                  # ${A0} ${B0}`;

const SQL_ZONES = `SELECT
  strefa,
  COUNTIF(przyciecie) AS s,
  COUNTIF(NOT przyciecie) AS f,
  (1 + COUNTIF(przyciecie)) / (2 + COUNTIF(przyciecie) + COUNTIF(NOT przyciecie)) AS srednia_krzywej
FROM \`projekt.stacja.sesje\`
GROUP BY strefa
ORDER BY srednia_krzywej DESC;`;

const SQL_CURVE = `WITH wyniki AS (
  SELECT
    1 + COUNTIF(przyciecie) AS a,
    1 + COUNTIF(NOT przyciecie) AS b
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'taras'
)
SELECT
  a,
  b,
  a / (a + b) AS srednia,
  SAFE_DIVIDE(a - 1, a + b - 2) AS szczyt,
  SQRT(a * b / (POW(a + b, 2) * (a + b + 1))) AS odchylenie
FROM wyniki;`;

export const sheet: Sheet = {
  words: [
    { name: 'a (płaski start)', formula: '1 + liczba sukcesów (u nas: przycięć)', note: `${fmtInt(A0)} = 1 + ${fmtInt(HITS)}` },
    { name: 'b (płaski start)', formula: '1 + liczba porażek (u nas: sesji gładkich)', note: `${fmtInt(B0)} = 1 + ${fmtInt(SESSIONS - HITS)}` },
    { name: 'nowe a po sesji', formula: 'stare a + 1, gdy było przycięcie; stare a, gdy było gładko' },
    { name: 'nowe b po sesji', formula: 'stare b + 1, gdy było gładko; stare b, gdy było przycięcie' },
    { name: 'wysokość krzywej w danym punkcie', formula: 'proporcjonalna do (punkt do potęgi a − 1) × ((1 − punkt) do potęgi b − 1)' },
    { name: 'średnia krzywej', formula: 'a / (a + b)', note: `${fmtInt(A0)} / ${fmtInt(A0 + B0)} = ${fmtFixed(S.mean, 3)}` },
    { name: 'szczyt krzywej', formula: '(a − 1) / (a + b − 2)', note: `${fmtInt(A0 - 1)} / ${fmtInt(A0 + B0 - 2)} = ${fmtFixed(S.mode ?? 0, 3)}` },
    { name: 'odchylenie krzywej', formula: 'pierwiastek z (a × b / ((a + b)² × (a + b + 1)))', note: `pierwiastek z (${fmtInt(A0)} × ${fmtInt(B0)} / (${fmtInt(A0 + B0)}² × ${fmtInt(A0 + B0 + 1)})) = ${fmtFixed(S.sd, 3)}` },
    { name: 'szansa, że odsetek jest poniżej progu', formula: 'pole pod krzywą na lewo od progu', note: `próg ${fmtPct(THRESHOLD)}: ${fmtFixed(S.below, 3)}` },
  ],
  symbols: [
    { tex: 'p \\sim \\mathrm{Beta}(a, b)', words: 'odsetek p ma rozkład beta z parametrami a i b' },
    { tex: 'f(p) \\propto p^{a-1}(1-p)^{b-1}', words: 'wysokość krzywej rośnie proporcjonalnie do odsetek do potęgi (a − 1) razy (1 − odsetek) do potęgi (b − 1)' },
    { tex: 'E[p] = \\dfrac{a}{a+b}', words: 'średnia krzywej = a / (a + b)' },
    { tex: '\\mathrm{Beta}(a, b) + (s, f) \\to \\mathrm{Beta}(a + s, b + f)', words: 's przycięć i f sesji gładkich dodają się do a i b' },
  ],
  english: [
    { pl: 'rozkład beta', en: 'beta distribution' },
    { pl: 'aktualizacja', en: 'updating' },
    { pl: 'szczyt (dominanta)', en: 'mode' },
    { pl: 'start płaski', en: 'flat (uniform) prior' },
    { pl: 'sukces / porażka', en: 'success / failure' },
    { pl: 'odsetek', en: 'proportion' },
  ],
  python: [
    { title: `Krzywa beta(${A0}, ${B0}): średnia, rozrzut, szansa poniżej progu`, code: PY_THEORY, note: 'Wydruki są w komentarzach przy poleceniach (Python zapisuje liczby z kropką).' },
    { title: 'Maszyna światów', code: PY_MACHINE, note: 'Przy innym ziarnie liczby się zmienią; średnio zostaje 1 / (liczba sesji + 1) wszystkich światów.' },
    { title: 'Aktualizacja po każdej sesji', code: PY_UPDATE, note: 'Kolejność sesji nie ma znaczenia: liczą się tylko sumy.' },
  ],
  sql: [
    { title: 'Średnia krzywej dla każdej strefy', code: SQL_ZONES, note: 'COUNTIF liczy tylko wiersze, w których warunek jest prawdziwy; sesje z pustym `przyciecie` nie wchodzą ani do s, ani do f.' },
    { title: 'Parametry, średnia, szczyt i odchylenie krzywej Tarasu', code: SQL_CURVE, note: `BigQuery nie ma dystrybuanty beta: pole pod krzywą policz w Pythonie (\`stats.beta(a, b).cdf(${THRESHOLD})\`).` },
  ],
  links: [
    { label: 'Prawdopodobieństwo warunkowe i niezależność', lessonId: '2.4' },
    { label: 'Wzór Bayesa', lessonId: '2.7' },
    { label: 'Rozkład zero-jedynkowy', lessonId: '3.1' },
    { label: 'Rozkład dwumianowy', lessonId: '3.2' },
    { label: 'Rozkład jednostajny', lessonId: '3.8' },
    { label: 'Rozkład normalny', lessonId: '3.9' },
    { label: 'Próbkowanie rzadkich zdarzeń', lessonId: '5.10' },
    { label: 'Przedziały: średnia, odsetek, różnica, tempo', lessonId: '6.6' },
    { label: 'Podejście bayesowskie w pigułce', lessonId: '6.12' },
  ],
};
