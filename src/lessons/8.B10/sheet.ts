/**
 * Lekcja 8.B10 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich to dane przykładu z kroków lekcji.
 */
import { fmtFixed } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { Z95 } from './model';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'wspólny odsetek', formula: 'wszystkie sesje z awarią / wszystkie sesje (obie grupy razem)' },
    { name: 'błąd standardowy w świecie bez efektu', formula: 'pierwiastek z (wspólny odsetek × (1 − wspólny odsetek) × (1 / sesje przed + 1 / sesje po))' },
    { name: 'z', formula: '(odsetek przed − odsetek po) / błąd standardowy w świecie bez efektu', note: 'Wartość p: 2 × szansa dzwonu powyżej z (dwie strony).' },
    { name: 'przedział różnicy', formula: `różnica ± ${fmtFixed(Z95, 2)} × pierwiastek z (odsetek przed × (1 − odsetek przed) / sesje przed + odsetek po × (1 − odsetek po) / sesje po)`, note: 'Test bierze błąd ze wspólnego odsetka, przedział — z odsetków osobno.' },
    { name: 'ryzyko względne', formula: 'odsetek po / odsetek przed', note: 'Podaj obok różnicę w punktach procentowych: obie liczby opisują tę samą zmianę.' },
    { name: 'sesji na jedną unikniętą awarię', formula: '1 / (odsetek przed − odsetek po)' },
  ],
  symbols: [
    { tex: '\\bar p = \\dfrac{k_1 + k_2}{n_1 + n_2}', words: 'p z kreską — wspólny odsetek; k — sesje z awarią, n — sesje w grupie' },
    { tex: 'z = \\dfrac{\\hat p_1 - \\hat p_2}{\\sqrt{\\bar p (1 - \\bar p)(1/n_1 + 1/n_2)}}', words: 'z = różnica odsetków / błąd standardowy ze wspólnego odsetka; p z daszkiem — odsetek w grupie' },
    { tex: 'H_0: p_1 = p_2', words: 'hipoteza zerowa: obie grupy mają tę samą szansę awarii' },
  ],
  english: [
    { pl: 'test dwóch odsetków', en: 'two-proportion z-test' },
    { pl: 'wspólny odsetek', en: 'pooled proportion' },
    { pl: 'różnica ryzyk', en: 'risk difference' },
    { pl: 'ryzyko względne', en: 'relative risk (risk ratio)' },
    { pl: 'sesji na jedną unikniętą awarię', en: 'number needed to treat (NNT)' },
  ],
  python: [
    {
      title: 'Test dwóch odsetków w numpy i scipy',
      code: [
        'import numpy as np',
        'from scipy.stats import norm',
        '',
        'k = np.array([420, 360])   # awarie: przed, po',
        'n = np.array([3000, 3000]) # sesje: przed, po',
        'p = k / n',
        'wspolny = k.sum() / n.sum()',
        'se0 = np.sqrt(wspolny * (1 - wspolny) * (1 / n[0] + 1 / n[1]))',
        'z = (p[0] - p[1]) / se0',
        'p_wartosc = 2 * norm.sf(abs(z))',
        'se_roz = np.sqrt((p * (1 - p) / n).sum())',
        'lo, hi = (p[0] - p[1]) + np.array([-1, 1]) * norm.ppf(0.975) * se_roz',
        'print(round(z, 2), round(p_wartosc, 3))',
        'print(round(lo * 100, 2), round(hi * 100, 2))',
        'print(round(p[1] / p[0], 2))',
      ].join('\n'),
      note: 'Wydruk w trzech wierszach (Python pisze kropkę dziesiętną): z = 2,3 i p = 0,021; przedział od 0,3 do 3,7 punktu procentowego; ryzyko względne 0,86.',
    },
    {
      title: 'To samo w statsmodels',
      code: [
        'from statsmodels.stats.proportion import proportions_ztest, confint_proportions_2indep',
        '',
        'z, p = proportions_ztest([420, 360], [3000, 3000])',
        "lo, hi = confint_proportions_2indep(420, 3000, 360, 3000, compare='diff', method='wald')",
      ].join('\n'),
      note: "proportions_ztest liczy błąd ze wspólnego odsetka (z ≈ 2,30, p ≈ 0,021). method='newcombe' daje przedział różnicy oparty na przedziałach Wilsona.",
    },
  ],
  sql: [
    {
      title: 'Odsetki awarii przed i po buildzie (Arena, średni sprzęt)',
      code: [
        'SELECT',
        '  build,',
        '  COUNT(*) AS n,',
        '  COUNTIF(awaria) AS k,',
        '  AVG(CAST(awaria AS INT64)) AS odsetek',
        'FROM `projekt.stacja.sesje`',
        "WHERE strefa = 'arena'",
        '  AND klasa_sprzetu = 1  -- 0 słaby, 1 średni, 2 mocny',
        "  AND build IN ('1.6', '1.7')",
        'GROUP BY build;',
      ].join('\n'),
    },
    {
      title: 'z w zapytaniu (p policz w Pythonie: 2 * norm.sf(abs(z)))',
      code: [
        'WITH g AS (',
        '  SELECT build, COUNT(*) AS n, COUNTIF(awaria) AS k',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'arena' AND klasa_sprzetu = 1 AND build IN ('1.6', '1.7')",
        '  GROUP BY build',
        ')',
        'SELECT',
        '  (a.k / a.n - b.k / b.n)',
        '    / SQRT(((a.k + b.k) / (a.n + b.n)) * (1 - (a.k + b.k) / (a.n + b.n)) * (1 / a.n + 1 / b.n)) AS z',
        'FROM g AS a, g AS b',
        "WHERE a.build = '1.6' AND b.build = '1.7';",
      ].join('\n'),
      note: 'Gdy gracze mają wiele sesji, najpierw sprawdź `COUNT(DISTINCT uzytkownik)` obok `COUNT(DISTINCT sesja_id)`; przy wielu sesjach na gracza licz po graczach (GROUP BY uzytkownik) albo bootstrapem grupowym.',
    },
  ],
  links: [
    { label: 'Punkty procentowe i odsetki', lessonId: '1.12' },
    { label: 'Efekt składu (paradoks Simpsona)', lessonId: '1.14' },
    { label: 'Próbkowanie grupowe i efekt schematu', lessonId: '5.8' },
    { label: 'Błąd standardowy', lessonId: '6.2' },
    { label: 'Przedziały dla odsetka i różnicy', lessonId: '6.6' },
    { label: 'Bootstrap dla danych zależnych', lessonId: '6.9' },
    { label: 'Wielkość efektu', lessonId: '7.5' },
    { label: 'Test i przedział', lessonId: '7.6' },
    { label: 'Test z dla odsetka', lessonId: '8.A6' },
    { label: 'Test chi-kwadrat 2×2', lessonId: '8.B11' },
    { label: 'Test dokładny Fishera', lessonId: '8.B12' },
    { label: 'Test ilorazu temp Poissona', lessonId: '8.B13' },
    { label: 'Zagrożenia porównań przed/po', lessonId: '11.4' },
  ],
};
