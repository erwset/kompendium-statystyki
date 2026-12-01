/** Lekcja 12.7 — ściąga (Python i SQL BigQuery). */
import type { Sheet } from '../../engine/types';

const PY_TEMPO = `import numpy as np
from scipy import stats

# błędy i godziny obecności w strefach (jeden tydzień)
strefy = ['hol', 'galeria', 'warsztat', 'taras', 'tunel', 'arena']
bledy = np.array([25, 24, 36, 8, 21, 86])
godziny = np.array([12.5, 11.8, 18.1, 4.2, 10.55, 32.8])
objetosc = np.array([256, 180, 144, 120, 24, 504])

na_m3 = bledy / objetosc
tempo = bledy / godziny
dolna = stats.chi2.ppf(0.025, 2 * bledy) / 2 / godziny        # dokładny przedział Poissona
gorna = stats.chi2.ppf(0.975, 2 * bledy + 2) / 2 / godziny
ryzyko = tempo / (bledy.sum() / godziny.sum())
for s, a, b, lo, hi, rr in zip(strefy, na_m3, tempo, dolna, gorna, ryzyko):
    print(f'{s:9s} {a:.3f}/m3  {b:.2f}/h ({lo:.2f}-{hi:.2f})  RR {rr:.2f}')

# iloraz temp Tunelu: ten tydzień (21 w 10,55 h) do poprzedniego (7 w 3,52 h)
k1, t1, k0, t0 = 21, 10.55, 7, 3.52
test = stats.binomtest(k1, k1 + k0, t1 / (t1 + t0))        # warunkowo na sumie błędów
ci = test.proportion_ci(method='exact')
do_ilorazu = lambda p: p / (1 - p) * t0 / t1
print(f'iloraz {(k1 / t1) / (k0 / t0):.2f} ({do_ilorazu(ci.low):.2f}-{do_ilorazu(ci.high):.2f})')`;

const PY_SKUPISKA = `import numpy as np
import pandas as pd
from scipy import stats
from scipy.spatial.distance import pdist

rng = np.random.default_rng(7)
pudelko = np.array([[-4, 0, -10], [10, 6, -4]])        # Arena: x, y, z
objetosc = np.prod(pudelko[1] - pudelko[0])
promienie = np.array([0.25, 0.5, 1, 1.5, 2, 2.5, 3])

# próbki pozycji co 1 s (w danych: tabela probki_pozycji); tu: tłum przy tablicy + reszta podłogi
n_prob = 20000
tlum = rng.random(n_prob) < 0.5
x = np.where(tlum, rng.normal(8.5, 1.5, n_prob), rng.uniform(-4, 10, n_prob))
z = np.where(tlum, rng.normal(-6.5, 1.5, n_prob), rng.uniform(-10, -4, n_prob))
pozycje = pd.DataFrame({'x': x, 'y': rng.uniform(0.5, 2.5, n_prob), 'z': z})
pozycje = pozycje[pozycje.x.between(-4, 10) & pozycje.z.between(-10, -4)]

# błędy: tło idzie za ruchem + skupisko 20 błędów (zepsuta kolizja w jednym miejscu)
tlo = pozycje.sample(n=66, random_state=1)[['x', 'y', 'z']].to_numpy()
skupisko = np.clip(rng.normal([4.5, 1.5, -9.3], 0.3, size=(20, 3)), pudelko[0], pudelko[1])
bledy = np.vstack([tlo, skupisko])

def L(p):
    d = pdist(p)
    n = len(p)
    K = np.array([objetosc * 2 * (d <= r).sum() / (n * (n - 1)) for r in promienie])
    return (K / (4 / 3 * np.pi)) ** (1 / 3)

dane = L(bledy)
ctrl = [L(pozycje.sample(n=len(bledy), weights=None, random_state=s)[['x', 'y', 'z']].to_numpy()) for s in range(39)]
rown = [L(rng.uniform(pudelko[0], pudelko[1], size=(len(bledy), 3))) for _ in range(39)]
print('ponad koperta z ruchu:', promienie[dane > np.max(ctrl, axis=0)])
print('ponad koperta rownomierna:', promienie[dane > np.max(rown, axis=0)])

# woksele 1 m: oczekiwane = wszystkie błędy × udział próbek pozycji w wokselu
klucz = lambda a: [tuple(v) for v in np.floor(a).astype(int)]
udzial = pd.Series(klucz(pozycje[['x', 'y', 'z']].to_numpy())).value_counts(normalize=True)
obs = pd.Series(klucz(bledy)).value_counts().reindex(udzial.index, fill_value=0)
ocz = len(bledy) * udzial
p = stats.poisson.sf(obs - 1, ocz)                          # szansa tylu lub więcej
gorace = stats.false_discovery_control(p) <= 0.05           # Benjamini–Hochberg (scipy >= 1.11)
print('testow:', len(p), '| p < 0,05:', (p < 0.05).sum(), '| po BH:', gorace.sum(), list(udzial.index[gorace]))`;

