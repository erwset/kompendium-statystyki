/** Ściąga 9.13: wzory słowne, symbole, PL–EN, Python (numpy; wariant scikit-learn) i SQL (BigQuery ML). Bez C#. */
import type { Sheet } from '../../engine/types';
import { N, WEEK1, WEEK2, rowOf } from './model';

const f3 = (v: number): string => v.toFixed(3).replace('.', ',');
const list = (xs: readonly number[]): string => xs.map((v) => v.toFixed(1)).join(', ');
/** Zapis jak w wydruku Pythona: bez zbędnych zer. */
const py = (v: number): string => String(Number(v.toFixed(3)));
const printed = (d: number): string => `${d} ${py(rowOf(d).train)} ${py(rowOf(d).test)} ${py(rowOf(d).cv)}`;

const PY_CV = `import numpy as np

awatary = np.arange(5, 63, 3)
tydzien1 = np.array([${list(WEEK1)}])
tydzien2 = np.array([${list(WEEK2)}])


def dopasuj(x, y, stopien):
    srodek, skala = x.mean(), x.std()                    # kolumny wyśrodkowane i przeskalowane
    wsp = np.polyfit((x - srodek) / skala, y, stopien)
    return lambda nowe: np.polyval(wsp, (nowe - srodek) / skala)


def sredni_kwadrat(y, przewidywanie):
    return np.mean((y - przewidywanie) ** 2)


czesc = np.arange(20) % 5                                # sesja i trafia do części i mod 5
for stopien in (2, 10):
    model = dopasuj(awatary, tydzien1, stopien)
    uczace = sredni_kwadrat(tydzien1, model(awatary))
    nowe = sredni_kwadrat(tydzien2, model(awatary))
    suma = 0.0
    for j in range(5):
        trening, odlozone = czesc != j, czesc == j
        m = dopasuj(awatary[trening], tydzien1[trening], stopien)
        suma += np.sum((tydzien1[odlozone] - m(awatary[odlozone])) ** 2)
    print(stopien, round(uczace, 3), round(nowe, 3), round(suma / 20, 3))

# wydruk (kolumny: stopień, dane uczące, tydzień 2, walidacja):
# ${printed(2)}
# ${printed(10)}`;

const PY_SKLEARN = `import numpy as np
from sklearn.linear_model import LinearRegression
from sklearn.model_selection import cross_val_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import PolynomialFeatures, StandardScaler

# awatary, tydzien1 jak w poprzednim fragmencie
X = awatary.reshape(-1, 1)
czesc = np.arange(20) % 5
podzial = [(np.where(czesc != j)[0], np.where(czesc == j)[0]) for j in range(5)]
model = make_pipeline(StandardScaler(), PolynomialFeatures(2), LinearRegression())
wyniki = cross_val_score(model, X, tydzien1, cv=podzial, scoring="neg_mean_squared_error")
print(round(-wyniki.mean(), 3))  # części mają równą liczbę sesji, więc średnia z części to wynik walidacji`;

const PY_GROUPS = `import numpy as np

gracze = np.repeat(np.arange(20), 5)         # 20 graczy po 5 sesji
czesc_gracza = np.arange(20) % 5             # gracz j trafia do części j mod 5
czesc = czesc_gracza[gracze]                 # wszystkie sesje gracza leżą w tej samej części
for j in range(5):
    w_uczeniu = set(gracze[czesc != j])
    w_sprawdzianie = set(gracze[czesc == j])
    assert not (w_uczeniu & w_sprawdzianie)  # żaden gracz nie jest po obu stronach
print(czesc[:10])`;

const SQL_MODEL = `CREATE OR REPLACE MODEL \`projekt.stacja.model_wielomian\`
OPTIONS (
  model_type = 'linear_reg',
  input_label_cols = ['sredni_czas_klatki_ms'],
  data_split_method = 'CUSTOM',
  data_split_col = 'czy_test'
) AS
SELECT
  sredni_czas_klatki_ms,
  awatary,
  POW(awatary, 2) AS awatary2,
  POW(awatary, 3) AS awatary3,
  -- cały gracz w jednej części: co piąta część wypada na dane testowe
  MOD(ABS(FARM_FINGERPRINT(CAST(uzytkownik AS STRING))), 5) = 0 AS czy_test
FROM \`projekt.stacja.sesje\`
WHERE strefa = 'arena'
  AND dzien < DATE '2026-11-16';

SELECT mean_squared_error
FROM ML.EVALUATE(MODEL \`projekt.stacja.model_wielomian\`);`;

const SQL_WEEK = `SELECT mean_squared_error
FROM ML.EVALUATE(
  MODEL \`projekt.stacja.model_wielomian\`,
  (SELECT
     sredni_czas_klatki_ms,
     awatary,
     POW(awatary, 2) AS awatary2,
     POW(awatary, 3) AS awatary3
   FROM \`projekt.stacja.sesje\`
   WHERE strefa = 'arena'
     AND dzien >= DATE '2026-11-16'));`;

const SQL_PARTS = `SELECT
  MOD(ABS(FARM_FINGERPRINT(CAST(uzytkownik AS STRING))), 5) AS czesc,
  COUNT(DISTINCT uzytkownik) AS liczba_graczy,
  COUNT(DISTINCT sesja_id) AS liczba_sesji
FROM \`projekt.stacja.sesje\`
WHERE strefa = 'arena'
GROUP BY czesc
ORDER BY czesc;`;

