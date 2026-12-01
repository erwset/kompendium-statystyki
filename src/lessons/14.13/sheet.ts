import type { Sheet } from '../../engine/types';

const PY_BINS = `import numpy as np
import pandas as pd

rng = np.random.default_rng(7)
n = 20_000
logit_p = rng.normal(-0.8, 0.85, n)             # prawdziwy logarytm kursu odejścia
p = 1 / (1 + np.exp(-logit_p))                  # prawdziwa szansa odejścia
odszedl = rng.random(n) < p                     # co się naprawdę stało
szansa = 1 / (1 + np.exp(-2 * logit_p))         # model zbyt pewny: podwojony logarytm kursu

df = pd.DataFrame({'szansa': szansa, 'odszedl': odszedl})
df['kosz'] = pd.cut(df.szansa, np.linspace(0, 1, 11))
tab = df.groupby('kosz', observed=True).agg(przew=('szansa', 'mean'), obs=('odszedl', 'mean'), n=('odszedl', 'size'))
print(tab.round(2))

ece = (tab.n * (tab.przew - tab.obs).abs()).sum() / tab.n.sum()
brier = np.mean((df.szansa - df.odszedl) ** 2)
print(round(ece, 3), round(brier, 3))
# ze scikit-learn (jeśli jest): calibration_curve(odszedl, szansa, n_bins=10), brier_score_loss(odszedl, szansa)`;

const PY_PLATT = `import numpy as np
from scipy.optimize import minimize

rng = np.random.default_rng(7)
n = 20_000
logit_p = rng.normal(-0.8, 0.85, n)
odszedl = rng.random(n) < 1 / (1 + np.exp(-logit_p))
szansa = 1 / (1 + np.exp(-2 * logit_p))         # model zbyt pewny

z = np.log(szansa / (1 - szansa))               # logarytm kursu szansy modelu
dop, ocena = slice(0, n // 2), slice(n // 2, n) # dopasowanie na jednych graczach, ocena na innych

def strata(w):                                  # ujemna log-wiarygodność
    eta = w[0] * z[dop] + w[1]
    return np.mean(np.logaddexp(0, eta) - odszedl[dop] * eta)

a, b = minimize(strata, x0=[1.0, 0.0]).x
poprawiona = 1 / (1 + np.exp(-(a * z + b)))
print(round(a, 2), round(b, 2))                 # prawda: 0,5 i 0
print(round(np.mean((szansa[ocena] - odszedl[ocena]) ** 2), 3),
      round(np.mean((poprawiona[ocena] - odszedl[ocena]) ** 2), 3))
# ze scikit-learn (jeśli jest): CalibratedClassifierCV(model, method='sigmoid') dopasowuje a i b w walidacji krzyżowej`;

const PY_COST = `import numpy as np

# koszt decyzji z progiem 0,25: bonus 10 zł dla wskazanych, 40 zł za każdego przeoczonego odchodzącego
rng = np.random.default_rng(7)
logit_p = rng.normal(-0.8, 0.85, 20_000)
p = 1 / (1 + np.exp(-logit_p))                  # prawdziwa szansa
for nazwa, k in [('skalibrowany', 1), ('zbyt pewny', 2), ('zbyt ostrożny', 0.5)]:
    szansa = 1 / (1 + np.exp(-k * logit_p))
    wskazani = szansa >= 0.25
    koszt = np.mean(np.where(wskazani, 10, 40 * p))   # oczekiwany koszt na gracza
    print(nazwa, round(wskazani.mean(), 2), round(koszt, 2))`;

const SQL_BINS = `-- wiersz = gracz: szansa z modelu i czy odszedł (BOOL)
SELECT
  LEAST(FLOOR(szansa * 10), 9) / 10 AS kosz,
  AVG(szansa) AS przewidywane,
  AVG(CAST(odszedl AS INT64)) AS zaobserwowane,
  COUNT(*) AS n
FROM \`projekt.stacja.predykcje\`
GROUP BY kosz
ORDER BY kosz;`;

const SQL_SCORES = `-- średni błąd kalibracji: koszyki co 0,1, ważone liczbą graczy
WITH koszyki AS (
  SELECT
    AVG(szansa) AS przewidywane,
    AVG(CAST(odszedl AS INT64)) AS zaobserwowane,
    COUNT(*) AS n
  FROM \`projekt.stacja.predykcje\`
  GROUP BY LEAST(FLOOR(szansa * 10), 9)
)
SELECT SUM(n * ABS(przewidywane - zaobserwowane)) / SUM(n) AS sredni_blad_kalibracji
FROM koszyki;

-- wynik Briera
SELECT AVG(POW(szansa - CAST(odszedl AS INT64), 2)) AS wynik_briera
FROM \`projekt.stacja.predykcje\`;`;

