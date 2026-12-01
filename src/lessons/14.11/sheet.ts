import { fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BONUS, LOSS, N20, T_COST, T_LIB } from './model';
import { fmtT } from './scene';

const PY_TABLE = `import numpy as np

p = np.array([0.92, 0.85, 0.78, 0.71, 0.64, 0.58, 0.52, 0.47, 0.41, 0.36,
              0.33, 0.28, 0.24, 0.21, 0.17, 0.14, 0.11, 0.08, 0.06, 0.03])
y = np.isin(p, [0.92, 0.85, 0.71, 0.64, 0.47, 0.28])   # kto odszedł

t = 0.5
pred = p >= t
tp = (pred & y).sum(); fp = (pred & ~y).sum()
fn = (~pred & y).sum(); tn = (~pred & ~y).sum()
print(tp, fp, fn, tn)                                  # 4 3 2 11
print(round(tp / (tp + fp), 3), round(tp / (tp + fn), 3), (tp + tn) / len(p))

ts = np.unique(p)
koszt = [10 * (p >= t).sum() + 40 * ((p < t) & y).sum() for t in ts]
print(ts[np.argmin(koszt)], min(koszt))`;

const PY_CURVE = `import numpy as np

rng = np.random.default_rng(1411)
n = 2000
logit = rng.normal(-0.9, 1.0, n)                    # logit szansy z modelu
p = 1 / (1 + np.exp(-logit))                        # szansa odejścia
y = rng.random(n) < p                               # kto naprawdę odszedł

bonus, strata = 10, 40
progi = np.arange(0, 1.001, 0.01)
koszt = np.array([bonus * (p >= t).sum() + strata * ((p < t) & y).sum() for t in progi])
print('najtańszy próg:', progi[koszt.argmin()].round(2), 'koszt:', koszt.min())
print('próg z rachunku:', bonus / strata)
print('nikomu:', strata * y.sum(), 'wszystkim:', bonus * n)`;

const PY_SKLEARN = `from sklearn.metrics import confusion_matrix, precision_score, recall_score

# p, y jak w pierwszym fragmencie
pred = p >= 0.5
print(confusion_matrix(y, pred))      # [[TN FP]
                                      #  [FN TP]]
print(precision_score(y, pred), recall_score(y, pred))`;

const SQL_ONE = `SELECT
  COUNTIF(szansa >= 0.25 AND odszedl) AS tp,
  COUNTIF(szansa >= 0.25 AND NOT odszedl) AS fp,
  COUNTIF(szansa < 0.25 AND odszedl) AS fn,
  COUNTIF(szansa < 0.25 AND NOT odszedl) AS tn,
  10 * COUNTIF(szansa >= 0.25) + 40 * COUNTIF(szansa < 0.25 AND odszedl) AS koszt_zl
FROM \`projekt.stacja.predykcje\`;`;

const SQL_GRID = `SELECT
  prog,
  SAFE_DIVIDE(COUNTIF(szansa >= prog AND odszedl), COUNTIF(szansa >= prog)) AS precyzja,
  SAFE_DIVIDE(COUNTIF(szansa >= prog AND odszedl), COUNTIF(odszedl)) AS czulosc,
  10 * COUNTIF(szansa >= prog) + 40 * COUNTIF(szansa < prog AND odszedl) AS koszt_zl
FROM \`projekt.stacja.predykcje\`
CROSS JOIN UNNEST(GENERATE_ARRAY(0.05, 0.95, 0.05)) AS prog
GROUP BY prog
ORDER BY koszt_zl;`;

const SQL_ML = `SELECT *
FROM ML.CONFUSION_MATRIX(
  MODEL \`projekt.stacja.model_odejsc\`,
  (SELECT * FROM \`projekt.stacja.gracze_test\`),
  STRUCT(0.25 AS threshold));`;

