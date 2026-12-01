/**
 * Lekcja 1.6 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki. Bez C#.
 * Dane w kodzie Pythona to zestaw 20 pomiarów z kroków (wstawiany z tych samych stałych); wyniki w uwagach
 * liczone funkcjami ze src/stats. Python uruchomiony w tej postaci (numpy, scipy, matplotlib). SQL przejrzany
 * pod składnię BigQuery (tabela `projekt.stacja.klatki` jak w lekcji 1.2: jeden wiersz na klatkę), nieuruchamiany.
 */
import { fmtFixed, fmtInt, fmtList } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { zScores } from '../../stats/describe';
import { FENCE_K, FRAMES, MAD_K, MAD_K_DIGITS, N_SMALL_NOTE, ROBUST_THR, Z_THR, applyRules, maxZ } from './model';
import { num } from './scene';

const SORTED = [...FRAMES].sort((a, b) => a - b);
const R = applyRules(SORTED);
const TOPV = SORTED[SORTED.length - 1];
const zTop = R.z[SORTED.length - 1];
const zTopSample = zScores(SORTED, 1)[SORTED.length - 1];
const rzTop = R.rz[SORTED.length - 1];
const out = (flags: boolean[]): string => fmtList(SORTED.filter((_, i) => flags[i]).map((v) => fmtInt(v)));
const KTXT = fmtFixed(MAD_K, MAD_K_DIGITS);
const py = SORTED.map((v) => fmtInt(v)).join(', ');
const k = num(FENCE_K).replace(',', '.');

