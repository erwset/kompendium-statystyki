/** Ściąga 9.9: wzory słowne, symbole, PL–EN, Python (statsmodels) i SQL (BigQuery). Bez C#. */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { COEF, COEF_HI, COEF_LO, D_COEF, D_RATIO, D_SE, GROUP_A, GROUP_B, RATE_A, RATE_B, RATE_RATIO, RATIO_HI, RATIO_LO, SE, Z95 } from './model';

const IMPORTS = 'import numpy as np\nimport pandas as pd\nimport statsmodels.api as sm\nimport statsmodels.formula.api as smf\n\n';
const DATA =
  'rng = np.random.default_rng(%SEED%)\nn = 200\n' +
  'minuty = np.r_[10 * np.exp(0.5 * rng.standard_normal(n)),\n               15 * np.exp(0.5 * rng.standard_normal(n))].round(1)\n' +
  'build15 = np.r_[np.zeros(n), np.ones(n)]          # 0 = build 1.4, 1 = build 1.5\n';
const SQL_SESSIONS =
  'WITH s AS (\n  SELECT\n    se.sesja_id,\n    se.build,\n    se.dlugosc_min AS minuty,\n    COUNTIF(z.typ = \'przyciecie\') AS przyciecia  -- sesja bez zdarzeń daje 0\n' +
  '  FROM `projekt.stacja.sesje` AS se\n  LEFT JOIN `projekt.stacja.zdarzenia` AS z USING (sesja_id)\n  WHERE se.build IN (\'1.4\', \'1.5\') AND se.dlugosc_min > 0\n  GROUP BY se.sesja_id, se.build, se.dlugosc_min\n),\n' +
  'g AS (\n  SELECT\n    build,\n    SUM(przyciecia) AS zdarzenia,\n    SUM(minuty) AS minuty,\n    SUM(przyciecia) / SUM(minuty) AS tempo\n  FROM s\n  GROUP BY build\n)';

