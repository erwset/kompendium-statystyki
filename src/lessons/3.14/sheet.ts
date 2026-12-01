/**
 * Lekcja 3.14 — ściąga: wzory słowne, symbole, PL–EN, Python i SQL (BigQuery), odnośniki. Bez C#.
 *
 * Python uruchomiony w tej postaci (scipy, numpy, pandas); wydruki losowania (ziarno 7) wpisane po uruchomieniu w PY_RUN.
 * SQL przejrzany pod składnię BigQuery, lokalnie nieuruchamialny; tabela `projekt.stacja.sesje` (uzytkownik, dzien, …),
 * odejście = ostatnia sesja użytkownika z kohorty.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { C_OLD, DAY_OLD, DAY_Q, MEAN_MULT, MEAN_SHOWN, MEDIAN0, N0, N_Q, NEXT, P_Q, SHAPE0, meanDays, round, surv } from './model';

/** Wydruki programów z losowaniem (scipy, random_state = 7) — z uruchomienia. */
const PY_RUN = { seed: 7, h1: 0.194, h10: 0.034, over: 0.304, fitShape: 0.5, fitMedian: 9.7 };
const code = (x: number): string => String(x);

const PY_MODEL = `import numpy as np
from scipy import stats

mediana, ksztalt = ${code(MEDIAN0)}, ${code(SHAPE0)}
skala = mediana / np.log(2) ** (1 / ksztalt)           # scipy chce skali, NIE mediany
model = stats.weibull_min(c=ksztalt, scale=skala)      # c = kształt
print(round(model.sf(${code(DAY_Q)}), 3))                          # odsetek pozostałych po ${code(DAY_Q)} dniach
print(round(model.median(), 1), round(model.mean(), 1))   # mediana i średnia
print(round(1 - model.sf(${code(DAY_OLD + NEXT)}) / model.sf(${code(DAY_OLD)}), 3))       # odejście w kolejnych ${code(NEXT)} dniach, staż ${code(DAY_OLD)} dni`;

const PY_HAZARD = `import numpy as np
import pandas as pd
from scipy import stats

model = stats.weibull_min(c=${code(SHAPE0)}, scale=${code(MEDIAN0)} / np.log(2) ** ${code(1 / SHAPE0)})
dni_do_odejscia = np.ceil(model.rvs(size=1000, random_state=${PY_RUN.seed}))   # dzień odejścia = czas zaokrąglony w górę
df = pd.DataFrame({"dzien": dni_do_odejscia})

odeszli = df.groupby("dzien").size()                               # odeszli w danym dniu
obecni = len(df) - odeszli.cumsum().shift(fill_value=0)             # obecni na początku dnia
ryzyko = (odeszli / obecni).round(3)
print(ryzyko.loc[[1, ${code(MEDIAN0)}]])                                          # ryzyko dnia 1 i ${code(MEDIAN0)}
print(round((df["dzien"] > ${code(DAY_Q)}).mean(), 3))                          # odsetek obecnych po ${code(DAY_Q)} dniach`;

const PY_FIT = `import numpy as np
from scipy import stats

model = stats.weibull_min(c=${code(SHAPE0)}, scale=${code(MEDIAN0)} / np.log(2) ** ${code(1 / SHAPE0)})
czasy = model.rvs(size=1000, random_state=${PY_RUN.seed})                 # czasy wszystkich, którzy już odeszli
ksztalt, _, skala = stats.weibull_min.fit(czasy, floc=0)    # floc=0: czas liczony od zera
print(round(ksztalt, 2), round(skala * np.log(2) ** (1 / ksztalt), 1))   # kształt i mediana`;

