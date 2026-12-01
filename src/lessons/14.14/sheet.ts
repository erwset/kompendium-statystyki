import { fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { B_SESJA, B_TELEP, LAM_HAND, lassoShrink, ridgeShrink } from './model';

const PY_ONE = `import numpy as np

b = np.array([-0.60, 0.08])        # współczynniki bez kary: sesja, teleporty
kara = 0.1
lasso = np.sign(b) * np.maximum(np.abs(b) - kara, 0)
grzbietowa = b / (1 + kara)
print(lasso)                       # lasso odejmuje
print(grzbietowa.round(3))         # grzbietowa dzieli`;

const PY_PATH = `import numpy as np

rng = np.random.default_rng(14)
n = 1000
sesja = rng.normal(size=n)
arena = rng.normal(size=n)
mecze = 0.96 * arena + 0.28 * rng.normal(size=n)      # prawie kopia areny
hol = rng.normal(size=n)                              # szum
X = np.column_stack([sesja, arena, mecze, hol])       # cechy już wystandaryzowane
y = rng.random(n) < 1 / (1 + np.exp(-(-0.9 - 0.6 * sesja - 0.3 * arena)))

def dopasuj(X, y, kara, kroki=4000):
    """Lasso dla regresji logistycznej: krok gradientu + miękkie progowanie."""
    A = np.column_stack([np.ones(len(y)), X])
    krok = 4 / np.linalg.eigvalsh(A.T @ A / len(y)).max()
    w = np.zeros(A.shape[1])
    for _ in range(kroki):
        p = 1 / (1 + np.exp(-A @ w))
        w = w - krok * A.T @ (p - y) / len(y)
        w[1:] = np.sign(w[1:]) * np.maximum(np.abs(w[1:]) - krok * kara, 0)
    return w

kara_max = np.abs(X.T @ (y - y.mean()) / n).max()
print('kara_max:', round(kara_max, 3))
print('sesja, arena, mecze, hol')
for ulamek in [1, 0.5, 0.2, 0.1, 0.05, 0.01]:
    w = dopasuj(X, y, ulamek * kara_max)
    print(round(ulamek * kara_max, 4), w[1:].round(2) + 0.0)`;

const PY_CV = `# dane i funkcja dopasuj jak w poprzednim fragmencie
def strata(X, y, w):
    p = np.clip(1 / (1 + np.exp(-(w[0] + X @ w[1:]))), 1e-12, 1 - 1e-12)
    return -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))

kary = kara_max * np.array([1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01])
czesci = rng.permutation(n) % 5                      # numer części dla każdego gracza
bledy = np.array([[strata(X[czesci == k], y[czesci == k], dopasuj(X[czesci != k], y[czesci != k], kara))
                   for k in range(5)] for kara in kary])
srednia = bledy.mean(axis=1)
se = bledy.std(axis=1, ddof=1) / np.sqrt(5)
najlepsza = srednia.argmin()
regula = np.flatnonzero(srednia <= srednia[najlepsza] + se[najlepsza]).min()
print(srednia.round(4))
print('minimum przy karze', kary[najlepsza].round(4), '| regula jednego błędu przy', kary[regula].round(4))`;

const PY_SKLEARN = `from sklearn.linear_model import LogisticRegressionCV
from sklearn.preprocessing import StandardScaler

Z = StandardScaler().fit_transform(X)                 # X, y jak wyżej
model = LogisticRegressionCV(penalty='l1', solver='saga', Cs=30, cv=5,
                             scoring='neg_log_loss', max_iter=5000).fit(Z, y)
print(model.C_, model.coef_.round(2))                 # wybrane C i współczynniki`;

const SQL_MODEL = `CREATE OR REPLACE MODEL \`projekt.stacja.odejscia_l1\`
OPTIONS (
  model_type = 'logistic_reg',
  input_label_cols = ['odszedl'],
  l1_reg = 0.5,
  l2_reg = 0,
  data_split_method = 'RANDOM'
) AS
SELECT
  odszedl,
  sesja_min, arena_min, mecze_arena, teleporty, hol_min, slaby_sprzet, placacy
FROM \`projekt.stacja.cechy_graczy\`;`;

const SQL_WEIGHTS = `SELECT processed_input AS cecha, weight AS waga, weight = 0 AS wyzerowana
FROM ML.WEIGHTS(MODEL \`projekt.stacja.odejscia_l1\`, STRUCT(true AS standardize))
WHERE processed_input != '__INTERCEPT__'
ORDER BY ABS(weight) DESC;`;

const SQL_TUNE = `CREATE OR REPLACE MODEL \`projekt.stacja.odejscia_l1_strojony\`
OPTIONS (
  model_type = 'logistic_reg',
  input_label_cols = ['odszedl'],
  l1_reg = HPARAM_RANGE(0, 10),
  num_trials = 20,
  data_split_method = 'RANDOM'
) AS
SELECT
  odszedl,
  sesja_min, arena_min, mecze_arena, teleporty, hol_min, slaby_sprzet, placacy
FROM \`projekt.stacja.cechy_graczy\`;`;

export const sheet: Sheet = {
  words: [
    { name: 'koszt (lasso)', formula: 'błąd dopasowania + kara × suma |współczynników|', note: 'Błąd dopasowania to średnia strata logarytmiczna. Suma wartości bezwzględnych liczy każdy współczynnik jako plus.' },
    { name: 'koszt (grzbietowa)', formula: 'błąd dopasowania + kara × ½ × suma współczynników²' },
    { name: 'współczynnik z karą lasso (jedna cecha)', formula: 'znak współczynnika × większe z (|współczynnik| − kara, 0)', note: `Dokładne, gdy błąd dopasowania regresji liniowej to połowa średniego kwadratu reszt (bez tej połowy lasso odejmuje kara / 2). Przykład: ${fmtNum(B_SESJA)} przy karze ${fmtNum(LAM_HAND)} daje ${fmtNum(lassoShrink(B_SESJA, LAM_HAND), 3)}, a ${fmtNum(B_TELEP)} daje 0.` },
    { name: 'współczynnik z karą grzbietową (jedna cecha)', formula: 'współczynnik / (1 + kara)', note: `Dokładne, gdy błąd dopasowania regresji liniowej to połowa średniego kwadratu reszt (tak jak grzbietowa ma ½ przy karze). Przykład: ${fmtNum(B_SESJA)} przy karze ${fmtNum(LAM_HAND)} daje ${fmtNum(ridgeShrink(B_SESJA, LAM_HAND), 3)}, a ${fmtNum(B_TELEP)} daje ${fmtNum(ridgeShrink(B_TELEP, LAM_HAND), 3)}.` },
    { name: 'kara, przy której wszystkie współczynniki lasso są zerami (λmax)', formula: 'największa po cechach |średnia z (cecha wystandaryzowana × (wynik − odsetek odchodzących))|' },
    { name: 'kara wybrana', formula: 'ta z najmniejszym błędem walidacji krzyżowej, albo największa w granicy jednego błędu standardowego od minimum' },
    { name: 'granica jednego błędu standardowego', formula: 'najmniejszy błąd walidacji + błąd standardowy tego błędu' },
    { name: 'cecha wystandaryzowana', formula: '(wartość − średnia cechy) / odchylenie cechy' },
  ],
  symbols: [
    { tex: '\\min_\\beta \\; L(\\beta) + \\lambda \\sum_j |\\beta_j|', words: 'lasso: najmniejszy koszt = błąd dopasowania L + kara λ × suma |współczynników|' },
    { tex: '\\min_\\beta \\; L(\\beta) + \\frac{\\lambda}{2} \\sum_j \\beta_j^2', words: 'grzbietowa: najmniejszy koszt = błąd dopasowania L + kara λ / 2 × suma kwadratów współczynników' },
    { tex: 'S_\\lambda(b) = \\text{sign}(b) \\max(|b| - \\lambda, 0)', words: 'miękkie progowanie: znak współczynnika × większe z (|b| − kara, 0)' },
    { tex: '\\beta_j', words: 'współczynnik j-tej cechy; L to średnia strata logarytmiczna, a λ to siła kary' },
  ],
  english: [
    { pl: 'regularyzacja', en: 'regularization' },
    { pl: 'lasso', en: 'lasso (L1 penalty)' },
    { pl: 'kara grzbietowa', en: 'ridge (L2 penalty, Tikhonov)' },
    { pl: 'ścieżka współczynników', en: 'coefficient (regularization) path' },
    { pl: 'siła kary', en: 'penalty strength (λ; w scikit-learn C = 1 / (liczba wierszy × λ))' },
    { pl: 'sieć elastyczna', en: 'elastic net (tylko nazwa)' },
    { pl: 'reguła jednego błędu standardowego', en: 'one-standard-error rule' },
  ],
  python: [
    { title: 'Jedna cecha: lasso odejmuje, grzbietowa dzieli', code: PY_ONE, note: 'Wydruk: `[-0.5  0. ]` i `[-0.545  0.073]`.' },
    { title: 'Ścieżka lasso na danych z bliźniakiem i szumem', code: PY_PATH, note: 'Wydruk: `kara_max: 0.118`, potem wiersze „kara, współczynniki”, m.in. `0.0592 [-0.29 -0.02  0.    0.  ]`, `0.0237 [-0.49 -0.2   0.    0.  ]` i `0.0012 [-0.63 -0.37  0.03 -0.04]`. Najpóźniej wchodzą do modelu (czyli pierwsze wypadają przy rosnącej karze) „mecze” (kopia) i „hol” (szum). Dane wymyślone (1 000 wierszy), nie świat Stacji; scikit-learn nie jest potrzebny.' },
    { title: 'Wybór kary walidacją krzyżową i regułą jednego błędu', code: PY_CV, note: 'Uruchom zaraz po poprzednim fragmencie (te same dane i generator). Wydruk: `[0.6141 0.5895 0.5738 0.5715 0.5712 0.571 0.571 ]` i `minimum przy karze 0.0024 | regula jednego błędu przy 0.0237`.' },
    { title: 'To samo w scikit-learn', code: PY_SKLEARN, note: 'Wymaga pakietu scikit-learn (nie uruchamiano tu). Ten sam model w scikit-learn zapisuje się przez C zamiast λ, a `Cs=30` to 30 wartości do przeszukania.' },
  ],
  sql: [
    { title: 'Regresja logistyczna z karą lasso w BigQuery ML', code: SQL_MODEL, note: 'Tabela `cechy_graczy`: wiersz = gracz (`odszedl` BOOL, `slaby_sprzet` i `placacy` 0/1). Skala `l1_reg` w BigQuery ML różni się od λ z lekcji, więc liczby nie przenoszą się wprost.' },
    { title: 'Które wagi zostały zerami', code: SQL_WEIGHTS, note: '`standardize = true` pokazuje wagi dla cech wystandaryzowanych, jak na ścieżce w lekcji.' },
    { title: 'Przegląd siły kary: strojenie hiperparametrów', code: SQL_TUNE, note: 'BigQuery sam sprawdza 20 wartości `l1_reg` z przedziału 0–10 i wybiera najlepszą na danych walidacyjnych (domyślnie według AUC).' },
  ],
  links: [
    { label: 'Przeuczenie i walidacja krzyżowa', lessonId: '9.13' },
    { label: 'Regresja logistyczna', lessonId: '9.8' },
    { label: 'Diagnostyka', lessonId: '9.5' },
    { label: 'Standaryzacja', lessonId: '1.9' },
    { label: 'Przewidywanie odejścia gracza', lessonId: '14.11' },
    { label: 'Drzewa decyzyjne i lasy', lessonId: '14.15' },
    { label: 'Przeciek danych i uczciwa ocena modelu', lessonId: '14.16' },
  ],
};
