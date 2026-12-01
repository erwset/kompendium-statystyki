// Lekcja 10.4 — ściąga.
import { fmtFixed, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BAND, N_DAYS, OVERDIFF_ACF, OVERDIFF_SD, OFFLINE, WEEK, Z95 } from './model';

const PY_SPURIOUS = `import numpy as np
from scipy import stats

rng = np.random.default_rng(7)
gracze = 500 + np.cumsum(rng.normal(0, 15, 100))       # błądzenie: wczoraj + losowa zmiana
ladowanie = 4.0 + np.cumsum(rng.normal(0, 0.08, 100))  # drugie, niezależne błądzenie

r, p = stats.pearsonr(gracze, ladowanie)
r_zm, p_zm = stats.pearsonr(np.diff(gracze), np.diff(ladowanie))
print(round(r, 2), round(p, 4))
print(round(r_zm, 2), round(p_zm, 2))`;

const PY_PANDAS = `import numpy as np
import pandas as pd

rng = np.random.default_rng(7)
a = pd.Series(500 + np.cumsum(rng.normal(0, 15, 100)))
b = pd.Series(4.0 + np.cumsum(rng.normal(0, 0.08, 100)))

print(round(a.diff().corr(b.diff()), 2))     # zmiany dzień do dnia
print(round(a.diff(7).corr(b.diff(7)), 2))   # zmiany tydzień do tygodnia`;

const PY_THOUSAND = `import numpy as np

rng = np.random.default_rng(7)
r = np.empty(1000)
for i in range(1000):
    x = np.cumsum(rng.normal(0, 15, 100))
    y = np.cumsum(rng.normal(0, 0.08, 100))
    r[i] = np.corrcoef(x, y)[0, 1]

print(round((abs(r) > 0.5).mean(), 2), round(r.std(), 2))`;

const PY_OVERDIFF = `import numpy as np

rng = np.random.default_rng(7)
x = 20 + rng.normal(0, 0.5, 200)   # dzienny czas klatki o stałym poziomie
d = np.diff(x)                     # zmiany dzień do dnia

print(round(x.std(), 2), round(d.std(), 2))
print(round(np.corrcoef(d[:-1], d[1:])[0, 1], 2))`;

const SQL_CHANGES = `-- poziomy i zmiany: dzień do dnia oraz tydzień do tygodnia
-- (zakładamy wiersz na każdy dzień; „czas Tarasu” to tu średni czas klatki w strefie Taras)
WITH dzienne AS (
  SELECT
    dzien,
    COUNT(DISTINCT IF(strefa = 'galeria', uzytkownik, NULL)) AS gracze,
    AVG(IF(strefa = 'taras', sredni_czas_klatki_ms, NULL)) AS czas_tarasu_ms
  FROM \`projekt.stacja.sesje\`
  GROUP BY dzien
),
zmiany AS (
  SELECT
    gracze,
    czas_tarasu_ms,
    gracze - LAG(gracze) OVER (ORDER BY dzien) AS zmiana_graczy,
    czas_tarasu_ms - LAG(czas_tarasu_ms) OVER (ORDER BY dzien) AS zmiana_czasu,
    gracze - LAG(gracze, 7) OVER (ORDER BY dzien) AS zmiana_graczy_7,
    czas_tarasu_ms - LAG(czas_tarasu_ms, 7) OVER (ORDER BY dzien) AS zmiana_czasu_7
  FROM dzienne
)
SELECT
  CORR(gracze, czas_tarasu_ms) AS korelacja_poziomow,
  CORR(zmiana_graczy, zmiana_czasu) AS korelacja_zmian,
  CORR(zmiana_graczy_7, zmiana_czasu_7) AS korelacja_zmian_tydzien
FROM zmiany;`;

