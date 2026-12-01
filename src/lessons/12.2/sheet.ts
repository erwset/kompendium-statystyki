import { fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CAP_STEP, INTERVAL_S } from './model';
import { Z2 } from './tasks';

const PY_DATA = `import numpy as np
import pandas as pd

rng = np.random.default_rng(1)
# 60 zwykłych sesji po 300 próbek (co 2 s) + sesja AFK: 14 400 próbek w jednym miejscu Tarasu
miejsce = rng.uniform(-8, 8, (60, 2))                      # ulubione miejsce każdej sesji
zwykle = pd.DataFrame({
    'sesja_id': np.repeat(np.arange(60), 300),
    'x': np.clip(rng.normal(np.repeat(miejsce[:, 0], 300), 2), -10, 9.99),
    'z': np.clip(rng.normal(np.repeat(miejsce[:, 1], 300), 2), -10, 9.99),
})
afk = pd.DataFrame({'sesja_id': 60, 'x': rng.normal(7, 0.3, 14400), 'z': rng.normal(5, 0.3, 14400)})
df = pd.concat([zwykle, afk], ignore_index=True)
df['ix'] = ((df.x + 10) // 2).astype(int)   # komórki 2 × 2 m
df['iz'] = ((df.z + 10) // 2).astype(int)

c = df.groupby(['sesja_id', 'ix', 'iz']).size()          # mapa każdej sesji
S = df.sesja_id.nunique()
suma = c.groupby(level=['ix', 'iz']).sum()
udzialy = c / c.groupby(level=0).transform('sum')         # każda sesja sumuje się do 1
kazda_tyle_samo = udzialy.groupby(level=['ix', 'iz']).sum() / S
obecnosc = c.groupby(level=['ix', 'iz']).size() / S       # odsetek sesji, które zajrzały
dominacja = c.groupby(level=['ix', 'iz']).max() / suma

kom = (8, 7)   # komórka sesji AFK
print(round(suma[kom] / suma.sum(), 3), round(kazda_tyle_samo[kom], 3), round(obecnosc[kom], 3), round(dominacja[kom], 3))
# 0.448 0.025 0.262 0.989`;

const PY_CAP = `# ciąg dalszy poprzedniego fragmentu (df)
# limit na sesję: 300 losowych próbek z każdej sesji (tu każda ma co najmniej 300)
lim = df.groupby('sesja_id').sample(n=300, random_state=1)
print(len(lim), round((lim.sesja_id == 60).mean(), 4))
# 18300 0.0164`;

const PY_RATE = `# ciąg dalszy poprzednich fragmentów (df, rng, kom)
df['interakcje'] = rng.poisson(20 / 1800, len(df))      # ok. 20 na godzinę obecności
df.loc[df.sesja_id == 60, 'interakcje'] = 0               # gracz AFK nic nie robi
k = df.groupby(['ix', 'iz']).agg(zdarzenia=('interakcje', 'sum'), probki=('interakcje', 'size'))
k['obecnosc_h'] = k.probki * 2 / 3600                     # czas obecności = próbki × 2 s
k['tempo'] = k.zdarzenia / k.obecnosc_h
mapa_tempa = k.loc[k.obecnosc_h >= 5 / 60, 'tempo']       # próg obecności 5 min
print(len(k), len(mapa_tempa), round(k.loc[kom, 'tempo'], 2))
# 100 58 0.25`;

const SQL_MAPS = `WITH k AS (
  SELECT sesja_id,
         CAST(FLOOR((x + 10) / 2) AS INT64) AS ix,
         CAST(FLOOR((z + 10) / 2) AS INT64) AS iz,
         COUNT(*) AS n
  FROM \`projekt.stacja.probki_pozycji\`
  GROUP BY 1, 2, 3
),
u AS (
  SELECT *, n / SUM(n) OVER (PARTITION BY sesja_id) AS udzial
  FROM k
)
SELECT ix, iz,
       SUM(n) AS suma,
       SUM(udzial) / (SELECT COUNT(DISTINCT sesja_id) FROM k) AS kazda_sesja_tyle_samo,
       COUNT(*) / (SELECT COUNT(DISTINCT sesja_id) FROM k) AS obecnosc,
       MAX(n) / SUM(n) AS dominacja
FROM u
GROUP BY ix, iz
ORDER BY suma DESC;`;

const SQL_CAP = `WITH los AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY sesja_id ORDER BY RAND()) AS nr
  FROM \`projekt.stacja.probki_pozycji\`
)
SELECT CAST(FLOOR((x + 10) / 2) AS INT64) AS ix,
       CAST(FLOOR((z + 10) / 2) AS INT64) AS iz,
       COUNT(*) AS suma_z_limitem
FROM los
WHERE nr <= 300   -- najwyżej 300 losowych próbek z sesji
GROUP BY ix, iz;`;

