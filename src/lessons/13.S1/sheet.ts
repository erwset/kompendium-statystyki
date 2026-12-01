/** Lekcja 13.S1 — ściąga. Python uruchomiony (numpy, pandas), wydruki w notach. */
import { fmtFixed } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BASE_CONFIG, truthOf } from './model';

const T = truthOf(BASE_CONFIG);
const f2 = (x: number): string => fmtFixed(x, 2);

const PY_DID = [
  "import numpy as np",
  "import pandas as pd",
  "",
  "rng = np.random.default_rng(7)",
  "klasy = ['slaby', 'sredni', 'mocny']",
  "czasy = {'arena': [25, 20, 16], 'hol': [15, 12.5, 10.5]}",
  "sklad = {'przed': [.25, .45, .30], 'po': [.15, .45, .40]}",
  "wiersze = []",
  "for dzien in range(-28, 28):",
  "    okres = 'po' if dzien >= 0 else 'przed'",
  "    stacja = -0.02 * (dzien + 14.5) + rng.normal(0, 0.3)   # trend + szum dnia",
  "    for strefa, n in (('arena', 600), ('hol', 400)):",
  "        build = -0.8 if (strefa == 'arena' and okres == 'po') else 0",
  "        sprzet = rng.choice(klasy, n, p=sklad[okres])",
  "        czas = np.array([czasy[strefa][klasy.index(k)] for k in sprzet])",
  "        czas = czas + stacja + build + rng.normal(0, 4, n)",
  "        wiersze.append(pd.DataFrame({'strefa': strefa, 'dzien': dzien, 'sprzet': sprzet, 'czas': czas}))",
  "df = pd.concat(wiersze)",
  "",
  "# średnie klas dzień po dniu i średnia w składzie sprzed",
  "m = df.groupby(['strefa', 'dzien', 'sprzet']).czas.mean().unstack('sprzet')",
  "wagi = pd.Series({'slaby': .25, 'sredni': .45, 'mocny': .30})",
  "w_skladzie = m[wagi.index] @ wagi",
  "",
  "# różnica w różnicach: luka Arena − Hol po minus przed",
  "d = w_skladzie.loc['arena'] - w_skladzie.loc['hol']",
  "efekt = d[d.index >= 0].mean() - d[d.index < 0].mean()",
  "naiwnie = df[(df.strefa == 'arena') & (df.dzien >= 0)].czas.mean() - df[(df.strefa == 'arena') & (df.dzien < 0)].czas.mean()",
  "print(round(naiwnie, 2), round(efekt, 2))",
].join('\n');

const PY_HAC = [
  "# ciąg dalszy: przedział z szeregu luk d (regresja na „po”, błędy Neweya–Westa, 3 dni)",
  "po = (d.index >= 0).astype(float)",
  "X = np.column_stack([np.ones(len(d)), po])",
  "b, *_ = np.linalg.lstsq(X, d.values, rcond=None)",
  "e = d.values - X @ b",
  "s = X * e[:, None]",
  "S = s.T @ s",
  "for l in range(1, 4):                       # wagi Bartletta: 1 − l / 4",
  "    G = s[l:].T @ s[:-l]",
  "    S += (1 - l / 4) * (G + G.T)",
  "XtX = np.linalg.inv(X.T @ X)",
  "n, k = X.shape",
  "blad = np.sqrt((XtX @ S @ XtX)[1, 1] * n / (n - k))",
  "print(round(b[1], 2), round(b[1] - 2.01 * blad, 2), round(b[1] + 2.01 * blad, 2))",
].join('\n');

const SQL_STD = [
  '-- średnia dnia w składzie sprzętu sprzed wdrożenia (wagi z okresu przed w Arenie)',
  'DECLARE wdrozenie DATE DEFAULT DATE \'2026-03-02\';',
  'WITH okno AS (',
  '  SELECT strefa, dzien, klasa_sprzetu,  -- 0 słaby, 1 średni, 2 mocny',
  '         sredni_czas_klatki_ms',
  '  FROM `projekt.stacja.sesje`',
  '  WHERE strefa IN (\'arena\', \'hol\')',
  '    AND dzien BETWEEN DATE_SUB(wdrozenie, INTERVAL 28 DAY) AND DATE_ADD(wdrozenie, INTERVAL 27 DAY)',
  '),',
  'wagi AS (',
  '  SELECT klasa_sprzetu, COUNT(*) / SUM(COUNT(*)) OVER () AS waga',
  '  FROM okno',
  '  WHERE strefa = \'arena\' AND dzien < wdrozenie',
  '  GROUP BY klasa_sprzetu',
  '),',
  'klasy AS (',
  '  SELECT strefa, dzien, klasa_sprzetu, AVG(sredni_czas_klatki_ms) AS srednia_ms',
  '  FROM okno',
  '  GROUP BY strefa, dzien, klasa_sprzetu',
  ')',
  'SELECT strefa, dzien, SUM(srednia_ms * waga) AS w_skladzie_sprzed',
  'FROM klasy JOIN wagi USING (klasa_sprzetu)',
  'GROUP BY strefa, dzien',
  'ORDER BY strefa, dzien;',
].join('\n');

