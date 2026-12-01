/**
 * Lekcja 5.1 — ściąga: wzory słowne, symbole, terminy PL–EN, Python (pandas), SQL (BigQuery), odnośniki.
 *
 * Kod Python uruchomiono w tej postaci (pandas): wypisuje 13.43, 13.82, wynik próby i tabelkę składu
 * (braki 1 000 / 450 / 0, awarie 27,0 / 14,0 / 7,0%). Liczby w kodzie wstawiane z prawdy dnia (truthCounts).
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany. Tabele: `projekt.stacja.sesje` (wiersz = sesja,
 * kolumny jak w innych lekcjach + `czy_test`), `projekt.stacja.logowania` (serwer logowania — wszystkie sesje).
 */
import { fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { HW_NAMES, SAMPLE_N, truth, truthCounts } from './model';

const T = truthCounts();
const TT = truth();
const real = TT.pop.map((p, k) => p - TT.old[k]);
const realCrash = TT.crash.map((c, k) => c - TT.oldCrash[k]);
const list = (xs: string[]): string => xs.join(' + ');

const PY_MAIN =
  'import pandas as pd\n\n' +
  '# wczorajsza tabela sesje: sesje graczy z telemetrią + wiersze botów (czy_test)\n' +
  `sprzet = ${list(HW_NAMES.map((h, k) => `["${h}"] * ${real[k]}`))} + ["bot"] * ${T.bots}\n` +
  `awaria = ${list(HW_NAMES.map((_, k) => `[True] * ${realCrash[k]} + [False] * ${real[k] - realCrash[k]}`))} + [False] * ${T.bots}\n` +
  `df = pd.DataFrame({"sprzet": sprzet, "awaria": awaria, "czy_test": [False] * ${T.real} + [True] * ${T.bots}})\n\n` +
  'print("cała tabela (spis pełny):", round(100 * df["awaria"].mean(), 2))\n' +
  'gracze = df[~df["czy_test"]]                       # filtr nadpokrycia\n' +
  'print("bez botów:", round(100 * gracze["awaria"].mean(), 2))\n' +
  `proba = df.sample(n=${SAMPLE_N}, random_state=7)           # prosta próba losowa z operatu\n` +
  `print("próba ${SAMPLE_N}:", round(100 * proba["awaria"].mean(), 2))`;

const PY_FRAME =
  '# skład operatu kontra wszystkie sesje z serwera logowania\n' +
  `logowania = pd.Series({${HW_NAMES.map((h, k) => `"${h}": ${TT.pop[k]}`).join(', ')}})\n` +
  'sklad = pd.crosstab(gracze["sprzet"], gracze["awaria"])\n' +
  'sklad["w_tabeli"] = sklad.sum(axis=1)\n' +
  'sklad["logowania"] = logowania\n' +
  'sklad["brak"] = sklad["logowania"] - sklad["w_tabeli"]\n' +
  'sklad["awarie_proc"] = (100 * sklad[True] / sklad["w_tabeli"]).round(1)\n' +
  'print(sklad[["logowania", "w_tabeli", "brak", "awarie_proc"]])';

const SQL_RATE =
  '-- odsetek awarii w operacie: wczorajsze wiersze tabeli bez botów\n' +
  'SELECT\n' +
  '  COUNT(*) AS wiersze,\n' +
  '  COUNTIF(awaria) AS awarie,\n' +
  '  ROUND(100 * COUNTIF(awaria) / COUNT(*), 2) AS odsetek_awarii\n' +
  'FROM `projekt.stacja.sesje`\n' +
  'WHERE DATE(czas_startu) = DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY)\n' +
  '  AND NOT czy_test;';

const SQL_CHECK =
  '-- zapytanie kontrolne: ilu sesji z serwera logowania brakuje w tabeli, w podziale na sprzęt\n' +
  'WITH logowania AS (\n' +
  '  SELECT\n' +
  '    klasa_sprzetu,  -- 0 słaby, 1 średni, 2 mocny\n' +
  '    COUNT(DISTINCT sesja_id) AS sesje\n' +
  '  FROM `projekt.stacja.logowania`\n' +
  '  WHERE DATE(czas_logowania) = DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY)\n' +
  '  GROUP BY klasa_sprzetu\n' +
  '),\n' +
  'tabela AS (\n' +
  '  SELECT klasa_sprzetu, COUNT(*) AS wiersze, COUNTIF(awaria) AS awarie\n' +
  '  FROM `projekt.stacja.sesje`\n' +
  '  WHERE DATE(czas_startu) = DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY)\n' +
  '    AND NOT czy_test\n' +
  '  GROUP BY klasa_sprzetu\n' +
  ')\n' +
  'SELECT\n' +
  '  l.klasa_sprzetu,\n' +
  '  l.sesje AS w_logowaniach,\n' +
  '  IFNULL(t.wiersze, 0) AS w_tabeli,\n' +
  '  l.sesje - IFNULL(t.wiersze, 0) AS brak,\n' +
  '  ROUND(100 * SAFE_DIVIDE(t.wiersze, l.sesje), 1) AS pokrycie_proc,\n' +
  '  ROUND(100 * SAFE_DIVIDE(t.awarie, t.wiersze), 1) AS awarie_proc\n' +
  'FROM logowania AS l\n' +
  'LEFT JOIN tabela AS t USING (klasa_sprzetu)\n' +
  'ORDER BY brak DESC;';

export const sheet: Sheet = {
  words: [
    { name: 'odsetek w operacie', formula: 'pasujące wiersze operatu / wszystkie wiersze operatu', note: 'Opisuje operat. Populację opisuje tylko wtedy, gdy operat ją pokrywa.' },
    {
      name: 'rozjazd operatu',
      formula: 'wynik z operatu − wynik w populacji',
      note: 'Znany tylko w świecie wygenerowanym albo z zewnętrznego źródła (np. logi serwera logowania). Losowanie i większa próba go nie zmniejszają.',
    },
    { name: 'odsetek po filtrze nadpokrycia', formula: 'awarie w sesjach graczy / (wszystkie wiersze − wiersze botów)', note: 'Filtr usuwa nadpokrycie; niedopokrycia nie usuwa.' },
  ],
  symbols: [
    { tex: 'U', words: 'populacja: zbiór wszystkich jednostek, o których chcemy mówić (tu wszystkie wczorajsze sesje)' },
    { tex: 'N', words: 'liczebność populacji' },
    { tex: 'F', words: 'operat: lista, z której liczymy lub losujemy (tu wiersze tabeli sesje)' },
    { tex: 's', words: 'próba: część operatu wzięta do liczenia' },
    { tex: 'n', words: 'liczebność próby' },
    { tex: 's \\subset F', words: '„próba jest częścią operatu”; operat nie musi być częścią populacji' },
  ],
  english: [
    { pl: 'populacja', en: 'population' },
    { pl: 'operat', en: 'sampling frame' },
    { pl: 'niedopokrycie', en: 'undercoverage' },
    { pl: 'nadpokrycie', en: 'overcoverage' },
    { pl: 'spis pełny', en: 'census' },
    { pl: 'próba', en: 'sample' },
  ],
  python: [
    { title: 'Spis pełny, filtr botów i próba z operatu (pandas)', code: PY_MAIN, note: 'Wszystkie trzy wyniki opisują tabelę. Do prawdy w Stacji żaden nie dochodzi, bo sesji starego klienta w tabeli nie ma.' },
    {
      title: 'Skład operatu kontra serwer logowania',
      code: PY_FRAME,
      note: `Ciąg dalszy poprzedniego kodu. Braki ${TT.old.map((x) => fmtInt(x)).join(' / ')} w klasach ${HW_NAMES.join(' / ')}: brakuje głównie klasy, która psuje się najczęściej, więc wynik z tabeli jest za niski.`,
    },
  ],
  sql: [
    { title: 'Odsetek awarii w operacie, bez botów', code: SQL_RATE, note: 'Założenia: jeden wiersz na sesję, `awaria` i `czy_test` typu BOOL, `czas_startu` typu TIMESTAMP. Wynik opisuje sesje klienta z telemetrią.' },
    {
      title: 'Zapytanie kontrolne: pokrycie operatu według sprzętu',
      code: SQL_CHECK,
      note: 'Założenie: `projekt.stacja.logowania` ma wiersz na każde logowanie, z `sesja_id`, `klasa_sprzetu` i `czas_logowania`, także dla starego klienta. `SAFE_DIVIDE` daje NULL zamiast błędu przy klasie bez wierszy.',
    },
  ],
  links: [
    { label: 'Co jest jednym wierszem: jednostka analizy', lessonId: '0.3' },
    { label: 'Błąd losowy i obciążenie', lessonId: '5.2' },
    { label: 'Na jakim poziomie losować', lessonId: '5.6' },
    { label: 'Nierówne szanse i wagi', lessonId: '5.9' },
    { label: 'Obciążenia doboru', lessonId: '5.12' },
    { label: 'Reprezentatywność: skład operatu wobec całości', lessonId: '5.23' },
    { label: 'Wyrównanie składu', lessonId: '11.11' },
  ],
};
