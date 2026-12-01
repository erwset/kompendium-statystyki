import type { Sheet } from '../../engine/types';
import { fmtFixed } from '../../engine/format';
import { ARPDAU, HORIZON, MANUAL_DAYS } from './model';

const PY_WORLD = `import numpy as np

rng = np.random.default_rng(14)
kohorty, dziennie, dzis, dni = 30, 20, 30, 90
gracze = kohorty * dziennie
t = np.arange(dni)
prawda = np.where(t == 0, 1.0, 0.40 / np.sqrt(np.maximum(t, 1)))   # retencja prawdziwa: 0,40 / pierwiastek z dnia
akt = rng.random((gracze, dni)) < prawda                           # gracz × dzień (uproszczenie: dni niezależne)
start = np.repeat(np.arange(kohorty), dziennie)                    # dzień startu gracza
obs = t[None, :] < (dzis - start)[:, None]                         # czy ten dzień już minął u tego gracza

narazeni = obs.sum(0)[:dzis]                                       # ilu graczy widać w danym dniu
ret = (akt & obs).sum(0)[:dzis] / narazeni                         # retencja liczona tylko z nich
d = np.arange(1, dzis)
ok = ret[d] > 0                                                    # zerowa retencja nie ma logarytmu
nachylenie, ln_a = np.polyfit(np.log(d[ok]), np.log(ret[d][ok]), 1, w=np.sqrt(narazeni[d][ok]))
a, b = np.exp(ln_a), -nachylenie                                   # polyfit waży reszty, więc waga = pierwiastek

dni_aktywne = 1 + (a * np.arange(1, 90) ** -b).sum()               # dzień 0 + dni 1–89 z krzywej
print(narazeni[[1, 25, 29]], round(a, 2), round(b, 2))
print(round(dni_aktywne, 2), round(0.15 * dni_aktywne, 2))

from scipy.optimize import curve_fit                               # to samo bez logarytmów: błąd liczony na samej retencji
(a2, b2), _ = curve_fit(lambda x, a, b: a * x ** -b, d, ret[d], p0=[0.4, 0.5], sigma=1 / np.sqrt(narazeni[d]))
print(round(a2, 2), round(b2, 2))`;

const PY_BOOT = `import numpy as np

rng = np.random.default_rng(14)
kohorty, dziennie, dzis, dni = 30, 20, 30, 90
gracze = kohorty * dziennie
t = np.arange(dni)
prawda = np.where(t == 0, 1.0, 0.40 / np.sqrt(np.maximum(t, 1)))
akt = rng.random((gracze, dni)) < prawda
start = np.repeat(np.arange(kohorty), dziennie)
obs = t[None, :] < (dzis - start)[:, None]
d, dalej = np.arange(1, dzis), np.arange(1, 90)

def ltv(idx, model):
    narazeni = obs[idx].sum(0)[:dzis]
    ret = (akt[idx] & obs[idx]).sum(0)[:dzis] / narazeni
    ok = ret[d] > 0
    x = np.log(d[ok]) if model == 'potegowa' else d[ok]
    nach, ln_a = np.polyfit(x, np.log(ret[d][ok]), 1, w=np.sqrt(narazeni[d][ok]))
    a, b = np.exp(ln_a), -nach
    krzywa = a * dalej ** -b if model == 'potegowa' else a * np.exp(-b * dalej)
    return 0.15 * (1 + krzywa.sum())

for model in ('potegowa', 'wykladnicza'):
    proby = [ltv(rng.integers(0, gracze, gracze), model) for _ in range(400)]   # losujemy graczy ze zwracaniem
    print(model, round(ltv(np.arange(gracze), model), 2), np.percentile(proby, [2.5, 97.5]).round(2))`;

const SQL_RETENTION = [
  'WITH gracze AS (  -- dzień startu każdego gracza',
  '  SELECT uzytkownik, MIN(dzien) AS d0',
  '  FROM `projekt.stacja.sesje`',
  '  GROUP BY uzytkownik',
  '),',
  'gracz_dzien AS (  -- każdy gracz × każdy wiek 0…89 z flagą aktywności',
  '  SELECT g.uzytkownik, g.d0, wiek, a.uzytkownik IS NOT NULL AS aktywny',
  '  FROM gracze AS g',
  '  CROSS JOIN UNNEST(GENERATE_ARRAY(0, 89)) AS wiek',
  '  LEFT JOIN (SELECT DISTINCT uzytkownik, dzien FROM `projekt.stacja.sesje`) AS a',
  '    ON a.uzytkownik = g.uzytkownik AND a.dzien = DATE_ADD(g.d0, INTERVAL wiek DAY)',
  ')',
  'SELECT',
  '  wiek,',
  '  COUNT(DISTINCT IF(aktywny, uzytkownik, NULL)) / COUNT(DISTINCT uzytkownik) AS retencja,',
  '  COUNT(DISTINCT uzytkownik) AS narazeni  -- ilu graczy widać w tym wieku',
  'FROM gracz_dzien',
  'WHERE DATE_ADD(d0, INTERVAL wiek DAY) < CURRENT_DATE()  -- tylko dni, które już się skończyły',
  'GROUP BY wiek',
  'ORDER BY wiek;',
].join('\n');