const SQL_CURVE = `-- krzywa przetrwania i ryzyko dnia kohorty użytkowników, którzy zaczęli w czerwcu 2026
WITH uzytkownicy AS (
  SELECT
    uzytkownik,
    MIN(dzien) AS pierwsza_sesja,
    MAX(dzien) AS ostatnia_sesja
  FROM \`projekt.stacja.sesje\`
  GROUP BY uzytkownik
  HAVING MIN(dzien) BETWEEN DATE '2026-06-01' AND DATE '2026-06-30'
),
dni_aktywnosci AS (
  SELECT DATE_DIFF(ostatnia_sesja, pierwsza_sesja, DAY) AS dni
  FROM uzytkownicy
)
SELECT
  d AS dzien,
  COUNTIF(dni >= d) / COUNT(*) AS odsetek_pozostalych,
  SAFE_DIVIDE(COUNTIF(dni = d), COUNTIF(dni >= d)) AS ryzyko_dnia
FROM dni_aktywnosci, UNNEST(GENERATE_ARRAY(0, 60)) AS d
WHERE d <= DATE_DIFF(CURRENT_DATE(), DATE '2026-06-30', DAY) - 7   -- tylko dni, które mieści okno obserwacji
GROUP BY d
ORDER BY d;`;

const SQL_COND = `-- szansa odejścia w kolejnych ${NEXT} dniach przy stażu ${DAY_OLD} dni (kohorta z czerwca 2026)
WITH uzytkownicy AS (
  SELECT
    DATE_DIFF(MAX(dzien), MIN(dzien), DAY) AS dni
  FROM \`projekt.stacja.sesje\`
  GROUP BY uzytkownik
  HAVING MIN(dzien) BETWEEN DATE '2026-06-01' AND DATE '2026-06-30'
)
SELECT
  1 - SAFE_DIVIDE(COUNTIF(dni > ${DAY_OLD + NEXT}), COUNTIF(dni > ${DAY_OLD})) AS szansa_odejscia_po_stazu_${DAY_OLD}
FROM uzytkownicy;`;

