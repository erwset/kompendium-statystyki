/**
 * Lekcja 8.I1 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Python uruchomiony (scipy.stats.ecdf); wydruk w `note` liczony z tych samych stałych.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { DAY, E12, HALF, T12, naiveDropped, naiveLost, pointAt } from './model';

const S = { times: [...T12], events: [...E12] };
const P = pointAt(S, DAY);
const py = (x: number, d: number): string => String(Number(x.toFixed(d)));

export const sheet: CardSheetSpec = {
  words: [
    { name: 'narażeni w dniu t', formula: 'gracze, których obserwacja sięga co najmniej dnia t' },
    { name: 'szansa przetrwania dnia t', formula: '1 − odeszli w dniu t / narażeni w dniu t' },
    { name: 'odsetek przetrwałych do dnia t', formula: 'iloczyn szans przetrwania wszystkich dni z odejściem do dnia t', note: 'Urwany gracz liczy się wśród narażonych do swojego dnia, potem znika; schodka nie robi. Przy remisie najpierw odejście, potem urwanie.' },
    { name: 'mediana przetrwania', formula: `pierwszy dzień, w którym odsetek przetrwałych spada do ${fmtFixed(HALF, 1)} lub niżej` },
    { name: 'błąd (Greenwood)', formula: 'odsetek × pierwiastek z sumy (odeszli / (narażeni × (narażeni − odeszli)))', note: 'Suma po wszystkich dniach z odejściem do dnia t. Przedział log-log zawsze mieści się między 0 a 1.' },
  ],
  symbols: [
    { tex: '\\hat S(t) = \\prod_{t_i \\le t} \\left(1 - \\frac{d_i}{n_i}\\right)', words: 'Ŝ(t) — odsetek przetrwałych do chwili t; d_i — odeszli, n_i — narażeni w chwili t_i; Π — „pomnóż wszystkie” (jak Σ dla dodawania)' },
    { tex: '\\mathrm{SE}\\big(\\hat S(t)\\big) = \\hat S(t)\\sqrt{\\sum_{t_i \\le t} \\frac{d_i}{n_i\\,(n_i - d_i)}}', words: 'błąd Greenwooda: odsetek razy pierwiastek z sumy ułamków po dniach z odejściem' },
  ],
  english: [
    { pl: 'krzywa Kaplana–Meiera', en: 'Kaplan–Meier estimator (product-limit)' },
    { pl: 'narażeni', en: 'risk set (number at risk)' },
    { pl: 'obserwacja urwana', en: 'censored observation' },
    { pl: 'mediana przetrwania', en: 'median survival time' },
    { pl: 'przedział Greenwooda', en: 'Greenwood confidence interval' },
  ],
  python: [
    {
      title: `Kaplan–Meier na ${fmtInt(T12.length)} graczach i dwa arkusze naiwne`,
      code: [
        'import numpy as np',
        'from scipy.stats import ecdf, CensoredData',
        '',
        `dni = np.array([${T12.join(', ')}])`,
        `odszedl = np.array([${E12.join(', ')}], dtype=bool)`,
        '',
        'res = ecdf(CensoredData(uncensored=dni[odszedl], right=dni[~odszedl]))',
        "ci = res.sf.confidence_interval(method='log-log')",
        `s7, lo, hi = (float(f.evaluate(${DAY})) for f in (res.sf, ci.low, ci.high))`,
        'print(round(s7, 3), round(lo, 3), round(hi, 3))',
        '',
        `przetrwal = dni > ${DAY}                                  # obserwacja sięga dalej niż dzień ${DAY}`,
        `print(przetrwal.mean(), przetrwal.sum() / (przetrwal | (odszedl & (dni <= ${DAY}))).sum())`,
      ].join('\n'),
      note: `Wydruk: \`${py(P.survival, 3)} ${py(P.lower, 3)} ${py(P.upper, 3)}\` i \`${py(naiveLost(S).value, 3)} ${py(naiveDropped(S).value, 3)}\` (Kaplan–Meier z przedziałem, potem „urwany = odszedł” i „wyrzuć urwanych”). To samo daje \`lifelines.KaplanMeierFitter().fit(dni, odszedl)\`.`,
    },
  ],
  sql: [
    {
      title: 'Tabela narażonych i krzywa w BigQuery (gracze po premierze buildu)',
      code: [
        'WITH g AS (',
        '  SELECT uzytkownik, MIN(dzien) AS start, MAX(dzien) AS ostatni   -- wszystkie sesje gracza, z każdego buildu',
        '  FROM `projekt.stacja.sesje`',
        '  GROUP BY uzytkownik',
        "  HAVING MIN(dzien) >= DATE '2026-10-19'   -- nowi gracze: pierwsza sesja po premierze buildu 1.5",
        '),',
        'd AS (',
        '  SELECT uzytkownik,',
        "         ostatni < DATE_SUB(DATE '2026-11-18', INTERVAL 7 DAY) AS odszedl,   -- 7 dni bez powrotu = odejście",
        '         DATE_DIFF(ostatni, start, DAY) AS dni   -- urwanego też liczymy do ostatniej sesji: o dniach po niej nic nie wiemy',
        '  FROM g',
        '),',
        't AS (',
        '  SELECT dni, COUNTIF(odszedl) AS odeszli, COUNTIF(NOT odszedl) AS urwani',
        '  FROM d GROUP BY dni',
        '),',
        'r AS (',
        '  SELECT dni, odeszli, urwani,',
        '         SUM(odeszli + urwani) OVER (ORDER BY dni DESC) AS narazeni   -- obserwacja sięga co najmniej tego dnia',
        '  FROM t',
        ')',
        'SELECT dni, narazeni, odeszli,',
        '       EXP(SUM(LN(1 - odeszli / narazeni)) OVER (ORDER BY dni)) AS przetrwanie',
        'FROM r',
        'WHERE odeszli > 0',
        'ORDER BY dni;',
      ].join('\n'),
      note: 'Urwanego liczymy do ostatniej sesji, nie do dnia eksportu. Iloczyn liczymy jako EXP(SUM(LN(…))). Gdy w jakimś dniu odejdą wszyscy narażeni, LN(0) zwraca błąd — taki dzień obsłuż osobno (odsetek = 0). Gracz to `uzytkownik`, nie sesja. Przedział i bootstrap — w Pythonie.',
    },
  ],
  links: [
    { label: 'Obciążenia doboru: cenzurowanie i utrata logów', lessonId: '5.12' },
    { label: 'Rozkład Weibulla: krzywa przetrwania i ryzyko chwilowe', lessonId: '3.14' },
    { label: 'Szansa warunkowa', lessonId: '2.4' },
    { label: 'Test log-rank: porównanie dwóch krzywych', lessonId: '8.I2' },
    { label: 'Czas przebywania z obserwacjami urwanymi', lessonId: '12.6' },
    { label: 'Zachowanie w sesji: powroty i krzywe przetrwania', lessonId: '12.10' },
    { label: 'Jakość danych', lessonId: '12.11' },
  ],
};