export const sheet: Sheet = {
  words: [
    { name: 'tempo', formula: 'liczba zdarzeń / czas obserwacji', note: `Na przykład ${fmtInt(GROUP_A.cuts)} / ${fmtInt(GROUP_A.minutes)} = ${fmtFixed(RATE_A, 2)} przycięcia na minutę.` },
    { name: 'ln(oczekiwana liczba zdarzeń)', formula: 'ln(czas obserwacji) + przesunięcie + współczynnik × kolumna', note: 'Model Poissona. Składnik ln(czas obserwacji) ma mnożnik 1 na sztywno (składnik czasu obserwacji).' },
    { name: 'iloraz temp', formula: 'e^współczynnik', note: `Mnożnik tempa przy kolumnie większej o 1. Przykład z lekcji: e^${fmtFixed(COEF, D_COEF)} = ${fmtFixed(RATE_RATIO, D_RATIO)}, czyli tempo ${fmtFixed(RATE_B, 2)} zamiast ${fmtFixed(RATE_A, 2)}.` },
    { name: 'błąd standardowy ln(ilorazu temp) dla dwóch grup', formula: '√(1 / zdarzenia grupy A + 1 / zdarzenia grupy B)', note: `Liczą się zdarzenia, nie sesje: √(1 / ${fmtInt(GROUP_A.cuts)} + 1 / ${fmtInt(GROUP_B.cuts)}) = ${fmtFixed(SE, D_SE)}.` },
    { name: 'przedział 95% dla ilorazu temp', formula: 'e^(współczynnik ± 1,96 × błąd standardowy)', note: `W lekcji: od ${fmtFixed(RATIO_LO, D_RATIO)} do ${fmtFixed(RATIO_HI, D_RATIO)} (logarytm od ${fmtFixed(COEF_LO, D_COEF)} do ${fmtFixed(COEF_HI, D_COEF)}, mnożnik ${fmtFixed(Z95, 2)}).` },
    { name: 'wskaźnik rozproszenia wokół modelu', formula: 'suma (zliczenie − przewidywanie)² / przewidywanie / (liczba sesji − liczba współczynników)', note: 'Około 1 dla Poissona. Przy większej wartości poszerz błędy standardowe razy pierwiastek ze wskaźnika.' },
  ],
  symbols: [
    { tex: '\\log \\mu_i = \\log t_i + b_0 + b_1 x_i', words: 'logarytm oczekiwanego zliczenia = logarytm czasu obserwacji + przesunięcie + współczynnik × kolumna; μ (mi) to oczekiwane zliczenie sesji i, t to czas obserwacji sesji i' },
    { tex: 'y_i \\sim \\mathrm{Poisson}(\\mu_i)', words: 'zliczenie sesji i ma rozkład Poissona o średniej μ (mi)' },
    { tex: 'g(\\mu_i) = b_0 + b_1 x_{1i} + b_2 x_{2i} + \\dots', words: 'funkcja łącząca g zamienia średnią wyniku w sumę przesunięcia i współczynników × kolumny; g to brak zmian (regresja liniowa), logarytm kursu (logistyczna) albo logarytm (Poissona)' },
  ],
  english: [
    { pl: 'regresja Poissona', en: 'Poisson regression' },
    { pl: 'składnik czasu obserwacji', en: 'offset (log exposure)' },
    { pl: 'uogólniony model liniowy', en: 'generalized linear model (GLM)' },
    { pl: 'funkcja łącząca', en: 'link function' },
    { pl: 'iloraz temp', en: 'incidence rate ratio (IRR)' },
    { pl: 'rozproszenie', en: 'dispersion' },
    { pl: 'model ujemny dwumianowy', en: 'negative binomial regression' },
    { pl: 'poprawka na rozproszenie', en: 'quasi-Poisson' },
  ],
  python: [
    {
      title: 'Regresja Poissona z czasem obserwacji: iloraz temp buildu (statsmodels)',
      code: IMPORTS + DATA.replace('%SEED%', '11') +
        'tempo = np.where(build15 == 1, 0.20, 0.24)       # prawdziwe tempo na minutę\nprzyciecia = rng.poisson(tempo * minuty)\n' +
        'df = pd.DataFrame({"build15": build15, "minuty": minuty, "przyciecia": przyciecia})\n\n' +
        'fit = smf.glm("przyciecia ~ build15", df, family=sm.families.Poisson(),\n              offset=np.log(df.minuty)).fit()\n' +
        'print(np.exp(fit.params["build15"]).round(3),\n      np.exp(fit.conf_int().loc["build15"]).round(3).tolist(),\n      round(fit.pearson_chi2 / fit.df_resid, 2))',
      note: `Wydruk: \`0.841 [0.752, 0.941] 1.03\`: iloraz temp buildu, jego przedział 95% i wskaźnik rozproszenia (blisko 1, więc przedział jest wiarygodny). Prawdziwy iloraz w symulacji to ${fmtFixed(RATE_RATIO, 2)}. Przy własnych danych zamiast symulacji wczytaj kolumny \`build15\`, \`minuty\`, \`przyciecia\`.`,
    },
    {
      title: 'Nadmierna zmienność: rozproszenie i poprawka (quasi-Poisson)',
      code: IMPORTS + DATA.replace('%SEED%', '1') +
        'mnoznik = rng.gamma(1.0, 1.0, size=2 * n)         # każda sesja ma własną płynność (średnia 1, odchylenie 1)\nprzyciecia = rng.poisson(0.24 * minuty * mnoznik)   # build NIE ma wpływu\n' +
        'df = pd.DataFrame({"build15": build15, "minuty": minuty, "przyciecia": przyciecia})\n\n' +
        'model = smf.glm("przyciecia ~ build15", df, family=sm.families.Poisson(), offset=np.log(df.minuty))\nfit = model.fit()\nfit_x2 = model.fit(scale="X2")                      # błędy razy pierwiastek z rozproszenia\n' +
        'print(round(fit.pearson_chi2 / fit.df_resid, 2), round(fit.bse["build15"], 3), round(fit_x2.bse["build15"], 3))',
      note: 'Wydruk: `4.17 0.058 0.118`. Rozproszenie 4,17 zamiast ok. 1: zwykły błąd standardowy (0,058) jest za mały, po poprawce wynosi 0,118, czyli dwa razy więcej (pierwiastek z 4,17 to ok. 2,04). Bez poprawki współczynnik buildu wygląda na istotny, z poprawką już nie, choć w tych danych build nic nie zmienia.',
    },
    {
      title: 'Model ujemny dwumianowy jako inne lekarstwo na rozproszenie',
      code: IMPORTS.replace('import statsmodels.api as sm\n', '') +
        '# df jak w poprzednim fragmencie (kolumny build15, minuty, przyciecia)\nfit_nb = smf.negativebinomial("przyciecia ~ build15", df, offset=np.log(df.minuty)).fit()\nprint(fit_nb.summary())',
      note: 'Wiersz `alpha` w podsumowaniu mierzy nadmierną zmienność (0 = czysty Poisson). Współczynnik `build15` czyta się tak samo: `numpy.exp` daje iloraz temp.',
    },
  ],
  sql: [
    {
      title: 'Tempo przycięć i przedział dla ilorazu temp (BigQuery nie ma regresji Poissona)',
      code: `${SQL_SESSIONS}\nSELECT\n  b.tempo / a.tempo AS iloraz_temp,\n  EXP(LN(b.tempo / a.tempo) - 1.96 * SQRT(1 / a.zdarzenia + 1 / b.zdarzenia)) AS dolna,\n  EXP(LN(b.tempo / a.tempo) + 1.96 * SQRT(1 / a.zdarzenia + 1 / b.zdarzenia)) AS gorna\nFROM g AS a\nCROSS JOIN g AS b\nWHERE a.build = '1.4' AND b.build = '1.5';`,
      note: 'Przycięcia liczone z tabeli `zdarzenia` (typ „przyciecie”); `LEFT JOIN` zostawia sesje bez przycięć z zerem. Wzór na błąd to √(1 / zdarzenia A + 1 / zdarzenia B), a 1,96 to mnożnik przedziału 95%. Model z wieloma kolumnami (na przykład sprzęt) policz w Pythonie na zagregowanych danych.',
    },
    {
      title: 'Wskaźnik rozproszenia w każdym buildzie',
      code: `${SQL_SESSIONS}\nSELECT\n  s.build,\n  SUM(POW(s.przyciecia - g.tempo * s.minuty, 2) / (g.tempo * s.minuty)) / (COUNT(*) - 1) AS rozproszenie\nFROM s\nJOIN g USING (build)\nGROUP BY s.build;`,
      note: 'Około 1 oznacza zachowanie jak w Poissonie; wyraźnie więcej to nadmierna zmienność, wtedy przedział z poprzedniego zapytania poszerz razy pierwiastek z rozproszenia. Sesje o zerowej długości dałyby dzielenie przez zero, dlatego zapytanie je pomija (`dlugosc_min > 0`, w obu zapytaniach).',
    },
  ],
  links: [
    { label: 'Tempo i czas obserwacji', lessonId: '1.12' },
    { label: 'Rozkład Poissona i nadmierna zmienność', lessonId: '3.5' },
    { label: 'Przekształcenia i zera', lessonId: '3.20' },
    { label: 'Wiarygodność', lessonId: '6.10' },
    { label: 'Niepewność ilorazu', lessonId: '6.13' },
    { label: 'Test tempa Poissona', lessonId: '8.A7' },
    { label: 'Iloraz temp Poissona', lessonId: '8.B13' },
    { label: 'Regresja logistyczna', lessonId: '9.8' },
    { label: 'Modele wielopoziomowe', lessonId: '9.11' },
  ],
};
