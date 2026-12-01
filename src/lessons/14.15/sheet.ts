import type { Sheet } from '../../engine/types';

const PY_GINI = `import numpy as np

sesja = np.array([8, 12, 15, 18, 25, 28, 32, 35, 40, 44, 50, 22])
slaby = np.array([1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 0])
odszedl = np.array([1, 1, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0])


def gini(y):
    p = y.mean()
    return 1 - p**2 - (1 - p)**2


def spadek(tak, y):
    nie = ~tak
    po = (tak.sum() * gini(y[tak]) + nie.sum() * gini(y[nie])) / len(y)
    return gini(y) - po


print(round(gini(odszedl), 3))                    # 0.486
print(round(spadek(sesja < 16.5, odszedl), 3))    # 0.227
print(round(spadek(slaby == 1, odszedl), 3))      # 0.21`;

const PY_PROG = `# dalszy ciąg poprzedniego fragmentu (funkcje gini i spadek oraz tablice sesja, odszedl)
def najlepszy_prog(x, y):
    wartosci = np.unique(x)
    progi = (wartosci[:-1] + wartosci[1:]) / 2     # środki między sąsiednimi wartościami
    spadki = [spadek(x < t, y) for t in progi]
    k = int(np.argmax(spadki))
    return float(progi[k]), round(float(spadki[k]), 3)


print(najlepszy_prog(sesja, odszedl))              # (16.5, 0.227)`;

const PY_SKLEARN = `from sklearn.ensemble import RandomForestClassifier
from sklearn.inspection import permutation_importance
from sklearn.metrics import roc_auc_score
from sklearn.tree import DecisionTreeClassifier, export_text

# X_uczace, y_uczace, X_testowe, y_testowe: tabele graczy (kolumny: sesja_min, arena_min, slaby_sprzet, placacy, ...)
drzewo = DecisionTreeClassifier(max_depth=3, min_samples_leaf=20).fit(X_uczace, y_uczace)
print(export_text(drzewo, feature_names=list(X_uczace.columns)))
print(roc_auc_score(y_testowe, drzewo.predict_proba(X_testowe)[:, 1]))

las = RandomForestClassifier(n_estimators=200, oob_score=True, random_state=0).fit(X_uczace, y_uczace)
print(las.oob_score_)
perm = permutation_importance(las, X_testowe, y_testowe, scoring='roc_auc', n_repeats=10, random_state=0)
print(dict(zip(X_testowe.columns, perm.importances_mean.round(3))))        # ważność permutacyjna
print(dict(zip(X_testowe.columns, las.feature_importances_.round(3))))     # ważność z nieczystości`;

const SQL_SPLIT = `WITH grupy AS (
  SELECT sesja_min < 16.5 AS tak, COUNT(*) AS n, COUNTIF(odszedl) AS odeszli
  FROM \`projekt.stacja.cechy_graczy\`
  GROUP BY tak
),
z_nieczystoscia AS (
  SELECT *, 1 - POW(odeszli / n, 2) - POW(1 - odeszli / n, 2) AS nieczystosc
  FROM grupy
)
SELECT SUM(n * nieczystosc) / SUM(n) AS nieczystosc_po
FROM z_nieczystoscia;`;

const SQL_MODEL = `CREATE OR REPLACE MODEL \`projekt.stacja.odejscia_las\`
OPTIONS (
  model_type = 'RANDOM_FOREST_CLASSIFIER',
  num_parallel_tree = 200,
  max_tree_depth = 8,
  input_label_cols = ['odszedl']
) AS
SELECT sesja_min, arena_min, slaby_sprzet, placacy, odszedl
FROM \`projekt.stacja.cechy_graczy\`;

SELECT * FROM ML.FEATURE_IMPORTANCE(MODEL \`projekt.stacja.odejscia_las\`);`;