const STREFA_CASE = `CASE
      WHEN x BETWEEN -4 AND 10 AND z BETWEEN -10 AND -4 THEN 'arena'
      WHEN x BETWEEN -1 AND 1 AND z BETWEEN -4 AND 2 THEN 'tunel'
      WHEN x BETWEEN -4 AND 4 AND z BETWEEN 2 AND 10 THEN 'hol'
      WHEN x BETWEEN -10 AND -4 AND z BETWEEN 0 AND 10 THEN 'galeria'
      WHEN x BETWEEN -10 AND -4 AND z BETWEEN -8 AND 0 THEN 'warsztat'
      WHEN x BETWEEN 4 AND 10 AND z BETWEEN 0 AND 10 THEN 'taras'
    END`;

const SQL_TEMPO = `-- zdarzenia nie mają kolumny strefa: przypisujemy ją z położenia (pudełka stref)
WITH e AS (
  SELECT ${STREFA_CASE} AS strefa, COUNT(*) AS bledy
  FROM \`projekt.stacja.zdarzenia\`
  WHERE typ = 'blad'
  GROUP BY strefa
),
o AS (
  -- próbki pozycji co 1 s: liczba próbek / 3600 = godziny obecności
  SELECT strefa, COUNT(*) / 3600 AS godziny
  FROM \`projekt.stacja.probki_pozycji\`
  GROUP BY strefa
)
SELECT strefa, bledy, godziny,
  bledy / godziny AS tempo,
  (bledy / godziny) / (SUM(bledy) OVER () / SUM(godziny) OVER ()) AS ryzyko_wzgledne
FROM e JOIN o USING (strefa)
ORDER BY ryzyko_wzgledne DESC;`;

const SQL_KONTROLNE = `-- punkty kontrolne: powtarzalna próbka 0,1% sekund obecności w Arenie
SELECT x, y, z
FROM \`projekt.stacja.probki_pozycji\`
WHERE strefa = 'arena'
  AND MOD(ABS(FARM_FINGERPRINT(CONCAT(CAST(sesja_id AS STRING), CAST(czas AS STRING)))), 1000) < 1;`;

const SQL_WOKSELE = `-- woksele 1 m w Arenie: zaobserwowane błędy i oczekiwane z udziału czasu obecności
WITH obecnosc AS (
  SELECT CAST(FLOOR(x) AS INT64) AS wx, CAST(FLOOR(y) AS INT64) AS wy, CAST(FLOOR(z) AS INT64) AS wz,
    COUNT(*) / SUM(COUNT(*)) OVER () AS udzial
  FROM \`projekt.stacja.probki_pozycji\`
  WHERE strefa = 'arena'
  GROUP BY wx, wy, wz
),
b AS (
  SELECT CAST(FLOOR(x) AS INT64) AS wx, CAST(FLOOR(y) AS INT64) AS wy, CAST(FLOOR(z) AS INT64) AS wz, COUNT(*) AS bledy
  FROM \`projekt.stacja.zdarzenia\`
  WHERE typ = 'blad' AND x BETWEEN -4 AND 10 AND z BETWEEN -10 AND -4
  GROUP BY wx, wy, wz
)
SELECT wx, wy, wz, IFNULL(b.bledy, 0) AS bledy,
  udzial * (SELECT SUM(bledy) FROM b) AS oczekiwane   -- wartość p (Poisson) i BH policz w Pythonie
FROM obecnosc LEFT JOIN b USING (wx, wy, wz)
ORDER BY bledy - oczekiwane DESC;`;

