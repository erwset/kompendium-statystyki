/** Lekcja 12.10 — ściąga (Python i SQL BigQuery). */
import { fmtFixed, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { FUNNEL } from './model';

const PY_LEJEK = `import pandas as pd

# kroki sesji w kolejności czasu
df = pd.DataFrame({
    'sesja_id': [1, 1, 1, 2, 2, 3, 3, 4, 5, 5],
    'czas':     [0, 5, 9, 0, 4, 0, 6, 0, 0, 3],
    'krok':     ['tunel', 'arena', 'zadanie', 'arena', 'zadanie', 'tunel', 'hol', 'arena', 'arena', 'tunel'],
}).sort_values(['sesja_id', 'czas'])

def lejek(g):
    t = g.czas[g.krok == 'tunel'].min()                    # NaN, gdy nie było Tunelu
    a = g.czas[(g.krok == 'arena') & (g.czas > t)].min()   # Arena PO Tunelu
    z = g.czas[(g.krok == 'zadanie') & (g.czas > a)].min()
    return pd.Series({'tunel': pd.notna(t), 'arena': pd.notna(a), 'zadanie': pd.notna(z)})

k = df.groupby('sesja_id')[['czas', 'krok']].apply(lejek)
licz = k.sum()
print(licz.to_dict())
print('Arena po Tunelu / Tunel:', licz.arena / licz.tunel)
odwiedzily = (df.krok == 'arena').groupby(df.sesja_id).any().sum()
print('odwiedziny Areny / Tunel:', odwiedzily / licz.tunel)`;

const PY_RETENCJA = `import numpy as np
from scipy import stats

rng = np.random.default_rng(38)
n = 600
start = rng.integers(28, 38, n)                  # pierwsza sesja 1.6: dni 28–37
wraca = rng.random(n) < 0.55                     # wróci kiedykolwiek
po_dniach = np.maximum(1, np.ceil(rng.exponential(3, n)))
eksport = 38
okno = eksport - start                           # dni obserwacji: 1–10
wrocil = wraca & (po_dniach <= okno)             # powrót widoczny przed eksportem
t = np.where(wrocil, po_dniach, okno)            # czas do powrotu albo do urwania

print('do dziś:', wrocil.mean().round(3))
dojrzali = okno >= 7
print('dojrzali:', dojrzali.sum(), (wrocil & (t <= 7))[dojrzali].mean().round(3))
res = stats.ecdf(stats.CensoredData(uncensored=t[wrocil], right=t[~wrocil]))
print('Kaplan–Meier, dzień 7:', (1 - res.sf.evaluate(7)).round(3))`;

const SQL_GRACZE = `-- dzień 0 = pierwsza sesja gracza; d1 = dzień następnej sesji (NULL: jeszcze nie wrócił)
WITH pierwsze AS (
  SELECT uzytkownik,
    ARRAY_AGG(build ORDER BY czas_startu LIMIT 1)[OFFSET(0)] AS build,
    MIN(DATE(czas_startu)) AS d0
  FROM \`projekt.stacja.sesje\`
  GROUP BY uzytkownik
),
gracze AS (
  SELECT p.uzytkownik, p.build, p.d0,
    MIN(IF(DATE(s.czas_startu) > p.d0, DATE(s.czas_startu), NULL)) AS d1
  FROM pierwsze AS p
  JOIN \`projekt.stacja.sesje\` AS s USING (uzytkownik)
  WHERE DATE(s.czas_startu) <= @eksport
  GROUP BY p.uzytkownik, p.build, p.d0
)`;

const SQL_DOJRZALI = `${SQL_GRACZE}
SELECT build,
  COUNT(*) AS gracze,
  COUNTIF(DATE_DIFF(@eksport, d0, DAY) >= 7) AS dojrzali,
  SAFE_DIVIDE(
    COUNTIF(DATE_DIFF(@eksport, d0, DAY) >= 7 AND DATE_DIFF(d1, d0, DAY) <= 7),
    COUNTIF(DATE_DIFF(@eksport, d0, DAY) >= 7)) AS retencja_7_dojrzali
FROM gracze
GROUP BY build;`;

const SQL_KM = `${SQL_GRACZE}
-- kolumny do krzywej powrotów (Kaplan–Meier liczony w Pythonie)
SELECT build,
  IF(d1 IS NULL, DATE_DIFF(@eksport, d0, DAY), DATE_DIFF(d1, d0, DAY)) AS czas,
  d1 IS NOT NULL AS wrocil
FROM gracze;`;

const SQL_LEJEK = `-- lejek Tunel → Arena → zadanie w sesjach jednego dnia; każdy krok PO poprzednim
WITH tunel AS (
  SELECT sesja_id, MIN(czas) AS t1
  FROM \`projekt.stacja.probki_pozycji\`
  WHERE strefa = 'tunel' AND DATE(czas) = @dzien
  GROUP BY sesja_id
),
arena AS (
  SELECT p.sesja_id, MIN(p.czas) AS t2
  FROM \`projekt.stacja.probki_pozycji\` AS p
  JOIN tunel AS t ON p.sesja_id = t.sesja_id AND p.czas > t.t1
  WHERE p.strefa = 'arena'
  GROUP BY p.sesja_id
),
zadanie AS (
  SELECT DISTINCT z.sesja_id
  FROM \`projekt.stacja.zdarzenia\` AS z
  JOIN arena AS a ON z.sesja_id = a.sesja_id AND z.czas > a.t2
  WHERE z.typ = 'zadanie'
)
SELECT
  (SELECT COUNT(DISTINCT sesja_id) FROM \`projekt.stacja.sesje\` WHERE DATE(czas_startu) = @dzien) AS sesje,
  (SELECT COUNT(*) FROM tunel) AS tunel,
  (SELECT COUNT(*) FROM arena) AS arena_po_tunelu,
  (SELECT COUNT(*) FROM zadanie) AS zadanie_po_arenie;`;

export const sheet: Sheet = {
  words: [
    { name: 'odsetek kroku lejka', formula: 'sesje, które zrobiły krok po poprzednim / sesje, które zrobiły krok poprzedni' },
    { name: 'lejek od początku', formula: 'iloczyn odsetków kolejnych kroków', note: `Na przykład ${fmtFixed(FUNNEL.tunnel / FUNNEL.sessions, 2)} × ${fmtFixed(FUNNEL.arenaAfter / FUNNEL.tunnel, 2)} × ${fmtFixed(FUNNEL.task / FUNNEL.arenaAfter, 2)} = ${fmtPct(FUNNEL.task / FUNNEL.sessions)}.` },
    { name: 'retencja N-dniowa', formula: 'gracze, którzy wrócili w ciągu N dni od pierwszej sesji / gracze kohorty', note: 'Wersja „tylko dojrzali”: liczymy wyłącznie graczy obserwowanych co najmniej N dni. Uwaga: „rolling” albo „unbounded retention” to trzecia miara: powrót w dniu N albo później.' },
    { name: 'szansa „nie wrócił w tym dniu”', formula: '1 − powroty w tym dniu / narażeni w tym dniu' },
    { name: 'odsetek niepowracających', formula: 'iloczyn szans „nie wrócił” po wszystkich dniach do dnia N' },
    { name: 'retencja do dnia N (krzywa powrotów)', formula: '1 − odsetek niepowracających w dniu N' },
    { name: 'błąd różnicy', formula: 'pierwiastek z (błąd A² + błąd B²)', note: 'Przedział 95% dla różnicy = różnica ± 1,96 × błąd różnicy.' },
  ],
  symbols: [
    { tex: 'R_N = 1 - \\hat S(N)', words: 'retencja do dnia N = 1 − odsetek jeszcze niepowracających w dniu N (z krzywej Kaplana–Meiera)' },
    { tex: '\\hat S(t) = \\prod_{t_i \\le t} \\left(1 - \\frac{d_i}{n_i}\\right)', words: 'odsetek niepowracających = iloczyn po dniach z powrotem do dnia t z (1 − powroty d / narażeni n)' },
  ],
  english: [
    { pl: 'lejek', en: 'funnel' },
    { pl: 'retencja w ciągu N dni', en: 'N-day retention (return within N days)' },
    { pl: 'retencja dokładnie w dniu N', en: 'classic day-N retention' },
    { pl: 'kohorta', en: 'cohort' },
    { pl: 'czas do powrotu', en: 'time to return' },
    { pl: 'dojrzałość kohorty', en: 'cohort maturity' },
    { pl: 'cenzurowanie', en: 'censoring' },
  ],
  python: [
    { title: 'Lejek z kolejnością kroków (pandas)', code: PY_LEJEK, note: 'Wydruk: `{\'tunel\': 3, \'arena\': 1, \'zadanie\': 1}`, krok Arena po Tunelu 0,333, a „odwiedziny Areny / Tunel” 1,333, czyli ponad 100%. Arenę odwiedziły cztery sesje, ale krok liczy jedną: sesje 2 i 4 nie były w Tunelu, a sesja 5 była w Arenie przed Tunelem.' },
    { title: 'Retencja 7-dniowa trzema sposobami (numpy, scipy)', code: PY_RETENCJA, note: 'Wydruk: do dziś 0,425; dojrzali 278, retencja 0,453; Kaplan–Meier w dniu 7: 0,479. Model jak w lekcji: prawda 0,497.' },
  ],
  sql: [
    { title: 'Retencja 7-dniowa wśród dojrzałych', code: SQL_DOJRZALI, note: 'Powrót = sesja w późniejszym dniu niż pierwsza. `@eksport` to dzień eksportu (DATE).' },
    { title: 'Kolumny (czas, wrócił) do krzywej powrotów', code: SQL_KM, note: 'Krzywą Kaplana–Meiera licz z tych kolumn w Pythonie (`scipy.stats.ecdf` z `CensoredData`).' },
    { title: 'Lejek Tunel → Arena → zadanie', code: SQL_LEJEK, note: 'Arena liczy się tylko po pierwszym wejściu do Tunelu; typ zdarzenia „zadanie” to przykład.' },
  ],
  links: [
    { label: 'Prawdopodobieństwo warunkowe i reguła łańcuchowa', lessonId: '2.4' },
    { label: 'Krzywa przetrwania i rozkład Weibulla', lessonId: '3.14' },
    { label: 'Obciążenia doboru i cenzurowanie', lessonId: '5.12' },
    { label: 'Krzywa Kaplana–Meiera', lessonId: '8.I1' },
    { label: 'Test log-rank', lessonId: '8.I2' },
    { label: 'Higiena okien czasowych', lessonId: '10.8' },
    { label: 'Wyrównywanie składu', lessonId: '11.11' },
    { label: 'Przepływy między strefami', lessonId: '12.6' },
    { label: 'Analiza kohort', lessonId: '14.7' },
  ],
};
