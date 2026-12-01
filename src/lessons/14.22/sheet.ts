import type { Sheet } from '../../engine/types';

const PY_TREND = `import numpy as np
from scipy import stats

rng = np.random.default_rng(7)
dzien = np.arange(140)
rytm = np.array([1.0, 1.0, 1.0, 1.0, 1.2, 1.6, 1.5])
sesje = rng.poisson(6 * (400 + 1.2 * dzien) * rytm[dzien % 7])

suma = sesje.reshape(20, 7).sum(axis=1)          # sumy tygodniowe
tydzien = np.arange(20)
fit = stats.linregress(tydzien, suma)
reszty = suma - (fit.intercept + fit.slope * tydzien)
s = np.sqrt((reszty ** 2).sum() / (20 - 2))       # odchylenie reszt
t = stats.t.ppf(0.975, 20 - 2)
przyszle = np.arange(20, 24)
prognoza = fit.intercept + fit.slope * przyszle
sxx = ((tydzien - tydzien.mean()) ** 2).sum()
polowa = t * s * np.sqrt(1 + 1 / 20 + (przyszle - tydzien.mean()) ** 2 / sxx)
print(round(fit.slope, 1), round(s))
print(prognoza.round(), polowa.round())`;

const PY_DAYS = `import numpy as np

rng = np.random.default_rng(7)
dzien = np.arange(140)
rytm = np.array([1.0, 1.0, 1.0, 1.0, 1.2, 1.6, 1.5])
sesje = rng.poisson(6 * (400 + 1.2 * dzien) * rytm[dzien % 7])

tyg = sesje.reshape(20, 7)                        # wiersz = tydzień, kolumna = dzień
mnoznik = (tyg / tyg.mean(axis=1, keepdims=True)).mean(axis=0)
print(mnoznik.round(3))
print(round(28500 / 7 * mnoznik[5]))              # sobota tygodnia z prognozą 28 500`;

const PY_SUM = `import numpy as np

polowy_serwerow = np.array([148, 137, 218, 134, 160, 111])   # pasy serwerów na tydzień
print(polowy_serwerow.sum())                                  # suma pasów (za szeroka)
print(round(np.sqrt((polowy_serwerow ** 2).sum())))           # pas sumy`;

const PY_MODELS = `import numpy as np
import pandas as pd
import statsmodels.formula.api as smf
from statsmodels.tsa.holtwinters import ExponentialSmoothing

rng = np.random.default_rng(7)
dzien = np.arange(140)
rytm = np.array([1.0, 1.0, 1.0, 1.0, 1.2, 1.6, 1.5])
df = pd.DataFrame({'data': pd.date_range('2026-01-05', periods=140),   # poniedziałek
                   'sesje': rng.poisson(6 * (400 + 1.2 * dzien) * rytm[dzien % 7])})
df['dzien'] = dzien
df['dzien_tyg'] = df.data.dt.dayofweek

print(df.resample('W-SUN', on='data').sesje.sum().head(2).tolist())   # sumy tygodni

hw = ExponentialSmoothing(df.sesje, trend='add', seasonal='mul', seasonal_periods=7).fit()
print(hw.forecast(28).sum().round())

model = smf.ols('np.log(sesje) ~ dzien + C(dzien_tyg)', df).fit()
przyszle = pd.DataFrame({'dzien': np.arange(140, 168), 'dzien_tyg': np.arange(140, 168) % 7})
pas = np.exp(model.get_prediction(przyszle).summary_frame(alpha=0.05))
print(pas[['mean', 'obs_ci_lower', 'obs_ci_upper']].iloc[5].round())`;

const SQL_TREND = `-- dzienna liczba sesji, sumy tygodni (od poniedziałku @start) i prosta trendu
WITH dni AS (
  SELECT dzien, COUNT(DISTINCT sesja_id) AS sesje
  FROM \`projekt.stacja.sesje\`
  WHERE dzien BETWEEN @start AND DATE_ADD(@start, INTERVAL 139 DAY)
  GROUP BY dzien
),
t AS (
  SELECT DATE_DIFF(DATE_TRUNC(dzien, WEEK(MONDAY)), @start, WEEK(MONDAY)) AS tydzien,
         SUM(sesje) AS suma
  FROM dni
  GROUP BY tydzien
)
SELECT COVAR_SAMP(tydzien, suma) / VAR_SAMP(tydzien) AS nachylenie,
       AVG(suma) - COVAR_SAMP(tydzien, suma) / VAR_SAMP(tydzien) * AVG(tydzien) AS poziom
FROM t;`;

const SQL_MULT = `-- mnożnik dnia tygodnia: średnia z (wartość dnia / średnia dnia w jego tygodniu)
WITH dni AS (
  SELECT dzien, COUNT(DISTINCT sesja_id) AS sesje
  FROM \`projekt.stacja.sesje\`
  WHERE dzien BETWEEN @start AND DATE_ADD(@start, INTERVAL 139 DAY)
  GROUP BY dzien
),
wzgledne AS (
  SELECT dzien,
         sesje / AVG(sesje) OVER (PARTITION BY DATE_TRUNC(dzien, WEEK(MONDAY))) AS wzgledem_tygodnia
  FROM dni
)
SELECT EXTRACT(DAYOFWEEK FROM dzien) AS dzien_tyg,   -- 1 = niedziela, 7 = sobota
       AVG(wzgledem_tygodnia) AS mnoznik
FROM wzgledne
GROUP BY dzien_tyg
ORDER BY dzien_tyg;`;

