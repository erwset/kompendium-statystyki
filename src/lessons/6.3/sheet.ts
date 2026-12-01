/**
 * Lekcja 6.3 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki. Bez C#.
 * Python uruchomiony w tej postaci (numpy, scipy). SQL przejrzany pod składnię BigQuery (tabela części 6:
 * `projekt.stacja.sesje`, wiersz = sesja, kolumna `czas_sesji_min`), lokalnie nieuruchamialny.
 */
import { fmtFixed, fmtInt, krotnie } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ANCHOR_REPS, BAND, BELL_TAIL, SHEET_PY, DUR_MEAN, DUR_SD, FRAME, FRAME_SD, FRAMES, MEDIAN, N_BELL, N_RULE, PARETO, PARETO_MEAN, SIGMA, Z, anchorAt, roundTo } from './model';
import { BAND_TEXT, p1 } from './scene';

const SD = roundTo(DUR_SD, 2);
const ROOT = roundTo(Math.sqrt(N_RULE), 3);
const LV = roundTo(FRAME.spreadSq, 2);
const FV = (FRAME_SD * FRAME_SD) / FRAMES;
/** Liczba tak, jak wypisuje ją Python: kropka, bez zer na końcu (0.016). */
const py = (x: number): string => String(x);

export const sheet: Sheet = {
  words: [
    {
      name: 'rozkład z prób średniej (centralne twierdzenie graniczne)',
      formula: 'w przybliżeniu dzwon o środku = prawdziwa średnia i szerokości = odchylenie / pierwiastek z n',
      note: `Gdy obserwacje są niezależne, rozrzut danych skończony, a n dość duże. Czas sesji przy ${fmtInt(N_RULE)}: szerokość = ${fmtFixed(SD, 2)} / ${fmtFixed(ROOT, 3)} = ${fmtFixed(SD / ROOT, 2)} min wokół ${fmtFixed(DUR_MEAN, 2)} min.`,
    },
    {
      name: 'sprawdzian dzwonu',
      formula: `odsetek średnich powyżej prawda + ${fmtFixed(Z, 2)} × błąd standardowy ≈ odsetek poniżej prawda − ${fmtFixed(Z, 2)} × błąd standardowy ≈ ${p1(BELL_TAIL)}`,
      note: `Kryterium lekcji: oba ogony ${BAND_TEXT}. Czas sesji (${fmtInt(ANCHOR_REPS)} prób): przy ${fmtInt(N_RULE)} sesjach ${fmtFixed(anchorAt(N_RULE).right, 1)}% / ${fmtFixed(anchorAt(N_RULE).left, 1)}%, przy ${fmtInt(N_BELL)} — ${fmtFixed(anchorAt(N_BELL).right, 1)}% / ${fmtFixed(anchorAt(N_BELL).left, 1)}%.`,
    },
    { name: 'tempo dochodzenia do dzwonu', formula: 'im dłuższy albo bardziej jednostronny ogon danych, tym większej próby trzeba', note: 'Rzadkie zdarzenia tak/nie są wolniejsze niż długie sesje; bez skończonego rozrzutu (Pareto) dzwonu nie ma wcale.' },
    {
      name: 'średnia z klatek jednej sesji',
      formula: 'odchylenie = pierwiastek z (wariancja poziomu sesji + wariancja klatki / liczba klatek)',
      note: `Arena, ${fmtInt(FRAMES)} klatek: pierwiastek z (${fmtFixed(LV, 2)} + ${fmtInt(FRAME_SD * FRAME_SD)} / ${fmtInt(FRAMES)}) = pierwiastek z ${fmtFixed(LV + FV, 2)} = ${fmtFixed(Math.sqrt(roundTo(LV + FV, 2)), 2)} ms. Więcej klatek prawie nic nie zmienia — potrzeba więcej sesji.`,
    },
  ],
  symbols: [
    { tex: '\\bar{x} \\approx \\mathcal{N}\\!\\left(\\mu, \\frac{\\sigma^2}{n}\\right)', words: 'średnia z próby ma w przybliżeniu rozkład normalny o średniej μ i wariancji σ² przez n (odchyleniu σ przez pierwiastek z n)' },
    { tex: '\\mathcal{N}(\\ldots)', words: 'rozkład normalny — dzwon' },
    { tex: '\\approx', words: '„w przybliżeniu”, coraz lepiej przy rosnącym n' },
    { tex: '\\mu,\\ \\sigma', words: 'prawdziwa średnia i prawdziwe odchylenie danych; σ musi być skończone' },
  ],
  english: [
    { pl: 'centralne twierdzenie graniczne', en: 'central limit theorem (CLT)' },
    { pl: 'rozkład normalny', en: 'normal distribution' },
    { pl: 'ciężki ogon', en: 'heavy tail' },
    { pl: 'skośność', en: 'skewness' },
    { pl: 'obserwacje niezależne o jednakowym rozkładzie', en: 'i.i.d. (independent and identically distributed)' },
  ],
  python: [
    {
      title: 'Ogony średnich czasu sesji przy dwóch liczebnościach',
      code:
        'import numpy as np\n\n' +
        `rng = np.random.default_rng(${SHEET_PY.seed})\n` +
        `mu = ${MEDIAN} * np.exp(${SIGMA} ** 2 / 2)          # prawdziwa średnia (min)\n` +
        `sd = mu * np.sqrt(np.expm1(${SIGMA} ** 2))       # prawdziwe odchylenie (min)\n` +
        `for n in (${N_RULE}, ${N_BELL}):\n` +
        `    m = rng.lognormal(mean=np.log(${MEDIAN}), sigma=${SIGMA}, size=(10_000, n)).mean(axis=1)\n` +
        '    se = sd / np.sqrt(n)\n' +
        `    print(n, np.mean(m > mu + ${Z} * se), np.mean(m < mu - ${Z} * se))`,
      note: `Wynik (to ziarno): \`${py(SHEET_PY.out30[0])}\` i \`${py(SHEET_PY.out30[1])}\` przy ${fmtInt(N_RULE)}, \`${py(SHEET_PY.out200[0])}\` i \`${py(SHEET_PY.out200[1])}\` przy ${fmtInt(N_BELL)} (Python pisze z kropką i bez zer na końcu). Tabela lekcji (${fmtInt(ANCHOR_REPS)} prób): ${fmtFixed(anchorAt(N_RULE).right, 1)}% / ${fmtFixed(anchorAt(N_RULE).left, 1)}% i ${fmtFixed(anchorAt(N_BELL).right, 1)}% / ${fmtFixed(anchorAt(N_BELL).left, 1)}%. Przy ${fmtInt(10_000)} średnich odsetek w ogonie waha się między ziarnami o ok. ±${fmtFixed(Math.sqrt((BELL_TAIL * (1 - BELL_TAIL)) / 10_000), 3)}: na przykład ziarno 1 daje przy ${fmtInt(N_BELL)} sesjach prawy ogon \`${py(SHEET_PY.seed1Right200)}\`, czyli ponad ${p1(BAND[1])}. Jedno uruchomienie nie rozstrzyga więc, czy liczebność przechodzi sprawdzian — pewniejszy wynik da więcej średnich (np. 10 powtórzeń pętli).`,
    },
    {
      title: 'Pareto: średnie nie zwężają się jak pierwiastek z n',
      code:
        'import numpy as np\n' +
        'from scipy import stats\n\n' +
        'rng = np.random.default_rng(2)\n' +
        'for n in (100, 1000):\n' +
        `    m = (rng.pareto(${PARETO.shape}, size=(2_000, n)) + ${PARETO.min}).mean(axis=1)\n` +
        '    q25, q75 = np.percentile(m, [25, 75])\n' +
        '    print(n, np.median(m), q75 - q25, stats.skew(m))',
      note: `\`rng.pareto(a)\` losuje od zera, dlatego \`+ 1\` przesuwa minimum na ${fmtInt(PARETO.min)} s. Mediana średnich wychodzi pod prawdziwą średnią ${fmtInt(PARETO_MEAN)} s, szerokość środkowej połowy przy ${krotnie(10)} większej próbie maleje mniej niż ${krotnie(Math.sqrt(10), 2)}, a \`stats.skew\` zostaje duża.`,
    },
  ],
  sql: [
    {
      title: `Ogony średnich z ${fmtInt(1000)} losowych prób po ${fmtInt(N_RULE)} sesji`,
      code:
        'WITH proby AS (\n' +
        '  SELECT proba, czas_sesji_min\n' +
        '  FROM `projekt.stacja.sesje`\n' +
        '  CROSS JOIN UNNEST(GENERATE_ARRAY(1, 1000)) AS proba\n' +
        "  WHERE dzien BETWEEN DATE '2026-10-01' AND DATE '2026-10-31'\n" +
        '  QUALIFY ROW_NUMBER() OVER (PARTITION BY proba ORDER BY RAND()) <= 30\n' +
        '),\n' +
        'srednie AS (\n' +
        '  SELECT proba, AVG(czas_sesji_min) AS srednia\n' +
        '  FROM proby\n' +
        '  GROUP BY proba\n' +
        '),\n' +
        'prawda AS (\n' +
        '  SELECT AVG(czas_sesji_min) AS mu, STDDEV_POP(czas_sesji_min) AS sd\n' +
        '  FROM `projekt.stacja.sesje`\n' +
        "  WHERE dzien BETWEEN DATE '2026-10-01' AND DATE '2026-10-31'\n" +
        ')\n' +
        'SELECT\n' +
        '  AVG(IF(srednia > mu + 1.96 * sd / SQRT(30), 1, 0)) AS prawy_ogon,\n' +
        '  AVG(IF(srednia < mu - 1.96 * sd / SQRT(30), 1, 0)) AS lewy_ogon\n' +
        'FROM srednie CROSS JOIN prawda;',
      note: `Cały miesiąc gra rolę populacji. \`CROSS JOIN UNNEST(GENERATE_ARRAY(…))\` powiela go ${fmtInt(1000)} razy, a \`QUALIFY\` zostawia w każdej próbie ${fmtInt(N_RULE)} losowych sesji. Zapytanie mieli dużo danych: rób je na kopii danych historycznych, nie na produkcji. Wynik porównaj z ${fmtFixed(BELL_TAIL, 3)} w każdym ogonie.`,
    },
  ],
  links: [
    { label: 'Rozkład wyników z prób', lessonId: '6.1' },
    { label: 'Błąd standardowy', lessonId: '6.2' },
    { label: 'Rozkład normalny — dzwon', lessonId: '3.9' },
    { label: 'Rozkład logarytmiczno-normalny (czas sesji)', lessonId: '3.12' },
    { label: 'Pareto i ciężkie ogony', lessonId: '3.13' },
    { label: 'Przekształcenia: średnia z logarytmów', lessonId: '3.20' },
    { label: 'Prawo wielkich liczb', lessonId: '2.14' },
    { label: 'Przedziały dla odsetka i rzadkich zdarzeń', lessonId: '6.6' },
    { label: 'Bootstrap', lessonId: '6.8' },
    { label: 'Bootstrap dla danych zależnych', lessonId: '6.9' },
  ],
};
