/** Ściąga 9.8: wzory słowne, symbole, PL–EN, Python (numpy, statsmodels) i SQL (BigQuery). Bez C#. */
import type { Sheet } from '../../engine/types';

export const sheet: Sheet = {
  words: [
    { name: 'kurs', formula: 'szansa / (1 − szansa) = wrócili / nie wrócili', note: 'Na przykład 40 / 20 = 2: dwóch powracających na jednego, który nie wrócił.' },
    { name: 'logarytm kursu', formula: 'ln(kurs)', note: 'Mnożenie kursu zamienia się w dodawanie; wartość może być dowolną liczbą.' },
    { name: 'logarytm kursu w modelu', formula: 'przesunięcie + współczynnik × x', note: 'Prosta na skali logarytmu kursu; na przykład −1,386 + 0,0693 × 35 = 1,0395.' },
    { name: 'kurs z powrotem', formula: 'e^(logarytm kursu)', note: 'Na przykład e^1,0395 = 2,83.' },
    { name: 'szansa', formula: 'kurs / (1 + kurs)', note: 'Na przykład 2,83 / 3,83 = 73,9%. Krzywa S, która zbliża się do 0% i 100%, ale ich nie przekracza.' },
    { name: 'iloraz szans na wybraną zmianę x', formula: 'e^(współczynnik × zmiana x)', note: 'Na przykład e^(0,0693 × 10) = 2: każde 10 minut mnoży kurs przez 2. To nie jest „dwa razy częściej”.' },
    { name: 'najlepsza krzywa', formula: 'ta o największej log-wiarygodności, czyli sumie ln(szansa wyniku, który się zdarzył)', note: 'Wróciło: ln(szansa). Nie wróciło: ln(1 − szansa). Im bliżej zera, tym lepiej.' },
  ],
  symbols: [
    { tex: '\\log\\frac{p}{1-p} = b_0 + b_1 x', words: 'logarytm kursu jest prostą od x: p to szansa, b₀ przesunięcie, b₁ współczynnik' },
    { tex: 'p = \\frac{1}{1+e^{-(b_0+b_1 x)}}', words: 'krzywa S: szansa = 1 / (1 + e^(−logarytm kursu)); to samo co kurs / (1 + kurs)' },
    { tex: '\\mathrm{OR} = e^{b_1}', words: 'iloraz szans na jednostkę x = e^współczynnik (OR to skrót od odds ratio)' },
    { tex: '\\ell = \\sum [y_i \\ln p_i + (1-y_i)\\ln(1-p_i)]', words: 'log-wiarygodność: dla y = 1 (wrócił) bierzemy ln p, dla y = 0 (nie wrócił) bierzemy ln(1 − p) i dodajemy po wszystkich graczach' },
  ],
  english: [
    { pl: 'regresja logistyczna', en: 'logistic regression' },
    { pl: 'logarytm kursu', en: 'log-odds, logit' },
    { pl: 'krzywa logistyczna', en: 'logistic (sigmoid) curve' },
    { pl: 'kurs', en: 'odds' },
    { pl: 'iloraz szans', en: 'odds ratio' },
    { pl: 'wiarygodność', en: 'likelihood' },
    { pl: 'model liniowy prawdopodobieństwa (prosta przez 0 i 1)', en: 'linear probability model' },
  ],
  python: [
    {
      title: 'Koszyki: odsetek, kurs i logarytm kursu (numpy)',
      code: 'import numpy as np\n\nminuty = np.repeat([10, 20, 30, 40], 60)                 # koszyki po 60 graczy\n' +
        'wrocil = np.concatenate([[1] * k + [0] * (60 - k) for k in (20, 30, 40, 48)])\n\n' +
        'for k in (10, 20, 30, 40):\n    wr = wrocil[minuty == k].sum()\n    nie = (minuty == k).sum() - wr\n    kurs = wr / nie\n    print(k, round(wr / (wr + nie), 3), kurs, round(np.log(kurs), 3))',
      note: 'Wydruk: `10 0.333 0.5 -0.693`, `20 0.5 1.0 0.0`, `30 0.667 2.0 0.693`, `40 0.8 4.0 1.386`. Kurs podwaja się co koszyk, a logarytm kursu rośnie o 0,693.',
    },
    {
      title: 'Od prostej do szansy, iloraz szans i log-wiarygodność (numpy)',
      code: 'import numpy as np\n\nprzesuniecie, wspolczynnik = -1.386, 0.0693\n\ndef szansa(minuty):\n    log_kursu = przesuniecie + wspolczynnik * minuty    # prosta w skali logarytmu kursu\n' +
        '    kurs = np.exp(log_kursu)                            # z powrotem na kurs\n    return kurs / (1 + kurs)                            # z kursu na szansę\n\n' +
        'print(round(szansa(35), 3))                             # szansa dla 35 minut\nprint(round(np.exp(wspolczynnik * 10), 2))              # iloraz szans na 10 minut\n' +
        'print(round((szansa(25) - szansa(15)) * 100, 1))        # przyrost za 10 minut, w punktach proc.\n\n' +
        'minuty = np.repeat([10, 20, 30, 40], 60)\nwrocil = np.concatenate([[1] * k + [0] * (60 - k) for k in (20, 30, 40, 48)])\np = szansa(minuty)\n' +
        'log_wiarygodnosc = np.sum(np.log(np.where(wrocil == 1, p, 1 - p)))   # każdy gracz głosuje szansą swojego wyniku\nprint(round(log_wiarygodnosc, 1))',
      note: 'Wydruk: `0.739`, `2.0`, `17.2`, `-148.0`. Wzór słowny z lekcji w trzech linijkach funkcji `szansa`.',
    },
    {
      title: 'Dopasowanie programem: statsmodels',
      code: 'import numpy as np\nimport pandas as pd\nimport statsmodels.formula.api as smf\n\ndf = pd.DataFrame({\n    "minuty": np.repeat([10, 20, 30, 40], 60),\n' +
        '    "wrocil": np.concatenate([[1] * k + [0] * (60 - k) for k in (20, 30, 40, 48)]),\n})\nfit = smf.logit("wrocil ~ minuty", df).fit(disp=0)\n\n' +
        'print(fit.params.round(4).to_dict())                        # przesunięcie i współczynnik\nprint(round(np.exp(fit.params["minuty"] * 10), 2))          # iloraz szans na 10 minut\n' +
        'print(np.exp(fit.conf_int().loc["minuty"] * 10).round(2).tolist())   # przedział 95%\nprint(round(fit.llf, 1))                                    # log-wiarygodność\n' +
        'print(fit.predict(pd.DataFrame({"minuty": [35]})).round(3).tolist())   # szansa dla 35 minut\nprint(df.groupby("minuty").wrocil.agg(["sum", "count"]))     # koszyki',
      note: 'Oczekiwane wartości (sprawdzone niezależnym rachunkiem w numpy i scipy): przesunięcie −1,3863, współczynnik 0,0693, iloraz szans 2,0 z przedziałem [1,55; 2,59], log-wiarygodność −148,0, szansa dla 35 minut 0,739.',
    },
  ],
  sql: [
    {
      title: 'Koszyki: kurs i logarytm kursu (BigQuery)',
      code: 'SELECT\n  DIV(minuty_pierwszej, 10) * 10 AS koszyk,\n  COUNTIF(wrocil) AS wrocili,\n  COUNTIF(NOT wrocil) AS nie_wrocili,\n' +
        '  SAFE_DIVIDE(COUNTIF(wrocil), COUNTIF(NOT wrocil)) AS kurs,\n  LN(SAFE_DIVIDE(COUNTIF(wrocil), COUNTIF(NOT wrocil))) AS logarytm_kursu\n' +
        'FROM `projekt.stacja.pierwsze_sesje`\nGROUP BY koszyk\nORDER BY koszyk;',
      note: 'Tabela `pierwsze_sesje`: jeden wiersz na nowego gracza, `minuty_pierwszej` (INT64), `wrocil` (BOOL). `SAFE_DIVIDE` zwraca NULL, gdy w koszyku nikt nie został.',
    },
    {
      title: 'Model, współczynnik i szansa (BigQuery ML)',
      code: 'CREATE OR REPLACE MODEL `projekt.stacja.retencja_model`\nOPTIONS (model_type = \'LOGISTIC_REG\', input_label_cols = [\'wrocil\']) AS\n' +
        'SELECT minuty_pierwszej, wrocil\nFROM `projekt.stacja.pierwsze_sesje`;\n\n' +
        '-- współczynnik i iloraz szans na 10 minut\nSELECT processed_input, weight, EXP(weight * 10) AS iloraz_szans_na_10_min\nFROM ML.WEIGHTS(MODEL `projekt.stacja.retencja_model`)\nWHERE processed_input = \'minuty_pierwszej\';\n\n' +
        '-- szansa powrotu dla 35 minut\nSELECT p.prob AS szansa\nFROM ML.PREDICT(MODEL `projekt.stacja.retencja_model`, (SELECT 35 AS minuty_pierwszej)),\n  UNNEST(predicted_wrocil_probs) AS p\nWHERE p.label = TRUE;',
      note: 'Iloraz szans na 10 minut to EXP(waga × 10). `ML.PREDICT` zwraca szansę obu wyników w `predicted_wrocil_probs`; bierzemy tę dla `TRUE`.',
    },
  ],
  links: [
    { label: 'Kurs, iloraz szans i ryzyko względne', lessonId: '7.5' },
    { label: 'Wiarygodność', lessonId: '6.10' },
    { label: 'Regresja liniowa', lessonId: '9.1' },
    { label: 'Regresja wieloraka', lessonId: '9.4' },
    { label: 'Regresja Poissona i uogólnione modele liniowe', lessonId: '9.9' },
    { label: 'Test trendu odsetków', lessonId: '8.D9' },
    { label: 'Wspólna przyczyna', lessonId: '11.1' },
    { label: 'Losowy przydział', lessonId: '11.3' },
  ],
};