export const sheet: Sheet = {
  words: [
    { name: 'ryzyko dnia', formula: 'odeszli w tym dniu / obecni na początku dnia' },
    { name: 'odsetek pozostałych po t dniach', formula: '0,5 do potęgi ((t / mediana) do potęgi kształt)', note: `t to czas w dniach. Dla t = ${fmtInt(DAY_OLD)}, mediany ${fmtInt(MEDIAN0)} i kształtu ${fmtFixed(SHAPE0, 2)}: 0,5 do potęgi ${fmtNum(Math.pow(DAY_OLD / MEDIAN0, SHAPE0))} = ${fmtNum(surv(DAY_OLD, SHAPE0, MEDIAN0))}.` },
    { name: 'szansa odejścia między t₁ a t₂ dla obecnych w t₁', formula: '1 − pozostali(t₂) / pozostali(t₁)', note: `Dla stażu ${fmtInt(DAY_OLD)} dni i okna ${fmtInt(NEXT)} dni: ${fmtFixed(100 * C_OLD, 1)}%; dla nowych użytkowników w pierwszych ${fmtInt(NEXT)} dniach: ${fmtInt(100 * (1 - surv(NEXT, SHAPE0, MEDIAN0)))}%.` },
    { name: 'kształt', formula: 'ln(ln(1 / odsetek₂) / ln(1 / odsetek₁)) / ln(t₂ / t₁)', note: 'Dwa punkty krzywej przetrwania; przy małej liczbie użytkowników wynik jest chwiejny.' },
    { name: 'średnia', formula: 'mediana × mnożnik kształtu', note: `Mnożnik: kształt 0,5 → ${fmtFixed(MEAN_MULT, 2)} (średnia ${fmtFixed(MEAN_SHOWN, 1)} dnia przy medianie ${fmtInt(MEDIAN0)}); kształt 1 → ${fmtFixed(meanDays(1, 1), 2)}; kształt 2 → ${fmtFixed(meanDays(2, 1), 2)}.` },
    { name: 'skala dla scipy', formula: 'mediana / (ln 2) do potęgi (1 / kształt)', note: 'scipy.stats.weibull_min chce skali, nie mediany.' },
  ],
  symbols: [
    { tex: 'T \\sim \\mathrm{Weibull}(k, \\lambda)', words: 'czas T ma rozkład Weibulla z kształtem k i skalą lambda; mediana = lambda razy (ln 2) do potęgi (1 / k)' },
    { tex: 'S(t) = P(T > t) = e^{-(t/\\lambda)^k}', words: 'krzywa przetrwania S: szansa, że czas do zdarzenia T jest dłuższy niż t, to e do potęgi (minus (t / lambda) do potęgi k)' },
    { tex: 'h(t) = \\frac{k}{\\lambda}\\left(\\frac{t}{\\lambda}\\right)^{k-1}', words: 'ryzyko chwilowe h: maleje przy k poniżej 1, stoi przy k równym 1, rośnie przy k powyżej 1' },
  ],
  english: [
    { pl: 'rozkład Weibulla', en: 'Weibull distribution' },
    { pl: 'ryzyko chwilowe', en: 'hazard rate (hazard function)' },
    { pl: 'krzywa przetrwania', en: 'survival curve (survival function)' },
    { pl: 'kształt', en: 'shape' },
    { pl: 'skala', en: 'scale' },
    { pl: 'retencja', en: 'retention' },
  ],
  python: [
    { title: 'Rozkład Weibulla w scipy (z mediany)', code: PY_MODEL, note: `Wydruk: ${fmtFixed(round(P_Q, 3), 3)}; ${fmtFixed(MEDIAN0, 1)} ${fmtFixed(MEAN_SHOWN, 1)}; ${fmtFixed(round(C_OLD, 3), 3)}. Uwaga: parametr c to kształt, a scale to skala λ, nie mediana (około ${fmtInt(N_Q)} osób z ${fmtInt(N0)} po ${fmtInt(DAY_Q)} dniach).` },
    { title: 'Ryzyko dnia z danych (pandas)', code: PY_HAZARD, note: `Wydruk (ziarno ${PY_RUN.seed}): ryzyko dnia 1 ${fmtFixed(PY_RUN.h1, 3)}, dnia ${fmtInt(MEDIAN0)} ${fmtFixed(PY_RUN.h10, 3)}; po ${fmtInt(DAY_Q)} dniach zostaje ${fmtFixed(PY_RUN.over, 3)}. Indeks dni jest liczbą zmiennoprzecinkową, bo np.ceil zwraca float.` },
    { title: 'Dopasowanie kształtu i mediany', code: PY_FIT, note: `Wydruk (ziarno ${PY_RUN.seed}): kształt ${fmtFixed(PY_RUN.fitShape, 2)}, mediana ${fmtFixed(PY_RUN.fitMedian, 1)}. Tak tylko wtedy, gdy wszyscy już odeszli. Gdy część użytkowników jeszcze jest, potrzebny jest model z kolumną „czy odszedł” (lifelines.WeibullFitter), a nie samo fit.` },
  ],
  sql: [
    { title: 'Krzywa przetrwania i ryzyko dnia kohorty', code: SQL_CURVE, note: 'Odejście = ostatnia sesja. Warunek na końcu odcina dni, których kohorta jeszcze nie przeżyła: aktywni użytkownicy wyglądaliby tam jak ci, którzy odeszli. SAFE_DIVIDE daje NULL, gdy nikogo nie ma.' },
    { title: 'Szansa odejścia przy stażu', code: SQL_COND, note: `Szansa warunkowa: ci, którzy przetrwali ${fmtInt(DAY_OLD)} dni, a odeszli do dnia ${fmtInt(DAY_OLD + NEXT)}. COUNTIF liczy tylko wiersze spełniające warunek.` },
  ],
  links: [
    { label: 'Czekanie na pierwszy sukces (rozkład geometryczny)', lessonId: '3.3' },
    { label: 'Rozkład wykładniczy i brak pamięci', lessonId: '3.10' },
    { label: 'Gamma i Erlanga: parametr kształtu i skali', lessonId: '3.11' },
    { label: 'Rozkład logarytmiczno-normalny i logarytm naturalny', lessonId: '3.12' },
    { label: 'Mieszanki rozkładów', lessonId: '3.17' },
    { label: 'Obciążenia doboru (cenzurowanie)', lessonId: '5.12' },
    { label: 'Zmiana składu grupy w czasie', lessonId: '11.12' },
    { label: 'Retencja użytkowników', lessonId: '12.10' },
  ],
};