const SQL_DID = [
  '-- wynik poprzedniego zapytania zapisany jako `projekt.stacja.dzienne_w_skladzie`',
  'DECLARE wdrozenie DATE DEFAULT DATE \'2026-03-02\';',
  'WITH luki AS (',
  '  SELECT dzien,',
  '         SUM(IF(strefa = \'arena\', w_skladzie_sprzed, -w_skladzie_sprzed)) AS luka  -- Arena − Hol',
  '  FROM `projekt.stacja.dzienne_w_skladzie`',
  '  GROUP BY dzien',
  ')',
  'SELECT',
  '  AVG(IF(dzien >= wdrozenie, luka, NULL)) - AVG(IF(dzien < wdrozenie, luka, NULL)) AS roznica_w_roznicach,',
  '  COUNT(*) AS dni',
  'FROM luki;',
].join('\n');

export const sheet: Sheet = {
  words: [
    { name: 'zmiana naiwna', formula: 'trend + skład + efekt buildu + szum', note: `W Arenie bez szumu: trend ${f2(T.trendA)} ms, skład ${f2(T.compA)} ms, build ${f2(T.build)} ms; razem ${f2(T.naiveA)} ms.` },
    { name: 'średnia w składzie odniesienia', formula: 'suma po klasach (udział klasy w okresie przed × średnia klasy w danym okresie)', note: 'To przeliczenie na wspólny skład (direct standardization).' },
    { name: 'różnica w różnicach', formula: '(zmiana strefy ze zmianą) − (zmiana strefy bez zmiany), obie w tym samym składzie odniesienia', note: `Arena: ${f2(T.adjA)} − (${f2(T.adjH)}) = ${f2(T.didAdj)} ms; na surowych średnich wyszłoby ${f2(T.didRaw)} ms.` },
    { name: 'przedział różnicy w różnicach', formula: 'wynik ± mnożnik 95% × błąd z szeregu luk dziennych (Newey–West, 3 dni)' },
    { name: 'kolejność studium', formula: 'naiwnie → zagrożenia → skład → świat bez zmiany → założenie → sprawdziany → wniosek' },
  ],
  symbols: [
    { tex: '\\hat\\tau_{DiD} = (\\bar{y}^{A}_{po} - \\bar{y}^{A}_{przed}) - (\\bar{y}^{H}_{po} - \\bar{y}^{H}_{przed})', words: 'oszacowanie efektu = zmiana Areny minus zmiana Holu' },
    { tex: '\\bar{y} = \\sum_k w_k \\, \\bar{y}_k', words: 'średnia ważona udziałami klas sprzed: w_k to udział klasy k przed wdrożeniem, ȳ_k to średnia tej klasy' },
  ],
  english: [
    { pl: 'studium przypadku', en: 'case study' },
    { pl: 'przeliczenie na wspólny skład', en: 'direct standardization' },
    { pl: 'różnica w różnicach', en: 'difference-in-differences' },
    { pl: 'przerwany szereg czasowy', en: 'interrupted time series' },
    { pl: 'fałszywa data', en: 'placebo date' },
    { pl: 'metryka placebo', en: 'placebo metric (placebo outcome)' },
  ],
  python: [
    { title: 'Skład sprzed i różnica w różnicach (pandas)', code: PY_DID, note: 'Wydruk: naiwnie −2,1, różnica w różnicach −0,74 (prawdziwy efekt w tej symulacji: −0,8).' },
    { title: 'Przedział z szeregu luk: błędy Neweya–Westa', code: PY_HAC, note: 'Ciąg dalszy poprzedniego fragmentu. Wydruk: efekt −0,74, przedział od −0,86 do −0,62. To samo daje statsmodels: OLS(d, X).fit(cov_type=\'HAC\', cov_kwds={\'maxlags\': 3}).' },
  ],
  sql: [
    { title: 'Średnia dzienna w składzie sprzed (BigQuery)', code: SQL_STD, note: 'Wagi liczone z sesji Areny przed wdrożeniem; ta sama waga dla Areny i Holu.' },
    { title: 'Różnica w różnicach z luk dziennych', code: SQL_DID, note: 'Przedział policz już w Pythonie z szeregu luk (błędy Neweya–Westa albo bootstrap blokowy).' },
  ],
  links: [
    { label: 'Efekt składu (paradoks Simpsona)', lessonId: '1.14' },
    { label: 'Błąd losowy i obciążenie', lessonId: '5.2' },
    { label: 'Pilot: test permutacyjny przed/po', lessonId: '7.1' },
    { label: 'Lista zagrożeń porównania przed/po', lessonId: '11.4' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
    { label: 'Różnica w różnicach', lessonId: '11.8' },
    { label: 'Wyrównywanie składu', lessonId: '11.11' },
    { label: 'Sprawdziany wiarygodności', lessonId: '11.14' },
    { label: 'Jak pisać wniosek', lessonId: '11.17' },
    { label: 'Raportowanie', lessonId: '13.3' },
    { label: 'Katalog typowych błędów', lessonId: '13.4' },
  ],
};
