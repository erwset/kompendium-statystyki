import type { Sheet } from '../../engine/types';

const PY_PROFILE = `import numpy as np
import pandas as pd
from scipy import stats

rng = np.random.default_rng(1)
godz = pd.date_range("2024-03-04", periods=5 * 168, freq="h")   # 4 tygodnie bazy + tydzień obserwacji
rytm = np.cos(2 * np.pi * (godz.hour - 20) / 24)                 # szczyt o 20:00
czas = pd.Series(20 + rytm + rng.normal(0, 0.4, len(godz)), index=godz)
baza, tydzien = czas[:4 * 168], czas[4 * 168:]

centrum = baza.groupby(baza.index.hour).mean()                   # środek dla każdej godziny doby
r = baza - centrum.reindex(baza.index.hour).values               # odchylenia od środka swojej godziny
sigma = 1.4826 * np.median(np.abs(r - np.median(r)))             # odporny rozrzut, wspólny dla doby

budzet = 1                                                       # fałszywe alarmy na tydzień
k = stats.norm.isf(budzet / (2 * 168))                           # próg na budżet
z = (tydzien - centrum.reindex(tydzien.index.hour).values) / sigma
print(round(sigma, 3), round(k, 2), int((np.abs(z) > k).sum()))`;

const PY_CUSUM = `# z — odchylenia w rozrzutach z poprzedniego fragmentu
# pogorszenie o 1 rozrzut od środy 14:00 (godzina 62 tygodnia)
u = z.to_numpy().copy()
u[62:] += 1.0
gora = dol = 0.0
alarmy_cusum = []
for t in range(len(u)):
    gora = max(0.0, gora + u[t] - 0.5)       # suma górna
    dol = max(0.0, dol - u[t] - 0.5)         # suma dolna
    if gora > 5 or dol > 5:
        alarmy_cusum.append(t)
        gora = dol = 0.0                     # po alarmie od zera
po_zmianie = [t - 62 + 1 for t in alarmy_cusum if t >= 62]
print(len(alarmy_cusum) - len(po_zmianie), po_zmianie[0])`;

const PY_SIM = `# k z pierwszego fragmentu; 10 000 tygodni samego szumu
sym = np.random.default_rng(2)
alarmy = (np.abs(sym.normal(size=(10_000, 168))) > k).sum(axis=1)
print(round(alarmy.mean(), 2))`;

const SQL_PROFILE = `WITH baza AS (
  SELECT TIMESTAMP_TRUNC(czas, HOUR) AS godzina, AVG(czas_klatki_ms) AS czas_ms
  FROM \`projekt.stacja.klatki\`
  WHERE strefa = 'arena'
    AND czas >= TIMESTAMP '2024-03-04' AND czas < TIMESTAMP '2024-04-01'   -- 4 tygodnie bazy
  GROUP BY godzina
),
profil AS (
  SELECT EXTRACT(HOUR FROM godzina) AS h, AVG(czas_ms) AS srodek
  FROM baza
  GROUP BY h
),
odchylenia AS (
  SELECT b.czas_ms - p.srodek AS odchylenie
  FROM baza AS b
  JOIN profil AS p ON EXTRACT(HOUR FROM b.godzina) = p.h
),
mediana AS (
  SELECT APPROX_QUANTILES(odchylenie, 2)[OFFSET(1)] AS m FROM odchylenia
)
SELECT APPROX_QUANTILES(ABS(o.odchylenie - md.m), 2)[OFFSET(1)] * 1.4826 AS rozrzut_odporny
FROM odchylenia AS o
CROSS JOIN mediana AS md;`;

const SQL_ALARMS = `-- profil (h, srodek) i rozrzut_odporny jak w poprzednim zapytaniu, tu jako tabela
WITH biezace AS (
  SELECT TIMESTAMP_TRUNC(czas, HOUR) AS godzina, AVG(czas_klatki_ms) AS czas_ms
  FROM \`projekt.stacja.klatki\`
  WHERE strefa = 'arena' AND czas >= TIMESTAMP '2024-04-01' AND czas < TIMESTAMP '2024-04-08'
  GROUP BY godzina
)
SELECT b.godzina, b.czas_ms, p.srodek,
       (b.czas_ms - p.srodek) / p.rozrzut_odporny AS odchylenie_w_rozrzutach
FROM biezace AS b
JOIN \`projekt.stacja.profil_arena\` AS p ON EXTRACT(HOUR FROM b.godzina) = p.h
WHERE ABS(b.czas_ms - p.srodek) > 2.75 * p.rozrzut_odporny
ORDER BY b.godzina;`;

