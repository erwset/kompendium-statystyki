/**
 * Lekcja 6.9 — ściąga: wzory słowne, symbole, terminy PL–EN, Python, SQL (BigQuery), odnośniki. Bez C#.
 *
 * Kod Python uruchomiono w tej postaci (numpy, ziarno 9); wyniki z uruchomienia stoją w PY_A i PY_B.
 * SQL przejrzany pod składnię BigQuery (tabela części 6 `projekt.stacja.klatki`: wiersz = próbka czasu klatki,
 * kolumny `sesja_id`, `strefa`, `czas` (TIMESTAMP), `czas_klatki_ms`), nieuruchamiany.
 */
import { fmtFixed, fmtInt, krotnie } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { B, BLOCK_DEFAULT, CALC_A, G, LEVEL, M, MINUTES, PHI, ROWS, SERIES_SD } from './model';

/** Wyniki uruchomienia kodu Python (ziarno 9) — tego nie da się policzyć w TypeScripcie. */
const PY_A = { mean: 20.65, rowLo: 20.27, rowHi: 21.03, rowSd: 0.19, sessLo: 18.76, sessHi: 22.57, sessSd: 0.994 };
const PY_B = { mean: 20.01, minuteSd: 0.072, blockSd: 0.173, lo: 19.68, hi: 20.35 };
const SQL_B = 2000;
const TAIL = (100 - LEVEL) / 2;
const keep = Math.round(Math.sqrt(1 - PHI * PHI) * 1000) / 1000;

const PY_CLUSTER = `import numpy as np

rng = np.random.default_rng(9)
# ${G} sesji po ${M} próbek czasu klatki (ms); w pracy: kolumny sesja_id i czas_klatki_ms
poziom = 20 + 3.9 * rng.standard_normal(${G})
sesja_id = np.repeat(np.arange(${G}), ${M})
czas = np.round(np.repeat(poziom, ${M}) + 4 * rng.standard_normal(${ROWS}), 1)
B = ${B}

# po wierszach: losuje pojedyncze próbki (za wąsko)
w = czas[rng.integers(0, czas.size, size=(B, czas.size))].mean(1)

# po sesjach: suma i liczba próbek każdej sesji, losujemy numery sesji
sumy = np.bincount(sesja_id, weights=czas)
licz = np.bincount(sesja_id)
G = sumy.size
idx = rng.integers(0, G, size=(B, G))
g = sumy[idx].sum(1) / licz[idx].sum(1)

print("średnia:", round(czas.mean(), 2))
print("po wierszach:", np.round(np.percentile(w, [${TAIL}, ${100 - TAIL}]), 2), round(w.std(ddof=1), 3))
print("po sesjach:  ", np.round(np.percentile(g, [${TAIL}, ${100 - TAIL}]), 2), round(g.std(ddof=1), 3))`;

const PY_BLOCK = `import numpy as np

rng = np.random.default_rng(9)
n, L, B = ${MINUTES}, ${BLOCK_DEFAULT}, ${B}
# średni czas klatki minuta po minucie (ms): każda minuta = ${PHI} × poprzednia + nowy szum
z = np.empty(n)
z[0] = rng.standard_normal()
for t in range(1, n):
    z[t] = ${PHI} * z[t - 1] + ${keep} * rng.standard_normal()
x = 20 + ${SERIES_SD} * z

# blokowy: n // L bloków po L minut, początek w dowolnej minucie
starts = rng.integers(0, n - L + 1, size=(B, n // L))
m_blok = x[starts[:, :, None] + np.arange(L)].reshape(B, -1).mean(1)
# po minutach (za wąsko)
m_min = x[rng.integers(0, n, size=(B, n))].mean(1)

print("średnia:", round(x.mean(), 2))
print("po minutach:", round(m_min.std(ddof=1), 3))
print("bloki po", L, "min:", round(m_blok.std(ddof=1), 3), np.round(np.percentile(m_blok, [${TAIL}, ${100 - TAIL}]), 2))`;

