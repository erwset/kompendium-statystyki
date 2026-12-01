/**
 * Lekcja 6.13 — ściąga: wzory słowne, symbole, terminy PL–EN, Python, SQL (BigQuery), odnośniki. Bez C#.
 *
 * Kod Python uruchomiono w tej postaci (numpy + scipy, ziarno 8); wyniki z uruchomienia stoją w PY.
 * SQL przejrzany pod składnię BigQuery (tabela części 6 `projekt.stacja.sesje`: wiersz = sesja, kolumny `uzytkownik`,
 * `build`, `dzien`, `dlugosc_min` i spoza wspólnego schematu `liczba_bledow`), nieuruchamiany.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { B, LEVEL, PLAYERS, Z95 } from './model';

/** Wyniki uruchomienia kodu Python (ziarno 8). */
const PY = { R: 0.372, dLo: 0.229, dHi: 0.515, bLo: 0.246, bHi: 0.529, pLo: 0.316, pHi: 0.435, meanRatio: 0.351 };
const TAIL = (100 - LEVEL) / 2;

const PY_CODE = `import numpy as np
from scipy import stats

rng = np.random.default_rng(8)
# ${PLAYERS} graczy: godziny gry i błędy klienta w tygodniu (w pracy: wynik zapytania SQL obok)
h = np.round(5 * np.exp(0.8 * rng.standard_normal(${PLAYERS})), 1).clip(0.1)
e = rng.poisson(0.375 * rng.standard_gamma(1.0, ${PLAYERS}) * h)
n = len(e)

R = e.sum() / h.sum()                                   # iloraz sum
reszty = e - R * h                                      # błędy ponad oczekiwane
se = np.std(reszty, ddof=1) / (h.mean() * np.sqrt(n))   # metoda delta
print("tempo:", round(R, 3), " delta:", np.round([R - ${fmtNumPy(Z95)} * se, R + ${fmtNumPy(Z95)} * se], 3))

idx = rng.integers(0, n, (${B.toString().replace(/(\d)(?=(\d{3})+$)/g, '$1_')}, n))                   # bootstrap po graczach
wyn = e[idx].sum(1) / h[idx].sum(1)
print("bootstrap:", np.round(np.percentile(wyn, [${fmtNumPy(TAIL)}, ${fmtNumPy(100 - TAIL)}]), 3))

k, T = e.sum(), h.sum()                                 # Poisson (lekcja 6.6), dla porównania
print("Poisson:", np.round([stats.chi2.ppf(0.025, 2 * k) / 2 / T, stats.chi2.ppf(0.975, 2 * k + 2) / 2 / T], 3))
print("średnia ilorazów:", round((e / h).mean(), 3))`;

function fmtNumPy(x: number): string {
  return String(x);
}

const SQL_DELTA = `-- tempo błędów i przedział metodą delta, jednostka = gracz (build 1.5, jeden tydzień)
WITH gracze AS (
  SELECT
    uzytkownik,
    SUM(liczba_bledow) AS e,  -- liczba_bledow: kolumna spoza wspólnego schematu (błędy klienta w sesji)
    SUM(dlugosc_min) / 60 AS h
  FROM \`projekt.stacja.sesje\`
  WHERE build = '1.5'
    AND dzien BETWEEN DATE '2026-11-09' AND DATE '2026-11-15'
  GROUP BY uzytkownik
),
iloraz AS (
  SELECT SUM(e) / SUM(h) AS r FROM gracze
),
blad AS (
  SELECT
    i.r,
    STDDEV_SAMP(g.e - i.r * g.h) / (AVG(g.h) * SQRT(COUNT(*))) AS se,
    COUNT(*) AS gracze
  FROM gracze AS g
  CROSS JOIN iloraz AS i
  GROUP BY i.r
)
SELECT
  gracze,
  r AS tempo,
  se AS blad_standardowy,
  r - ${Z95} * se AS dolna_granica,
  r + ${Z95} * se AS gorna_granica
FROM blad;`;

const SQL_RATIOS = `-- iloraz sum a średnia i mediana ilorazów graczy (to nie to samo)
WITH gracze AS (
  SELECT uzytkownik, SUM(liczba_bledow) AS e, SUM(dlugosc_min) / 60 AS h
  FROM \`projekt.stacja.sesje\`
  WHERE build = '1.5'
    AND dzien BETWEEN DATE '2026-11-09' AND DATE '2026-11-15'
  GROUP BY uzytkownik
)
SELECT
  SUM(e) / SUM(h) AS iloraz_sum,
  AVG(SAFE_DIVIDE(e, h)) AS srednia_ilorazow,
  APPROX_QUANTILES(SAFE_DIVIDE(e, h), 2)[OFFSET(1)] AS mediana_ilorazow
FROM gracze;`;

