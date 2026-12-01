/**
 * Lekcja 8.B11 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich to dane z kroków lekcji.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { HALF, MIN_EXPECTED, cellsOf, chi, lessonData, tableOf } from './model';

const T = tableOf(lessonData());
const r = chi(T);
const rY = chi(T, true);
const E = cellsOf(T);

export const sheet: CardSheetSpec = {
  words: [
    { name: 'liczebność oczekiwana', formula: 'suma wiersza × suma kolumny / suma wszystkich' },
    { name: 'wkład kratki', formula: '(zaobserwowane − oczekiwane)² / oczekiwane' },
    { name: 'χ²', formula: 'suma wkładów wszystkich czterech kratek' },
    { name: 'stopnie swobody tabeli 2 × 2', formula: '(wiersze − 1) × (kolumny − 1) = 1', note: 'Przy ustalonych sumach jedna kratka wyznacza trzy pozostałe.' },
    { name: 'χ² dla tabeli 2 × 2', formula: 'z²', note: 'z — miara testu dwóch odsetków (zob. 8.B10); wartość p ta sama.' },
    { name: 'wkład z poprawką Yatesa', formula: `(|zaobserwowane − oczekiwane| − ${fmtNum(HALF, 1)})² / oczekiwane`, note: 'Domyślnie w scipy.stats.chi2_contingency dla tabel 2 × 2.' },
    { name: 'warunek przybliżenia', formula: `każda liczebność oczekiwana co najmniej ok. ${fmtInt(MIN_EXPECTED)}`, note: 'Inaczej licz dokładnie: test Fishera (zob. 8.B12).' },
  ],
  symbols: [
    { tex: 'E_{ij} = \\dfrac{R_i \\cdot C_j}{N}', words: 'E — liczebność oczekiwana w wierszu i, kolumnie j; R — suma wiersza; C — suma kolumny; N — suma wszystkich' },
    { tex: '\\chi^2 = \\sum_{ij} \\dfrac{(O_{ij} - E_{ij})^2}{E_{ij}}', words: 'O — liczba zaobserwowana w kratce; suma po wszystkich kratkach' },
    { tex: 'df = (w - 1)(k - 1)', words: 'stopnie swobody: (liczba wierszy − 1) × (liczba kolumn − 1)' },
  ],
  english: [
    { pl: 'test chi-kwadrat dla tabeli 2×2', en: 'chi-squared test (of independence / homogeneity) for a 2×2 table' },
    { pl: 'liczebność oczekiwana', en: 'expected count' },
    { pl: 'poprawka Yatesa', en: "Yates's continuity correction" },
    { pl: 'tabela krzyżowa', en: 'contingency table' },
  ],
  python: [
    {
      title: 'Test chi-kwadrat w scipy',
      code: [
        'import numpy as np',
        'from scipy.stats import chi2_contingency',
        '',
        'tabela = np.array([[420, 2580],   # przed: awaria, bez awarii',
        '                   [360, 2640]])  # po',
        'chi2, p, dof, oczekiwane = chi2_contingency(tabela, correction=False)',
        'print(round(chi2, 3), round(p, 4), dof)',
        'print(oczekiwane)',
        'print(oczekiwane.min() >= 5)',
        '',
        'chi2_y, p_y, _, _ = chi2_contingency(tabela)  # domyślnie correction=True',
        'print(round(chi2_y, 3), round(p_y, 4))',
      ].join('\n'),
      note: `Wydruk (Python pisze kropkę dziesiętną): χ² = ${fmtFixed(r.statistic, 3)}, p = ${fmtFixed(r.pValue, 4)}, 1 stopień swobody; oczekiwane ${fmtInt(E[0].exp)} i ${fmtInt(E[1].exp)} w obu wierszach; warunek spełniony (True); z poprawką Yatesa ${fmtFixed(rY.statistic, 3)} i ${fmtFixed(rY.pValue, 4)}.`,
    },
    {
      title: 'Tabela z danych sesji i wartość p z miary',
      code: [
        'import pandas as pd',
        'from scipy.stats import chi2, chi2_contingency',
        '',
        '# df: jeden wiersz = jedna sesja, kolumny build i awaria (True/False)',
        'tabela = pd.crosstab(df.build, df.awaria)',
        'wynik = chi2_contingency(tabela, correction=False)',
        'print(wynik.statistic, wynik.pvalue)',
        'print(chi2.sf(5.305, 1))  # p z gotowej miary, 1 stopień swobody',
      ].join('\n'),
      note: `Ostatni wiersz zwraca ok. ${fmtFixed(r.pValue, 4)} — to samo p co wyżej.`,
    },
  ],
  sql: [
    {
      title: 'Tabela, liczebności oczekiwane i χ² w BigQuery',
      code: [
        'WITH t AS (',
        '  SELECT build, awaria, COUNT(DISTINCT sesja_id) AS o',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'arena' AND klasa_sprzetu = 1  -- 0 słaby, 1 średni, 2 mocny",
        "    AND build IN ('1.6', '1.7')",
        '  GROUP BY build, awaria',
        '),',
        'e AS (',
        '  SELECT build, awaria, o,',
        '    SUM(o) OVER (PARTITION BY build) * SUM(o) OVER (PARTITION BY awaria) / SUM(o) OVER () AS e',
        '  FROM t',
        ')',
        'SELECT SUM(POW(o - e, 2) / e) AS chi2, MIN(e) AS najmniejsza_oczekiwana',
        'FROM e;',
      ].join('\n'),
      note: 'Wartość p policz w Pythonie: scipy.stats.chi2.sf(chi2, 1). Kratka bez żadnej sesji nie pojawi się w wyniku GROUP BY — sprawdź, czy są wszystkie cztery wiersze.',
    },
  ],
  links: [
    { label: 'Tabela krzyżowa i liczby brzegowe', lessonId: '1.12' },
    { label: 'Rozkład chi-kwadrat', lessonId: '3.16' },
    { label: 'Poprawka na ciągłość', lessonId: '3.19' },
    { label: 'Statystyka chi-kwadrat', lessonId: '4.19' },
    { label: 'Test dwóch odsetków', lessonId: '8.B10' },
    { label: 'Test dokładny Fishera', lessonId: '8.B12' },
    { label: 'Tabela dowolna, V Craméra', lessonId: '8.D8' },
  ],
};
