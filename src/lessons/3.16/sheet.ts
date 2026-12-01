/**
 * Lekcja 3.16 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 *
 * Kod Pythona uruchomiono w tej postaci (scipy, numpy); wydruki w PY_RUN (drugi program z ziarnem 7).
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany; tabele według ustaleń spójności (docs/KARTA-AUTORA.md, rozdz. 7).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { F_N, FACTOR_TWO, HALF, MU, N5, REPS, SIGMA, Z_LIMIT, fTheory, smallSdShare, tTheory } from './model';
import { Z1 } from './tasks';

const PY_RUN = { seed: 7, beyondZ: 0.124, beyondTable: 0.05 };
const dot = (x: number, d = 3): string => String(Math.round(x * 10 ** d) / 10 ** d);
const TABLE_N = [5, 10, 30, 100];
const TH5 = tTheory(N5 - 1);
const FT = fTheory(F_N - 1, F_N - 1);
const T_MU = fmtNum(MU, 1);
const DF5 = N5 - 1;

const PY_TABLES = `from scipy import stats

for sesje in (5, 10, 30, 100):
    df = sesje - 1                                  # stopnie swobody
    granica = stats.t(df).ppf(0.975)                # granica, za którą jest 5%
    poza = 2 * stats.t(df).sf(${dot(Z_LIMIT, 2)})                 # szansa, że |t| > ${dot(Z_LIMIT, 2)}
    print(sesje, round(granica, 3), round(poza, 3))
print(round(stats.chi2(${DF5}).cdf(${fmtNum(DF5 * HALF * HALF, 0)}), 3))               # odchylenie z ${fmtInt(N5)} sesji mniejsze niż połowa prawdziwego
print(round(stats.f(${F_N - 1}, ${F_N - 1}).ppf(0.95), 2))            # granica górna 5% dla dwóch grup po ${fmtInt(F_N)} sesji
print(round(2 * stats.f(${F_N - 1}, ${F_N - 1}).sf(${FACTOR_TWO}), 3))            # jedna wariancja co najmniej ${fmtInt(FACTOR_TWO)} razy większa od drugiej`;

const PY_SIM = `import numpy as np

rng = np.random.default_rng(seed=${PY_RUN.seed})
x = rng.normal(${dot(MU, 1)}, ${dot(SIGMA, 1)}, (${String(REPS).replace(/(\d)(?=(\d{3})+$)/g, '$1_')}, ${N5}))              # ${fmtInt(REPS)} powtórzeń po ${fmtInt(N5)} sesji
t = (x.mean(1) - ${dot(MU, 1)}) / (x.std(1, ddof=1) / np.sqrt(${N5}))     # odchylenie z próby: przez (liczba sesji − 1)
print(round((np.abs(t) > ${dot(Z_LIMIT, 2)}).mean(), 3))          # za granicą ${dot(Z_LIMIT, 2)}
print(round((np.abs(t) > ${dot(TH5.limit, 3)}).mean(), 3))         # za granicą z tablicy t`;

const SQL_T = `WITH sesje_hol AS (
  SELECT sesja_id, AVG(czas_klatki_ms) AS sredni_czas_ms   -- najpierw jedna liczba na sesję
  FROM \`projekt.stacja.klatki\`
  WHERE strefa = 'hol'
  GROUP BY sesja_id
)
SELECT
  COUNT(*) AS liczba_sesji,
  (AVG(sredni_czas_ms) - ${dot(MU, 1)}) / (STDDEV_SAMP(sredni_czas_ms) / SQRT(COUNT(*))) AS t
FROM sesje_hol;`;

const SQL_T_SESJE = `SELECT
  COUNT(DISTINCT sesja_id) AS liczba_sesji,
  (AVG(sredni_czas_klatki_ms) - ${dot(MU, 1)}) / (STDDEV_SAMP(sredni_czas_klatki_ms) / SQRT(COUNT(*))) AS t
FROM \`projekt.stacja.sesje\`
WHERE strefa = 'hol'
  AND klasa_sprzetu = 1;  -- 0 słaby, 1 średni, 2 mocny`;

export const sheet: Sheet = {
  words: [
    { name: 'chi-kwadrat', formula: 'suma kwadratów niezależnych wyników z; średnia = liczba składników, odchylenie = √(2 × liczba składników)' },
    { name: 'wariancja z próby / prawdziwa wariancja', formula: 'chi-kwadrat o (liczba sesji − 1) stopniach swobody / (liczba sesji − 1)' },
    { name: 't', formula: `(średnia − norma) / (odchylenie z próby / √liczba sesji), stopnie swobody = liczba sesji − 1; np. (${fmtNum(Z1.mean, 1)} − ${T_MU}) / (${fmtNum(Z1.sd, 1)} / √${fmtInt(Z1.n)}) = ${fmtFixed((Z1.mean - Z1.norm) / (Z1.sd / Math.sqrt(Z1.n)), 2)}` },
    { name: 'odchylenie t', formula: `√(stopnie swobody / (stopnie swobody − 2)), np. dla ${DF5} stopni: √(${DF5} / ${DF5 - 2}) = ${fmtFixed(TH5.sd, 2)}` },
    { name: 'F', formula: 'wariancja z próby A / wariancja z próby B, stopnie swobody = (liczba sesji A − 1, liczba sesji B − 1)' },
    { name: 'średnia F', formula: `stopnie swobody B / (stopnie swobody B − 2), np. ${F_N - 1} / ${F_N - 3} = ${fmtFixed(FT.mean, 2)}` },
    { name: 't²', formula: 'F o (1, stopnie swobody t) stopniach swobody' },
  ],
  symbols: [
    { tex: '\\chi^2_k = Z_1^2 + \\dots + Z_k^2', words: 'chi-kwadrat o k stopniach swobody to suma kwadratów k niezależnych wyników z (χ to grecka litera „chi”)' },
    { tex: 'T = Z / \\sqrt{\\chi^2_k / k}', words: 'wynik t to wynik z podzielony przez pierwiastek z (chi-kwadrat / stopnie swobody)' },
    { tex: 'F = (\\chi^2_{d_1} / d_1) / (\\chi^2_{d_2} / d_2)', words: 'F to iloraz dwóch chi-kwadrat, każdego podzielonego przez własne stopnie swobody d₁ i d₂' },
    { tex: `t_{0{,}975;\\,${DF5}} = ${fmtFixed(TH5.limit, 3).replace(',', '{,}')}`, words: `granica, poniżej której jest 97,5% rozkładu t o ${DF5} stopniach swobody; za nią po obu stronach razem zostaje 5%` },
  ],
  english: [
    { pl: 'rozkład t (Studenta)', en: "Student's t distribution" },
    { pl: 'rozkład chi-kwadrat', en: 'chi-squared distribution' },
    { pl: 'rozkład F (Fishera–Snedecora)', en: 'F distribution' },
    { pl: 'stopnie swobody', en: 'degrees of freedom' },
    { pl: 'granica (wartość krytyczna)', en: 'critical value' },
    { pl: 'wynik z', en: 'z-score' },
  ],
  python: [
    { title: 'Granice i szanse z tablic', code: PY_TABLES, note: `Wydruk: dla ${TABLE_N.map((n) => `${n} sesji granica ${fmtFixed(tTheory(n - 1).limit, 3)} i szansa ${fmtNum(tTheory(n - 1).outside, 3)}`).join(', ')}; potem ${fmtNum(smallSdShare(N5, HALF), 3)}, ${fmtNum(FT.limit, 2)} i ${fmtNum(FT.twice, 3)} (Python pisze je z kropką).` },
    { title: `Symulacja: ${fmtInt(N5)} sesji i granica ${fmtNum(Z_LIMIT, 2)}`, code: PY_SIM, note: `Wydruk przy ziarnie ${PY_RUN.seed}: ${fmtNum(PY_RUN.beyondZ, 3)} i ${fmtNum(PY_RUN.beyondTable, 3)}. Wzór daje ${fmtNum(TH5.outside, 3)} i ${fmtNum(0.05, 3)}.` },
  ],
  sql: [
    { title: 'Miara t z klatek: najpierw średnia na sesję', code: SQL_T, note: 'Rozkładu t BigQuery nie ma: granicę dla (liczba sesji − 1) stopni weź z Pythona. Grupowanie po sesji jest konieczne: niezależne są sesje, nie klatki.' },
    { title: 'Miara t z tabeli sesji', code: SQL_T_SESJE, note: 'Tabela sesje ma jeden wiersz na sesję, więc grupowanie niepotrzebne.' },
  ],
  links: [
    { label: 'Dlaczego dzielimy przez n − 1', lessonId: '1.5' },
    { label: 'Standaryzacja', lessonId: '1.9' },
    { label: 'Wariancja zmiennej losowej; sumy', lessonId: '2.10' },
    { label: 'Rozkład normalny', lessonId: '3.9' },
    { label: 'Rozkład gamma i Erlanga', lessonId: '3.11' },
    { label: 'Rozkład normalny wielowymiarowy', lessonId: '3.18' },
    { label: 'Mapa pokrewieństw', lessonId: '3.19' },
    { label: 'Przedziały: średnia, odsetek, różnica, tempo', lessonId: '6.6' },
    { label: 'Test permutacyjny przed/po', lessonId: '7.1' },
    { label: 'Założenia i ich sprawdzanie', lessonId: '7.11' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
  ],
};