export const sheet: Sheet = {
  words: [
    { name: 'tempo', formula: 'suma zdarzeń / suma czasu (lub suma sesji)', note: 'Iloraz sum: liczy się każda godzina gry tak samo, niezależnie od gracza.' },
    { name: 'reszta jednostki', formula: 'jej zdarzenia − tempo × jej czas', note: 'Ile zdarzeń gracz ma ponad to, czego oczekiwalibyśmy przy wspólnym tempie.' },
    {
      name: 'błąd standardowy tempa (metoda delta)',
      formula: 'odchylenie reszt / (średni czas na jednostkę × pierwiastek z liczby jednostek)',
      note: `Przedział ${fmtInt(LEVEL)}%: tempo ± ${fmtFixed(Z95, 2)} × błąd standardowy.`,
    },
    { name: 'bootstrap ilorazu', formula: 'losuj jednostki ze zwracaniem, w każdym losowaniu policz sumę zdarzeń / sumę czasu', note: 'Jednostka wnosi licznik i mianownik razem.' },
    { name: 'warunek przedziału z Poissona', formula: 'zdarzenia niezależne i wspólne tempo u wszystkich jednostek (wskaźnik rozproszenia ≈ 1)', note: 'Gdy wskaźnik rozproszenia jest wyraźnie ponad 1, przedział wychodzi za wąski.' },
  ],
  symbols: [
    { tex: '\\hat R = \\frac{\\sum_i x_i}{\\sum_i y_i}', words: 'R z daszkiem — suma liczników przez sumę mianowników po jednostkach i (x — błędy, y — godziny gracza i)' },
    { tex: 'e_i = x_i - \\hat R\\, y_i', words: 'reszta jednostki i: jej licznik minus iloraz razy jej mianownik' },
    { tex: '\\mathrm{SE}(\\hat R) \\approx \\frac{s_e}{\\bar y \\sqrt{n}}', words: 'błąd standardowy ilorazu ≈ odchylenie reszt s_e przez (średni mianownik ȳ × pierwiastek z n)' },
    { tex: '\\bar y,\\; n', words: 'ȳ (y z kreską) — średni mianownik na jednostkę; n — liczba jednostek (graczy)' },
  ],
  english: [
    { pl: 'metoda delta', en: 'delta method' },
    { pl: 'iloraz sum', en: 'ratio estimator (ratio of sums)' },
    { pl: 'reszta', en: 'residual' },
    { pl: 'nadmierna zmienność', en: 'overdispersion' },
    { pl: 'jednostka analizy', en: 'unit of analysis' },
    { pl: 'bootstrap po graczach', en: 'cluster bootstrap (by user)' },
  ],
  python: [
    {
      title: 'Iloraz sum: metoda delta, bootstrap po graczach i Poisson (numpy, scipy)',
      code: PY_CODE,
      note: `Wynik przy tym ziarnie: tempo ${fmtFixed(PY.R, 3)}; delta ${fmtFixed(PY.dLo, 3)}–${fmtFixed(PY.dHi, 3)}; bootstrap ${fmtFixed(PY.bLo, 3)}–${fmtFixed(PY.bHi, 3)}; Poisson ${fmtFixed(PY.pLo, 3)}–${fmtFixed(PY.pHi, 3)} (wyraźnie węższy); średnia ilorazów ${fmtFixed(PY.meanRatio, 3)} — inna liczba niż tempo. Na prawdziwych danych \`e\` i \`h\` daje \`df.groupby('uzytkownik')[['liczba_bledow', 'h']].sum()\`, gdzie \`h = dlugosc_min / 60\`.`,
    },
  ],
  sql: [
    {
      title: 'Tempo i przedział metodą delta po graczach',
      code: SQL_DELTA,
      note: 'Najpierw agregacja do graczy (jeden wiersz = gracz z sumą błędów i godzin), potem iloraz sum w osobnym CTE dołączonym przez `CROSS JOIN` — reszty potrzebują gotowego tempa. Bootstrap wygodniej zrobić w Pythonie na wyniku pierwszego CTE.',
    },
    {
      title: 'Iloraz sum a średnia i mediana ilorazów',
      code: SQL_RATIOS,
      note: '`SAFE_DIVIDE` zwraca NULL zamiast błędu przy zerowym czasie gry. `APPROX_QUANTILES(…, 2)[OFFSET(1)]` to przybliżona mediana.',
    },
  ],
  links: [
    { label: 'Tempo i czas obserwacji', lessonId: '1.12' },
    { label: 'Średnia ważona a średnia ze średnich', lessonId: '1.13' },
    { label: 'Rozkład Poissona i nadmierna zmienność', lessonId: '3.5' },
    { label: 'Przedział dokładny dla tempa', lessonId: '6.6' },
    { label: 'Bootstrap', lessonId: '6.8' },
    { label: 'Bootstrap dla danych zależnych', lessonId: '6.9' },
    { label: 'Test ilorazu temp Poissona', lessonId: '8.B13' },
    { label: 'Regresja Poissona z czasem ekspozycji', lessonId: '9.9' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
    { label: 'Mapy gęstości: zdarzenia na czas ekspozycji', lessonId: '12.2' },
  ],
};
