import { fmtFixed, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BASE, EFFECT, SHARES_BEFORE, r2, weightsOf, CFG } from './model';

const after = BASE.map((b) => b + EFFECT);
const std = r2(SHARES_BEFORE.reduce((s, p, h) => s + p * after[h], 0));
const W = weightsOf(CFG);
const ex = SHARES_BEFORE.map((p, h) => `${fmtFixed(p, 2)} × ${fmtNum(after[h])}`).join(' + ');

const PY_STD = `import numpy as np
import pandas as pd

rng = np.random.default_rng(7)
def tydzien(okres, udzialy, efekt, n=1200):
    klasa = rng.choice(3, n, p=udzialy)                  # 0 słaby, 1 średni, 2 mocny
    czas = np.array([25, 20, 16])[klasa] + efekt + rng.normal(0, 2, n)
    return pd.DataFrame({'okres': okres, 'klasa': klasa, 'czas': czas})
d = pd.concat([tydzien('przed', [0.25, 0.45, 0.30], 0), tydzien('po', [0.10, 0.35, 0.55], -1)])
d['po'] = d.okres == 'po'

surowo = d[d.po].czas.mean() - d[~d.po].czas.mean()
m = d.groupby(['okres', 'klasa']).czas.mean().unstack(0)
w = d[~d.po].klasa.value_counts(normalize=True)          # udziały klas przed
przeliczenie = (w * m['po']).sum() - (w * m['przed']).sum()
print('surowo:', round(surowo, 2), ' przeliczenie:', round(przeliczenie, 2))`;

const PY_IPW = `import numpy as np
import pandas as pd

rng = np.random.default_rng(7)
def tydzien(okres, udzialy, efekt, n=1200):
    klasa = rng.choice(3, n, p=udzialy)                  # 0 słaby, 1 średni, 2 mocny
    czas = np.array([25, 20, 16])[klasa] + efekt + rng.normal(0, 2, n)
    return pd.DataFrame({'okres': okres, 'klasa': klasa, 'czas': czas})
d = pd.concat([tydzien('przed', [0.25, 0.45, 0.30], 0), tydzien('po', [0.10, 0.35, 0.55], -1)], ignore_index=True)
d['po'] = d.okres == 'po'

# ważenie: szansa przynależności = odsetek „po” w klasie
e = d.groupby('klasa').po.transform('mean')
d['w'] = np.where(d.po, 1 / e, 1 / (1 - e))
po, przed = d[d.po], d[~d.po]
wazenie = np.average(po.czas, weights=po.w) - np.average(przed.czas, weights=przed.w)

# pary: każdej sesji „po” losowa sesja „przed” z tej samej klasy
para = np.empty(len(po))
for k in range(3):
    jest = (po.klasa == k).to_numpy()
    para[jest] = rng.choice(przed.czas[przed.klasa == k].to_numpy(), jest.sum())
pary = (po.czas.to_numpy() - para).mean()
print('ważenie:', round(wazenie, 2), ' pary:', round(pary, 2))`;

const SQL_CELLS = `-- liczba sesji i średnia w każdej komórce okres × klasa sprzętu
SELECT
  IF(build = '1.6', 'po', 'przed') AS okres,
  klasa_sprzetu,                                          -- 0 słaby, 1 średni, 2 mocny
  COUNT(DISTINCT sesja_id) AS n,
  AVG(sredni_czas_klatki_ms) AS sr
FROM \`projekt.stacja.sesje\`
WHERE strefa = 'arena' AND build IN ('1.5', '1.6')
GROUP BY okres, klasa_sprzetu;`;

const SQL_STD = `-- przeliczenie „po” na skład „przed”
WITH komorki AS (
  SELECT
    IF(build = '1.6', 'po', 'przed') AS okres,
    klasa_sprzetu,
    COUNT(DISTINCT sesja_id) AS n,
    AVG(sredni_czas_klatki_ms) AS sr
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'arena' AND build IN ('1.5', '1.6')
  GROUP BY okres, klasa_sprzetu
),
przed AS (SELECT klasa_sprzetu, sr, n / SUM(n) OVER () AS udzial FROM komorki WHERE okres = 'przed'),
po AS (SELECT klasa_sprzetu, sr FROM komorki WHERE okres = 'po')
SELECT
  SUM(przed.udzial * po.sr) AS srednia_po_w_skladzie_przed,
  SUM(przed.udzial * po.sr) - SUM(przed.udzial * przed.sr) AS efekt_wyrownany_ms
FROM przed
JOIN po USING (klasa_sprzetu);`;

const SQL_IPW = `-- ważenie odwrotnością szansy przynależności (szansa = odsetek „po” w klasie)
WITH s AS (
  SELECT
    IF(build = '1.6', 1, 0) AS po,
    klasa_sprzetu,
    sredni_czas_klatki_ms AS czas
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'arena' AND build IN ('1.5', '1.6')
),
w AS (SELECT *, AVG(po) OVER (PARTITION BY klasa_sprzetu) AS szansa FROM s)
SELECT
  SUM(IF(po = 1, czas / szansa, 0)) / SUM(IF(po = 1, 1 / szansa, 0))
  - SUM(IF(po = 0, czas / (1 - szansa), 0)) / SUM(IF(po = 0, 1 / (1 - szansa), 0)) AS efekt_wazenie_ms
FROM w;`;

