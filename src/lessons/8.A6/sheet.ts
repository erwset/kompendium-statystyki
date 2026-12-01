/**
 * Lekcja 8.A6 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania (Python uruchomiony); liczby w nim (400 wejść, 102 przycięcia, 30%) to dane przykładu.
 */
import { fmtNum } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { MIN_EXPECTED } from './model';

const minE = fmtNum(MIN_EXPECTED);
const half = fmtNum(0.5, 1);

export const sheet: CardSheetSpec = {
  words: [
    { name: 'błąd standardowy (świat bez efektu)', formula: 'pierwiastek z (wartość odniesienia × (1 − wartość odniesienia) / n)', note: 'n to liczba wejść (sesji). Rozrzut bierzemy z wartości odniesienia, nie z wyniku.' },
    { name: 'z', formula: '(odsetek − wartość odniesienia) / błąd standardowy' },
    { name: 'reguła dzwonu', formula: `n × wartość odniesienia ≥ ${minE} oraz n × (1 − wartość odniesienia) ≥ ${minE}`, note: 'Liczy się liczba zdarzeń, nie liczba wierszy. Poniżej progu użyj testu dokładnego.' },
    { name: 'z z poprawką na ciągłość', formula: `(|odsetek − wartość odniesienia| − ${half} / n) / błąd standardowy`, note: 'Licznik pomniejszony o pół wejścia podzielone przez n; znak różnicy zostaje.' },
  ],
  symbols: [
    { tex: 'z = \\frac{\\hat{p} - p_0}{\\sqrt{p_0 (1 - p_0) / n}}', words: 'p̂ („p z daszkiem”) to odsetek z próby, p₀ („p zero”) to wartość odniesienia, n to liczba wejść' },
  ],
  english: [
    { pl: 'test z dla odsetka', en: 'one-proportion z-test' },
    { pl: 'poprawka na ciągłość', en: 'continuity correction' },
    { pl: `reguła ${minE} sukcesów i ${minE} porażek`, en: 'success–failure condition' },
    { pl: 'błąd standardowy', en: 'standard error' },
    { pl: 'wartość odniesienia', en: 'reference value' },
    { pl: 'test dokładny', en: 'exact test' },
  ],
  python: [
    {
      title: 'Test z dla odsetka i test dokładny',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'k, n, p0 = 102, 400, 0.3',
        'se = np.sqrt(p0 * (1 - p0) / n)',
        'z = (k / n - p0) / se',
        'p_dzwon = 2 * stats.norm.sf(abs(z))',
        'p_dokladne = stats.binomtest(k, n, p0).pvalue',
        'print(round(se, 5), round(z, 2), round(p_dzwon, 4), round(p_dokladne, 4))',
      ].join('\n'),
      note: 'Wynik: błąd standardowy 0,02291, z = −1,96, p z dzwonu 0,0495, p dokładne 0,0496. W statsmodels `proportions_ztest(k, n, value=p0, prop_var=p0)` liczy to samo z; bez `prop_var` błąd standardowy jest liczony z wyniku (pułapka 2).',
    },
    {
      title: 'Poprawka na ciągłość i reguła dzwonu',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'k, n, p0 = 102, 400, 0.3',
        'se = np.sqrt(p0 * (1 - p0) / n)',
        'z_c = np.sign(k / n - p0) * (abs(k / n - p0) - 0.5 / n) / se',
        'print(round(z_c, 2), round(2 * stats.norm.sf(abs(z_c)), 4))',
        'print(n * p0 >= 10 and n * (1 - p0) >= 10)',
      ].join('\n'),
      note: 'Wynik: z z poprawką −1,91, p 0,0562, a reguła dzwonu jest spełniona (True).',
    },
    {
      title: 'Rzadkie zdarzenie: dzwon kontra test dokładny',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'k, n, p0 = 5, 200, 0.01',
        'z = (k / n - p0) / np.sqrt(p0 * (1 - p0) / n)',
        'print(round(z, 2), round(2 * stats.norm.sf(abs(z)), 4), round(stats.binomtest(k, n, p0).pvalue, 4))',
        'print(n * p0 >= 10 and n * (1 - p0) >= 10, n * p0)',
      ].join('\n'),
      note: 'Wynik: z = 2,13, p z dzwonu 0,033, p dokładne 0,0517; reguła dzwonu nie jest spełniona (False), spodziewane błędy: 2,0.',
    },
  ],
  sql: [
    {
      title: 'Wejścia, przycięcia i z w BigQuery (jedno wejście na sesję)',
      code: [
        'WITH jedno_wejscie AS (',
        '  SELECT',
        '    z.sesja_id,',
        "    ARRAY_AGG(z.typ = 'wejscie_tunel_przyciete'",
        '              ORDER BY FARM_FINGERPRINT(CAST(z.czas AS STRING)) LIMIT 1)[OFFSET(0)] AS przyciecie',
        '  FROM `projekt.stacja.zdarzenia` AS z',
        '  JOIN `projekt.stacja.sesje` AS s USING (sesja_id)',
        "  WHERE z.typ IN ('wejscie_tunel_gladkie', 'wejscie_tunel_przyciete')",
        "    AND s.build = '1.5'",
        '  GROUP BY z.sesja_id',
        ')',
        'SELECT',
        '  COUNT(*) AS n,',
        '  COUNTIF(przyciecie) AS k,',
        '  (COUNTIF(przyciecie) / COUNT(*) - 0.3) / SQRT(0.3 * 0.7 / COUNT(*)) AS z,',
        '  COUNT(*) * 0.3 >= 10 AND COUNT(*) * 0.7 >= 10 AS dzwon_ok',
        'FROM jedno_wejscie;',
      ].join('\n'),
      note: `Z każdej sesji bierzemy jedno wejście wybrane losowo (odcisk czasu zamiast pierwszego z brzegu), żeby wejścia były niezależne. Kolumna dzwon_ok pilnuje reguły ${minE} / ${minE}. Wartość p z z policz w Pythonie (norm.sf) albo test dokładny przez binomtest.`,
    },
  ],
  links: [
    { label: 'Poprawka na ciągłość', lessonId: '3.19' },
    { label: 'Reguła trzech', lessonId: '5.10' },
    { label: 'Błąd standardowy odsetka', lessonId: '6.2' },
    { label: 'Przedział Wilsona', lessonId: '6.6' },
    { label: 'Test z', lessonId: '8.A1' },
    { label: 'Test dwumianowy dokładny', lessonId: '8.A5' },
    { label: 'Test dwóch odsetków', lessonId: '8.B10' },
  ],
};