const SQL_CLUSTER = `-- skrypt BigQuery: bootstrap grupowy średniego czasu klatki, ${fmtInt(SQL_B)} losowań
DECLARE losowan INT64 DEFAULT ${SQL_B};

-- krok 1: jeden wiersz na sesję (suma i liczba próbek) — tabela próbek czytana raz
CREATE TEMP TABLE sesje AS
SELECT
  sesja_id,
  SUM(czas_klatki_ms) AS suma,
  COUNT(*) AS n,
  ROW_NUMBER() OVER (ORDER BY sesja_id) AS nr
FROM \`projekt.stacja.klatki\`
WHERE strefa = 'arena' AND DATE(czas) = DATE '2026-11-16'
GROUP BY sesja_id;

-- krok 2: w każdym losowaniu tyle numerów sesji, ile jest sesji, ze zwracaniem
WITH ile AS (SELECT COUNT(*) AS g FROM sesje),
losowania AS (
  SELECT losowanie, CAST(FLOOR(RAND() * ile.g) + 1 AS INT64) AS nr
  FROM ile
  CROSS JOIN UNNEST(GENERATE_ARRAY(1, losowan)) AS losowanie
  CROSS JOIN UNNEST(GENERATE_ARRAY(1, ile.g)) AS miejsce
),
wyniki AS (
  -- średnia ze wszystkich próbek wylosowanych sesji = suma sum / suma liczności
  SELECT losowanie, SUM(s.suma) / SUM(s.n) AS srednia
  FROM losowania
  JOIN sesje AS s USING (nr)
  GROUP BY losowanie
)
SELECT
  APPROX_QUANTILES(srednia, 40)[OFFSET(1)] AS dolna_granica,
  APPROX_QUANTILES(srednia, 40)[OFFSET(39)] AS gorna_granica,
  STDDEV_SAMP(srednia) AS odchylenie_wynikow
FROM wyniki;`;

const SQL_MINUTES = `-- szereg minut z numerem bloku ${fmtInt(BLOCK_DEFAULT)}-minutowego (losowanie bloków potem w Pythonie)
WITH minuty AS (
  SELECT
    TIMESTAMP_TRUNC(czas, MINUTE) AS minuta,
    AVG(czas_klatki_ms) AS sredni_czas_klatki_ms
  FROM \`projekt.stacja.klatki\`
  WHERE strefa = 'arena' AND DATE(czas) = DATE '2026-11-16'
  GROUP BY minuta
)
SELECT
  minuta,
  sredni_czas_klatki_ms,
  ROW_NUMBER() OVER (ORDER BY minuta) - 1 AS numer_minuty,
  DIV(ROW_NUMBER() OVER (ORDER BY minuta) - 1, ${BLOCK_DEFAULT}) AS numer_bloku
FROM minuty
ORDER BY minuta;`;

