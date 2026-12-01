import type { Sheet } from '../../engine/types';

const DATA = `import numpy as np

h = np.array([19.2, 18.8, 19.1, 19.5, 20.5, 21.1, 20.7, 19.2, 19.7, 20.4, 20.1, 19.7, 20.2, 21.2,
              19.9, 19.0, 19.3, 18.9, 19.4, 20.3, 20.2, 19.6, 19.6, 19.3, 19.6, 20.4, 20.3, 20.4,
              19.0, 19.2, 18.9, 19.2, 19.8, 20.6, 20.2, 19.1, 18.9, 18.7, 19.2, 19.3, 21.0, 21.2])`;

const PY_SNAIVE = `${DATA}
po = np.array([17.4, 17.9, 17.5, 17.8, 18.4, 18.4, 18.7, 17.7, 18.3, 17.7, 18.2, 18.1, 18.9, 18.8])

fc = np.tile(h[-7:], 2)                                  # naiwna sezonowa: ostatni tydzień dwa razy
sigma = np.sqrt(np.mean((h[7:] - h[:-7]) ** 2))          # błędy „dzień − tydzień wcześniej”
half = 1.96 * sigma * np.sqrt(np.arange(14) // 7 + 1)    # tydzień 1: × 1, tydzień 2: × √2
poza = (po < fc - half) | (po > fc + half)
print(round(sigma, 3), round(half[0], 2), round(half[7], 2), poza.sum(), round((po - fc).mean(), 2))`;

const PY_ETS = `${DATA}

# wygładzanie z rytmem bez nachylenia: alfa dla poziomu, gamma dla rytmu
alfa, gamma = 0.2, 0.1
poziom = h[:7].mean()
rytm = list(h[:7] - poziom)
bledy = []
for t in range(7, len(h)):
    bledy.append(h[t] - (poziom + rytm[t - 7]))          # błąd prognozy na dzień naprzód
    nowy = alfa * (h[t] - rytm[t - 7]) + (1 - alfa) * poziom
    rytm.append(gamma * (h[t] - poziom) + (1 - gamma) * rytm[t - 7])
    poziom = nowy
fc = poziom + np.tile(rytm[-7:], 2)
sigma = np.sqrt(np.mean(np.square(bledy)))
mnoznik = np.sqrt([1 + sum((alfa + gamma * (j % 7 == 0)) ** 2 for j in range(1, k)) for k in range(1, 15)])
half = 1.96 * sigma * mnoznik
print(round(poziom, 3), round(fc[0], 3), round(sigma, 3), round(half[0], 2), round(half[-1], 2))`;

const PY_AR = `${DATA}

# szereg bez rytmu: od każdego dnia odejmij średnią jego dnia tygodnia
d = h - np.tile([h[i::7].mean() for i in range(7)], 6)
X = np.column_stack([np.ones(41), d[:-1]])               # jutro ~ stała + phi × dziś
(stala, phi), *_ = np.linalg.lstsq(X, d[1:], rcond=None)
reszty = d[1:] - X @ [stala, phi]
s = np.sqrt(np.sum(reszty ** 2) / (41 - 2))
mnoznik = np.sqrt(np.cumsum(phi ** (2 * np.arange(14))))  # pas rośnie i staje
print(round(phi, 2), round(s, 3), np.round(1.96 * s * mnoznik[[0, 1, 2, 13]], 2))`;

const PY_SM = `from statsmodels.tsa.holtwinters import ExponentialSmoothing
from statsmodels.tsa.arima.model import ARIMA

# h, d — jak w poprzednich fragmentach
ets = ExponentialSmoothing(h, trend=None, seasonal="add", seasonal_periods=7).fit(
    smoothing_level=0.2, smoothing_seasonal=0.1)
print(ets.forecast(14))

ar = ARIMA(d, order=(1, 0, 0)).fit()
print(ar.get_forecast(14).conf_int(alpha=0.05))`;

