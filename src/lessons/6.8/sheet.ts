/**
 * Lekcja 6.8 — ściąga: wzory słowne, symbole, terminy PL–EN, Python, SQL (BigQuery), odnośniki.
 *
 * Kod Python uruchomiono w tej postaci (numpy, scipy 1.18, ziarno 8); wyniki z uruchomienia stoją w PY_RUN.
 * SQL przejrzany pod składnię BigQuery (tabela części 6 `projekt.stacja.sesje`: `strefa`, `dzien`,
 * `dlugosc_min`), nieuruchamiany.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { B, LEVEL, LONG_MIN, N, PCT, missChance } from './model';
import { MEASURE_TEXT } from './scene';

const TAIL = (100 - LEVEL) / 2;
const code = (x: number): string => String(Math.round(x * 1000) / 1000);
/** Losowań w wersji SQL (tabela robocza rośnie jak losowania × sesje). */
const SQL_B = 2000;

/** Wynik uruchomienia kodu Python (ziarno 8) — tego nie da się policzyć w TypeScripcie. */
const PY_RUN = { median: 10.6, lo: 7.1, hi: 15.85, se: 1.93, sdManual: 1.98, p90: 44.79, p90lo: 26.24, p90hi: 48.5 };

const PY_SCIPY =
  'import numpy as np\n' +
  'from scipy import stats\n\n' +
  'rng = np.random.default_rng(8)\n' +
  `# ${fmtInt(N)} długości sesji Tarasu (min); w pracy: kolumna dlugosc_min z jednego dnia\n` +
  `x = np.round(12 * np.exp(0.9 * rng.standard_normal(${N})), 1)\n\n` +
  `wynik = stats.bootstrap((x,), np.median, n_resamples=${B}, method='percentile', random_state=rng)\n` +
  'print("mediana próby:", round(np.median(x), 2))\n' +
  `print("${LEVEL}% przedział:", np.round(wynik.confidence_interval, 2))\n` +
  'print("odchylenie wyników:", round(wynik.standard_error, 2))';

const PY_MANUAL =
  `idx = rng.integers(0, len(x), size=(${B}, len(x)))  # ${fmtInt(B)} losowań po ${N} numerów sesji\n` +
  `wyniki = ${MEASURE_TEXT.median.code}                     # linijka „policz”\n` +
  `print("ręcznie:", np.percentile(wyniki, [${code(TAIL)}, ${code(100 - TAIL)}]), round(wyniki.std(ddof=1), 2))\n\n` +
  `wyniki_p90 = ${MEASURE_TEXT.p90.code}         # p${PCT}: zmieniona tylko linijka „policz”\n` +
  `print("p${PCT} próby:", round(np.percentile(x, ${PCT}), 2), "przedział:", np.round(np.percentile(wyniki_p90, [${code(TAIL)}, ${code(100 - TAIL)}]), 2))`;

const SQL =
  `-- bootstrap mediany długości sesji Tarasu z jednego dnia: ${fmtInt(SQL_B)} losowań\n` +
  'WITH sesje AS (\n' +
  '  SELECT dlugosc_min, ROW_NUMBER() OVER (ORDER BY sesja_id) AS nr\n' +
  '  FROM `projekt.stacja.sesje`\n' +
  "  WHERE strefa = 'taras' AND dzien = DATE '2026-11-16'\n" +
  '),\n' +
  'ile AS (SELECT COUNT(*) AS n FROM sesje),\n' +
  'losowania AS (\n' +
  '  SELECT losowanie, CAST(FLOOR(RAND() * ile.n) + 1 AS INT64) AS nr\n' +
  '  FROM ile\n' +
  `  CROSS JOIN UNNEST(GENERATE_ARRAY(1, ${SQL_B})) AS losowanie\n` +
  '  CROSS JOIN UNNEST(GENERATE_ARRAY(1, ile.n)) AS miejsce\n' +
  '),\n' +
  'mediany AS (\n' +
  '  SELECT losowanie, APPROX_QUANTILES(s.dlugosc_min, 2)[OFFSET(1)] AS mediana\n' +
  '  FROM losowania\n' +
  '  JOIN sesje AS s USING (nr)\n' +
  '  GROUP BY losowanie\n' +
  ')\n' +
  'SELECT\n' +
  '  (SELECT APPROX_QUANTILES(dlugosc_min, 2)[OFFSET(1)] FROM sesje) AS mediana_proby,\n' +
  '  APPROX_QUANTILES(mediana, 40)[OFFSET(1)] AS dolna_granica,\n' +
  '  APPROX_QUANTILES(mediana, 40)[OFFSET(39)] AS gorna_granica,\n' +
  '  STDDEV_SAMP(mediana) AS odchylenie_wynikow\n' +
  'FROM mediany;';

