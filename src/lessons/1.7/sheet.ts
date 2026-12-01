/**
 * Lekcja 1.7 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 * Dane w pierwszym fragmencie Pythona to zestaw 10 czasów ładowania z kroku 2 (wstawiany z tej samej stałej);
 * wyniki w uwadze liczone funkcjami ze src/stats. Python uruchomiony w tej postaci. SQL przejrzany pod składnię
 * BigQuery (tabela `projekt.stacja.sesje`, kolumny jak w lekcjach 1.3 i 1.4), lokalnie nieuruchamialny. Bez C#.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { kurtosis, skewness } from '../../stats/describe';
import { BELL_TAIL, BW_MS, MIX, N, NEAR_MS, SMALL, SMALL_LOADS, SMALL_MAX_INDEX, STRONG_MS, WEAK_MS, WEAK_SHARE, shapeOf } from './model';

const py = (xs: readonly number[]): string => xs.map((v) => String(v)).join(', ');
const S = shapeOf(SMALL_LOADS);
const f2 = (x: number): string => fmtFixed(x, 2);
const BIG = SMALL_LOADS[SMALL_MAX_INDEX];

export const sheet: Sheet = {
  words: [
    { name: 'wynik z', formula: '(wartość − średnia) / odchylenie standardowe', note: `Ile odchyleń dzieli wartość od średniej (lekcja 1.6). Dla ${fmtNum(BIG)} s z lekcji 1.3: ${fmtNum(BIG - SMALL.mean)} / ${f2(SMALL.sd)} = ${f2((BIG - SMALL.mean) / SMALL.sd)}.` },
    { name: 'skośność', formula: 'średnia z sześcianów wyników z', note: `Dodatnia: ogon w prawo; ujemna: w lewo; ok. 0: symetria. Zestaw z lekcji 1.3: ${f2(SMALL.skew)}.` },
    { name: 'ciężkość ogona', formula: '(p99 − mediana) / IQR', note: `Ile szerokości pudełka (p25–p75) dzieli p99 od mediany. Dzwon: ok. ${fmtNum(BELL_TAIL, 1)}; więcej znaczy dłuższy ogon.` },
    {
      name: 'średnia mieszanki',
      formula: 'suma po grupach (udział grupy × średnia grupy)',
      note: `Arena: ${fmtNum(WEAK_SHARE)} × ${fmtNum(WEAK_MS)} + ${fmtNum(1 - WEAK_SHARE)} × ${fmtNum(STRONG_MS)} = ${fmtNum(MIX.mean, 2)} ms. To średnia ważona (lekcja 1.13).`,
    },
  ],
  symbols: [
    { tex: 'g_1 = \\frac{1}{n}\\sum_{i=1}^{n} z_i^3', words: 'skośność g₁ = suma sześcianów wyników z podzielona przez liczbę wartości n; „średni sześcian wyniku z”' },
    { tex: 'z_i = \\frac{x_i - \\bar{x}}{s}', words: 'wynik z wartości i = (wartość − średnia) / odchylenie standardowe (dzielone przez n)' },
    { tex: 'g_2 = \\frac{1}{n}\\sum_{i=1}^{n} z_i^4 - 3', words: 'kurtoza nadwyżkowa = średnia czwarta potęga wyniku z minus 3 (dzwon ma 0)' },
    { tex: 'f(x) = w_1 f_1(x) + w_2 f_2(x)', words: 'mieszanka: kształt całości = udział grupy 1 × kształt grupy 1 + udział grupy 2 × kształt grupy 2' },
  ],
  english: [
    { pl: 'skośność', en: 'skewness' },
    { pl: 'rozkład prawoskośny', en: 'right-skewed (positively skewed)' },
    { pl: 'rozkład lewoskośny', en: 'left-skewed (negatively skewed)' },
    { pl: 'ciężkość ogona', en: 'tail heaviness' },
    { pl: 'kurtoza', en: 'kurtosis' },
    { pl: 'rozkład dwugarbny', en: 'bimodal distribution' },
    { pl: 'mieszanka', en: 'mixture' },
    { pl: 'garb, szczyt', en: 'mode, peak' },
  ],
  python: [
    {
      title: 'Skośność, ciężkość ogona i kurtoza (numpy, scipy, pandas)',
      code:
        'import numpy as np\n' +
        'import pandas as pd\n' +
        'from scipy import stats\n\n' +
        `czas_s = np.array([${py(SMALL_LOADS)}])  # ładowanie 10 graczy, lekcja 1.3\n` +
        'z = (czas_s - czas_s.mean()) / czas_s.std()  # std dzieli przez n\n' +
        'print("skośność ręcznie:", (z**3).mean())\n' +
        'print("scipy:", stats.skew(czas_s))  # bias=True: ten sam wzór\n' +
        'print("pandas:", pd.Series(czas_s).skew())  # z poprawką na małą próbę\n' +
        'p25, med, p75, p99 = np.percentile(czas_s, [25, 50, 75, 99])\n' +
        'print("ciężkość ogona:", (p99 - med) / (p75 - p25))\n' +
        'print("kurtoza nadwyżkowa:", stats.kurtosis(czas_s))',
      note: `Wynik: skośność ręcznie i w scipy ${f2(SMALL.skew)}, pandas ${f2(skewness(SMALL_LOADS, { adjusted: true }))} (inna liczba: poprawka na małą próbę), ciężkość ogona ${f2(S.tail)}, kurtoza nadwyżkowa ${f2(kurtosis(SMALL_LOADS))}. Przy ${fmtInt(SMALL_LOADS.length)} wartościach p${fmtInt(99)} to prawie największa wartość (${f2(S.p99)}), więc ciężkość ogona ${f2(S.tail)} niewiele tu znaczy: licz ją na setkach sesji, jak w lekcji (${fmtInt(N)} ładowań). Python pisze liczby z kropką.`,
    },
    {
      title: 'Dwa garby: histogram i podział według sprzętu',
      code:
        'import numpy as np\n' +
        'import pandas as pd\n\n' +
        'rng = np.random.default_rng(1)\n' +
        `slaby = rng.random(${N}) < ${WEAK_SHARE}\n` +
        `czas = np.where(slaby, rng.normal(${WEAK_MS}, ${MIX.sd}, ${N}), rng.normal(${STRONG_MS}, ${MIX.sd}, ${N}))\n` +
        'df = pd.DataFrame({"klasa_sprzetu": np.where(slaby, "slaby", "mocny"), "czas_klatki_ms": czas})\n\n' +
        `liczby, krawedzie = np.histogram(df["czas_klatki_ms"], bins=np.arange(8, 33.5, ${BW_MS}))\n` +
        'print("najwyższy słupek:", liczby.max(), "sesji przy", krawedzie[liczby.argmax()], "ms")\n' +
        'srednia = df["czas_klatki_ms"].mean()\n' +
        `print("w średnia ± ${NEAR_MS} ms:", df["czas_klatki_ms"].between(srednia - ${NEAR_MS}, srednia + ${NEAR_MS}).mean())\n` +
        'print(df.groupby("klasa_sprzetu")["czas_klatki_ms"].describe())',
      note: `Średnia całości wychodzi blisko ${fmtNum(MIX.mean, 1)} ms, a w średnia ± ${fmtInt(NEAR_MS)} ms leży tylko kilka procent sesji. \`describe()\` w grupach pokazuje dwa dzwony: ok. ${fmtNum(STRONG_MS)} i ${fmtNum(WEAK_MS)} ms, każdy z odchyleniem ok. ${fmtNum(MIX.sd)} ms (pandas liczy odchylenie z dzieleniem przez n − 1). Wyniki zależą od losowania.`,
    },
  ],
  sql: [
    {
      title: 'Skośność i sesje przy średniej w BigQuery',
      code:
        'WITH dane AS (\n' +
        '  SELECT czas_klatki_ms\n' +
        '  FROM `projekt.stacja.sesje`\n' +
        "  WHERE strefa = 'arena'\n" +
        "    AND DATE(czas_startu) = DATE '2026-11-10'\n" +
        '),\n' +
        'miary AS (\n' +
        '  SELECT AVG(czas_klatki_ms) AS sr, STDDEV_POP(czas_klatki_ms) AS od\n' +
        '  FROM dane\n' +
        ')\n' +
        'SELECT\n' +
        '  AVG(POW((czas_klatki_ms - sr) / od, 3)) AS skosnosc,\n' +
        `  COUNTIF(czas_klatki_ms BETWEEN sr - ${NEAR_MS} AND sr + ${NEAR_MS}) / COUNT(*) AS przy_sredniej\n` +
        'FROM dane\n' +
        'CROSS JOIN miary;',
      note: 'Skośność ręcznie: CTE `miary` liczy średnią i odchylenie dzielone przez n (`STDDEV_POP`), potem średnia z sześcianów wyników z. Wynik jest zgodny ze `scipy.stats.skew`. Założenia: jeden wiersz na sesję, `czas_klatki_ms` typu FLOAT64.',
    },
    {
      title: 'Histogram z podziałem według sprzętu',
      code:
        'SELECT\n' +
        `  FLOOR(czas_klatki_ms / ${BW_MS}) * ${BW_MS} AS koszyk,\n` +
        '  klasa_sprzetu,\n' +
        '  COUNT(*) AS liczba_sesji\n' +
        'FROM `projekt.stacja.sesje`\n' +
        "WHERE strefa = 'arena'\n" +
        "  AND DATE(czas_startu) = DATE '2026-11-10'\n" +
        'GROUP BY koszyk, klasa_sprzetu\n' +
        'ORDER BY koszyk, klasa_sprzetu;',
      note: '`FLOOR(x / szerokość) * szerokość` to lewa krawędź koszyka. Wiersze z tym samym koszykiem, a różnym sprzętem, to warstwy słupka: jeśli każda klasa ma swój garb, histogram jest mieszanką.',
    },
  ],
  links: [
    { label: 'Histogram, koszyk i garb', lessonId: '0.4' },
    { label: 'Średnia kontra mediana przy długim ogonie', lessonId: '1.3' },
    { label: 'Średnia ważona: wagi grup', lessonId: '1.13' },
    { label: 'Paradoks Simpsona: gdy zmienia się skład', lessonId: '1.14' },
    { label: 'Rozkład logarytmiczno-normalny', lessonId: '3.12' },
    { label: 'Mieszanki rozkładów', lessonId: '3.17' },
    { label: 'Przekształcenia: logarytm i inne', lessonId: '3.20' },
    { label: 'Testy normalności', lessonId: '8.E4' },
  ],
};