export const sheet: Sheet = {
  words: [
    { name: 'IQR', formula: 'p75 − p25', note: `Arena: ${num(R.q3)} − ${num(R.q1)} = ${num(R.q3 - R.q1)} ms — wysokość pudełka.` },
    {
      name: 'płotki',
      formula: `dolny = p25 − ${num(FENCE_K)} × IQR; górny = p75 + ${num(FENCE_K)} × IQR`,
      note: `Arena: ${num(R.fenceLo)} i ${num(R.fenceHi)} ms. Wąsy sięgają do najdalszego pomiaru wewnątrz płotków (${num(R.whiskLo)} i ${num(R.whiskHi)} ms); poza płotkami: ${out(R.byIqr)} ms.`,
    },
    { name: 'wynik z', formula: '(wartość − średnia) / odchylenie', note: `Odchylenie przez liczbę pomiarów. Dla ${fmtInt(TOPV)} ms: ${fmtFixed(zTop, 2)}. Próg zwykle ${num(Z_THR)}.` },
    { name: 'odporny wynik z', formula: `(wartość − mediana) / (${KTXT} × MAD)`, note: `Dla ${fmtInt(TOPV)} ms: ${fmtFixed(rzTop, 2)}. Próg zwykle ${num(ROBUST_THR)}.` },
    { name: 'największy możliwy wynik z', formula: 'pierwiastek z (liczba pomiarów − 1)', note: `Przy ${fmtInt(N_SMALL_NOTE)} pomiarach: ${num(maxZ(N_SMALL_NOTE), 2)}, więc próg ${num(Z_THR)} nie wskaże nikogo.` },
  ],
  symbols: [
    { tex: 'z_i = \\frac{x_i - \\bar{x}}{s}', words: 'wynik z pomiaru i = (pomiar i − średnia) / odchylenie standardowe; „ile odchyleń od średniej”' },
    { tex: 'z_i^{\\mathrm{odp}} = \\frac{x_i - \\tilde{x}}{1{,}4826\\cdot\\mathrm{MAD}}', words: `odporny wynik z = (pomiar i − mediana) / (${KTXT} × MAD); falka nad x to mediana` },
    { tex: '[\\,Q_1 - 1{,}5\\cdot\\mathrm{IQR},\\; Q_3 + 1{,}5\\cdot\\mathrm{IQR}\\,]', words: `przedział między płotkami: od p25 − ${num(FENCE_K)} × IQR do p75 + ${num(FENCE_K)} × IQR; Q1 i Q3 to pierwszy i trzeci kwartyl` },
  ],
  english: [
    { pl: 'wykres pudełkowy', en: 'box plot' },
    { pl: 'wąs', en: 'whisker' },
    { pl: 'płotek', en: 'fence' },
    { pl: 'wartość odstająca', en: 'outlier' },
    { pl: 'reguła 1,5 × IQR', en: 'Tukey’s fences (1.5 IQR rule)' },
    { pl: 'wynik z', en: 'z-score, standard score' },
    { pl: 'odporny wynik z', en: 'robust z-score, modified z-score' },
    { pl: 'maskowanie', en: 'masking' },
  ],
  python: [
    {
      title: 'Płotki, wynik z i odporny wynik z (numpy, scipy)',
      code:
        'import numpy as np\n' +
        'from scipy import stats\n\n' +
        `x = np.array([${py}])  # czas klatki, ms\n` +
        'p25, p75 = np.percentile(x, [25, 75])\n' +
        'iqr = p75 - p25\n' +
        `dolny, gorny = p25 - ${k} * iqr, p75 + ${k} * iqr\n` +
        'print("płotki:", dolny, gorny, "poza:", x[(x < dolny) | (x > gorny)])\n\n' +
        'z = stats.zscore(x)                      # dzieli przez n (ddof=0)\n' +
        'print("wynik z dla największego:", round(z[-1], 2), "ddof=1:", round(stats.zscore(x, ddof=1)[-1], 2))\n' +
        'skala = stats.median_abs_deviation(x, scale="normal")   # MAD × 1,4826\n' +
        'odporny = (x - np.median(x)) / skala\n' +
        `print("odporny dla największego:", round(odporny[-1], 2), "wskazane:", x[np.abs(odporny) > ${num(ROBUST_THR).replace(',', '.')}])\n` +
        `n = ${fmtInt(N_SMALL_NOTE)}\n` +
        'print("największy możliwy wynik z przy n pomiarach:", np.sqrt(n - 1))',
      note: `Wynik: płotki ${num(R.fenceLo)} i ${num(R.fenceHi)}, poza: ${out(R.byIqr)}; wynik z ${fmtFixed(zTop, 2)}, z \`ddof=1\` ${fmtFixed(zTopSample, 2)} — wniosek ten sam; odporny ${fmtFixed(rzTop, 2)}, wskazane ${out(R.byRobust)}; przy ${fmtInt(N_SMALL_NOTE)} pomiarach sufit wyniku z to ${num(maxZ(N_SMALL_NOTE), 2)} (Python pisze liczby z kropką). \`stats.zscore\` dzieli przez n, jak lekcja; \`median_abs_deviation(x, scale="normal")\` to już MAD × ${KTXT}.`,
    },
    {
      title: 'Wykres pudełkowy (matplotlib)',
      code:
        'import numpy as np\n' +
        'import matplotlib.pyplot as plt\n\n' +
        `x = np.array([${py}])\n` +
        `wykres = plt.boxplot(x, whis=${k})\n` +
        'print("wąsy:", [l.get_ydata()[1] for l in wykres["whiskers"]], "kropki:", wykres["fliers"][0].get_ydata())\n' +
        'plt.ylabel("czas klatki (ms)")\n' +
        'plt.show()',
      note: `Wynik: wąsy do ${num(R.whiskLo)} i ${num(R.whiskHi)}, kropki ${out(R.byIqr)}. \`whis\` to mnożnik płotka; kropki to pomiary poza płotkami.`,
    },
  ],
  sql: [
    {
      title: 'Płotki i liczba pomiarów poza nimi',
      code:
        'WITH dane AS (\n' +
        '  SELECT czas_klatki_ms\n' +
        '  FROM `projekt.stacja.klatki`\n' +
        "  WHERE strefa = 'arena'\n" +
        "    AND DATE(czas) = DATE '2026-11-10'\n" +
        '),\n' +
        'kwartyle AS (\n' +
        '  SELECT\n' +
        '    APPROX_QUANTILES(czas_klatki_ms, 4)[OFFSET(1)] AS p25,\n' +
        '    APPROX_QUANTILES(czas_klatki_ms, 4)[OFFSET(3)] AS p75\n' +
        '  FROM dane\n' +
        '),\n' +
        'plotki AS (\n' +
        '  SELECT\n' +
        `    p25 - ${k} * (p75 - p25) AS dolny_plotek,\n` +
        `    p75 + ${k} * (p75 - p25) AS gorny_plotek\n` +
        '  FROM kwartyle\n' +
        ')\n' +
        'SELECT\n' +
        '  dolny_plotek,\n' +
        '  gorny_plotek,\n' +
        '  COUNTIF(czas_klatki_ms < dolny_plotek OR czas_klatki_ms > gorny_plotek) AS poza_plotkami,\n' +
        '  COUNT(*) AS liczba_pomiarow\n' +
        'FROM dane\n' +
        'CROSS JOIN plotki\n' +
        'GROUP BY dolny_plotek, gorny_plotek;',
      note: 'Reguła zapisana w zapytaniu, a nie wybierana ręcznie po obejrzeniu danych. `APPROX_QUANTILES(x, 4)` daje minimum, trzy kwartyle i maksimum; to przybliżenie — dokładne kwartyle daje `PERCENTILE_CONT` (lekcja 1.2). Założenia: jeden wiersz na klatkę, `czas_klatki_ms` typu FLOAT64, `czas` typu TIMESTAMP.',
    },
    {
      title: 'Wynik z i odporny wynik z każdego pomiaru',
      code:
        'WITH dane AS (\n' +
        '  SELECT sesja_id, czas_klatki_ms\n' +
        '  FROM `projekt.stacja.klatki`\n' +
        "  WHERE strefa = 'arena'\n" +
        "    AND DATE(czas) = DATE '2026-11-10'\n" +
        '),\n' +
        'srodek AS (\n' +
        '  SELECT\n' +
        '    sesja_id,\n' +
        '    czas_klatki_ms,\n' +
        '    SAFE_DIVIDE(czas_klatki_ms - AVG(czas_klatki_ms) OVER (), STDDEV_POP(czas_klatki_ms) OVER ()) AS wynik_z,\n' +
        '    PERCENTILE_CONT(czas_klatki_ms, 0.5) OVER () AS mediana\n' +
        '  FROM dane\n' +
        '),\n' +
        'z_mad AS (\n' +
        '  SELECT\n' +
        '    *,\n' +
        '    PERCENTILE_CONT(ABS(czas_klatki_ms - mediana), 0.5) OVER () AS mad\n' +
        '  FROM srodek\n' +
        ')\n' +
        'SELECT\n' +
        '  sesja_id,\n' +
        '  czas_klatki_ms,\n' +
        '  ROUND(wynik_z, 2) AS wynik_z,\n' +
        `  ROUND(SAFE_DIVIDE(czas_klatki_ms - mediana, ${KTXT.replace(',', '.')} * mad), 2) AS odporny_wynik_z\n` +
        'FROM z_mad\n' +
        `WHERE ABS(SAFE_DIVIDE(czas_klatki_ms - mediana, ${KTXT.replace(',', '.')} * mad)) > ${num(ROBUST_THR).replace(',', '.')}\n` +
        'ORDER BY czas_klatki_ms DESC;',
      note: '`STDDEV_POP` dzieli przez n, jak lekcja. `PERCENTILE_CONT` działa tylko z `OVER`, więc MAD to drugi przebieg: mediana odległości od mediany. `SAFE_DIVIDE` zwraca NULL zamiast błędu, gdy MAD wynosi zero. Zapytanie zwraca kandydatów z kolumną `sesja_id` — po nią sięgasz, żeby sprawdzić źródło.',
    },
  ],
  links: [
    { label: 'Mediana i percentyle: skąd kwartyle', lessonId: '1.2' },
    { label: 'Rozrzut: IQR, odchylenie i MAD', lessonId: '1.4' },
    { label: 'Średnia ucinana: odporna średnia bez usuwania decyzją', lessonId: '1.3' },
    { label: 'Standaryzacja całego zbioru', lessonId: '1.9' },
    { label: 'Test Grubbsa: odstające przy danych w kształcie dzwonu', lessonId: '8.J1' },
    { label: 'Anomalie w czasie', lessonId: '10.6' },
    { label: 'Jakość danych', lessonId: '12.11' },
  ],
};
