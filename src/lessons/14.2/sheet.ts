/**
 * Ściąga lekcji 14.2: wzory słowne, symbole, PL–EN, Python (numpy uruchomiony; scikit-learn nieuruchomiony: nie ma go w środowisku) i SQL (BigQuery). Bez C#.
 * Znak kierunku składowej: nasza biblioteka ustawia dodatnią największą co do modułu wagę; scikit-learn i numpy.linalg.eigh zwracają znak dowolny.
 */
import { fmtFixed, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { PLAYER_Z, R2D, TRUTH_SHOWN, playerScore } from './model';
import { c2, pct1 } from './scene';

const w1 = TRUTH_SHOWN.w[0];
const EQ_R = 0.9;

const PY_NUMPY = `import numpy as np

rng = np.random.default_rng(7)
R = np.array([[1.0, 0.7, 0.6],
              [0.7, 1.0, 0.5],
              [0.6, 0.5, 1.0]])                 # korelacje: sesje, minuty, strefy
sd = np.array([2, 10, 1.2])
X = rng.multivariate_normal([4, 25, 3.5], R * np.outer(sd, sd), size=800)   # 800 graczy

Z = (X - X.mean(0)) / X.std(0, ddof=1)          # standaryzacja
w, v = np.linalg.eigh(np.corrcoef(Z.T))         # rozrzuty i kierunki (rosnąco)
w, v = w[::-1], v[:, ::-1]                      # od największego
v = v * np.sign(v.sum(0))                       # znak umowny: suma wag dodatnia
print(w.round(3))                               # rozrzuty składowych
print((w / w.sum()).round(3))                   # udziały
print((w.cumsum() / w.sum()).round(3))          # narastająco
print(v[:, 0].round(2), v[:, 1].round(2))       # przepisy 1. i 2. składowej
print((v * np.sqrt(w))[:, 0].round(2))          # ładunki 1. składowej
wskaznik = Z @ v[:, 0]                          # wynik każdego gracza na 1. składowej
print(wskaznik.shape, round(float(wskaznik.std(ddof=1) ** 2), 3))`;

const PY_SKLEARN = `import numpy as np
from sklearn.decomposition import PCA
from sklearn.preprocessing import StandardScaler

# X: macierz 800 × 3 (sesje, minuty, strefy) jak wyżej
Z = StandardScaler().fit_transform(X)
pca = PCA().fit(Z)
print(pca.explained_variance_ratio_)                          # udziały
print(pca.components_)                                        # przepisy (wiersz = składowa; znak umowny)
print(pca.components_.T * np.sqrt(pca.explained_variance_))   # ładunki (kolumna = składowa)
wskaznik = pca.transform(Z)[:, 0]                             # wskaźnik zaangażowania`;

const SQL_CORR = `SELECT
  CORR(sesje_tydz, minuty_sesja) AS sesje_minuty,
  CORR(sesje_tydz, strefy)       AS sesje_strefy,
  CORR(minuty_sesja, strefy)     AS minuty_strefy
FROM \`projekt.stacja.cechy_graczy\`;`;

const SQL_PCA = `CREATE OR REPLACE MODEL \`projekt.stacja.pca_zaangazowanie\`
OPTIONS (model_type = 'pca', num_principal_components = 2, scale_features = TRUE) AS
SELECT sesje_tydz, minuty_sesja, strefy
FROM \`projekt.stacja.cechy_graczy\`;

-- rozrzuty i udziały składowych
SELECT principal_component_id, eigenvalue, explained_variance_ratio, cumulative_explained_variance_ratio
FROM ML.PRINCIPAL_COMPONENT_INFO(MODEL \`projekt.stacja.pca_zaangazowanie\`);

-- przepisy (kierunki)
SELECT principal_component_id, feature, numerical_value
FROM ML.PRINCIPAL_COMPONENTS(MODEL \`projekt.stacja.pca_zaangazowanie\`);

-- wyniki graczy na składowych
SELECT *
FROM ML.PREDICT(MODEL \`projekt.stacja.pca_zaangazowanie\`,
  (SELECT uzytkownik, sesje_tydz, minuty_sesja, strefy FROM \`projekt.stacja.cechy_graczy\`));`;

export const sheet: Sheet = {
  words: [
    { name: 'rozrzut całości', formula: 'suma rozrzutów cech', note: 'Po standaryzacji każda cecha ma rozrzut 1, więc rozrzut całości = liczba cech (tu 1 + 1 + 1 = 3).' },
    { name: 'udział składowej', formula: `rozrzut składowej / rozrzut całości, np. ${fmtFixed(TRUTH_SHOWN.lam[0], 3)} / 3 = ${pct1(TRUTH_SHOWN.share[0])}` },
    { name: 'wynik gracza na składowej', formula: `suma (waga cechy w przepisie × wynik z cechy), np. ${c2(w1[0])} × ${fmtFixed(PLAYER_Z[0], 1)} + ${c2(w1[1])} × ${fmtFixed(PLAYER_Z[1], 1)} + ${c2(w1[2])} × ${fmtFixed(PLAYER_Z[2], 1)} = ${c2(playerScore(w1))}` },
    { name: 'ładunek', formula: 'korelacja cechy ze składową = waga w przepisie × pierwiastek z rozrzutu składowej' },
    { name: 'rozrzuty dwóch składowych (dwie cechy)', formula: `1 + korelacja oraz 1 − korelacja; dla korelacji ${fmtNum(R2D)}: 1 + ${fmtNum(R2D)} = ${fmtNum(1 + R2D)} i 1 − ${fmtNum(R2D)} = ${fmtNum(1 - R2D)}` },
    { name: 'rozrzut 1. składowej (trzy cechy, równe korelacje)', formula: `1 + 2 × korelacja; dla ${fmtNum(EQ_R)}: 1 + 2 × ${fmtNum(EQ_R)} = ${fmtNum(1 + 2 * EQ_R)}, udział ${fmtNum(1 + 2 * EQ_R)} / 3 = ${pct1(Math.round(((1 + 2 * EQ_R) / 3) * 1000) / 10)}` },
  ],
  symbols: [
    { tex: '\\lambda_k', words: 'λ (lambda) z numerem k to rozrzut k-tej składowej, czyli wartość własna macierzy korelacji' },
    { tex: 'v_k', words: 'v z numerem k to kierunek k-tej składowej: wektor wag cech, czyli przepis (wektor własny)' },
    { tex: '\\frac{\\lambda_k}{\\sum_j \\lambda_j}', words: 'udział = rozrzut składowej k / suma rozrzutów wszystkich składowych' },
    { tex: 'z_i \\cdot v_k = \\sum_j z_{ij}\\, v_{kj}', words: 'wynik gracza i na składowej k = suma po cechach j (wynik z cechy j × waga cechy j w przepisie)' },
  ],
  english: [
    { pl: 'składowa główna', en: 'principal component' },
    { pl: 'analiza składowych głównych', en: 'principal component analysis (PCA)' },
    { pl: 'rozrzut składowej (wartość własna)', en: 'explained variance (eigenvalue)' },
    { pl: 'udział rozrzutu', en: 'explained variance ratio' },
    { pl: 'osypisko', en: 'scree plot' },
    { pl: 'ładunek', en: 'loading' },
    { pl: 'przepis (kierunek) składowej', en: 'component weights / eigenvector' },
  ],
  python: [
    {
      title: 'PCA ręcznie: rozrzuty, udziały, przepisy, ładunki',
      code: PY_NUMPY,
      note: 'Wydruk (ziarno 7): rozrzuty 2,184; 0,53; 0,287; udziały 0,728; 0,177; 0,096; narastająco 0,728; 0,904; 1; przepis 1. składowej 0,61; 0,58; 0,54, 2. składowej −0,19; −0,56; 0,81; ładunki 1. składowej 0,9; 0,86; 0,8; wskaźnik dla 800 graczy ma rozrzut 2,184, czyli równy rozrzutowi 1. składowej.',
    },
    {
      title: 'To samo w scikit-learn',
      code: PY_SKLEARN,
      note: 'Udziały i ładunki jak wyżej (StandardScaler dzieli przez n, nie przez n − 1, więc różnice są poniżej setnych). Znak wiersza components_ bywa przeciwny niż w poprzednim fragmencie: to ten sam kierunek.',
    },
  ],
  sql: [
    { title: 'Korelacje trzech cech', code: SQL_CORR, note: 'To wejście do PCA: cechy skorelowane mają co skupiać.' },
    { title: 'PCA w BigQuery ML: udziały, przepisy, wyniki graczy', code: SQL_PCA, note: 'scale_features = TRUE to standaryzacja cech przed analizą.' },
  ],
  links: [
    { label: 'Standaryzacja', lessonId: '1.9' },
    { label: 'Dwie zmienne: rozrzut, kowariancja, korelacja', lessonId: '1.10' },
    { label: 'Rozkład normalny wielowymiarowy', lessonId: '3.18' },
    { label: 'Segmentacja: klastrowanie k-średnich', lessonId: '14.1' },
    { label: 'Regularyzacja', lessonId: '14.14' },
  ],
};