const SQL_SNAIVE = `DECLARE wdrozenie DATE DEFAULT '2026-03-30';  -- poniedziałek z buildem 1.6

WITH dni AS (
  SELECT dzien, AVG(sredni_czas_klatki_ms) AS czas
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'arena'
    AND dzien BETWEEN DATE_SUB(wdrozenie, INTERVAL 42 DAY) AND DATE_ADD(wdrozenie, INTERVAL 13 DAY)
  GROUP BY dzien
),
historia AS (SELECT * FROM dni WHERE dzien < wdrozenie),
sigma AS (  -- błędy „dzień − ten sam dzień tydzień wcześniej”, tylko w historii
  SELECT SQRT(AVG(POW(czas - tydzien_temu, 2))) AS s
  FROM (SELECT czas, LAG(czas, 7) OVER (ORDER BY dzien) AS tydzien_temu FROM historia)
  WHERE tydzien_temu IS NOT NULL
),
ostatni_tydzien AS (
  SELECT EXTRACT(DAYOFWEEK FROM dzien) AS dzien_tygodnia, czas AS prognoza
  FROM historia
  WHERE dzien >= DATE_SUB(wdrozenie, INTERVAL 7 DAY)
)
SELECT p.dzien, p.czas, t.prognoza,
       p.czas - t.prognoza AS roznica,
       1.96 * s.s * SQRT(DIV(DATE_DIFF(p.dzien, wdrozenie, DAY), 7) + 1) AS polowa_pasa
FROM dni AS p
JOIN ostatni_tydzien AS t ON EXTRACT(DAYOFWEEK FROM p.dzien) = t.dzien_tygodnia
CROSS JOIN sigma AS s
WHERE p.dzien >= wdrozenie
ORDER BY p.dzien;`;

const SQL_ARIMA = `CREATE OR REPLACE MODEL \`projekt.stacja.prognoza_areny\`
OPTIONS (model_type = 'ARIMA_PLUS',
         time_series_timestamp_col = 'dzien',
         time_series_data_col = 'czas') AS
SELECT dzien, AVG(sredni_czas_klatki_ms) AS czas
FROM \`projekt.stacja.sesje\`
WHERE strefa = 'arena' AND dzien < '2026-03-30'   -- tylko historia sprzed wdrożenia
GROUP BY dzien;

SELECT forecast_timestamp, forecast_value,
       prediction_interval_lower_bound, prediction_interval_upper_bound
FROM ML.FORECAST(MODEL \`projekt.stacja.prognoza_areny\`,
                 STRUCT(14 AS horizon, 0.95 AS confidence_level));`;

