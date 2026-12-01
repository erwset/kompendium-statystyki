/**
 * Lekcja 1.2 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 * Dane w kodzie Pythona to zestaw 20 pomiarów z kroków (FRAMES), wstawiany z tej samej stałej; wyniki w uwagach
 * liczone z tych samych przepisów co kroki. Python uruchomiony w tej postaci. SQL przejrzany pod składnię
 * BigQuery (tabela `projekt.stacja.klatki` jak w lekcjach 2.11 i 7.1), lokalnie nieuruchamialny. Bez C#.
 */
import { fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { FRAMES, K_BEHIND, N_SMALL, P_HIGH, P_MAIN, P_Q1, P_Q3, P_TOP, SORTED, countAbove, neededCount, readPercentile } from './model';

const LIST = FRAMES.map((v) => fmtInt(v)).join(', ');
const read = (p: number, m: 'interp' | 'nearest' | 'exc' = 'interp'): number => readPercentile(SORTED, p, m).value;
const pp = (p: number): string => `p${fmtInt(p)}`;
const P01 = (P_MAIN / 100).toFixed(1);

export const sheet: Sheet = {
  words: [
    { name: 'miejsce mediany', formula: '(liczba + 1) / 2', note: `Przy ${fmtInt(FRAMES.length)} pomiarach: (${fmtInt(FRAMES.length)} + 1) / 2 = ${fmtNum((FRAMES.length + 1) / 2, 2)} — środek między dwoma środkowymi pomiarami.` },
    { name: 'miejsce pXX', formula: '1 + (liczba − 1) × XX / 100', note: 'Pierwsza wartość szeregu to 0% drogi, ostatnia 100%. Tak liczą numpy, pandas, BigQuery `PERCENTILE_CONT` i Excel `PERCENTILE.INC`.' },
    { name: 'wartość pXX', formula: 'wartość z miejsca całkowitego + ułamek miejsca × (następna wartość − ta wartość)', note: 'To interpolacja liniowa: ułamek miejsca mówi, jaką część odstępu do następnej wartości dołożyć.' },
    { name: 'pomiary za pXX', formula: 'liczba × (100 − XX) / 100', note: `Przy ${fmtInt(N_SMALL)} pomiarach i ${pp(P_TOP)}: ${fmtInt(N_SMALL)} × ${fmtInt(100 - P_TOP)} / 100 = ${fmtNum((N_SMALL * (100 - P_TOP)) / 100, 2)} — mniej niż jeden pomiar.` },
    {
      name: 'ile pomiarów potrzeba',
      formula: 'k × 100 / (100 − XX)',
      note: `Żeby za ${pp(P_TOP)} stało k = ${fmtInt(K_BEHIND)} pomiarów: ${fmtInt(K_BEHIND)} × 100 / ${fmtInt(100 - P_TOP)} = ${fmtInt(neededCount(K_BEHIND, P_TOP))} pomiarów.`,
    },
  ],
  symbols: [
    { tex: 'x_{(i)}', words: 'i-ta najmniejsza wartość (wartość z miejsca i w szeregu)' },
    { tex: '\\tilde{x}', words: 'mediana z x' },
    { tex: 'Q_1,\\ Q_2,\\ Q_3', words: 'pierwszy, drugi (mediana) i trzeci kwartyl' },
    { tex: 'q_{0{,}9}', words: 'kwantyl 0,9, czyli p90' },
    { tex: 'q_p = x_{(k)} + f \\cdot (x_{(k+1)} - x_{(k)}),\\quad k + f = 1 + (n-1)\\,p', words: 'kwantyl p = wartość z miejsca k + ułamek f × (następna wartość − wartość z miejsca k), gdzie miejsce k + f = 1 + (liczba − 1) × p' },
  ],
  english: [
    { pl: 'mediana', en: 'median' },
    { pl: 'percentyl', en: 'percentile' },
    { pl: 'kwartyl', en: 'quartile' },
    { pl: 'kwantyl', en: 'quantile' },
    { pl: 'szereg (wartości od najmniejszej)', en: 'order statistics, sorted values' },
    { pl: 'interpolacja liniowa', en: 'linear interpolation' },
    { pl: 'najbliższe miejsce', en: 'nearest rank' },
  ],
  python: [
    {
      title: 'Mediana, kwartyle i percentyle (numpy)',
      code:
        'import numpy as np\n\n' +
        `czas_klatki_ms = np.array([${LIST}])  # Arena, kolejność zapisu\n` +
        'print("mediana:", np.median(czas_klatki_ms))\n' +
        `print("kwartyle:", np.percentile(czas_klatki_ms, [${fmtInt(P_Q1)}, 50, ${fmtInt(P_Q3)}]))\n` +
        `print("${pp(P_MAIN)}:", np.round(np.percentile(czas_klatki_ms, ${fmtInt(P_MAIN)}), 2))\n` +
        `print("${pp(P_MAIN)} najbliższe miejsce:", np.percentile(czas_klatki_ms, ${fmtInt(P_MAIN)}, method="inverted_cdf"))\n` +
        `print("${pp(P_MAIN)} jak PERCENTILE.EXC:", np.round(np.percentile(czas_klatki_ms, ${fmtInt(P_MAIN)}, method="weibull"), 2))\n` +
        `print("za ${pp(P_MAIN)}:", (czas_klatki_ms > np.percentile(czas_klatki_ms, ${fmtInt(P_MAIN)})).sum())`,
      note: `Wynik: mediana ${fmtNum(read(50), 2)}, kwartyle ${fmtNum(read(P_Q1), 2)}, ${fmtNum(read(50), 2)} i ${fmtNum(read(P_Q3), 2)}; ${pp(P_MAIN)} ${fmtNum(read(P_MAIN), 2)}, najbliższe miejsce ${fmtNum(read(P_MAIN, 'nearest'), 2)}, jak \`PERCENTILE.EXC\` ${fmtNum(read(P_MAIN, 'exc'), 2)}; za ${pp(P_MAIN)} ${fmtInt(countAbove(SORTED, read(P_MAIN)))} pomiary. Python pisze liczby z kropką. \`np.round\` usuwa ślad rachunku na liczbach zmiennoprzecinkowych (bez niego numpy wypisuje \`25.000000000000014\` zamiast ${fmtNum(read(P_MAIN), 2)}).`,
    },
    {
      title: 'Percentyle w każdej sesji (pandas)',
      code:
        'import pandas as pd\n\n' +
        'klatki = pd.DataFrame({\n' +
        `    "sesja_id": ["a"] * ${fmtInt(FRAMES.length)},\n` +
        `    "czas_klatki_ms": [${LIST}],\n` +
        '})\n' +
        `print(klatki.groupby("sesja_id")["czas_klatki_ms"].quantile([0.5, ${P01}, ${(P_HIGH / 100).toFixed(2)}]).round(2))`,
      note: `\`quantile\` bierze ułamek (kwantyl), nie procent: \`${P01}\` to ${pp(P_MAIN)}. Wynik dla sesji „a”: ${fmtNum(read(50), 2)}, ${fmtNum(read(P_MAIN), 2)} i ${fmtNum(read(P_HIGH), 2)} ms.`,
    },
    {
      title: 'Czy za percentylem stoi dość pomiarów',
      code:
        `n, p, k = ${fmtInt(N_SMALL)}, ${fmtInt(P_TOP)}, ${fmtInt(K_BEHIND)}\n` +
        'print("miejsce:", 1 + (n - 1) * p / 100)\n' +
        'print("za percentylem:", n * (100 - p) / 100)\n' +
        'print("potrzeba pomiarów:", k * 100 / (100 - p))',
      note: `Wynik: miejsce ${fmtNum(1 + ((N_SMALL - 1) * P_TOP) / 100, 2)}, za percentylem ${fmtNum((N_SMALL * (100 - P_TOP)) / 100, 2)}, potrzeba ${fmtInt(neededCount(K_BEHIND, P_TOP))}. Mniej niż jeden pomiar za percentylem — podawaj „maksimum”, nie ${pp(P_TOP)}.`,
    },
  ],
  sql: [
    {
      title: 'Mediana i percentyle w każdej sesji (dokładnie jak numpy)',
      code:
        'SELECT DISTINCT\n' +
        '  sesja_id,\n' +
        '  PERCENTILE_CONT(czas_klatki_ms, 0.5) OVER (PARTITION BY sesja_id) AS mediana,\n' +
        `  PERCENTILE_CONT(czas_klatki_ms, ${P01}) OVER (PARTITION BY sesja_id) AS ${pp(P_MAIN)},\n` +
        `  PERCENTILE_CONT(czas_klatki_ms, ${(P_HIGH / 100).toFixed(2)}) OVER (PARTITION BY sesja_id) AS ${pp(P_HIGH)},\n` +
        '  COUNT(*) OVER (PARTITION BY sesja_id) AS liczba_pomiarow\n' +
        'FROM `projekt.stacja.klatki`\n' +
        "WHERE strefa = 'arena'\n" +
        "  AND DATE(czas) = DATE '2026-11-10';",
      note: '`PERCENTILE_CONT` w BigQuery jest tylko funkcją analityczną (z `OVER`), więc daje wynik w każdym wierszu; `DISTINCT` zostawia jeden wiersz na sesję. Przepis jak numpy: interpolacja liniowa. Założenia: jeden wiersz na klatkę, `czas_klatki_ms` typu FLOAT64, `czas` typu TIMESTAMP.',
    },
    {
      title: 'Percentyle dużej tabeli w przybliżeniu',
      code:
        'SELECT\n' +
        '  strefa,\n' +
        `  APPROX_QUANTILES(czas_klatki_ms, 100)[OFFSET(50)] AS mediana_przybl,\n` +
        `  APPROX_QUANTILES(czas_klatki_ms, 100)[OFFSET(${fmtInt(P_MAIN)})] AS ${pp(P_MAIN)}_przybl,\n` +
        `  APPROX_QUANTILES(czas_klatki_ms, 100)[OFFSET(${fmtInt(P_TOP)})] AS ${pp(P_TOP)}_przybl,\n` +
        '  COUNT(*) AS liczba_pomiarow\n' +
        'FROM `projekt.stacja.klatki`\n' +
        "WHERE DATE(czas) = DATE '2026-11-10'\n" +
        'GROUP BY strefa;',
      note: '`APPROX_QUANTILES` działa z `GROUP BY` i jest szybkie na miliardach wierszy, ale to przybliżenie: wynik bywa inny niż `PERCENTILE_CONT`. W raporcie pisz, którym przepisem liczysz (pułapka 1).',
    },
    {
      title: `Czy ${pp(P_TOP)} ma za sobą dość pomiarów`,
      code:
        'SELECT\n' +
        '  sesja_id,\n' +
        '  COUNT(*) AS liczba_pomiarow,\n' +
        `  COUNT(*) * (100 - ${fmtInt(P_TOP)}) / 100 AS pomiary_za_${pp(P_TOP)},\n` +
        `  COUNT(*) * (100 - ${fmtInt(P_TOP)}) / 100 >= ${fmtInt(K_BEHIND)} AS ${pp(P_TOP)}_wiarygodne\n` +
        'FROM `projekt.stacja.klatki`\n' +
        "WHERE strefa = 'arena'\n" +
        "  AND DATE(czas) = DATE '2026-11-10'\n" +
        'GROUP BY sesja_id\n' +
        'ORDER BY liczba_pomiarow;',
      note: `Reguła z kroku o powtórzeniach: za ${pp(P_TOP)} ma stać co najmniej k = ${fmtInt(K_BEHIND)} pomiarów, czyli sesja potrzebuje ${fmtInt(neededCount(K_BEHIND, P_TOP))} pomiarów. \`/\` w BigQuery zwraca FLOAT64.`,
    },
  ],
  links: [
    { label: 'Średnia i jej wrażliwość na długie sesje', lessonId: '1.1' },
    { label: 'Średnia kontra mediana: którą liczbę wpisać do raportu', lessonId: '1.3' },
    { label: 'Rozrzut: rozstęp międzykwartylowy (IQR)', lessonId: '1.4' },
    { label: 'Wykres pudełkowy z kwartyli', lessonId: '1.6' },
    { label: 'Dystrybuanta empiryczna: percentyl odczytany ze schodków', lessonId: '1.8' },
    { label: 'Średnia ważona: dlaczego percentyli nie uśrednia się', lessonId: '1.13' },
    { label: 'Przedziały dla percentyli', lessonId: '6.7' },
    { label: 'Porównanie percentyli dwóch grup', lessonId: '8.B9' },
    { label: 'Średni FPS i percentyle klatek', lessonId: '12.8' },
  ],
};