const SQL_RATE = `WITH obecnosc AS (
  SELECT CAST(FLOOR((x + 10) / 2) AS INT64) AS ix,
         CAST(FLOOR((z + 10) / 2) AS INT64) AS iz,
         COUNT(*) * 2 / 3600 AS obecnosc_h   -- próbka co 2 s
  FROM \`projekt.stacja.probki_pozycji\`
  GROUP BY ix, iz
),
zd AS (
  SELECT CAST(FLOOR((x + 10) / 2) AS INT64) AS ix,
         CAST(FLOOR((z + 10) / 2) AS INT64) AS iz,
         COUNT(*) AS interakcje
  FROM \`projekt.stacja.zdarzenia\`
  WHERE typ = 'interakcja'
  GROUP BY ix, iz
)
SELECT ix, iz, obecnosc_h,
       COALESCE(interakcje, 0) AS interakcje,
       COALESCE(interakcje, 0) / obecnosc_h AS tempo_na_godz
FROM obecnosc
LEFT JOIN zd USING (ix, iz)
WHERE obecnosc_h >= 5 / 60;   -- próg obecności 5 min`;

export const sheet: Sheet = {
  words: [
    { name: 'udział sesji w komórce', formula: 'jej próbki w komórce / wszystkie jej próbki' },
    { name: 'mapa „każda sesja tyle samo”', formula: 'średnia udziałów wszystkich sesji w komórce' },
    { name: 'mapa obecności', formula: 'sesje, które zajrzały do komórki / wszystkie sesje' },
    { name: 'dominacja sesji', formula: 'próbki największej sesji w komórce / wszystkie próbki komórki' },
    { name: 'tempo w komórce', formula: 'zdarzenia w komórce / czas obecności w komórce', note: 'Pokazujemy tylko komórki z obecnością co najmniej równą progowi.' },
    { name: 'czas obecności', formula: 'liczba próbek × odstęp zapisu', note: `Przykład: ${fmtInt(Z2.samples)} próbek co ${fmtInt(INTERVAL_S)} s = ${fmtInt(Z2.samples * INTERVAL_S)} s = ${fmtNum((Z2.samples * INTERVAL_S) / 3600, 2)} h.` },
  ],
  symbols: [
    { tex: '\\bar{u}_c = \\frac{1}{S}\\sum_s \\frac{n_{sc}}{n_s}', words: 'u z kreską: mapa udziałów w komórce c; n_sc: próbki sesji s w komórce c; n_s: wszystkie próbki sesji s; S: liczba sesji' },
    { tex: 'r_c = k_c / T_c', words: 'tempo w komórce c: zdarzenia k podzielone przez czas obecności T' },
  ],
  english: [
    { pl: 'mapa gęstości', en: 'density map / heatmap' },
    { pl: 'dominacja sesji', en: 'session dominance' },
    { pl: 'mapa obecności', en: 'presence (reach) map' },
    { pl: 'limit na sesję', en: 'per-session cap' },
    { pl: 'mapa tempa', en: 'rate map' },
    { pl: 'czas obecności (czas obserwacji)', en: 'exposure (dwell) time' },
    { pl: 'próg obecności', en: 'minimum exposure threshold' },
  ],
  python: [
    { title: 'Mapy sesji: suma, każda sesja tyle samo, obecność, dominacja', code: PY_DATA, note: 'Wydruk w ostatnim wierszu: komórka AFK ma 44,8% surowej mapy, 2,5% mapy „każda sesja tyle samo”, zajrzało do niej 26,2% sesji, a jedna sesja daje 98,9% jej próbek.' },
    { title: 'Limit na sesję', code: PY_CAP, note: 'Wydruk w ostatnim wierszu: po limicie sesja AFK to 300 z 18 300 próbek, czyli 1,6% mapy. Losowe próbki są lepsze niż pierwsze z kolei, gdy zachowanie zmienia się w trakcie sesji (np. gracz odchodzi od klawiatury pod koniec).' },
    { title: 'Mapa tempa z progiem obecności', code: PY_RATE, note: 'Wydruk w ostatnim wierszu: ze 100 komórek próg 5 min przechodzi 58; w komórce AFK tempo spada do 0,25 na godzinę, bo jej czas obecności to głównie gracz, który nic nie robi.' },
  ],
  sql: [
    { title: 'Cztery mapy z jednej tabeli pozycji', code: SQL_MAPS, note: 'COUNT(*) w drugim kroku liczy wiersze (sesja, komórka), czyli sesje, które zajrzały do komórki.' },
    { title: `Suma z limitem ${fmtInt(CAP_STEP)} próbek na sesję`, code: SQL_CAP },
    { title: 'Mapa tempa interakcji z progiem obecności', code: SQL_RATE, note: 'LEFT JOIN zostawia komórki z obecnością, ale bez interakcji (tempo 0).' },
  ],
  links: [
    { label: 'Średnia ważona i średnia ze średnich', lessonId: '1.13' },
    { label: 'Opis danych przestrzennych', lessonId: '1.15' },
    { label: 'Co klatkę czy co czas', lessonId: '5.15' },
    { label: 'Rozmiar woksela i problem zmiennej jednostki', lessonId: '5.18' },
    { label: 'Porównanie dwóch map gęstości', lessonId: '8.H6' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
    { label: 'Niepewność mapy', lessonId: '12.3' },
    { label: 'Porównanie map przed/po', lessonId: '12.4' },
    { label: 'Skupiska zdarzeń', lessonId: '12.7' },
  ],
};