export const sheet: Sheet = {
  words: [
    { name: 'próba bootstrapowa', formula: 'tyle losowań ze zwracaniem z próby, ile jest w niej sesji', note: 'Część sesji wypada, inne się powtarzają — jak w innej próbie z prawdziwej populacji.' },
    { name: 'rozkład bootstrapowy', formula: 'wyniki miary z wielu prób bootstrapowych', note: `Jego odchylenie to szacunek błędu standardowego tej miary. W lekcji: ${fmtInt(B)} losowań.` },
    {
      name: 'przedział percentylowy',
      formula: `od wyniku nr ${fmtFixed(TAIL / 100, 3)} × B do wyniku nr ${fmtFixed(1 - TAIL / 100, 3)} × B (po posortowaniu)`,
      note: `B — liczba losowań. Przy B = ${fmtInt(B)}: wynik nr ${fmtInt((TAIL / 100) * B)} i nr ${fmtInt((1 - TAIL / 100) * B)}. Biblioteki zwykle interpolują między sąsiednimi wynikami — różnica jest drobna.`,
    },
    {
      name: 'szansa, że sesja nie trafi do losowania',
      formula: '(1 − 1 / liczba sesji) do potęgi liczba sesji',
      note: `Przy ${fmtInt(N)} sesjach ${fmtFixed(missChance(N), 3)}, przy dużej próbie ok. ${fmtFixed(Math.exp(-1), 2)}: w każdym losowaniu brakuje ok. ${fmtPct(Math.exp(-1))} sesji.`,
    },
  ],
  symbols: [
    { tex: 'x^*', words: '„x z gwiazdką” — próba bootstrapowa' },
    { tex: '\\hat{\\theta}^*', words: '„theta z daszkiem i gwiazdką” — miara policzona na próbie bootstrapowej' },
    { tex: 'B', words: 'liczba losowań bootstrapu' },
    { tex: '\\left[\\hat{\\theta}^*_{(0{,}025)},\\ \\hat{\\theta}^*_{(0{,}975)}\\right]', words: `przedział percentylowy: ${fmtFixed(TAIL, 1)}. i ${fmtFixed(100 - TAIL, 1)}. percentyl wyników` },
  ],
  english: [
    { pl: 'bootstrap', en: 'bootstrap' },
    { pl: 'próba bootstrapowa', en: 'bootstrap resample' },
    { pl: 'rozkład bootstrapowy', en: 'bootstrap distribution' },
    { pl: 'przedział percentylowy', en: 'percentile interval' },
    { pl: 'losowanie ze zwracaniem', en: 'sampling with replacement' },
  ],
  python: [
    {
      title: 'Bootstrap mediany w scipy',
      code: PY_SCIPY,
      note: `Wynik: mediana próby ${fmtFixed(PY_RUN.median, 2)} min, przedział od ${fmtFixed(PY_RUN.lo, 2)} do ${fmtFixed(PY_RUN.hi, 2)} min, odchylenie wyników ${fmtFixed(PY_RUN.se, 2)} min. Liczby różnią się od lekcji, bo numpy losuje inne sesje. W nowszych wersjach scipy argument \`random_state\` nazywa się \`rng\`. Inne odmiany przedziału (\`method='basic'\`, \`'BCa'\`) wykraczają poza tę lekcję.`,
    },
    {
      title: 'To samo ręcznie: zmienia się jedna linijka',
      code: PY_MANUAL,
      note: `Dopisz pod poprzednim kodem. Wynik: przedział mediany od ${fmtFixed(PY_RUN.lo, 2)} do ${fmtFixed(PY_RUN.hi, 2)} min, odchylenie ${fmtFixed(PY_RUN.sdManual, 2)} min; p${PCT} próby ${fmtFixed(PY_RUN.p90, 2)} min, przedział od ${fmtFixed(PY_RUN.p90lo, 2)} do ${fmtFixed(PY_RUN.p90hi, 2)} min. Odsetek sesji dłuższych niż ${fmtInt(LONG_MIN)} min: \`${MEASURE_TEXT.share.code}\`.`,
    },
  ],
  sql: [
    {
      title: `Bootstrap mediany w BigQuery (${fmtInt(SQL_B)} losowań)`,
      code: SQL,
      note: `\`ROW_NUMBER()\` numeruje sesje od 1 do n, \`RAND()\` losuje numer w każdym z n miejsc każdego losowania (ze zwracaniem), złączenie po numerze podstawia długość. \`APPROX_QUANTILES(…, 40)\` dzieli wyniki na 40 części: pozycje 1 i 39 to granice ${fmtInt(LEVEL)}%. Kwantyle w BigQuery są przybliżone, a \`RAND()\` nie ma ziarna — wynik zmienia się przy każdym uruchomieniu. W praktyce prościej pobrać ${fmtInt(N)} wierszy i zrobić bootstrap w Pythonie.`,
    },
  ],
  links: [
    { label: 'Losowanie ze zwracaniem i bez', lessonId: '5.3' },
    { label: 'Rozkład z prób: maszyna prób', lessonId: '6.1' },
    { label: 'Błąd standardowy', lessonId: '6.2' },
    { label: 'Przedział ufności i pokrycie', lessonId: '6.5' },
    { label: 'Przedział z pozycji dla mediany i percentyli', lessonId: '6.7' },
    { label: 'Bootstrap dla danych zależnych', lessonId: '6.9' },
    { label: 'Niepewność ilorazu: bootstrap po graczach', lessonId: '6.13' },
    { label: 'Bootstrapowy test różnicy', lessonId: '8.B2' },
    { label: 'Regresja z bootstrapem', lessonId: '9.3' },
    { label: 'Bootstrap na mapie', lessonId: '12.3' },
  ],
};