export const sheet: Sheet = {
  words: [
    { name: 'prognoza naiwna sezonowa', formula: 'wartość z tego samego dnia tygodnia w ostatnim tygodniu historii' },
    { name: 'σ', formula: 'pierwiastek ze średniej kwadratów błędów prognozy w historii', note: 'Naiwna sezonowa: błędy „dzień − ten sam dzień tydzień wcześniej”.' },
    { name: 'pas 95%', formula: 'prognoza ± 1,96 × σ × mnożnik horyzontu' },
    { name: 'mnożnik horyzontu (naiwna sezonowa)', formula: 'pierwiastek z numeru tygodnia horyzontu (dni 1–7 po wdrożeniu: 1, dni 8–14: 2, …)', note: 'Tydzień 1: × 1, tydzień 2: × 1,41, tydzień 3: × 1,73.' },
    { name: 'mnożnik horyzontu (naiwna)', formula: 'pierwiastek z liczby dni naprzód' },
    { name: 'mnożnik horyzontu (średnia)', formula: 'pierwiastek z (1 + 1 / liczba dni historii)', note: 'Stały — pas nie rośnie.' },
    { name: 'poziom (wygładzanie z rytmem)', formula: 'α × (wartość − rytm tego dnia sprzed tygodnia) + (1 − α) × poprzedni poziom' },
    { name: 'rytm dnia', formula: 'γ × (wartość − poprzedni poziom) + (1 − γ) × rytm tego dnia sprzed tygodnia' },
    { name: 'prognoza (wygładzanie z rytmem)', formula: 'ostatni poziom + rytm dnia tygodnia' },
    { name: 'jutro − średnia (model autoregresyjny)', formula: 'φ × (dziś − średnia) + szum', note: 'φ (fi) to ułamek pamięci, tu 0,44; pas rośnie i staje.' },
    { name: 'efekt (szkic)', formula: 'średnia z (obserwacja − prognoza) ze wszystkich dni po zmianie', note: 'Przedział dla efektu: lekcja 11.7.' },
  ],
  symbols: [
    { tex: '\\hat y_{T+h} = y_{T+h-7k}', words: 'prognoza na h dni po końcu historii = wartość z tego samego dnia tygodnia w ostatnim tygodniu historii (naiwna sezonowa)' },
    { tex: '\\hat y_{T+h} \\pm 1{,}96\\,\\hat\\sigma\\sqrt{\\lceil h/7 \\rceil}', words: 'pas 95% naiwny sezonowy: prognoza ± 1,96 × σ × pierwiastek z numeru tygodnia horyzontu, w którym leży dzień h (h / 7 zaokrąglone w górę: dni 1–7 → 1, dni 8–14 → 2)' },
    { tex: 'y_t - \\mu = \\phi\\,(y_{t-1}-\\mu) + \\varepsilon_t', words: 'model autoregresyjny AR(1): dzisiejsze odchylenie od średniej = ułamek wczorajszego + szum' },
    { tex: '\\text{ARIMA}(p, d, q)', words: 'p dni wstecz w części AR, d razy różnicowanie, q poprzednich błędów w części MA' },
  ],
  english: [
    { pl: 'prognoza', en: 'forecast' },
    { pl: 'pas prognozy', en: 'prediction band (prediction intervals)' },
    { pl: 'horyzont prognozy', en: 'forecast horizon' },
    { pl: 'prognoza naiwna (sezonowa)', en: 'naive (seasonal naive) forecast' },
    { pl: 'wygładzanie wykładnicze z rytmem', en: 'Holt–Winters, ETS(A,N,A)' },
    { pl: 'model autoregresyjny', en: 'autoregressive model, AR(p)' },
    { pl: 'świat bez zmiany', en: 'counterfactual (termin z lekcji 11.2)' },
  ],
  python: [
    { title: 'Naiwna sezonowa, pas i dni poza pasem', code: PY_SNAIVE, note: 'Wydruk: σ 0,636; pas ±1,25 i ±1,76; 6 dni poza pasem; średnia różnica −1,5.' },
    { title: 'Wygładzanie z rytmem (bez nachylenia) ręcznie', code: PY_ETS, note: 'Wydruk: poziom 19,703; prognoza na poniedziałek 19,178; σ 0,569; pas ±1,11 i ±1,4.' },
    { title: 'Model autoregresyjny na szeregu bez rytmu', code: PY_AR, note: 'Wydruk: φ 0,44; σ 0,381; pas ±0,75, ±0,82, ±0,83, ±0,83 — pas staje.' },
    { title: 'To samo w statsmodels', code: PY_SM, note: 'Biblioteka sama szacuje stan startowy (poziom i rytm na początku), więc liczby mogą się nieco różnić od ręcznych.' },
  ],
  sql: [
    { title: 'Naiwna sezonowa i różnica po wdrożeniu', code: SQL_SNAIVE, note: 'LAG(czas, 7) zakłada, że w historii nie brakuje dni. Średnia z kolumny roznica to szkic efektu.' },
    { title: 'Prognoza w BigQuery ML (ARIMA_PLUS)', code: SQL_ARIMA, note: 'Model sam dobiera rytm i część ARIMA; uczysz go tylko na historii sprzed wdrożenia.' },
  ],
  links: [
    { label: 'Przedział predykcji', lessonId: '6.14' },
    { label: 'Składniki szeregu', lessonId: '10.1' },
    { label: 'Stacjonarność i różnicowanie', lessonId: '10.4' },
    { label: 'Wykrywanie anomalii', lessonId: '10.6' },
    { label: 'Higiena okien czasowych', lessonId: '10.8' },
    { label: 'Świat, którego nie widać', lessonId: '11.2' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
  ],
};
