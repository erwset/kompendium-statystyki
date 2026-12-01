/**
 * Lekcja 1.14 — ściąga: wzory słowne, symbole, terminy PL–EN, Python (pandas) i SQL (BigQuery), odnośniki.
 * Dane w Pythonie: cztery komórki z szumem kwantylowym (liczby wstawiane ze stałych model.ts), więc wynik jest
 * dokładnie taki jak w krokach; kod uruchomiony w tej postaci. SQL przejrzany pod składnię BigQuery
 * (tabela `projekt.stacja.sesje`, kolumny `strefa`, `build`, `klasa_sprzetu`, `czas_klatki_ms` jak w lekcjach 1.7, 1.8, 1.12),
 * nieuruchamiany. Bez C#.
 */
import { fmtFixed, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BUILD_NEW, BUILD_OLD, IMPROVE, N_AFTER, N_BEFORE, SD_MS, SHARE_AFTER, SHARE_BEFORE, STRONG_MS, THRESHOLD, WEAK_MS, ZONE, r3, truthCompare } from './model';
import { pct, pp, signed } from './scene';

const L = truthCompare(SHARE_BEFORE, SHARE_AFTER);
const fixedMix = r3(SHARE_BEFORE * (WEAK_MS - IMPROVE) + (1 - SHARE_BEFORE) * (STRONG_MS - IMPROVE));
const comp = r3((SHARE_AFTER - SHARE_BEFORE) * (WEAK_MS - STRONG_MS));
/** Czas w ms: jedno miejsce po przecinku (wszystkie liczby ściągi mają dokładny zapis do 0,1 ms). */
const ms = (x: number): string => fmtFixed(x, 1);
const py = (x: number): string => (Number.isInteger(x) ? `${x}.0` : String(x));
const kB = Math.round(N_BEFORE * SHARE_BEFORE);
const kA = Math.round(N_AFTER * SHARE_AFTER);

const WARSTWY_SQL =
  'WITH warstwy AS (\n' +
  '  SELECT\n' +
  `    IF(build = '${BUILD_NEW}', 'po', 'przed') AS okres,\n` +
  '    klasa_sprzetu AS sprzet,\n' +
  '    COUNT(*) AS n,\n' +
  '    AVG(czas_klatki_ms) AS srednia\n' +
  '  FROM `projekt.stacja.sesje`\n' +
  `  WHERE strefa = '${ZONE}'\n` +
  `    AND build IN ('${BUILD_OLD}', '${BUILD_NEW}')\n` +
  "    AND DATE(czas_startu) BETWEEN DATE '2026-10-26' AND DATE '2026-11-08'\n" +
  '  GROUP BY okres, sprzet\n' +
  '),\n' +
  'udzialy AS (\n' +
  '  SELECT *, n / SUM(n) OVER (PARTITION BY okres) AS udzial\n' +
  '  FROM warstwy\n' +
  ')\n';

