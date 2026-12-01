/**
 * Lekcja 1.12 — ściąga: wzory słowne, symbole, terminy PL–EN, Python (pandas) i SQL (BigQuery), odnośniki.
 * Dane w Pythonie to tabela z lekcji (wstawiana ze stałych model.ts); kod uruchomiony w tej postaci (pandas),
 * wyniki w uwagach liczone tymi samymi stałymi. SQL przejrzany pod składnię BigQuery (tabela `projekt.stacja.sesje`,
 * kolumny `klasa_sprzetu`, `liczba_przyciec`, `dlugosc_min`, `czas_startu` jak w lekcjach 0.5, 1.3 i 1.7), nieuruchamiany. Bez C#.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { roundCount } from '../../world';
import { CLASSES, CLIP_RATES, COUNTS, EVENTS_PER_CLIP, MINUTES, STRONG, WEAK } from './model';

const CLIPS = COUNTS.map((n, k) => roundCount(n * CLIP_RATES[k]));
const HOURS = COUNTS.map((n, k) => (n * MINUTES[k]) / 60);
const RATE_W = (CLIPS[WEAK] * EVENTS_PER_CLIP) / HOURS[WEAK];
const RATE_S = (CLIPS[STRONG] * EVENTS_PER_CLIP) / HOURS[STRONG];
const TOTAL_CLIP = CLIPS.reduce((a, b) => a + b, 0);

const pyLists = (): string =>
  'sprzet = ' +
  CLASSES.map((c, k) => `["${c}"] * ${COUNTS[k]}`).join(' + ') +
  '\nprzyciecie = ' +
  CLASSES.map((_, k) => `[True] * ${CLIPS[k]} + [False] * ${COUNTS[k] - CLIPS[k]}`).join(' + ') +
  '\n';

export const sheet: Sheet = {
  words: [
    { name: 'odsetek z całości', formula: 'komórka / wszystkie sesje', note: `Słaby sprzęt z przycięciem: ${fmtInt(CLIPS[WEAK])} / ${fmtInt(COUNTS.reduce((a, b) => a + b, 0))} = ${fmtPct(CLIPS[WEAK] / COUNTS.reduce((a, b) => a + b, 0), 1)}.` },
    { name: 'odsetek z wiersza', formula: 'komórka / suma wiersza', note: `„Jak często WŚRÓD sesji na danym sprzęcie”: ${fmtInt(CLIPS[WEAK])} / ${fmtInt(COUNTS[WEAK])} = ${fmtPct(CLIP_RATES[WEAK])}.` },
    { name: 'odsetek z kolumny', formula: 'komórka / suma kolumny', note: `„Skąd pochodzą przycięcia”: ${fmtInt(CLIPS[WEAK])} / ${fmtInt(TOTAL_CLIP)} = ${fmtPct(CLIPS[WEAK] / TOTAL_CLIP)}.` },
    { name: 'stosunek', formula: 'jedna liczba / druga liczba', note: `Mówi „ile razy więcej”: ${fmtPct(CLIP_RATES[WEAK])} / ${fmtPct(CLIP_RATES[STRONG])} = ${fmtNum(CLIP_RATES[WEAK] / CLIP_RATES[STRONG])}.` },
    { name: 'różnica w punktach procentowych', formula: 'odsetek A − odsetek B', note: `${fmtNum(CLIP_RATES[WEAK] * 100)} − ${fmtNum(CLIP_RATES[STRONG] * 100)} = ${fmtNum((CLIP_RATES[WEAK] - CLIP_RATES[STRONG]) * 100)} punktów procentowych — nie „o ${fmtNum((CLIP_RATES[WEAK] - CLIP_RATES[STRONG]) * 100)}%”.` },
    { name: 'zmiana względna', formula: '(po − przed) / przed', note: 'Dzielimy przez wartość PRZED zmianą; wynik w procentach.' },
    { name: 'tempo', formula: 'liczba zdarzeń / czas obserwacji', note: `Słaby sprzęt: ${fmtInt(CLIPS[WEAK] * EVENTS_PER_CLIP)} przycięć / ${fmtNum(HOURS[WEAK])} h = ${fmtNum(RATE_W, 2)} na godzinę.` },
  ],
  symbols: [
    { tex: 'n_{ij}', words: 'liczba sesji w wierszu i i kolumnie j (komórka tabeli)' },
    { tex: 'n_{i\\cdot},\\; n_{\\cdot j}', words: 'suma wiersza i, suma kolumny j — kropka znaczy „po wszystkich” (liczby brzegowe)' },
    { tex: '\\frac{n_{ij}}{n_{i\\cdot}}', words: 'odsetek z wiersza: komórka podzielona przez sumę swojego wiersza' },
    { tex: '\\frac{n_{ij}}{n_{\\cdot j}}', words: 'odsetek z kolumny: komórka podzielona przez sumę swojej kolumny' },
    { tex: '\\lambda = \\frac{k}{T}', words: 'tempo λ (lambda): k zdarzeń w czasie obserwacji T' },
  ],
  english: [
    { pl: 'tabela krzyżowa', en: 'contingency table, cross-tabulation' },
    { pl: 'liczby brzegowe', en: 'marginal totals' },
    { pl: 'odsetek z wiersza / z kolumny', en: 'row / column percentage' },
    { pl: 'mozaika', en: 'mosaic plot' },
    { pl: 'stosunek', en: 'ratio' },
    { pl: 'punkt procentowy', en: 'percentage point' },
    { pl: 'tempo', en: 'rate' },
    { pl: 'czas obserwacji', en: 'exposure' },
  ],
  python: [
    {
      title: 'Tabela krzyżowa i trzy odsetki (pandas)',
      code:
        'import pandas as pd\n\n' +
        pyLists() +
        'df = pd.DataFrame({"klasa_sprzetu": sprzet, "przyciecie": przyciecie})\n\n' +
        'print(pd.crosstab(df.klasa_sprzetu, df.przyciecie, margins=True, margins_name="razem"))\n' +
        'print(pd.crosstab(df.klasa_sprzetu, df.przyciecie, normalize="index").round(3))    # z wiersza\n' +
        'print(pd.crosstab(df.klasa_sprzetu, df.przyciecie, normalize="columns").round(3))  # z kolumny\n' +
        'print(pd.crosstab(df.klasa_sprzetu, df.przyciecie, normalize="all").round(3))      # z całości',
      note: `Kolumna \`True\` w drugiej tabeli to odsetki z wiersza (${CLASSES.map((c, k) => `${c} ${fmtFixed(CLIP_RATES[k], 2)}`).join(', ')}), w trzeciej — z kolumny (${CLASSES.map((c, k) => `${c} ${fmtFixed(CLIPS[k] / TOTAL_CLIP, 2)}`).join(', ')}). pandas sortuje etykiety alfabetycznie i pisze liczby z kropką. Mozaikę rysuje \`statsmodels.graphics.mosaicplot.mosaic(df, ["klasa_sprzetu", "przyciecie"])\`.`,
    },
    {
      title: 'Tempo: przycięcia na godzinę i na sesję',
      code:
        'import pandas as pd\n\n' +
        pyLists() +
        'df = pd.DataFrame({"klasa_sprzetu": sprzet, "przyciecie": przyciecie})\n' +
        `df["liczba_przyciec"] = df.przyciecie * ${EVENTS_PER_CLIP}\n` +
        `df["dlugosc_min"] = df.klasa_sprzetu.map({${CLASSES.map((c, k) => `"${c}": ${MINUTES[k]}`).join(', ')}})\n\n` +
        'g = df.groupby("klasa_sprzetu").agg(sesje=("przyciecie", "size"), przyciecia=("liczba_przyciec", "sum"), minuty=("dlugosc_min", "sum"))\n' +
        'g["godziny"] = g.minuty / 60\n' +
        'g["na_godzine"] = g.przyciecia / g.godziny\n' +
        'g["na_sesje"] = g.przyciecia / g.sesje\n' +
        'print(g)\n' +
        'print("stosunek na godzinę:", g.loc["słaby", "na_godzine"] / g.loc["mocny", "na_godzine"])\n' +
        'print("razem:", g.przyciecia.sum() / g.godziny.sum(), "na godzinę")',
      note: `Wynik: na godzinę ${CLASSES.map((c, k) => `${c} ${fmtNum((CLIPS[k] * EVENTS_PER_CLIP) / HOURS[k], 2)}`).join(', ')}; stosunek słaby / mocny ${fmtNum(RATE_W / RATE_S, 2)}; razem ok. ${fmtNum((TOTAL_CLIP * EVENTS_PER_CLIP) / HOURS.reduce((a, b) => a + b, 0), 2)} na godzinę.`,
    },
  ],
  sql: [
    {
      title: 'Odsetek z wiersza i z kolumny, z mianownikiem',
      code:
        'SELECT\n' +
        '  klasa_sprzetu,\n' +
        '  COUNT(*) AS sesje,\n' +
        '  COUNTIF(liczba_przyciec > 0) AS z_przycieciem,\n' +
        '  SAFE_DIVIDE(COUNTIF(liczba_przyciec > 0), COUNT(*)) AS odsetek_z_wiersza,\n' +
        '  SAFE_DIVIDE(COUNTIF(liczba_przyciec > 0), SUM(COUNTIF(liczba_przyciec > 0)) OVER ()) AS odsetek_z_kolumny,\n' +
        '  SAFE_DIVIDE(COUNTIF(liczba_przyciec > 0), SUM(COUNT(*)) OVER ()) AS odsetek_z_calosci\n' +
        'FROM `projekt.stacja.sesje`\n' +
        "WHERE strefa = 'tunel'\n" +
        "  AND DATE(czas_startu) BETWEEN DATE '2026-07-01' AND DATE '2026-09-30'\n" +
        'GROUP BY klasa_sprzetu\n' +
        'ORDER BY klasa_sprzetu;',
      note: 'Funkcja okna `SUM(…) OVER ()` sumuje wynik agregacji po wszystkich grupach — tak powstaje mianownik odsetka z kolumny i z całości. Kolumna `sesje` to mianownik odsetka z wiersza: zostaw ją w wyniku.',
    },
    {
      title: 'Tempo: przycięcia na godzinę gry',
      code:
        'SELECT\n' +
        '  klasa_sprzetu,\n' +
        '  COUNT(*) AS sesje,\n' +
        '  SUM(liczba_przyciec) AS przyciecia,\n' +
        '  SUM(dlugosc_min) / 60 AS godziny_gry,\n' +
        '  SAFE_DIVIDE(SUM(liczba_przyciec), SUM(dlugosc_min) / 60) AS przyciecia_na_godzine,\n' +
        '  SAFE_DIVIDE(SUM(liczba_przyciec), COUNT(*)) AS przyciecia_na_sesje\n' +
        'FROM `projekt.stacja.sesje`\n' +
        "WHERE strefa = 'tunel'\n" +
        "  AND DATE(czas_startu) BETWEEN DATE '2026-07-01' AND DATE '2026-09-30'\n" +
        'GROUP BY klasa_sprzetu\n' +
        'ORDER BY przyciecia_na_godzine DESC;',
      note: 'Najpierw sumy, potem dzielenie: suma zdarzeń / suma godzin, a nie średnia z temp pojedynczych sesji (krótka sesja z jednym przycięciem dałaby ogromne tempo). `SAFE_DIVIDE` zwraca NULL zamiast błędu przy zerze w mianowniku.',
    },
  ],
  links: [
    { label: 'Rodzaje danych i odsetek', lessonId: '0.2' },
    { label: 'Sesja jako wiersz: jednostka analizy', lessonId: '0.3' },
    { label: 'Średnia ważona: odsetki grup składają się w całość', lessonId: '1.13' },
    { label: 'Paradoks Simpsona: gdy zmienia się skład', lessonId: '1.14' },
    { label: 'Prawdopodobieństwo warunkowe: te same liczby jako szanse', lessonId: '2.4' },
    { label: 'Prawdopodobieństwo całkowite', lessonId: '2.5' },
    { label: 'Rozkład Poissona: zliczenia zdarzeń', lessonId: '3.5' },
    { label: 'Przedziały dla odsetka i tempa', lessonId: '6.6' },
    { label: 'Wielkość efektu: ryzyko względne', lessonId: '7.5' },
    { label: 'Test chi-kwadrat niezależności dla tabeli', lessonId: '8.D8' },
    { label: 'Zdarzenia na jednostkę ekspozycji', lessonId: '12.7' },
  ],
};