export const sheet: Sheet = {
  words: [
    { name: 'intensywność na objętość', formula: 'zdarzenia / objętość' },
    { name: 'tempo', formula: 'zdarzenia / czas obecności' },
    { name: 'ryzyko względne strefy', formula: 'tempo strefy / tempo całości' },
    { name: 'iloraz temp', formula: 'tempo teraz / tempo wcześniej', note: 'przedział: dokładny, warunkowo na sumie zdarzeń obu okresów' },
    { name: 'oczekiwane zdarzenia w miejscu', formula: 'wszystkie zdarzenia × udział czasu obecności w miejscu', note: 'to intensywność odniesienia' },
    { name: 'punkty kontrolne', formula: 'losowe sekundy obecności graczy (tyle, ile zdarzeń)' },
    { name: 'koperta', formula: 'najmniejsze i największe L(r) z symulacji na punktach kontrolnych' },
  ],
  symbols: [
    { tex: '\\lambda_{V} = k / V', words: 'λ (lambda) — intensywność; k — liczba zdarzeń; V — objętość' },
    { tex: '\\lambda_{T} = k / T', words: 'tempo: k zdarzeń w czasie obecności T' },
    { tex: 'E_v = k \\cdot T_v / T', words: 'oczekiwane zdarzenia w wokselu v: wszystkie zdarzenia razy udział czasu obecności w wokselu (T_v / T)' },
    { tex: 'RR = \\lambda_{T,\\text{strefa}} / \\lambda_{T,\\text{całość}}', words: 'ryzyko względne: tempo strefy podzielone przez tempo całości' },
  ],
  english: [
    { pl: 'intensywność na objętość', en: 'events per unit volume' },
    { pl: 'tempo na godzinę obecności', en: 'rate per exposure hour' },
    { pl: 'ryzyko względne', en: 'relative risk (rate ratio)' },
    { pl: 'punkty kontrolne', en: 'controls (case–control point pattern)' },
    { pl: 'intensywność odniesienia', en: 'reference (background) intensity' },
    { pl: 'koperta Monte Carlo', en: 'simulation envelope' },
  ],
  python: [
    { title: 'Na m³, tempo z przedziałem, ryzyko względne, iloraz temp', code: PY_TEMPO, note: 'Wydruk dla Tunelu: 0,875 błędu na m³, 1,99 na godzinę (przedział 1,23–3,04), ryzyko względne 0,90; dla Areny: 0,171 na m³, 2,62 na godzinę (2,10–3,24), ryzyko 1,18; iloraz temp Tunelu 1,00 (0,41–2,79).' },
    { title: 'Punkty kontrolne, K Ripleya z dwiema kopertami, woksele z BH', code: PY_SKUPISKA, note: 'Wydruk: ponad kopertą z ruchu promienie 0,25, 0,5 i 1 m; ponad równomierną wszystkie; 252 testy, p < 0,05 w 3 wokselach, po BH zostają 2 — oba przy skupisku.' },
  ],
  sql: [
    { title: 'Tempo i ryzyko względne stref', code: SQL_TEMPO },
    { title: 'Punkty kontrolne w Arenie', code: SQL_KONTROLNE, note: 'Próbka sekund obecności: każda sekunda ma tę samą szansę, więc punkty idą za ruchem.' },
    { title: 'Oczekiwane błędy w wokselach', code: SQL_WOKSELE },
  ],
  links: [
    { label: 'Tempo i czas obserwacji', lessonId: '1.12' },
    { label: 'Proces Poissona i skupianie', lessonId: '3.6' },
    { label: 'Gorący punkt', lessonId: '5.18' },
    { label: 'Ryzyko względne', lessonId: '7.5' },
    { label: 'Wiele porównań', lessonId: '7.8' },
    { label: 'Iloraz temp', lessonId: '8.B13' },
    { label: 'Zliczenia w wokselach', lessonId: '8.H1' },
    { label: 'K Ripleya z kopertą', lessonId: '8.H3' },
    { label: 'Gorące punkty w 3D', lessonId: '8.H5' },
    { label: 'Mapy gęstości i mapa tempa', lessonId: '12.2' },
  ],
};
