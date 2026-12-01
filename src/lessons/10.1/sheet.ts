import type { Sheet } from '../../engine/types';

const PY_ADD = `import numpy as np
import pandas as pd

# 4 tygodnie godzinowej liczby sesji (od poniedziałku): trend + rytmy + szum
rng = np.random.default_rng(1)
idx = pd.date_range("2026-03-02", periods=672, freq="h")
dzien = np.arange(672) / 24
doba = 50 * np.sin(2 * np.pi * (idx.hour - 14) / 24)
weekend = np.where(idx.dayofweek >= 5, 16.0, -6.4)
s = pd.Series(100 + dzien + weekend + doba + rng.normal(0, 8, 672), index=idx)

# trend: wyśrodkowana średnia z 169 godzin, skrajne z wagą 1/2 (okno 2 x 168)
w = np.r_[0.5, np.ones(167), 0.5] / 168
trend = s.rolling(169, center=True).apply(lambda v: v @ w, raw=True)

dev = s - trend
dobowy = dev.groupby(dev.index.hour).mean()
dobowy -= dobowy.mean()
bez_doby = dev - dobowy.reindex(dev.index.hour).to_numpy()
tygodniowy = bez_doby.groupby(bez_doby.index.dayofweek).mean()
tygodniowy -= tygodniowy.mean()
reszta = bez_doby - tygodniowy.reindex(s.index.dayofweek).to_numpy()

print(round(dobowy[20], 1), round(tygodniowy[5], 1), round(reszta.std(ddof=0), 1))`;

const PY_LOG = `import numpy as np
import pandas as pd

# ruch rośnie o 3% dziennie, a wieczorny szczyt rośnie razem z nim (rytm mnoży się z poziomem)
idx = pd.date_range("2026-03-02", periods=672, freq="h")
rytm = 1 + 0.7 * np.sin(2 * np.pi * (idx.hour - 14) / 24)
s = pd.Series(100 * (1 + 0.03 * (np.arange(672) // 24)) * rytm, index=idx)

w = np.r_[0.5, np.ones(167), 0.5] / 168
def rozklad(x):
    trend = x.rolling(169, center=True).apply(lambda v: v @ w, raw=True)
    dev = x - trend
    dobowy = dev.groupby(dev.index.hour).mean()
    dobowy -= dobowy.mean()
    return dobowy, dev - dobowy.reindex(x.index.hour).to_numpy()

_, reszta = rozklad(s)                 # rozkład dodający: w reszcie zostaje wzór
dobowy_log, reszta_log = rozklad(np.log(s))
print(round(reszta.abs().max(), 1), round(reszta_log.abs().max(), 3), round(np.exp(dobowy_log[20]), 2))`;

const SQL_TREND = `WITH godziny AS (
  SELECT TIMESTAMP_TRUNC(czas_startu, HOUR) AS godzina,
         COUNT(DISTINCT sesja_id) AS sesje
  FROM \`projekt.stacja.sesje\`
  WHERE czas_startu >= TIMESTAMP('2026-03-02') AND czas_startu < TIMESTAMP('2026-03-30')
  GROUP BY godzina
)
SELECT godzina, sesje,
       AVG(sesje) OVER (ORDER BY godzina ROWS BETWEEN 84 PRECEDING AND 84 FOLLOWING) AS trend,
       COUNT(*)   OVER (ORDER BY godzina ROWS BETWEEN 84 PRECEDING AND 84 FOLLOWING) AS w_oknie
FROM godziny
ORDER BY godzina;`;

const SQL_RHYTHM = `-- tabela z poprzedniego zapytania zapisana jako projekt.stacja.sesje_godzinowe (godzina, sesje, trend, w_oknie)
WITH odchylenia AS (
  SELECT godzina, sesje - trend AS odchylenie
  FROM \`projekt.stacja.sesje_godzinowe\`
  WHERE w_oknie = 169            -- tylko pełne okno: brzegi bez trendu
),
profil AS (
  SELECT EXTRACT(HOUR FROM godzina) AS h, AVG(odchylenie) AS srednia
  FROM odchylenia
  GROUP BY h
)
SELECT h, srednia - AVG(srednia) OVER () AS rytm_dobowy
FROM profil
ORDER BY h;`;

const SQL_WEEK = `-- rytm tygodniowy: EXTRACT(DAYOFWEEK ...) w BigQuery daje 1 = niedziela, 2 = poniedziałek, …, 7 = sobota
SELECT EXTRACT(DAYOFWEEK FROM godzina) AS dzien_tygodnia,
       AVG(odchylenie - rytm_dobowy) AS srednia
FROM \`projekt.stacja.odchylenia_z_rytmem\`   -- odchylenie i rytm dobowy przypisany do godziny
GROUP BY dzien_tygodnia
ORDER BY dzien_tygodnia;`;