export const sheet: Sheet = {
  words: [
    { name: 'zmiana dziś', formula: 'wartość dziś − wartość wczoraj', note: 'To jest różnicowanie. Wynik jest o jeden dzień krótszy niż szereg.' },
    { name: 'zmiana tydzień do tygodnia', formula: `wartość dziś − wartość ${WEEK} dni temu`, note: 'Różnicowanie o okres (sezonowe): usuwa rytm tygodniowy.' },
    { name: 'szereg błądzący', formula: 'wartość wczoraj + losowa zmiana', note: 'Jego zmiany to szum bez pamięci, więc po różnicowaniu zostaje szereg o stałym poziomie.' },
    { name: 'pas „świata bez związku” dla szeregów bez pamięci', formula: `${fmtNum(Z95)} / pierwiastek z liczby dni, czyli ok. ±${fmtNum(BAND)} przy ${N_DAYS} dniach` },
    { name: 'autokorelacja zmian przy opóźnieniu 1 po różnicowaniu szeregu bez pamięci', formula: fmtFixed(OVERDIFF_ACF, 1), note: `Rozrzut zmian jest ${fmtNum(OVERDIFF_SD, 2)} raza większy niż rozrzut szeregu.` },
  ],
  symbols: [
    { tex: '\\Delta y_t = y_t - y_{t-1}', words: 'zmiana w chwili t = wartość w chwili t − wartość w chwili t − 1' },
    { tex: '\\Delta_7 y_t = y_t - y_{t-7}', words: `zmiana tydzień do tygodnia = wartość dziś − wartość ${WEEK} dni temu` },
    { tex: 'y_t = y_{t-1} + \\varepsilon_t', words: 'szereg błądzący: wczoraj plus losowa zmiana (szum)' },
    { tex: '\\mathrm{ARIMA}(p,\\, d,\\, q)', words: 'd = ile razy różnicujemy szereg; p i q opisują pamięć szeregu (lekcja 10.5)' },
  ],
  english: [
    { pl: 'różnicowanie', en: 'differencing' },
    { pl: 'różnicowanie sezonowe', en: 'seasonal differencing' },
    { pl: 'pozorna korelacja', en: 'spurious correlation (spurious regression)' },
    { pl: 'szereg stacjonarny', en: 'stationary series' },
    { pl: 'szereg błądzący', en: 'unit-root (random-walk) series' },
    { pl: 'nadmierne różnicowanie', en: 'over-differencing' },
  ],
  python: [
    { title: 'Dwa niezależne błądzenia: korelacja poziomów i zmian', code: PY_SPURIOUS, note: 'Wydruk: `0.76 0.0` i `0.02 0.87`. Poziomy: wysoka korelacja i p praktycznie zero, zmiany: korelacja przy zerze. Przy innym ziarnie liczby są inne, ale schemat ten sam.' },
    { title: 'Różnicowanie w pandas: o dzień i o tydzień', code: PY_PANDAS, note: 'Wydruk: `0.02` i `0.25`. Zmiany tydzień do tygodnia dwóch błądzeń rozrzucają korelację szerzej niż zmiany dzień do dnia, bo sąsiednie okna się nakładają.' },
    { title: 'Tysiąc par niezależnych błądzeń', code: PY_THOUSAND, note: `Wydruk: \`0.39 0.49\`. Odsetek par z |korelacją| > 0,5 i rozrzut korelacji; wartości zależą od ziarna, z dużej próby wychodzi ok. ${fmtPct(OFFLINE.big)} i ${fmtNum(OFFLINE.sdLevel)}.` },
    { title: 'Nadmierne różnicowanie szeregu o stałym poziomie', code: PY_OVERDIFF, note: `Wydruk: \`0.44 0.63\` i \`-0.53\`. Rozrzut rośnie ${fmtNum(OVERDIFF_SD, 2)} raza, a zmiany dostają autokorelację ok. ${fmtFixed(OVERDIFF_ACF, 1)}.` },
  ],
  sql: [
    { title: 'Zmiany dzień do dnia i tydzień do tygodnia, korelacja', code: SQL_CHANGES, note: '`LAG(kolumna, 7)` bierze wartość sprzed siedmiu wierszy, więc w tabeli musi być wiersz na każdy dzień. `CORR` pomija wiersze z NULL.' },
  ],
  links: [
    { label: 'Korelacja', lessonId: '1.10' },
    { label: 'Błądzenie losowe', lessonId: '2.16' },
    { label: 'Test korelacji Pearsona', lessonId: '8.F1' },
    { label: 'Testy stacjonarności (ADF, KPSS)', lessonId: '8.G5' },
    { label: 'Składniki szeregu', lessonId: '10.1' },
    { label: 'Autokorelacja', lessonId: '10.2' },
    { label: 'Prognoza jako „co by było, gdyby nic się nie zmieniło”', lessonId: '10.5' },
    { label: 'Pięć wyjaśnień zależności', lessonId: '11.1' },
  ],
};