export const sheet: Sheet = {
  words: [
    { name: 'nieczystość Giniego', formula: '1 − suma po klasach (udział klasy razy on sam)', note: 'Dla odchodzących i zostających: 1 − (udział odchodzących)² − (udział zostających)². Zero to grupa jednolita, 0,5 to grupa pół na pół.' },
    { name: 'nieczystość po podziale', formula: '(liczba w grupie „tak” × nieczystość „tak” + liczba w grupie „nie” × nieczystość „nie”) / liczba w węźle' },
    { name: 'spadek nieczystości', formula: 'nieczystość przed − nieczystość po', note: 'Drzewo wybiera pytanie z największym spadkiem i powtarza rachunek w obu gałęziach.' },
    { name: 'ważność cechy', formula: 'suma po jej podziałach (liczba graczy w węźle × spadek), potem przeliczona na udziały w sumie', note: 'To opis drzewa, a nie wpływ cechy na odejście.' },
    { name: 'szansa lasu', formula: 'średnia szans ze wszystkich drzew' },
    { name: 'ważność permutacyjna', formula: 'jakość na danych testowych − jakość po przetasowaniu jednej cechy' },
  ],
  symbols: [
    { tex: 'G = 1 - \\sum_k p_k^2', words: 'nieczystość = 1 − suma po klasach (udział klasy razy on sam); p_k to udział klasy k w węźle' },
    { tex: '\\Delta G = G - \\frac{n_L}{n}G_L - \\frac{n_R}{n}G_R', words: 'spadek = nieczystość przed − (liczba w lewej grupie / liczba w węźle) × nieczystość lewej − (liczba w prawej grupie / liczba w węźle) × nieczystość prawej' },
  ],
  english: [
    { pl: 'drzewo decyzyjne', en: 'decision tree (CART)' },
    { pl: 'nieczystość Giniego', en: 'Gini impurity' },
    { pl: 'entropia', en: 'entropy (tylko nazwa)' },
    { pl: 'liść', en: 'leaf' },
    { pl: 'las losowy', en: 'random forest' },
    { pl: 'ważność cechy z nieczystości', en: 'feature importance (impurity-based, MDI)' },
    { pl: 'ważność permutacyjna', en: 'permutation importance' },
    { pl: 'bagging', en: 'bootstrap aggregating (tylko nazwa)' },
    { pl: 'wzmacnianie gradientowe', en: 'gradient boosting (tylko nazwa)' },
  ],
  python: [
    { title: 'Nieczystość i spadek na 12 graczach', code: PY_GINI, note: 'Wynik: nieczystość korzenia 0,486 oraz spadki 0,227 i 0,210, jak w tabeli z lekcji (Python wypisuje je z kropką).' },
    { title: 'Najlepszy próg jednej cechy', code: PY_PROG, note: 'Wynik: próg 16,5 i spadek 0,227. Próg leży w połowie między sąsiednimi wartościami sesji.' },
    { title: 'Drzewo, las i ważność (scikit-learn)', code: PY_SKLEARN, note: 'Wymaga scikit-learn; wyniki zależą od danych. `feature_importances_` to ważność z nieczystości, a `permutation_importance` na danych testowych to ważność permutacyjna.' },
  ],
  sql: [
    { title: 'Nieczystość po jednym podziale', code: SQL_SPLIT, note: 'Grupa „tak” to sesje krótsze niż 16,5 min. Tabela `cechy_graczy` ma jeden wiersz na gracza.' },
    { title: 'Las losowy w BigQuery ML', code: SQL_MODEL, note: 'Zwracana ważność jest ważnością z nieczystości, więc podlega pułapce z lekcji. BigQuery nie liczy ważności permutacyjnej wprost.' },
  ],
  links: [
    { label: 'Przeuczenie i walidacja krzyżowa', lessonId: '9.13' },
    { label: 'Bootstrap', lessonId: '6.8' },
    { label: 'Przewidywanie odejścia gracza', lessonId: '14.11' },
    { label: 'Krzywa ROC i AUC', lessonId: '14.12' },
    { label: 'Regularyzacja', lessonId: '14.14' },
    { label: 'Przeciek danych i uczciwa ocena modelu', lessonId: '14.16' },
    { label: 'Diagramy przyczynowe', lessonId: '11.5' },
  ],
};