export const sheet: Sheet = {
  words: [
    { name: 'szereg', formula: 'trend + rytm tygodniowy + rytm dobowy + reszta' },
    { name: 'trend w godzinie t', formula: 'średnia z okresu wyśrodkowana w t (okres parzysty: okno o jeden punkt dłuższe niż okres, dwa skrajne punkty z wagą ½)' },
    { name: 'odchylenie', formula: 'szereg − trend' },
    { name: 'rytm na pozycji k', formula: 'średnia odchyleń na tej pozycji − średnia wszystkich pozycji', note: 'pozycja = godzina doby albo dzień tygodnia; rytm tygodniowy liczymy z (odchylenie − rytm dobowy)' },
    { name: 'reszta', formula: 'szereg − trend − rytm dobowy − rytm tygodniowy' },
    { name: 'udział składnika', formula: 'wariancja składnika / suma wariancji składników' },
    { name: 'szereg przy rytmie rosnącym z poziomem', formula: 'trend × rytm × reszta', note: 'rozkład logarytmu szeregu zwykłym przepisem; składniki czyta się jako mnożniki' },
  ],
  symbols: [
    { tex: 'y_t = T_t + S_t + R_t', words: 'wartość w chwili t = trend + rytm + reszta' },
    { tex: 'T_t = \\frac{1}{168}\\left(\\tfrac12 y_{t-84} + \\sum_{j=-83}^{83} y_{t+j} + \\tfrac12 y_{t+84}\\right)', words: 'trend = średnia z tygodnia wokół godziny t, dwie skrajne godziny z wagą połowy' },
    { tex: '\\hat S_h = \\text{średnia}(y_t - T_t \\mid \\text{godzina}(t) = h)', words: 'rytm dobowy o godzinie h = średnie odchylenie od trendu o tej godzinie' },
  ],
  english: [
    { pl: 'rozkład szeregu na składniki', en: 'time series decomposition' },
    { pl: 'trend', en: 'trend' },
    { pl: 'rytm (sezonowość)', en: 'seasonality' },
    { pl: 'reszta', en: 'remainder / residual' },
    { pl: 'rozkład addytywny / multiplikatywny', en: 'additive / multiplicative decomposition' },
    { pl: 'średnia krocząca wyśrodkowana', en: 'centered moving average' },
    { pl: 'STL', en: 'seasonal-trend decomposition using LOESS' },
  ],
  python: [
    { title: 'Rozkład krok po kroku w pandas (trend z okna 169 godzin, rytm dobowy, rytm tygodniowy, reszta)', code: PY_ADD, note: 'Wydruk: `48.7 16.6 7.3`. Gotowce w statsmodels: seasonal_decompose(s, model="additive", period=168) daje tę samą linię trendu (ale jeden wzór 168-godzinny zamiast dwóch rytmów); MSTL(s, periods=(24, 168)).fit() rozdziela oba rytmy.' },
    { title: 'Rytm mnożący się z poziomem: rozkład logarytmu', code: PY_LOG, note: 'Wydruk: `21.3 0.004 1.97` — reszta rozkładu dodającego sięga 21,3 sesji/h, rozkładu logarytmu tylko 0,004; 1,97 to mnożnik 20:00 względem średniej geometrycznej godzin (względem zwykłej średniej szczyt wynosi ×1,7).' },
  ],
  sql: [
    { title: 'Sesje na godzinę i trend z okna 169 godzin', code: SQL_TREND, note: 'Bez wag ½ na końcach okna — różnica pomijalna. Wymaga, żeby żadnej godziny nie brakowało (godzina bez sesji musi mieć wiersz z zerem); w_oknie = 169 oznacza pełne okno.' },
    { title: 'Rytm dobowy z odchyleń od trendu', code: SQL_RHYTHM },
    { title: 'Rytm tygodniowy', code: SQL_WEEK, note: 'Wynik wyśrodkuj tak samo jak rytm dobowy: odejmij średnią siedmiu dni.' },
  ],
  links: [
    { label: 'Szereg czasowy, rytmy i średnia krocząca', lessonId: '1.16' },
    { label: 'Wariancja sumy', lessonId: '2.10' },
    { label: 'Przekształcenie logarytmiczne', lessonId: '3.20' },
    { label: 'Autokorelacja', lessonId: '10.2' },
    { label: 'Wygładzanie i opóźnienie', lessonId: '10.3' },
    { label: 'Prognoza jako „świat bez zmiany”', lessonId: '10.5' },
    { label: 'Wykrywanie punktu zmiany', lessonId: '10.7' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
    { label: 'Prognozowanie', lessonId: '14.22' },
  ],
};