const SQL_ARIMA = `-- gotowy model BigQuery (trend + rytm + pas); jego ocenę robi lekcja 14.23
CREATE OR REPLACE MODEL \`projekt.stacja.prognoza_sesji\`
OPTIONS (model_type = 'ARIMA_PLUS', time_series_timestamp_col = 'dzien',
         time_series_data_col = 'sesje', horizon = 28) AS
SELECT dzien, COUNT(DISTINCT sesja_id) AS sesje
FROM \`projekt.stacja.sesje\`
GROUP BY dzien;

SELECT forecast_timestamp, forecast_value,
       prediction_interval_lower_bound, prediction_interval_upper_bound
FROM ML.FORECAST(MODEL \`projekt.stacja.prognoza_sesji\`,
                 STRUCT(28 AS horizon, 0.95 AS confidence_level));`;

export const sheet: Sheet = {
  words: [
    { name: 'suma tygodnia', formula: 'poziom + nachylenie × numer tygodnia' },
    { name: 'połowa pasu tygodnia', formula: 't × odchylenie reszt × pierwiastek z (1 + 1 / liczba tygodni + (tydzień − średni tydzień)² / suma kwadratów odchyleń tygodni)', note: 'Pierwszy człon pod pierwiastkiem to szum nowego tygodnia, dwa pozostałe to niepewność prostej.' },
    { name: 'mnożnik dnia', formula: 'średnia z (wartość dnia / średnia dnia w jego tygodniu)' },
    { name: 'prognoza dnia', formula: 'prognoza tygodnia / 7 × mnożnik dnia' },
    { name: 'pas sumy niezależnych części', formula: 'pierwiastek z sumy kwadratów pasów części', note: 'Nie suma pasów; wspólny błąd (np. nachylenia) trzeba dodać osobno.' },
  ],
  symbols: [
    { tex: '\\hat y_{T+h} = (\\hat a + \\hat b (T + h)) \\cdot \\hat s_{d(T+h)}', words: 'prognoza na h kroków po ostatnim dniu T: a — poziom, b — nachylenie, s_d — mnożnik dnia tygodnia d, h — horyzont' },
    { tex: '\\hat y \\pm t_{n-2} \\, s \\sqrt{1 + 1/n + (x_0 - \\bar x)^2 / S_{xx}}', words: 'pas prognozy z prostej: s — odchylenie reszt, n — liczba tygodni, x_0 — prognozowany tydzień, S_xx — suma kwadratów odchyleń tygodni od średniej' },
  ],
  english: [
    { pl: 'mnożnik dnia tygodnia', en: 'seasonal index' },
    { pl: 'prognoza hierarchiczna', en: 'hierarchical forecasting' },
    { pl: 'prognoza z trendem i rytmem', en: 'trend–seasonal forecast' },
    { pl: 'ekstrapolacja trendu', en: 'trend extrapolation' },
    { pl: 'pas prognozy', en: 'prediction band' },
  ],
  python: [
    { title: 'Sumy tygodniowe, prosta trendu i pas', code: PY_TREND, note: 'Wydruk: `418.3 155`, potem `[28498. 28916. 29335. 29753.] [359. 364. 369. 375.]`' },
    { title: 'Mnożniki dni tygodnia i prognoza soboty', code: PY_DAYS, note: 'Wydruk: `[0.84  0.836 0.836 0.841 1.013 1.352 1.283]`, potem `5503`.' },
    { title: 'Pas sumy serwerów a suma pasów', code: PY_SUM, note: 'Wydruk: `908`, potem `380`.' },
    { title: 'Holt–Winters i regresja na logarytmie (statsmodels)', code: PY_MODELS, note: 'Pierwszy wydruk: `[20120, 20535]` (sumy dwóch pierwszych tygodni). Kolumny obs_ci_lower i obs_ci_upper to pas dla nowej obserwacji, po np.exp z powrotem w sesjach.' },
  ],
  sql: [
    { title: 'Prosta trendu z sum tygodniowych', code: SQL_TREND, note: 'COVAR_SAMP / VAR_SAMP to nachylenie prostej regresji.' },
    { title: 'Mnożniki dni tygodnia', code: SQL_MULT },
    { title: 'Gotowy model z pasem: ARIMA_PLUS', code: SQL_ARIMA },
  ],
  links: [
    { label: 'Składniki szeregu', lessonId: '10.1' },
    { label: 'Prognoza z pasem', lessonId: '10.5' },
    { label: 'Higiena okien czasowych', lessonId: '10.8' },
    { label: 'Przedział predykcji', lessonId: '6.14' },
    { label: 'Niepewność w regresji', lessonId: '9.3' },
    { label: 'Przeuczenie', lessonId: '9.13' },
    { label: 'Wartość gracza w czasie', lessonId: '14.8' },
    { label: 'Ocena prognoz na historii', lessonId: '14.23' },
    { label: 'Planowanie obciążenia serwerów', lessonId: '14.24' },
  ],
};