export const sheet: Sheet = {
  words: [
    {
      name: 'średnia całości',
      formula: 'suma po warstwach (udział warstwy × średnia warstwy)',
      note: `Przed: ${fmtNum(SHARE_BEFORE)} × ${ms(WEAK_MS)} + ${fmtNum(1 - SHARE_BEFORE)} × ${ms(STRONG_MS)} = ${ms(L.before)} ms. To średnia ważona z lekcji 1.13.`,
    },
    {
      name: 'zmiana całości',
      formula: 'efekt składu + zmiana wewnątrz warstw',
      note: `${ms(comp)} + (${ms(-IMPROVE)}) = ${ms(L.total)} ms. Przy równej zmianie w warstwach: efekt składu = zmiana udziału słabego × różnica średnich warstw = ${fmtNum(SHARE_AFTER - SHARE_BEFORE)} × ${ms(WEAK_MS - STRONG_MS)} = ${ms(comp)} ms.`,
    },
    {
      name: 'porównanie przy stałym składzie',
      formula: 'te same udziały dla przed i po; zmieniają się tylko średnie warstw',
      note: `„Po” przy składzie „przed”: ${fmtNum(SHARE_BEFORE)} × ${ms(WEAK_MS - IMPROVE)} + ${fmtNum(1 - SHARE_BEFORE)} × ${ms(STRONG_MS - IMPROVE)} = ${ms(fixedMix)} ms, zmiana ${signed(r3(fixedMix - L.before), 1)} ms.`,
    },
    {
      name: 'próg paradoksu',
      formula: 'poprawa w warstwach / różnica średnich warstw',
      note: `${ms(IMPROVE)} / ${ms(WEAK_MS - STRONG_MS)} = ${fmtFixed(THRESHOLD, 3)}, czyli ${pp(THRESHOLD * 100)}: o tyle musi wzrosnąć udział wolniejszej warstwy, żeby całość pokazała pogorszenie.`,
    },
  ],
  symbols: [
    { tex: '\\bar{x} = \\sum_g w_g \\, \\bar{x}_g', words: 'średnia całości x̄ = suma po warstwach g: udział warstwy w_g razy średnia warstwy x̄_g' },
    {
      tex: '\\Delta\\bar{x} = \\sum_g \\Delta w_g \\, \\bar{x}_g^{\\text{po}} + \\sum_g w_g^{\\text{przed}} \\, \\Delta\\bar{x}_g',
      words: 'zmiana całości (Δ — delta, „zmiana”) = efekt składu: zmiany udziałów razy średnie warstw po + zmiana wewnątrz warstw: zmiany średnich warstw razy udziały przed. Dla dwóch warstw przy równej zmianie w obu to dokładnie „efekt składu + zmiana w warstwach”; ogólnie rozkład zależy od wybranego odniesienia (lekcja 11.12)',
    },
  ],
  english: [
    { pl: 'paradoks Simpsona', en: 'Simpson’s paradox' },
    { pl: 'efekt składu', en: 'composition effect (mix shift)' },
    { pl: 'warstwa', en: 'stratum (lm. strata)' },
    { pl: 'porównanie przy stałym składzie', en: 'comparison at fixed mix (direct standardization — nazwa z lekcji 11.11)' },
    { pl: 'zmiana wewnątrz warstw', en: 'within-group change' },
  ],
  python: [
    {
      title: 'Warstwy, udziały i porównanie przy stałym składzie (pandas)',
      code:
        'import numpy as np\n' +
        'import pandas as pd\n' +
        'from scipy.stats import norm\n\n' +
        'def komorka(okres, sprzet, n, srednia):\n' +
        `    z = norm.ppf((np.arange(n) + 0.5) / n)  # szum kwantylowy: średnia komórki dokładna\n` +
        `    return pd.DataFrame({"okres": okres, "sprzet": sprzet, "czas_klatki_ms": srednia + ${py(SD_MS)} * z})\n\n` +
        'df = pd.concat([\n' +
        `    komorka("przed", "słaby", ${kB}, ${py(WEAK_MS)}), komorka("przed", "mocny", ${N_BEFORE - kB}, ${py(STRONG_MS)}),\n` +
        `    komorka("po", "słaby", ${kA}, ${py(WEAK_MS - IMPROVE)}), komorka("po", "mocny", ${N_AFTER - kA}, ${py(STRONG_MS - IMPROVE)}),\n` +
        '])\n\n' +
        'print(df.groupby(["okres", "sprzet"]).czas_klatki_ms.agg(["mean", "size"]).round(2))\n' +
        'udzialy = pd.crosstab(df.okres, df.sprzet, normalize="index")\n' +
        'srednie = df.pivot_table(index="okres", columns="sprzet", values="czas_klatki_ms", aggfunc="mean")\n' +
        'print("całość:", df.groupby("okres").czas_klatki_ms.mean().round(2).to_dict())\n' +
        'print("z udziałów:", (udzialy * srednie).sum(axis=1).round(2).to_dict())\n\n' +
        'po_przy_skladzie_przed = (udzialy.loc["przed"] * srednie.loc["po"]).sum()\n' +
        'calosc_przed = (udzialy.loc["przed"] * srednie.loc["przed"]).sum()\n' +
        'calosc_po = (udzialy.loc["po"] * srednie.loc["po"]).sum()\n' +
        'wewnatrz = po_przy_skladzie_przed - calosc_przed\n' +
        'print("po przy składzie przed:", round(po_przy_skladzie_przed, 2))\n' +
        'print("zmiana całości:", round(calosc_po - calosc_przed, 2))\n' +
        'print("wewnątrz warstw:", round(wewnatrz, 2), " efekt składu:", round(calosc_po - calosc_przed - wewnatrz, 2))',
      note: `Wynik: średnie warstw ${ms(WEAK_MS)} i ${ms(STRONG_MS)} ms przed, ${ms(WEAK_MS - IMPROVE)} i ${ms(STRONG_MS - IMPROVE)} ms po; całość ${ms(L.before)} → ${ms(L.after)} ms (tak samo z udziałów); po przy składzie przed ${ms(fixedMix)} ms; zmiana całości ${ms(L.total)}, wewnątrz warstw ${ms(-IMPROVE)}, efekt składu ${ms(comp)}. Python pisze liczby z kropką; \`crosstab\` sortuje sprzęt alfabetycznie, a \`*\` dopasowuje kolumny po nazwach.`,
    },
  ],
  sql: [
    {
      title: 'Średnie i liczebności warstw, udziały, średnia całości z udziałów',
      code:
        WARSTWY_SQL +
        'SELECT\n' +
        '  okres,\n' +
        '  sprzet,\n' +
        '  n,\n' +
        '  udzial,\n' +
        '  srednia,\n' +
        '  SUM(udzial * srednia) OVER (PARTITION BY okres) AS srednia_calosci\n' +
        'FROM udzialy\n' +
        'ORDER BY okres DESC, sprzet;',
      note: `\`n / SUM(n) OVER (PARTITION BY okres)\` to udział warstwy w okresie (dzielenie \`/\` w BigQuery daje FLOAT64). \`srednia_calosci\` wychodzi taka sama jak \`AVG(czas_klatki_ms)\` po wszystkich sesjach okresu. Patrz na kolumnę \`udzial\`: jeśli między okresami zmienia się bardziej niż ${pp(THRESHOLD * 100)} przy takich średnich jak tu, całość może pokazać odwrotny kierunek niż warstwy.`,
    },
    {
      title: '„Po” przy składzie „przed”',
      code:
        WARSTWY_SQL +
        'SELECT\n' +
        '  SUM(przed.udzial * po.srednia) AS po_przy_skladzie_przed,\n' +
        '  SUM(przed.udzial * przed.srednia) AS srednia_przed,\n' +
        '  SUM(przed.udzial * po.srednia) - SUM(przed.udzial * przed.srednia) AS zmiana_przy_stalym_skladzie\n' +
        "FROM (SELECT * FROM udzialy WHERE okres = 'przed') AS przed\n" +
        "JOIN (SELECT * FROM udzialy WHERE okres = 'po') AS po\n" +
        '  USING (sprzet);',
      note: `Złączenie po \`sprzet\` bierze udziały z okresu „przed” i średnie z okresu „po”. W danych z lekcji: ${ms(fixedMix)} ms i zmiana ${signed(r3(fixedMix - L.before), 1)} ms. Warstwa, której brakuje w jednym z okresów, wypada ze złączenia — sprawdź to, zanim zaufasz wynikowi.`,
    },
  ],
  links: [
    { label: 'Kształt rozkładu: mieszanka dwóch klas sprzętu', lessonId: '1.7' },
    { label: 'Tabele krzyżowe: odsetek z wiersza', lessonId: '1.12' },
    { label: 'Średnia ważona i średnia ze średnich', lessonId: '1.13' },
    { label: 'Prawdopodobieństwo całkowite: efekt składu w szansach', lessonId: '2.5' },
    { label: 'Test przed/po: pułapka „zmiana składu”', lessonId: '7.1' },
    { label: 'Lista zagrożeń porównania przed/po', lessonId: '11.4' },
    { label: 'Diagramy przyczynowe: co kontrolować', lessonId: '11.5' },
    { label: 'Wyrównywanie składu', lessonId: '11.11' },
    { label: 'Rozkład zmiany na części', lessonId: '11.12' },
  ],
};

void pct;