export const sheet: Sheet = {
  words: [
    { name: 'decyzja', formula: 'wysyłamy bonus, gdy szansa ≥ próg' },
    { name: 'precyzja', formula: 'trafione / wskazani', note: 'To samo co wartość predykcyjna dodatnia z lekcji 2.7.' },
    { name: 'czułość', formula: 'trafione / wszyscy, którzy odeszli' },
    { name: 'trafność', formula: '(trafione + spokojnie zostawieni) / wszyscy' },
    { name: 'koszt', formula: 'koszt bonusu × wskazani + koszt utraty × przeoczenia', note: 'Bonus płacimy każdemu wskazanemu, także ratowanemu.' },
    { name: 'próg', formula: 'koszt bonusu / (skuteczność bonusu × koszt utraty)', note: `Przy bonusie, który zatrzymuje każdego: ${fmtInt(BONUS)} / ${fmtInt(LOSS)} = ${fmtT(T_COST)}. Wymaga szans, które znaczą to, co mówią.` },
  ],
  symbols: [
    { tex: 'TP,\\ FP,\\ FN,\\ TN', words: 'trafione, fałszywe alarmy, przeoczenia, spokojnie zostawieni' },
    { tex: '\\text{precision} = \\frac{TP}{TP + FP}', words: 'precyzja = trafione / (trafione + fałszywe alarmy)' },
    { tex: '\\text{recall} = \\frac{TP}{TP + FN}', words: 'czułość = trafione / (trafione + przeoczenia)' },
    { tex: 't^* = \\frac{c_{FP}}{c_{FN}}', words: 'próg = koszt fałszywego alarmu / koszt przeoczenia, gdy trafienie kosztuje tyle co bonus' },
    { tex: 't^* = \\frac{c_{FP} - c_{TN}}{(c_{FP} - c_{TN}) + (c_{FN} - c_{TP})}', words: 'ogólnie: próg = (koszt fałszywego alarmu − koszt spokojnie zostawionego) / (ta sama różnica + (koszt przeoczenia − koszt trafienia))' },
  ],
  english: [
    { pl: 'odejście gracza', en: 'churn' },
    { pl: 'próg decyzyjny', en: 'decision threshold' },
    { pl: 'tabela pomyłek', en: 'confusion matrix' },
    { pl: 'precyzja', en: 'precision (= positive predictive value)' },
    { pl: 'czułość', en: 'recall (sensitivity)' },
    { pl: 'trafność', en: 'accuracy' },
    { pl: 'koszt pomyłki', en: 'misclassification cost' },
    { pl: 'F1', en: 'F1 score' },
  ],
  python: [
    { title: `Tabela pomyłek, miary i najtańszy próg dla ${fmtInt(N20)} graczy`, code: PY_TABLE, note: 'Wydruk: `4 3 2 11`, `0.571 0.667 0.75`, `0.28 120`. Progi z `np.unique(p)` to same szanse graczy. Jedyna z nich w przedziale od 0,25 do 0,28 to 0,28, a każdy próg z tego przedziału wskazuje tych samych 12 graczy i kosztuje 120 zł.' },
    { title: 'Krzywa kosztu na siatce progów', code: PY_CURVE, note: 'Wydruk: `najtańszy próg: 0.25 koszt: 16230`, `próg z rachunku: 0.25`, `nikomu: 24680 wszystkim: 20000`. Dane wymyślone (logit z rozkładu normalnego), nie świat Stacji.' },
    { title: 'To samo w scikit-learn', code: PY_SKLEARN, note: `Wymaga pakietu scikit-learn (nie uruchamiane tu). \`confusion_matrix\` układa pola w dwa wiersze: (TN, FP) i (FN, TP) — dla progu ${fmtT(T_LIB)}: (11, 3) i (2, 4).` },
  ],
  sql: [
    { title: `Tabela pomyłek i koszt przy progu ${fmtT(T_COST)}`, code: SQL_ONE, note: 'Tabela `predykcje`: wiersz = gracz (`uzytkownik`, `szansa` z modelu, `odszedl` BOOL po miesiącu).' },
    { title: 'Przegląd progów co 0,05', code: SQL_GRID, note: 'Najtańszy próg wypada w pierwszym wierszu. `SAFE_DIVIDE` daje NULL, gdy nikogo nie wskazano.' },
    { title: 'Tabela pomyłek w BigQuery ML', code: SQL_ML, note: 'Dla modelu regresji logistycznej utworzonego w BigQuery ML (`CREATE MODEL … OPTIONS(model_type = \'logistic_reg\')`).' },
  ],
  links: [
    { label: 'Czułość, fałszywe alarmy i częstość bazowa', lessonId: '2.7' },
    { label: 'Regresja logistyczna', lessonId: '9.8' },
    { label: 'Wartość oczekiwana', lessonId: '2.9' },
    { label: 'Krzywa ROC i AUC', lessonId: '14.12' },
    { label: 'Kalibracja', lessonId: '14.13' },
    { label: 'Przeciek danych i uczciwa ocena modelu', lessonId: '14.16' },
  ],
};
