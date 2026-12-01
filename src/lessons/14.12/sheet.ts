import type { Sheet } from '../../engine/types';

const S20 = `s = np.array([0.92, 0.85, 0.78, 0.71, 0.64, 0.58, 0.52, 0.47, 0.41, 0.36,
              0.33, 0.28, 0.24, 0.21, 0.17, 0.14, 0.11, 0.08, 0.06, 0.03])
y = np.isin(s, [0.92, 0.85, 0.71, 0.64, 0.47, 0.28])  # True = odszedł`;

const PY_ROC = `import numpy as np
from scipy.stats import mannwhitneyu

${S20}
n1, n0 = y.sum(), (~y).sum()

o = np.argsort(-s)                     # od najwyższego wyniku
tpr = np.r_[0, np.cumsum(y[o]) / n1]   # czułość przy kolejnych progach
fpr = np.r_[0, np.cumsum(~y[o]) / n0]  # odsetek fałszywych alarmów
pole = np.sum(np.diff(fpr) * tpr[1:])  # pole pod schodkami (bez remisów)
pary = mannwhitneyu(s[y], s[~y]).statistic / (n1 * n0)
print(round(pole, 3), round(pary, 3))
# ze scikit-learn (jeśli jest): roc_auc_score(y, s), roc_curve(y, s)`;

const PY_RARE = `import numpy as np
from scipy.stats import norm

auc = 0.9
d = np.sqrt(2) * norm.ppf(auc)        # przesunięcie dzwonu odchodzących
fpr = norm.sf(d + norm.isf(0.5))      # fałszywe alarmy przy czułości 0,5
for p in [0.3, 0.01]:                 # odsetek odchodzących
    precyzja = p * 0.5 / (p * 0.5 + (1 - p) * fpr)
    print(p, round(fpr, 3), round(precyzja, 3))`;

const PY_AP = `import numpy as np

${S20}

o = np.argsort(-s)
tp = np.cumsum(y[o])                      # trafione przy kolejnych progach
precyzja = tp / np.arange(1, len(s) + 1)  # trafione / wskazani
czulosc = tp / y.sum()
ap = np.sum(np.diff(np.r_[0, czulosc]) * precyzja)
print(round(ap, 3))
# ze scikit-learn: precision_recall_curve(y, s), average_precision_score(y, s)`;

const SQL_BQML = `-- model zbudowany w BigQuery ML; dane testowe odłożone przed uczeniem
SELECT threshold, recall, false_positive_rate
FROM ML.ROC_CURVE(MODEL \`projekt.stacja.odejscia\`,
  (SELECT * FROM \`projekt.stacja.odejscia_test\`));

SELECT roc_auc, precision, recall
FROM ML.EVALUATE(MODEL \`projekt.stacja.odejscia\`,
  (SELECT * FROM \`projekt.stacja.odejscia_test\`));`;

const SQL_RANKS = `-- wiersz = gracz: wynik modelu i czy odszedł (BOOL)
WITH r AS (
  SELECT odszedl,
    -- średnia ranga: remisy dostają średnie miejsce, czyli liczą się za pół
    (RANK() OVER (ORDER BY wynik) + COUNT(*) OVER () + 1 - RANK() OVER (ORDER BY wynik DESC)) / 2 AS rg
  FROM \`projekt.stacja.wyniki_modelu\`
)
SELECT (SUM(IF(odszedl, rg, 0)) - COUNTIF(odszedl) * (COUNTIF(odszedl) + 1) / 2)
  / (COUNTIF(odszedl) * COUNTIF(NOT odszedl)) AS auc
FROM r;`;