export const sheet: Sheet = {
  words: [
    { name: 'granice', formula: 'środek ± k × rozrzut (oba z okresu bazowego)' },
    { name: 'próg sezonowy', formula: 'środek dla danej godziny doby ± k × rozrzut' },
    { name: 'oczekiwane fałszywe alarmy', formula: 'liczba sprawdzeń × szansa wyjścia samego szumu poza próg', note: 'Granice z obu stron: liczba sprawdzeń × 2 × szansa ponad k.' },
    { name: 'szansa na stronę przy budżecie', formula: 'budżet / (2 × liczba sprawdzeń)', note: 'Próg k to miejsce, od którego ogon rozkładu normalnego ma tę szansę.' },
    { name: 'odporny rozrzut', formula: '1,4826 × MAD' },
    { name: 'suma górna CUSUM', formula: 'większe z (0, poprzednia suma + odchylenie w rozrzutach − luz)', note: 'Alarm, gdy suma przekroczy próg; suma dolna tak samo w dół.' },
    { name: 'odsetek prawdziwych alarmów', formula: 'prawdziwe / (prawdziwe + fałszywe)' },
  ],
  symbols: [
    { tex: '\\mathrm{UCL} = \\hat\\mu + k\\hat\\sigma,\\quad \\mathrm{LCL} = \\hat\\mu - k\\hat\\sigma', words: 'górna i dolna granica: środek z okresu bazowego plus/minus k rozrzutów' },
    { tex: 'E[\\text{fałszywe}] = m \\cdot 2\\,(1-\\Phi(k))', words: 'm sprawdzeń razy szansa wyjścia poza próg w obie strony; Φ — dystrybuanta rozkładu normalnego' },
    { tex: 'C_t^+ = \\max(0,\\, C_{t-1}^+ + z_t - k)', words: 'suma górna CUSUM: poprzednia suma plus odchylenie w rozrzutach minus luz, nie mniej niż zero' },
    { tex: '\\mathrm{ARL}', words: 'średni czas do alarmu: średnia liczba sprawdzeń do alarmu' },
  ],
  english: [
    { pl: 'anomalia', en: 'anomaly' },
    { pl: 'karta kontrolna (Shewharta)', en: '(Shewhart) control chart' },
    { pl: 'granice kontrolne', en: 'control limits' },
    { pl: 'okres bazowy', en: 'baseline period' },
    { pl: 'próg sezonowy', en: 'seasonal threshold' },
    { pl: 'karta CUSUM', en: 'CUSUM chart' },
    { pl: 'średni czas do alarmu', en: 'average run length (ARL)' },
    { pl: 'budżet fałszywych alarmów', en: 'false alarm budget' },
  ],
  python: [
    { title: 'Profil dobowy, odporny rozrzut i próg na budżet', code: PY_PROFILE, note: 'Wydruk: rozrzut 0,371, próg 2,75 i 2 alarmy w tygodniu obserwacji.' },
    { title: 'Karta CUSUM w pętli', code: PY_CUSUM, note: 'Wydruk: 1 fałszywy alarm przed zmianą i pierwszy alarm po zmianie w 13. godzinie.' },
    { title: 'Sprawdzenie budżetu symulacją', code: PY_SIM, note: 'Wydruk: średnio 1,0 fałszywego alarmu na tydzień.' },
  ],
  sql: [
    { title: 'Profil dobowy i odporny rozrzut z okresu bazowego', code: SQL_PROFILE, note: 'APPROX_QUANTILES(x, 2)[OFFSET(1)] to przybliżona mediana.' },
    { title: 'Alarmy: godziny poza progiem sezonowym', code: SQL_ALARMS, note: 'Karta CUSUM wymaga sumy z poprzedniej godziny (rekurencji): licz ją w Pythonie albo w zaplanowanym zadaniu poza SQL.' },
  ],
  links: [
    { label: 'Wykres pudełkowy i wartości odstające', lessonId: '1.6' },
    { label: 'Opis danych w czasie', lessonId: '1.16' },
    { label: 'Co najmniej raz', lessonId: '2.6' },
    { label: 'Wzór Bayesa', lessonId: '2.7' },
    { label: 'Wiele porównań naraz', lessonId: '7.8' },
    { label: 'Testy punktu zmiany: CUSUM i Pettitta', lessonId: '8.G6' },
    { label: 'Składniki szeregu', lessonId: '10.1' },
    { label: 'Autokorelacja', lessonId: '10.2' },
    { label: 'Wygładzanie i opóźnienie', lessonId: '10.3' },
    { label: 'Prognoza jako „co by było, gdyby nic się nie zmieniło”', lessonId: '10.5' },
    { label: 'Wykrywanie punktu zmiany', lessonId: '10.7' },
  ],
};
