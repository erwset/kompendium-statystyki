/**
 * Lekcja 8.A2 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; dane w Pythonie to 9 sesji Holu z lekcji (wydruk sprawdzony w scipy).
 */
import type { CardSheetSpec } from '../../engine/testCard';
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { HOL, LEVEL, REFERENCE, critAt } from './model';

const DF = HOL.length - 1;
const CRIT = critAt(HOL.length);
const HALF_TAIL = fmtPct((1 - LEVEL) / 2, 1);

const py = (x: number): string => String(x);

export const sheet: CardSheetSpec = {
  words: [
    { name: 'odchylenie z próby', formula: 'pierwiastek z (suma kwadratów odchyleń od średniej / (liczba sesji − 1))' },
    { name: 'błąd standardowy', formula: 'odchylenie z próby / pierwiastek z liczby sesji' },
    { name: 't', formula: '(średnia − wartość odniesienia) / błąd standardowy', note: 'Ten sam wzór co w teście z, tylko odchylenie pochodzi z tych samych danych.' },
    { name: 'stopnie swobody', formula: 'liczba sesji − 1' },
    { name: 'wartość p', formula: 'pole rozkładu t (liczba sesji − 1 stopni swobody) dalej niż |t| od zera, po obu stronach' },
    { name: 'przedział', formula: 'średnia ± mnożnik t × odchylenie z próby / pierwiastek z liczby sesji', note: `Mnożnik t to granica, za którą zostaje ${HALF_TAIL} rozkładu t z każdej strony (przy ${fmtInt(DF)} stopniach: ${fmtFixed(CRIT, 3)}).` },
  ],
  symbols: [
    { tex: 't = \\dfrac{\\bar x - \\mu_0}{s / \\sqrt{n}}', words: 't = (średnia − wartość odniesienia) / (odchylenie z próby / pierwiastek z liczby sesji); x̄ — średnia, μ₀ — wartość odniesienia, s — odchylenie z próby, n — liczba sesji' },
    { tex: 't_{n-1}', words: 'rozkład t o (liczba sesji − 1) stopniach swobody' },
    { tex: `t_{0{,}975;\\,${DF}} = ${fmtFixed(CRIT, 3).replace(',', '{,}')}`, words: `granica, za którą zostaje ${HALF_TAIL} rozkładu t o ${fmtInt(DF)} stopniach swobody` },
  ],
  english: [
    { pl: 'test t dla jednej próby', en: 'one-sample t-test' },
    { pl: 'odchylenie z próby', en: 'sample standard deviation' },
    { pl: 'stopnie swobody', en: 'degrees of freedom' },
    { pl: 'mnożnik t', en: 't critical value' },
    { pl: 'pseudoreplikacja', en: 'pseudoreplication' },
  ],
  python: [
    {
      title: 'Test t dla jednej próby w scipy',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        `czas_ms = np.array([${HOL.map(py).join(', ')}])`,
        `r = stats.ttest_1samp(czas_ms, popmean=${py(REFERENCE)})`,
        'print(round(r.statistic, 2), round(r.pvalue, 3))',
        'ci = r.confidence_interval(0.95)',
        'print(round(ci.low, 2), round(ci.high, 2))',
        'print(round(stats.t.ppf(0.975, df=len(czas_ms) - 1), 3))',
      ].join('\n'),
      note: `Wydruk: \`2.0 0.081\`, \`12.35 14.65\`, \`2.306\` (mnożnik t przy ${fmtInt(DF)} stopniach swobody).`,
    },
    {
      title: 'Jednostronnie: czy Hol zwolnił?',
      code: `r = stats.ttest_1samp(czas_ms, popmean=${py(REFERENCE)}, alternative='greater')\nprint(round(r.pvalue, 3))`,
      note: 'Wydruk: `0.04`. Stronę testu wybieramy przed zobaczeniem danych (zob. 7.4).',
    },
    {
      title: 'Najpierw jedna wartość na sesję',
      code: [
        "sesje = klatki.groupby('sesja_id')['czas_klatki_ms'].mean()",
        `r = stats.ttest_1samp(sesje, popmean=${py(REFERENCE)})`,
      ].join('\n'),
      note: 'Test na surowych klatkach udawałby tysiące niezależnych obserwacji (pseudoreplikacja).',
    },
  ],
  sql: [
    {
      title: 't dla sesji Holu w BigQuery (p policz w Pythonie: 2 * scipy.stats.t.sf(abs(t), n - 1))',
      code: [
        'SELECT',
        '  COUNT(*) AS n,',
        '  AVG(x) AS srednia,',
        '  STDDEV_SAMP(x) AS odchylenie,',
        `  (AVG(x) - ${py(REFERENCE)}) / (STDDEV_SAMP(x) / SQRT(COUNT(*))) AS t`,
        'FROM (',
        '  SELECT k.sesja_id, AVG(k.czas_klatki_ms) AS x',
        '  FROM `projekt.stacja.klatki` AS k',
        '  JOIN `projekt.stacja.sesje` AS s USING (sesja_id)',
        "  WHERE s.strefa = 'hol' AND s.build = '1.5'",
        '    AND s.klasa_sprzetu = 1  -- 0 słaby, 1 średni, 2 mocny',
        '  GROUP BY k.sesja_id',
        ')',
      ].join('\n'),
      note: 'Podzapytanie robi z klatek sesje; STDDEV_SAMP dzieli przez (liczba sesji − 1).',
    },
  ],
  links: [
    { label: 'Odchylenie z próby i dzielnik n − 1', lessonId: '1.5' },
    { label: 'Rozkład t i stopnie swobody', lessonId: '3.16' },
    { label: 'Przedział z mnożnikiem t', lessonId: '6.6' },
    { label: 'Bootstrap', lessonId: '6.8' },
    { label: 'Bootstrap grupowy i jednostka losowania', lessonId: '6.9' },
    { label: 'Test a przedział', lessonId: '7.6' },
    { label: 'Założenia testów', lessonId: '7.11' },
    { label: 'Brak dowodu zmiany a dowód braku', lessonId: '7.12' },
    { label: 'Test z (znany rozrzut)', lessonId: '8.A1' },
    { label: 'Test Wilcoxona rangowanych znaków', lessonId: '8.A4' },
    { label: 'Test t Welcha (dwie grupy)', lessonId: '8.B3' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
  ],
};