export const sheet: Sheet = {
  words: [
    { name: 'średni kwadrat odstępu', formula: 'suma kwadratów odstępów / liczba sesji', note: 'Zawsze podpisz, na jakich danych: uczących, nowych albo odłożonych w walidacji.' },
    { name: 'typowy odstęp', formula: 'pierwiastek ze średniego kwadratu odstępu', note: 'Wychodzi w milisekundach, a średni kwadrat odstępu w ms².' },
    { name: 'suma kwadratów odstępów odłożonej części', formula: 'suma po sesjach tej części z (prawdziwy czas − przewidywanie modelu dopasowanego bez tej części)²', note: 'Dla każdej części: dopasuj model na pozostałych sesjach i policz tę sumę na odłożonej.' },
    { name: 'wynik walidacji', formula: 'suma po wszystkich częściach / liczba wszystkich sesji', note: `Przykład z lekcji, stopień 2: ${f3(rowOf(2).cv * N)} / ${N} = ${f3(rowOf(2).cv)} ms².` },
    { name: 'wybór stopnia', formula: 'stopień o najmniejszym wyniku walidacji; przy remisie prostszy model' },
    { name: 'końcowa dokładność', formula: 'średni kwadrat odstępu na danych, które nie brały udziału ani w dopasowaniu, ani w wyborze' },
  ],
  symbols: [
    { tex: '\\mathrm{MSE}_{\\text{ucz}} = \\frac1n\\sum_{i=1}^{n} (y_i - \\hat f(x_i))^2', words: 'średni kwadrat odstępu na danych uczących: suma po sesjach z (prawdziwy czas minus przewidywanie)², podzielona przez liczbę sesji n' },
    { tex: '\\mathrm{CV}_k = \\frac1n \\sum_{j=1}^{k} \\sum_{i \\in C_j} (y_i - \\hat f^{(-j)}(x_i))^2', words: 'wynik walidacji z k częściami: dla każdej części C_j przewidywanie z modelu f dopasowanego bez tej części („f z minusem j”), kwadraty odstępów sumowane po wszystkich sesjach i dzielone przez n' },
    { tex: '\\hat y = b_0 + b_1 x + b_2 x^2 + \\dots + b_d x^d', words: 'wielomian stopnia d: przesunięcie b₀ plus współczynnik przy każdej potędze liczby awatarów x, od pierwszej do d-tej' },
  ],
  english: [
    { pl: 'przeuczenie', en: 'overfitting' },
    { pl: 'niedouczenie', en: 'underfitting' },
    { pl: 'dane uczące', en: 'training data (training set)' },
    { pl: 'dane testowe', en: 'test data (hold-out set)' },
    { pl: 'walidacja krzyżowa', en: '(k-fold) cross-validation' },
    { pl: 'zostaw jedną', en: 'leave-one-out' },
    { pl: 'podział po grupach', en: 'group k-fold' },
    { pl: 'średni kwadrat odstępu', en: 'mean squared error (MSE)' },
    { pl: 'typowy odstęp', en: 'root mean squared error (RMSE)' },
  ],
  python: [
    { title: 'Walidacja krzyżowa wielomianu bez bibliotek uczenia', code: PY_CV, note: 'Wydruk jest w komentarzu pod kodem (Python pisze kropkę dziesiętną). Tak samo jak w lekcji, stopień 10 ma najmniej na uczących i najwięcej w walidacji.' },
    { title: 'To samo w scikit-learn', code: PY_SKLEARN, note: 'Wymaga scikit-learn. Ten sam podział i te same sesje dają ten sam wynik co poprzedni fragment dla stopnia 2. Bez własnego podziału `KFold(5)` wzięłoby kolejne sesje blokami, a nie co piątą.' },
    { title: 'Podział po graczach', code: PY_GROUPS, note: 'Wydruk to numery części pierwszych dziesięciu sesji: pięć zer i pięć jedynek. W scikit-learn robi to `GroupKFold(5)` z `groups=gracze`.' },
  ],
  sql: [
    { title: 'Model wielomianowy w BigQuery ML z podziałem po graczach', code: SQL_MODEL, note: 'Zakładamy kolumnę `awatary` (liczba awatarów w sesji). BigQuery ML nie robi walidacji krzyżowej sam: `DATA_SPLIT_METHOD` odkłada jedną część (tu co piątego gracza), więc to jeden podział, a nie pięć. Cechy są standaryzowane automatycznie.' },
    { title: 'Sprawdzian na nowym tygodniu', code: SQL_WEEK, note: 'Model uczono na sesjach sprzed 16 listopada, więc te dane nie brały udziału ani w dopasowaniu, ani w wyborze. `mean_squared_error` to średni kwadrat odstępu w ms².' },
    { title: 'Wielkość części przy podziale po graczach', code: SQL_PARTS, note: 'Liczba sesji = `COUNT(DISTINCT sesja_id)`, liczba graczy = `COUNT(DISTINCT uzytkownik)`. Części powinny mieć podobną liczbę graczy.' },
  ],
  links: [
    { label: 'Dobry estymator (obciążenie i rozrzut)', lessonId: '6.4' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Reszty i R²', lessonId: '9.2' },
    { label: 'Regresja wieloraka', lessonId: '9.4' },
    { label: 'Modele wielopoziomowe', lessonId: '9.11' },
    { label: 'Wygładzanie', lessonId: '9.12' },
    { label: 'Prognoza i ocena według czasu', lessonId: '10.5' },
  ],
};