export const sheet: Sheet = {
  words: [
    { name: 'odsetek w koszyku', formula: 'odeszli w koszyku / gracze w koszyku', note: 'Koszyk to przedział szans z modelu, na przykład od 0,3 do 0,4. Kulka na wykresie kalibracji leży w punkcie (średnia szansa z modelu w koszyku; odsetek w koszyku).' },
    { name: 'średni błąd kalibracji', formula: 'suma po koszykach (udział graczy w koszyku × |przewidywane − zaobserwowane|)', note: 'Udział graczy w koszyku = gracze w koszyku / wszyscy gracze. 0 to idealna kalibracja.' },
    { name: 'wynik Briera', formula: 'średnia z (szansa − wynik)²', note: 'Wynik = 1, gdy gracz odszedł, i 0, gdy został. Mniej znaczy lepiej; zła kolejność i złe liczby podnoszą wynik.' },
    { name: 'logarytm kursu szansy', formula: 'ln(szansa / (1 − szansa))', note: 'Szansa 0,90 daje ln 9 = 2,197.' },
    { name: 'krzywa S', formula: '1 / (1 + e^(−logarytm kursu))', note: 'e to około 2,718. Zamienia logarytm kursu z powrotem na szansę.' },
    { name: 'prawdziwa szansa przy modelu zbyt pewnym', formula: 'krzywa S(logarytm kursu szansy modelu / k)', note: 'Dla k = 2 model mówi 0,90, a prawda to krzywa S(2,197 / 2) = 0,75.' },
    { name: 'poprawiona szansa (skalowanie Platta)', formula: 'krzywa S(a × logarytm kursu szansy modelu + b)', note: 'a i b dopasowuje regresja logistyczna na odłożonych graczach; kolejność graczy i AUC zostają.' },
  ],
  symbols: [
    { tex: '\\text{BS} = \\frac{1}{n}\\sum_i (p_i - y_i)^2', words: 'wynik Briera: średnia z kwadratów różnic między szansą p z modelu a wynikiem y (1, gdy gracz odszedł, 0, gdy został)' },
    { tex: '\\text{ECE} = \\sum_b \\frac{n_b}{n}\\,|\\bar p_b - \\bar y_b|', words: 'średni błąd kalibracji: po koszykach b udział graczy w koszyku razy różnica między średnią szansą z modelu a odsetkiem, który odszedł' },
    { tex: '\\tilde p = \\sigma\\bigl(a\\,\\text{logit}(p) + b\\bigr)', words: 'poprawiona szansa: krzywa S (σ) z logarytmu kursu szansy modelu pomnożonego przez a i przesuniętego o b' },
  ],
  english: [
    { pl: 'kalibracja', en: 'calibration' },
    { pl: 'wykres kalibracji', en: 'calibration plot, reliability diagram' },
    { pl: 'model zbyt pewny', en: 'overconfident model' },
    { pl: 'model zbyt ostrożny', en: 'underconfident model' },
    { pl: 'wynik Briera', en: 'Brier score' },
    { pl: 'średni błąd kalibracji', en: 'expected calibration error (ECE)' },
    { pl: 'skalowanie Platta', en: 'Platt scaling' },
    { pl: 'regresja izotoniczna (tylko nazwa)', en: 'isotonic calibration' },
  ],
  python: [
    { title: 'Koszyki kalibracji, błąd kalibracji i wynik Briera', code: PY_BINS, note: 'Wydruk (ziarno 7): koszyk (0,0; 0,1] ma średnią szansę 0,04 i odsetek odchodzących 0,16, koszyk (0,8; 0,9] 0,85 i 0,69; na końcu błąd kalibracji 0,107 i wynik Briera 0,207. Granica koszyka należy tu do niższego koszyka.' },
    { title: 'Skalowanie Platta bez scikit-learn', code: PY_PLATT, note: 'Wydruk: a = 0,51 i b = 0,02 (prawda: 0,5 i 0); wynik Briera na graczach do oceny spada z 0,209 do 0,195.' },
    { title: 'Koszt decyzji przy progu 0,25', code: PY_COST, note: 'Wydruk: skalibrowany 0,64 wskazanych i 8,79 zł na gracza, zbyt pewny 0,38 i 9,37 zł, zbyt ostrożny 0,95 i 9,65 zł.' },
  ],
  sql: [
    { title: 'Koszyki kalibracji w BigQuery', code: SQL_BINS, note: 'FLOOR(szansa × 10) daje numer koszyka, LEAST dopina szansę 1,0 do ostatniego. Granica koszyka należy tu do wyższego koszyka. Pusty koszyk po prostu nie pojawia się w wyniku.' },
    { title: 'Średni błąd kalibracji i wynik Briera', code: SQL_SCORES, note: 'Dwa osobne zapytania. COUNT(*) liczy graczy w koszyku, a CAST(odszedl AS INT64) zamienia BOOL na 1 albo 0.' },
  ],
  links: [
    { label: 'Przewidywanie odejścia gracza', lessonId: '14.11' },
    { label: 'Krzywa ROC i AUC', lessonId: '14.12' },
    { label: 'Regresja logistyczna', lessonId: '9.8' },
    { label: 'Przedziały: średnia, odsetek, różnica, tempo', lessonId: '6.6' },
    { label: 'Przeciek danych i uczciwa ocena modelu', lessonId: '14.16' },
  ],
};