export const sheet: Sheet = {
  words: [
    { name: 'efekt surowy', formula: 'średnia po − średnia przed' },
    { name: 'średnia po w składzie przed', formula: 'suma (udział grupy przed × średnia grupy po)', note: `Arena: ${ex} = ${fmtFixed(std, 2)} ms.` },
    { name: 'efekt wyrównany', formula: 'średnia po w składzie przed − średnia przed' },
    { name: 'część od składu', formula: 'efekt surowy − efekt wyrównany' },
    { name: 'efekt z warstw', formula: 'suma po warstwach (udział warstwy w składzie odniesienia × różnica w warstwie)', note: 'Przy udziałach „przed” daje tę samą liczbę co przeliczenie na skład przed.' },
    { name: 'szansa przynależności', formula: 'liczba sesji „po” w grupie / liczba wszystkich sesji grupy' },
    { name: 'waga sesji po', formula: '1 / szansa przynależności', note: `Arena, słaby sprzęt: ${fmtFixed(W[0].wA, 2)}; mocny: ${fmtFixed(W[2].wA, 2)}.` },
    { name: 'waga sesji przed', formula: '1 / (1 − szansa przynależności)' },
    { name: 'efekt z par', formula: 'średnia (wynik jednostki − wynik jej pary)' },
  ],
  symbols: [
    { tex: '\\sum_g p_g^{przed}\\,\\bar y_g^{po} - \\bar y^{przed}', words: 'przeliczenie: suma po grupach (udział grupy przed × średnia grupy po) minus średnia przed' },
    { tex: 'e(x) = P(T = 1 \\mid x)', words: 'szansa przynależności: szansa, że jednostka o cechach x należy do grupy ze zmianą (T = 1)' },
    { tex: '\\hat\\tau = \\frac{\\sum T_i y_i / e_i}{\\sum T_i / e_i} - \\frac{\\sum (1 - T_i)\\, y_i / (1 - e_i)}{\\sum (1 - T_i) / (1 - e_i)}', words: 'ważone średnie obu grup: średnia „po” z wagami 1 / szansa minus średnia „przed” z wagami 1 / (1 − szansa)' },
  ],
  english: [
    { pl: 'wyrównanie składu', en: 'covariate adjustment' },
    { pl: 'przeliczenie na wspólny skład', en: 'direct standardization' },
    { pl: 'warstwowanie', en: 'stratification' },
    { pl: 'dopasowywanie par', en: 'matching' },
    { pl: 'szansa przynależności', en: 'propensity score' },
    { pl: 'ważenie odwrotnością szansy przynależności', en: 'inverse probability weighting (IPW)' },
    { pl: 'skład odniesienia', en: 'reference (target) population' },
    { pl: 'nakładanie się grup', en: 'overlap (common support)' },
  ],
  python: [
    { title: 'Efekt surowy i przeliczenie na skład przed', code: PY_STD, note: `Wydruk: \`surowo: -2.86  przeliczenie: -1.09\` (dane losowe, prawdziwy efekt ${fmtNum(EFFECT)} ms).` },
    { title: 'Ważenie i pary', code: PY_IPW, note: 'Wydruk: `ważenie: -1.13  pary: -1.28` — pary z jedną losową sesją „przed” są najbardziej rozedrgane. Z wieloma cechami szansę liczy `sklearn.linear_model.LogisticRegression`, a pary — `sklearn.neighbors.NearestNeighbors(n_neighbors=1)` na cechach przeskalowanych.' },
  ],
  sql: [
    { title: 'Komórki okres × klasa sprzętu', code: SQL_CELLS },
    { title: 'Przeliczenie na skład przed', code: SQL_STD, note: 'JOIN zgubi klasę, której nie ma w jednym z okresów — najpierw sprawdź nakładanie się grup.' },
    { title: 'Ważenie odwrotnością szansy', code: SQL_IPW, note: 'Klasa obecna tylko w jednym okresie dostaje szansę 0 albo 1. Zapytanie nie zgłosi błędu (IF nie liczy niewybranej gałęzi), tylko po cichu zwróci wynik, w którym ta klasa nie jest wyrównana. Najpierw sprawdź nakładanie się grup: każda klasa musi mieć sesje w obu okresach.' },
  ],
  links: [
    { label: 'Średnia ważona', lessonId: '1.13' },
    { label: 'Efekt składu i paradoks Simpsona', lessonId: '1.14' },
    { label: 'Waga = 1 / szansa', lessonId: '5.9' },
    { label: 'Dane sparowane', lessonId: '8.C0' },
    { label: 'Losowy przydział', lessonId: '11.3' },
    { label: 'Zagrożenia porównania przed/po', lessonId: '11.4' },
    { label: 'Diagramy przyczynowe: co kontrolować', lessonId: '11.5' },
    { label: 'Rozkład zmiany metryki', lessonId: '11.12' },
    { label: 'Pomiar sprzed zmiany', lessonId: '11.13' },
    { label: 'Sprawdziany wiarygodności', lessonId: '11.14' },
  ],
};