const SQL_LTV = [
  'DECLARE a FLOAT64 DEFAULT 0.40;       -- poziom krzywej potęgowej (z dopasowania w Pythonie)',
  'DECLARE b FLOAT64 DEFAULT 0.50;       -- tempo spadku',
  'DECLARE przychod FLOAT64 DEFAULT 0.15;  -- przychód aktywnego gracza dziennie [zł]',
  '',
  'SELECT przychod * (1 + SUM(a * POW(wiek, -b))) AS ltv_90_dni  -- dzień 0 + dni 1–89',
  'FROM UNNEST(GENERATE_ARRAY(1, 89)) AS wiek;',
].join('\n');

export const sheet: Sheet = {
  words: [
    { name: `LTV horyzontu H`, formula: 'suma po dniach 0…H − 1 (retencja dnia × przychód aktywnego)', note: `Dla H = ${HORIZON} to dni 0–${HORIZON - 1}.` },
    { name: 'LTV przy stałym przychodzie', formula: 'przychód aktywnego × dni aktywne', note: `Z lekcji: ${fmtFixed(ARPDAU, 2)} zł × dni aktywne.` },
    { name: 'dni aktywne', formula: 'pole pod krzywą retencji = 1 + suma retencji dni 1…H − 1', note: `Pierwsze ${MANUAL_DAYS} dni z lekcji: 1 + 0,40 + 0,283 + 0,231 + 0,20 = 2,114.` },
    { name: 'retencja dnia d', formula: 'aktywni w dniu d / gracze, którzy dzień d już przeżyli', note: 'Mianownik pomija kohorty zbyt młode na ten dzień.' },
    { name: 'krzywa potęgowa', formula: 'a × dzień^(−b)', note: 'a to retencja w dniu 1, b mówi, jak szybko retencja spada.' },
    { name: 'logarytm retencji (krzywa potęgowa)', formula: 'ln a − b × ln dzień', note: 'To prosta, więc wystarcza metoda najmniejszych kwadratów.' },
    { name: 'krzywa wykładnicza', formula: 'a × e^(−b × dzień)', note: 'Retencja traci co dzień ten sam procent.' },
  ],
  symbols: [
    { tex: '\\mathrm{LTV}_H = \\sum_{t=0}^{H-1} S(t)\\, m', words: 'LTV horyzontu H = suma po dniach t od 0 do H − 1 z (retencja dnia t × przychód aktywnego m)' },
    { tex: 'S(t) = a\\, t^{-b}', words: 'krzywa potęgowa: retencja dnia t = a × dzień t do potęgi −b' },
    { tex: 'S(t) = a\\, e^{-b t}', words: 'krzywa wykładnicza: retencja dnia t = a × e do potęgi (−b × t)' },
  ],
  english: [
    { pl: 'wartość gracza w czasie', en: 'lifetime value (LTV, CLV)' },
    { pl: 'krzywa retencji', en: 'retention curve' },
    { pl: 'ekstrapolacja', en: 'extrapolation' },
    { pl: 'przychód na aktywnego gracza dziennie', en: 'average revenue per daily active user (ARPDAU)' },
    { pl: 'horyzont', en: 'horizon' },
    { pl: 'kohorta ucięta (młoda)', en: 'censored cohort' },
  ],
  python: [
    { title: `Retencja z uciętych kohort, krzywa potęgowa i LTV ${HORIZON} dni`, code: PY_WORLD, note: 'Wydruk: `[580 100  20] 0.37 0.43`, potem `8.91 1.34`, na końcu `0.38 0.44` z dopasowania nieliniowego (błąd liczony na samej retencji, nie na jej logarytmie). To dane z numpy, inny generator niż w lekcji, ale ta sama procedura. Uproszczenie: gracz bywa aktywny w kolejnych dniach niezależnie, z szansą równą retencji.' },
    { title: 'Bootstrap graczy i druga krzywa (wykładnicza)', code: PY_BOOT, note: 'Wydruk: `potegowa 1.34 [1.21 1.43]` i `wykladnicza 0.9 [0.81 0.95]`. Przedziały obu krzywych nie mają punktu wspólnego, a każdy z nich mierzy tylko szum danych.' },
  ],
  sql: [
    { title: 'Retencja z uwzględnieniem uciętych kohort', code: SQL_RETENTION, note: 'Dopasowanie krzywej i bootstrap robi się w Pythonie. Kolumna „narazeni” to waga każdego dnia.' },
    { title: `LTV ${HORIZON} dni z dopasowanej krzywej potęgowej`, code: SQL_LTV, note: 'Dla a = 0,40 i b = 0,50 wychodzi 1,20 zł (prawda z lekcji).' },
  ],
  links: [
    { label: 'Wartość oczekiwana jako suma', lessonId: '2.9' },
    { label: 'Bootstrap', lessonId: '6.8' },
    { label: 'Przedział predykcji', lessonId: '6.14' },
    { label: 'Prosta najmniejszych kwadratów', lessonId: '9.1' },
    { label: 'Horyzont prognozy', lessonId: '10.5' },
    { label: 'Retencja, cenzurowanie, dojrzałość kohorty', lessonId: '12.10' },
    { label: 'Tabela kohort', lessonId: '14.7' },
  ],
};