export const sheet: Sheet = {
  words: [
    { name: 'czułość', formula: 'trafione / wszyscy odchodzący' },
    { name: 'odsetek fałszywych alarmów', formula: 'fałszywe alarmy / wszyscy zostający' },
    { name: 'AUC', formula: 'pole pod krzywą ROC = pary, w których odchodzący ma wyższy wynik / wszystkie pary (odchodzący × zostający)', note: 'Remis w parze liczy się za pół. Model zgadujący: 0,5; idealny: 1.' },
    { name: 'precyzja', formula: 'częstość × czułość / (częstość × czułość + (1 − częstość) × odsetek fałszywych alarmów)', note: 'Częstość to odsetek odchodzących. Ta sama krzywa ROC daje różną precyzję przy różnej częstości.' },
    { name: 'średnia precyzja', formula: 'suma po progach (przyrost czułości × precyzja przy tym progu)', note: 'Model zgadujący ma ją równą częstości zdarzenia.' },
    { name: 'AUC dwóch dzwonów o równym rozrzucie', formula: 'dystrybuanta normalna z (przesunięcie / pierwiastek z 2)', note: 'Dla AUC 0,9 przesunięcie = 1,414 × 1,282 = 1,81 odchylenia.' },
  ],
  symbols: [
    { tex: '\\mathrm{TPR} = \\frac{TP}{TP + FN}', words: 'TPR (true positive rate) to czułość: trafione / wszyscy odchodzący' },
    { tex: '\\mathrm{FPR} = \\frac{FP}{FP + TN}', words: 'FPR (false positive rate) to odsetek fałszywych alarmów: fałszywe alarmy / wszyscy zostający' },
    { tex: '\\mathrm{AUC} = P(S_1 > S_0)', words: 'szansa, że wynik S losowego odchodzącego (1) przewyższa wynik losowego zostającego (0)' },
    { tex: '\\mathrm{AUC} = \\frac{U}{n_1 n_0}', words: 'U to statystyka Manna–Whitneya, n₁ i n₀ to liczby odchodzących i zostających' },
  ],
  english: [
    { pl: 'krzywa ROC', en: 'receiver operating characteristic curve (ROC curve)' },
    { pl: 'AUC, pole pod krzywą ROC', en: 'area under the curve (ROC AUC)' },
    { pl: 'krzywa precyzja–czułość', en: 'precision–recall curve' },
    { pl: 'średnia precyzja', en: 'average precision (PR AUC)' },
    { pl: 'odsetek fałszywych alarmów', en: 'false positive rate' },
    { pl: 'czułość', en: 'recall, true positive rate' },
  ],
  python: [
    { title: 'Schodki ROC i AUC na dwa sposoby (20 graczy)', code: PY_ROC, note: 'Wydruk: 0,869 i 0,869 — pole pod schodkami równa się odsetkowi wygranych par.' },
    { title: 'Ta sama krzywa ROC, inna częstość', code: PY_RARE, note: 'Wydruk: przy odsetku 0,3 fałszywe alarmy 0,035 i precyzja 0,86; przy 0,01 fałszywe alarmy 0,035 i precyzja 0,126. Odsetek fałszywych alarmów stoi, precyzja spada.' },
    { title: 'Średnia precyzja bez scikit-learn', code: PY_AP, note: 'Wydruk: 0,779 (wśród tych 20 graczy odchodzi 30%, wyniki bez remisów).' },
  ],
  sql: [
    { title: 'Krzywa ROC i AUC w BigQuery ML', code: SQL_BQML, note: 'ML.ROC_CURVE zwraca punkty krzywej dla wielu progów; ML.EVALUATE podaje roc_auc dla modelu klasyfikacji.' },
    { title: 'AUC z rang, bez BigQuery ML', code: SQL_RANKS, note: 'Suma rang odchodzących minus najmniejsza możliwa suma, podzielona przez liczbę par: to statystyka Manna–Whitneya.' },
  ],
  links: [
    { label: 'Przewidywanie odejścia gracza', lessonId: '14.11' },
    { label: 'Wielkość efektu', lessonId: '7.5' },
    { label: 'Test Manna–Whitneya', lessonId: '8.B5' },
    { label: 'Wzór Bayesa', lessonId: '2.7' },
    { label: 'Kalibracja', lessonId: '14.13' },
    { label: 'Przeciek danych i uczciwa ocena modelu', lessonId: '14.16' },
  ],
};
