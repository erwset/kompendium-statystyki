/**
 * Lekcja 1.3 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 * Dane w Pythonie to zestaw 10 graczy z kroków (LOADS), wstawiany z tej samej stałej; wyniki w uwagach liczone
 * tymi samymi funkcjami co kroki. Python uruchomiony w tej postaci. SQL przejrzany pod składnię BigQuery
 * (tabela `projekt.stacja.sesje`, kolumny jak w lekcjach 0.2 i 1.1), lokalnie nieuruchamialny. Bez C#.
 */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BASE, CUT_PCT, LOADS, N_GEN, P90, TAIL_DEFAULT, truthRatio } from './model';

const LIST = LOADS.map((v) => fmtInt(v)).join(', ');
const py = (x: number): string => fmtNum(x, 3);
const Q = (CUT_PCT / 100).toFixed(1);
const N = LOADS.length;

export const sheet: Sheet = {
  words: [
    { name: 'średnia ucinana', formula: 'średnia z wartości, które zostały po odcięciu tej samej części z obu końców szeregu', note: `Ile odciąć z każdego końca = część całkowita z (liczba × procent / 100). Dla ${fmtInt(N)} graczy i ${fmtInt(CUT_PCT)}%: ${fmtInt(BASE.trimSum)} / ${fmtInt(BASE.trimN)} = ${fmtNum(BASE.trimMean, 2)} s.` },
    { name: 'średnia winsoryzowana', formula: 'średnia po zastąpieniu skrajnych wartości najbliższą pozostałą wartością', note: `Liczba wartości się nie zmienia. Dla ${fmtInt(N)} graczy: ${fmtInt(BASE.winSum)} / ${fmtInt(N)} = ${fmtNum(BASE.winMean, 2)} s.` },
    { name: 'łączny czas', formula: 'średnia × liczba', note: `Z medianą tak nie wolno: ${fmtNum(BASE.median, 2)} × ${fmtInt(N)} = ${fmtNum(BASE.median * N, 2)} s zamiast ${fmtNum(BASE.sum, 2)} s.` },
    {
      name: 'średnia / mediana przy długim ogonie',
      formula: 'e do potęgi (długość ogona² / 2)',
      note: `Dla rozkładu logarytmiczno-normalnego; „długość ogona” to rozrzut w skali logarytmicznej. Przy ${fmtNum(TAIL_DEFAULT, 2)}: ${fmtNum(truthRatio(TAIL_DEFAULT), 2)}.`,
    },
    { name: 'punkt załamania', formula: 'najmniejsza część wartości, której zepsucie przesuwa miarę dowolnie daleko', note: `Średnia: jedna wartość (${fmtPct(1 / N)} z ${fmtInt(N)}). Mediana: połowa. Średnia ucinana ${fmtInt(CUT_PCT)}%: o jedną wartość więcej, niż odcina z każdego końca.` },
  ],
  symbols: [
    { tex: '\\bar{x}_{\\alpha}', words: 'średnia ucinana z odcięciem α (ułamek) z każdej strony' },
    { tex: '\\tilde{x}', words: 'mediana z x' },
    { tex: '\\frac{\\bar{x}}{\\tilde{x}} = e^{\\sigma^2/2}', words: 'średnia / mediana = e do potęgi (rozrzut w skali log do kwadratu / 2), dla rozkładu logarytmiczno-normalnego' },
  ],
  english: [
    { pl: 'średnia ucinana', en: 'trimmed mean' },
    { pl: 'średnia winsoryzowana', en: 'winsorized mean' },
    { pl: 'miara odporna', en: 'robust statistic' },
    { pl: 'punkt załamania', en: 'breakdown point' },
    { pl: 'miara położenia', en: 'measure of location' },
  ],
  python: [
    {
      title: 'Średnia, mediana, ucinana i winsoryzowana (numpy, scipy)',
      code:
        'import numpy as np\n' +
        'from scipy import stats\n' +
        'from scipy.stats import mstats\n\n' +
        `czas_s = np.array([${LIST}])  # ładowanie Areny, kolejność zapisu\n` +
        'print("średnia:", czas_s.mean())\n' +
        'print("mediana:", np.median(czas_s))\n' +
        `print("ucinana ${fmtInt(CUT_PCT)}%:", stats.trim_mean(czas_s, ${Q}))\n` +
        `print("winsoryzowana ${fmtInt(CUT_PCT)}%:", mstats.winsorize(czas_s, limits=(${Q}, ${Q})).mean())\n` +
        `print("p90:", np.percentile(czas_s, 90))\n` +
        'print("łączny czas:", czas_s.sum(), "=", czas_s.mean() * len(czas_s))',
      note: `Wynik: średnia ${py(BASE.mean)}, mediana ${py(BASE.median)}, ucinana ${py(BASE.trimMean)}, winsoryzowana ${py(BASE.winMean)}, p90 ${py(P90.value)} (Python pokaże liczby z kropką, a przy p90 drobny ślad rachunku na końcu), łączny czas ${py(BASE.sum)}. \`trim_mean\` i \`winsorize\` biorą ułamek (\`${Q}\`), nie procent.`,
    },
    {
      title: 'Iloraz średnia / mediana przy długim ogonie',
      code:
        'import numpy as np\n\n' +
        'rng = np.random.default_rng(1)\n' +
        `ogon = ${TAIL_DEFAULT}\n` +
        'czas_s = 3 * np.exp(ogon * rng.standard_normal(1000))  # mediana 3 s\n' +
        'print("z danych:", czas_s.mean() / np.median(czas_s))\n' +
        'print("bez losowania:", np.exp(ogon**2 / 2))',
      note: `Bez losowania wychodzi ${py(truthRatio(TAIL_DEFAULT))}; z ${fmtInt(N_GEN)} sesji — blisko tego, ale wynik zależy od losowania.`,
    },
  ],
  sql: [
    {
      title: 'Średnia ucinana i winsoryzowana w BigQuery',
      code:
        'WITH czasy AS (\n' +
        '  SELECT czas_ladowania_ms / 1000 AS czas_s\n' +
        '  FROM `projekt.stacja.sesje`\n' +
        "  WHERE strefa = 'arena'\n" +
        "    AND DATE(czas_startu) = DATE '2026-11-10'\n" +
        '),\n' +
        'granice AS (\n' +
        '  SELECT\n' +
        '    APPROX_QUANTILES(czas_s, 10)[OFFSET(1)] AS p10,\n' +
        '    APPROX_QUANTILES(czas_s, 10)[OFFSET(9)] AS p90\n' +
        '  FROM czasy\n' +
        ')\n' +
        'SELECT\n' +
        '  AVG(czas_s) AS srednia,\n' +
        '  APPROX_QUANTILES(czas_s, 2)[OFFSET(1)] AS mediana_przybl,\n' +
        '  AVG(IF(czas_s BETWEEN p10 AND p90, czas_s, NULL)) AS srednia_ucinana,\n' +
        '  AVG(LEAST(GREATEST(czas_s, p10), p90)) AS srednia_winsoryzowana,\n' +
        '  COUNT(*) AS liczba_sesji\n' +
        'FROM czasy CROSS JOIN granice;',
      note: '`APPROX_QUANTILES(x, 10)` daje 11 granic co 10%: `OFFSET(1)` to p10, `OFFSET(9)` to p90. Granice są przybliżone, więc wynik może się trochę różnić od scipy; przy remisach na granicy `BETWEEN` zostawia wszystkie równe wartości. `LEAST(GREATEST(…))` przyciąga skrajne do granic. Założenie: `czas_ladowania_ms` w milisekundach, `czas_startu` typu TIMESTAMP.',
    },
    {
      title: 'Łączny czas czekania: suma, a nie mediana × liczba',
      code:
        'SELECT\n' +
        '  klasa_sprzetu,\n' +
        '  SUM(czas_ladowania_ms) / 1000 AS laczny_czas_s,\n' +
        '  AVG(czas_ladowania_ms) / 1000 * COUNT(*) AS srednia_razy_liczba_s,\n' +
        '  APPROX_QUANTILES(czas_ladowania_ms, 2)[OFFSET(1)] / 1000 * COUNT(*) AS mediana_razy_liczba_s\n' +
        'FROM `projekt.stacja.sesje`\n' +
        "WHERE strefa = 'arena'\n" +
        'GROUP BY klasa_sprzetu\n' +
        'ORDER BY klasa_sprzetu;',
      note: 'Pierwsze dwie kolumny są równe (pułapka 1). Trzecia jest mniejsza tym bardziej, im dłuższy ogon ładowań.',
    },
  ],
  links: [
    { label: 'Średnia jako punkt równowagi; wartość odstająca', lessonId: '1.1' },
    { label: 'Mediana i percentyle', lessonId: '1.2' },
    { label: 'Wykres pudełkowy: co zrobić z wartościami odstającymi', lessonId: '1.6' },
    { label: 'Średnia ważona: kiedy średnie składają się w sumy', lessonId: '1.13' },
    { label: 'Rozkład logarytmiczno-normalny', lessonId: '3.12' },
    { label: 'Przekształcenia danych (logarytm)', lessonId: '3.20' },
    { label: 'Średni FPS i percentyle klatek', lessonId: '12.8' },
  ],
};