export const sheet: Sheet = {
  words: [
    { name: 'jednostka bootstrapu', formula: 'jednostka, którą losowano niezależnie (sesja, użytkownik, dzień)', note: 'Gdy użytkownik ma kilka sesji, jednostką jest użytkownik — najwyższy poziom, na którym dane są niezależne.' },
    { name: 'bootstrap grupowy', formula: 'losuj grupy ze zwracaniem, bierz wszystkie ich wiersze, policz miarę na wszystkich wierszach' },
    { name: 'bootstrap blokowy', formula: 'potnij szereg na bloki, losuj bloki ze zwracaniem, sklej do pierwotnej długości', note: 'Blok ma być dużo dłuższy niż czas, przez który sąsiednie pomiary są do siebie podobne.' },
    {
      name: 'ile razy bootstrap po wierszach zaniża odchylenie',
      formula: 'pierwiastek z efektu schematu',
      note: `Efekt schematu = 1 + (wierszy w grupie − 1) × korelacja wewnątrzgrupowa (lekcja 5.8). W lekcji: pierwiastek z ${fmtFixed(CALC_A.deff, 1)} ≈ ${fmtFixed(CALC_A.sqrtDeff, 2)}.`,
    },
    { name: 'efektywna liczebność', formula: 'liczba wierszy / efekt schematu', note: `W lekcji: ${fmtInt(ROWS)} / ${fmtFixed(CALC_A.deff, 1)} ≈ ${fmtFixed(CALC_A.neff, 1)}.` },
  ],
  symbols: [
    { tex: 'g = 1, \\dots, G', words: 'numer grupy (sesji, użytkownika); G — liczba grup' },
    { tex: 'x^*_g', words: '„x z gwiazdką” — grupa wylosowana w bootstrapie, ze wszystkimi swoimi wierszami' },
    { tex: 'L', words: 'długość bloku (w minutach, godzinach, dniach)' },
    { tex: '\\mathrm{deff} = 1 + (m - 1)\\,\\rho', words: 'efekt schematu: m — wierszy w grupie, ρ (ro) — korelacja wewnątrzgrupowa' },
    { tex: '\\mathrm{SE}_{\\text{wiersze}} \\approx \\mathrm{SE}_{\\text{prawdziwy}} / \\sqrt{\\mathrm{deff}}', words: 'błąd standardowy z bootstrapu po wierszach ≈ prawdziwy błąd standardowy / pierwiastek z efektu schematu' },
  ],
  english: [
    { pl: 'bootstrap grupowy', en: 'cluster bootstrap' },
    { pl: 'bootstrap blokowy', en: 'block bootstrap (moving block bootstrap)' },
    { pl: 'jednostka losowania', en: 'sampling unit' },
    { pl: 'dane zależne', en: 'dependent data' },
    { pl: 'efekt schematu', en: 'design effect' },
    { pl: 'efektywna liczebność', en: 'effective sample size' },
    { pl: 'korelacja wewnątrzgrupowa', en: 'intraclass correlation (ICC)' },
    { pl: 'podobieństwo sąsiednich pomiarów', en: 'autocorrelation (lekcja 10.2)' },
    { pl: 'pseudoreplikacja', en: 'pseudoreplication (lekcja 12.1)' },
  ],
  python: [
    {
      title: 'Bootstrap po wierszach i po sesjach (numpy)',
      code: PY_CLUSTER,
      note: `Wynik: średnia ${fmtFixed(PY_A.mean, 2)} ms; po wierszach przedział ${fmtFixed(PY_A.rowLo, 2)}–${fmtFixed(PY_A.rowHi, 2)} ms, odchylenie ${fmtFixed(PY_A.rowSd, 3)} ms; po sesjach ${fmtFixed(PY_A.sessLo, 2)}–${fmtFixed(PY_A.sessHi, 2)} ms, odchylenie ${fmtFixed(PY_A.sessSd, 3)} ms — ${krotnie(PY_A.sessSd / PY_A.rowSd, 1)} więcej. Na prawdziwych danych sumy i liczności daje \`df.groupby('sesja_id')['czas_klatki_ms'].agg(['sum', 'count'])\`. \`scipy.stats.bootstrap\` losuje tylko wiersze — do danych w grupach nie używaj go bez wcześniejszej agregacji do sesji.`,
    },
    {
      title: 'Bootstrap blokowy szeregu minut (numpy)',
      code: PY_BLOCK,
      note: `Wynik: średnia ${fmtFixed(PY_B.mean, 2)} ms; po minutach odchylenie ${fmtFixed(PY_B.minuteSd, 3)} ms, bloki po ${fmtInt(BLOCK_DEFAULT)} min ${fmtFixed(PY_B.blockSd, 3)} ms, przedział ${fmtFixed(PY_B.lo, 2)}–${fmtFixed(PY_B.hi, 2)} ms. \`starts[:, :, None] + np.arange(L)\` daje numery minut każdego bloku; \`reshape\` skleja bloki jednego losowania w szereg. Gdy n nie dzieli się przez L, dołóż jeden blok więcej i przytnij do n minut.`,
    },
  ],
  sql: [
    {
      title: `Bootstrap grupowy w BigQuery (${fmtInt(SQL_B)} losowań)`,
      code: SQL_CLUSTER,
      note: `Najpierw agregacja do sesji: dalej pracujemy na tylu wierszach, ile jest sesji, a nie próbek. \`RAND()\` losuje numer sesji w każdym miejscu każdego losowania; średnia losowania to suma sum przez sumę liczności, więc dłuższa sesja waży tyle, ile ma próbek. \`APPROX_QUANTILES(…, 40)\`: pozycje 1 i 39 to granice ${fmtInt(LEVEL)}% (przybliżone). \`RAND()\` nie ma ziarna — wynik zmienia się przy każdym uruchomieniu.`,
    },
    {
      title: 'Szereg minut i numery bloków',
      code: SQL_MINUTES,
      note: `\`TIMESTAMP_TRUNC(czas, MINUTE)\` zbiera próbki w minuty, \`DIV(numer_minuty, ${fmtInt(BLOCK_DEFAULT)})\` nadaje numer bloku. Takie bloki są stałe (zaczynają się co ${fmtInt(BLOCK_DEFAULT)} min); losowanie bloków z dowolnym początkiem wygodniej zrobić w Pythonie na wyniku tego zapytania.`,
    },
  ],
  links: [
    { label: 'Jednostka losowania', lessonId: '5.5' },
    { label: 'Poziom losowania', lessonId: '5.6' },
    { label: 'Próbkowanie grupowe i efekt schematu', lessonId: '5.8' },
    { label: 'Błąd standardowy', lessonId: '6.2' },
    { label: 'Przedział z pozycji dla percentyli', lessonId: '6.7' },
    { label: 'Bootstrap', lessonId: '6.8' },
    { label: 'Niepewność ilorazu: bootstrap po graczach', lessonId: '6.13' },
    { label: 'Fałszywa liczebność w teście permutacyjnym', lessonId: '7.1' },
    { label: 'Podobieństwo sąsiednich pomiarów w czasie', lessonId: '10.2' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
    { label: 'Bootstrap na mapie', lessonId: '12.3' },
  ],
};
