/**
 * Lekcja 7.13 — ściąga. Fragmenty Pythona uruchomione dokładnie w tej postaci (numpy, scipy); `note` = prawdziwy wydruk.
 * SQL przejrzany pod składnię BigQuery (lokalnie nie da się go uruchomić).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BUILD_AFTER, BUILD_BEFORE, DATA, FLAT, HISTORY, HISTORY_MEAN, HISTORY_WEIGHT, THRESHOLD_PP, summarize } from './model';

const FLAT_SUM = summarize(FLAT, DATA);
const HIST_SUM = summarize(HISTORY, DATA);
const f3 = (v: number): string => fmtFixed(v, 3);

const pythonChance = [
  'import numpy as np',
  '',
  'rng = np.random.default_rng(1)',
  `przed = rng.beta(${DATA.kB + 1}, ${DATA.nB - DATA.kB + 1}, 100_000)   # przekonanie o odsetku awarii, build ${BUILD_BEFORE}`,
  `po = rng.beta(${DATA.kA + 1}, ${DATA.nA - DATA.kA + 1}, 100_000)      # build ${BUILD_AFTER}`,
  '',
  'print(round((po < przed).mean(), 3))            # szansa, że zmiana jest poprawą',
  `print(round(((przed - po) > ${THRESHOLD_PP / 100}).mean(), 3))   # poprawa o więcej niż ${THRESHOLD_PP} punkt procentowy`,
].join('\n');

const pythonBayes = [
  'import numpy as np',
  'from scipy.special import betaln, gammaln',
  '',
  '',
  'def log_nad_k(n, k):',
  '    return gammaln(n + 1) - gammaln(k + 1) - gammaln(n - k + 1)',
  '',
  '',
  'def czynnik_bayesa(k1, n1, k2, n2, a0, b0):',
  '    stala = log_nad_k(n1, k1) + log_nad_k(n2, k2)',
  '    rozne = stala + betaln(a0 + k1, b0 + n1 - k1) + betaln(a0 + k2, b0 + n2 - k2) - 2 * betaln(a0, b0)',
  '    takie_same = stala + betaln(a0 + k1 + k2, b0 + n1 + n2 - k1 - k2) - betaln(a0, b0)',
  '    return np.exp(rozne - takie_same)',
  '',
  '',
  `print(round(czynnik_bayesa(${DATA.kB}, ${DATA.nB}, ${DATA.kA}, ${DATA.nA}, ${HISTORY.a}, ${HISTORY.b}), 2))   # przekonanie z historii`,
  `print(round(czynnik_bayesa(${DATA.kB}, ${DATA.nB}, ${DATA.kA}, ${DATA.nA}, ${FLAT.a}, ${FLAT.b}), 2))     # przekonanie płaskie`,
].join('\n');

const sqlCounts = [
  'SELECT',
  '  build,',
  '  COUNTIF(awaria) AS awarie,',
  '  COUNT(DISTINCT sesja_id) AS sesje',
  'FROM `projekt.stacja.sesje`',
  `WHERE build IN ('${BUILD_BEFORE}', '${BUILD_AFTER}')`,
  'GROUP BY build',
  'ORDER BY build;',
].join('\n');

const sqlPosterior = [
  'SELECT',
  '  build,',
  '  COUNTIF(awaria) + 1 AS a_przekonania,                         -- awarie + wirtualna awaria (przekonanie płaskie)',
  '  COUNTIF(NOT awaria) + 1 AS b_przekonania,                     -- sesje bez awarii + wirtualna sesja bez awarii',
  '  (COUNTIF(awaria) + 1) / (COUNT(DISTINCT sesja_id) + 2) AS srednia_przekonania',
  'FROM `projekt.stacja.sesje`',
  `WHERE build IN ('${BUILD_BEFORE}', '${BUILD_AFTER}')`,
  'GROUP BY build',
  'ORDER BY build;',
].join('\n');

export const sheet: Sheet = {
  words: [
    { name: 'przekonanie zaktualizowane', formula: 'beta(awarie + wirtualne awarie, sesje bez awarii + wirtualne sesje bez awarii)', note: 'Przekonanie płaskie: po jednej wirtualnej awarii i jednej wirtualnej sesji bez awarii.' },
    { name: 'średnia przekonania', formula: '(awarie + wirtualne awarie) / (sesje + wirtualne sesje)', note: `Płaskie: (awarie + 1) / (sesje + 2) = (${fmtInt(DATA.kB)} + 1) / (${fmtInt(DATA.nB)} + 2) = ${fmtInt(DATA.kB + 1)} / ${fmtInt(DATA.nB + 2)} = ${fmtFixed(FLAT_SUM.meanB * 100, 1)}%.` },
    { name: 'wirtualne awarie', formula: 'średnia z historii × waga w sesjach', note: `Przekonanie z historii: ${fmtNum(HISTORY_MEAN)} × ${fmtInt(HISTORY_WEIGHT)} = ${fmtNum(HISTORY.a)} wirtualnych awarii i (1 − ${fmtNum(HISTORY_MEAN)}) × ${fmtInt(HISTORY_WEIGHT)} = ${fmtNum(HISTORY.b)} wirtualnych sesji bez awarii.` },
    { name: 'szansa, że zmiana jest poprawą', formula: 'pary, w których odsetek po < odsetek przed / wszystkie pary', note: 'Pary losowane po jednej z obu przekonań zaktualizowanych. To przybliżenie; dokładny rachunek całkuje krzywe.' },
    { name: 'szansa, że poprawa przekracza próg', formula: 'pary z różnicą przed − po > próg / wszystkie pary', note: `Próg ważności ${fmtNum(THRESHOLD_PP)} punkt procentowy.` },
    { name: 'czynnik Bayesa', formula: 'jak dobrze dane pasują do opowieści „różne” / jak dobrze pasują do opowieści „takie same”', note: `Przekonanie z historii: ${f3(HIST_SUM.bf)} (ok. ${fmtFixed(HIST_SUM.bf, 2)} : 1). Przekonanie płaskie: ${f3(summarize(FLAT, DATA).bf)}. Zależy od przekonania wstępnego.` },
  ],
  symbols: [
    { tex: String.raw`P(\theta_{po} < \theta_{przed} \mid \text{dane})`, words: 'szansa, że odsetek po jest mniejszy niż odsetek przed, pod warunkiem danych' },
    { tex: String.raw`\theta`, words: 'teta: prawdziwy odsetek awarii (nieznany)' },
    { tex: String.raw`BF_{10} = \frac{p(\text{dane} \mid H_1)}{p(\text{dane} \mid H_0)}`, words: 'czynnik Bayesa: szansa danych w opowieści 1 („różne”) przez szansę danych w opowieści 0 („takie same”)' },
  ],
  english: [
    { pl: 'szansa, że zmiana jest poprawą', en: 'posterior probability of improvement (probability to beat control)' },
    { pl: 'czynnik Bayesa', en: 'Bayes factor' },
    { pl: 'przekonanie wstępne', en: 'prior' },
    { pl: 'przekonanie zaktualizowane', en: 'posterior' },
    { pl: 'przedział wiarygodności', en: 'credible interval' },
    { pl: 'rozkład beta', en: 'beta distribution' },
  ],
  python: [
    {
      title: 'Szansa poprawy z losowań z dwóch przekonań',
      code: pythonChance,
      note: `Wydruk: \`0.941\` i \`0.872\` (100 000 par; rachunek dokładny: ${fmtFixed(FLAT_SUM.chance, 3)} i ${fmtFixed(FLAT_SUM.chanceAbove, 3)}, losowanie myli się o tysięczne).`,
    },
    {
      title: 'Czynnik Bayesa dokładnie (funkcja beta)',
      code: pythonBayes,
      note: 'Wydruk: `1.48` i `0.2`. Bez losowania: różnica logarytmów funkcji beta dla dwóch opowieści.',
    },
  ],
  sql: [
    {
      title: 'Awarie i sesje obu buildów (dane do przekonań)',
      code: sqlCounts,
      note: 'Losowania z rozkładu beta robimy w Pythonie: BigQuery nie ma generatora beta.',
    },
    {
      title: 'Parametry i średnia przekonania zaktualizowanego (płaskie)',
      code: sqlPosterior,
      note: 'Dla przekonania z historii dodaj do awarii i do sesji bez awarii wirtualne wartości z historii zamiast jedynek.',
    },
  ],
  links: [
    { label: 'Wzór Bayesa', lessonId: '2.7' },
    { label: 'Rozkład beta', lessonId: '3.15' },
    { label: 'Podejście bayesowskie w pigułce', lessonId: '6.12' },
    { label: 'Wartość p — czym jest, a czym nie', lessonId: '7.2' },
    { label: 'Wielkość efektu', lessonId: '7.5' },
    { label: 'Jak pisać wniosek', lessonId: '11.17' },
  ],
};
