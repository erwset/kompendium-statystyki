/**
 * Lekcja 8.C4 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python uruchomiony (scipy 1.x); wydruki w `note`. SQL w dialekcie BigQuery.
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { DIRTY_RESULTS, LAYOUTS, N, TRIM, detailsOf } from './model';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'różnica', formula: 'po − przed (osobno dla każdej jednostki)' },
    { name: 'świat bez efektu (odwracanie znaków)', formula: 'każda różnica niezależnie, z szansą ½, zostaje albo zmienia znak' },
    { name: 'liczba układów znaków', formula: '2 × 2 × … × 2 = 2 do potęgi liczba par', note: `Przy ${fmtCountCase(N, 'parze', 'parach')} ${fmtInt(LAYOUTS)} układów — można przejść wszystkie.` },
    { name: 'p dokładne', formula: 'liczba układów co najmniej tak skrajnych / 2 do potęgi liczba par' },
    { name: 'p z losowania', formula: '(liczba co najmniej tak skrajnych + 1) / (liczba odwróceń + 1)' },
    { name: `średnia ucinana ${fmtPct(TRIM)}`, formula: `średnia po odrzuceniu ${fmtPct(TRIM)} najmniejszych i ${fmtPct(TRIM)} największych różnic`, note: `Odrzucamy z każdego końca część całkowitą z ${fmtNum(TRIM, 1)} × liczba par.` },
  ],
  symbols: [
    { tex: 'T^{*} = T(s_1 d_1, \\ldots, s_n d_n)', words: 'T z gwiazdką — wybrana miara T policzona na różnicach d po odwróceniu znaków; n — liczba par' },
    { tex: 's_i = \\pm 1', words: 's i — losowy znak dla pary i: plus albo minus jeden, każdy z szansą ½' },
  ],
  english: [
    { pl: 'test permutacyjny dla par', en: 'paired permutation test (sign-flip test)' },
    { pl: 'odwracanie znaków', en: 'sign-flipping' },
    { pl: 'średnia ucinana', en: 'trimmed mean' },
    { pl: 'wszystkie układy (test dokładny)', en: 'exact enumeration' },
  ],
  python: [
    {
      title: `Dokładnie: wszystkie układy znaków, miara średnia ucinana ${fmtPct(TRIM)}`,
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'd = np.array([-0.6, -1.4, 0.2, -1.1, -0.9, -1.8, -0.3, -0.7, 5.7, -1.5, -0.9, -1.0])  # po − przed',
        '',
        'def ucinana(x, axis=-1):',
        '    return stats.trim_mean(x, 0.2, axis=axis)',
        '',
        "wynik = stats.permutation_test((d,), ucinana, permutation_type='samples',",
        '                               n_resamples=np.inf, vectorized=True)  # np.inf = wszystkie 2^12 układów',
        'print(round(wynik.statistic, 4), round(wynik.pvalue, 4))',
      ].join('\n'),
      note: `Wynik: miara ${fmtNum(DIRTY_RESULTS.ucinana.statistic, 4)}, p = ${fmtFixed(DIRTY_RESULTS.ucinana.pValue, 3)} (${fmtInt(detailsOf(DIRTY_RESULTS.ucinana).extreme)} / ${fmtInt(LAYOUTS)}). Dla jednej próby permutation_type='samples' odwraca znaki.`,
    },
    {
      title: 'Ręcznie: losowe odwrócenia znaków',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'd = np.array([-0.6, -1.4, 0.2, -1.1, -0.9, -1.8, -0.3, -0.7, 5.7, -1.5, -0.9, -1.0])',
        'rng = np.random.default_rng(1)',
        'B = 9999',
        't_obs = stats.trim_mean(d, 0.2)',
        's = rng.choice([-1, 1], size=(B, d.size))      # losowe znaki: wiersz = jeden świat sceptyka',
        'T = stats.trim_mean(s * d, 0.2, axis=1)',
        'skrajne = (np.abs(T) >= abs(t_obs) - 1e-9).sum()',
        'p = (skrajne + 1) / (B + 1)',
        'print(skrajne, round(p, 4))',
      ].join('\n'),
      note: 'Przy ziarnie 1: 228 skrajnych, p = 0,0229 (dokładnie: 0,0220). Tolerancja 1e-9 chroni remisy wartości miary.',
    },
  ],
  sql: [
    {
      title: 'Różnica po − przed na gracza (tabela tymczasowa)',
      code: [
        '-- jeden wiersz = gracz z sesjami w obu buildach',
        'CREATE TEMP TABLE pary AS',
        'SELECT uzytkownik,',
        "       AVG(IF(build = '1.5', sredni_czas_klatki_ms, NULL))",
        "     - AVG(IF(build = '1.4', sredni_czas_klatki_ms, NULL)) AS d",
        'FROM `projekt.stacja.sesje`',
        "WHERE strefa = 'arena' AND build IN ('1.4', '1.5')",
        'GROUP BY uzytkownik',
        'HAVING COUNT(DISTINCT build) = 2;',
      ].join('\n'),
    },
    {
      title: 'Losowe odwrócenia w czystym SQL (miara: średnia)',
      code: [
        '-- 9 999 światów sceptyka: każdą różnicę odwracamy z szansą ½',
        'WITH swiaty AS (',
        '  SELECT k, AVG(IF(RAND() < 0.5, -d, d)) AS m',
        '  FROM pary, UNNEST(GENERATE_ARRAY(1, 9999)) AS k',
        '  GROUP BY k',
        '),',
        'obs AS (SELECT AVG(d) AS m FROM pary)',
        'SELECT (COUNTIF(ABS(swiaty.m) >= ABS(obs.m)) + 1) / (COUNT(*) + 1) AS p',
        'FROM swiaty CROSS JOIN obs;',
      ].join('\n'),
      note: 'Koszt rośnie z liczbą par × liczbą odwróceń; dla dużych tabel i innych miar licz w Pythonie (zob. 7.1).',
    },
  ],
  links: [
    { label: 'Test permutacyjny', lessonId: '7.1' },
    { label: 'Test permutacyjny dwóch grup, wybór miary', lessonId: '8.B1' },
    { label: 'Test t dla par', lessonId: '8.C1' },
    { label: 'Wilcoxon dla par', lessonId: '8.C2' },
    { label: 'Mediana i średnia ucinana', lessonId: '1.3' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Zagrożenia porównań przed/po', lessonId: '11.4' },
    { label: 'Wdrożenia, z których da się wnioskować', lessonId: '11.15' },
  ],
};
