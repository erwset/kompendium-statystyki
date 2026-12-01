/**
 * Lekcja 8.C1 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich (nazwy buildów, tabel) to dane przykładu.
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'różnica', formula: 'czas po − czas przed (osobno dla każdej jednostki)' },
    { name: 'błąd standardowy', formula: 'odchylenie różnic / pierwiastek z liczby par', note: 'Odchylenie różnic liczone przez (liczba par − 1).' },
    { name: 't dla par', formula: 'średnia różnic / (odchylenie różnic / pierwiastek z liczby par)', note: 'Test t dla jednej próby na różnicach, z wartością odniesienia 0.' },
    { name: 'stopnie swobody', formula: 'liczba par − 1' },
    { name: 'przedział', formula: 'średnia różnic ± granica rozkładu t × błąd standardowy' },
    { name: 'd dla różnic', formula: 'średnia różnic / odchylenie różnic', note: 'Mówi, jak stała jest zmiana między jednostkami, nie jak duża. Nie porównuj z d z badań na grupach.' },
    { name: 'd Cohena w skali graczy', formula: 'średnia różnic / odchylenie czasów graczy', note: 'Odchylenie graczy: średnia z odchyleń przed i po.' },
  ],
  symbols: [
    { tex: 't = \\dfrac{\\bar d}{s_d / \\sqrt{n}}', words: 't = średnia różnic / (odchylenie różnic / pierwiastek z liczby par); d̄ („d z kreską”) — średnia różnic, s_d — odchylenie różnic, n — liczba par' },
    { tex: 'd_z = \\dfrac{\\bar d}{s_d}', words: 'd dla różnic = średnia różnic / odchylenie różnic' },
  ],
  english: [
    { pl: 'test t dla par', en: 'paired t-test (dependent-samples t-test)' },
    { pl: 'd dla różnic', en: 'standardized mean change (d_z)' },
    { pl: 'pseudopary', en: 'pseudo-pairing (pseudoreplication)' },
    { pl: 'regresja do średniej', en: 'regression to the mean' },
  ],
  python: [
    {
      title: 'Test t dla par w scipy (najpierw jedna wartość na gracza i tydzień)',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'przed = np.array([16.2, 17.0, 17.8, 18.5, 19.4, 20.1, 20.6, 21.3, 22.4, 23.5, 24.6, 25.8])',
        'po = np.array([15.6, 15.6, 18.0, 17.4, 18.5, 18.3, 20.3, 20.6, 22.8, 22.0, 23.7, 24.8])',
        'r = stats.ttest_rel(po, przed)',
        'print(round(r.statistic, 2), round(r.pvalue, 4))',
        'ci = r.confidence_interval(0.95)',
        'print(round(ci.low, 2), round(ci.high, 2))',
        'print(round(stats.ttest_1samp(po - przed, 0).statistic, 2))  # to samo t',
      ].join('\n'),
      note: 'Wydruk: t = −4,22 i p = 0,0014, potem przedział od −1,22 do −0,38, potem znów t = −4,22. Kolejność (po, przed) daje różnice „po − przed”.',
    },
    {
      title: 'Od sesji do par graczy (i ilu graczy odpadło)',
      code: [
        "g = sesje[sesje.strefa == 'arena'].groupby(['uzytkownik', 'build'])['sredni_czas_klatki_ms'].mean().unstack()",
        "pary = g[['1.4', '1.5']].dropna()",
        "print('odpadło graczy bez pary:', len(g) - len(pary))",
        "r = stats.ttest_rel(pary['1.5'], pary['1.4'])",
      ].join('\n'),
      note: '`sesje` to tabela `sesje`. Jedna wartość na gracza i build; graczy bez pary policz i opisz (pułapka 3).',
    },
  ],
  sql: [
    {
      title: 't dla par w BigQuery (p policz w Pythonie: 2 * scipy.stats.t.sf(abs(t), n - 1))',
      code: [
        'WITH g AS (',
        '  SELECT uzytkownik,',
        "    AVG(IF(build = '1.5', sredni_czas_klatki_ms, NULL))",
        "      - AVG(IF(build = '1.4', sredni_czas_klatki_ms, NULL)) AS d",
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'arena' AND build IN ('1.4', '1.5')",
        '  GROUP BY uzytkownik',
        ')',
        'SELECT',
        '  COUNT(d) AS n,',
        '  AVG(d) AS srednia,',
        '  STDDEV_SAMP(d) AS odchylenie,',
        '  AVG(d) / (STDDEV_SAMP(d) / SQRT(COUNT(d))) AS t',
        'FROM g',
        'WHERE d IS NOT NULL',
      ].join('\n'),
      note: 'Gracz bez sesji w jednym z buildów ma d = NULL i odpada — policz takich graczy osobno.',
    },
  ],
  links: [
    { label: 'Pary kontra grupy', lessonId: '8.C0' },
    { label: 'Test t dla jednej próby', lessonId: '8.A2' },
    { label: 'Wilcoxon dla par', lessonId: '8.C2' },
    { label: 'Permutacyjny dla par', lessonId: '8.C4' },
    { label: 'Przedział z mnożnikiem t', lessonId: '6.6' },
    { label: 'Wielkość efektu', lessonId: '7.5' },
    { label: 'Regresja do średniej', lessonId: '9.7' },
    { label: 'Zagrożenia porównań przed/po', lessonId: '11.4' },
    { label: 'Pary i korekta pomiarem sprzed zmiany', lessonId: '11.13' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
  ],
};
