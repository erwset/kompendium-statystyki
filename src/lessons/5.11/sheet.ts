/**
 * Lekcja 5.11 — ściąga. Kod Python uruchomiono w tej postaci (python 3, numpy 2.2, pandas 2.2, ziarno 11); wydruk w `note`.
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany; tabela `projekt.stacja.zdarzenia_proba` z kolumnami `czas`, `typ`,
 * `szansa`, `zdarzenia_w_oknie` (nazwy polskie według ustaleń spójności, nie `events_sampled` / `sample_p` ze specyfikacji).
 */
import { krotnie } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { DAILY, RATE_AFTER, RATE_BEFORE, spreadSaved } from './model';

const NOISE_RATIO = spreadSaved(DAILY, RATE_AFTER) / RATE_AFTER / (spreadSaved(DAILY, RATE_BEFORE) / RATE_BEFORE);

const PY =
  'import numpy as np\n' +
  'import pandas as pd\n\n' +
  'rng = np.random.default_rng(11)\n' +
  'dzien = np.repeat(np.arange(1, 29), 48_000)   # każde przycięcie ma dzień…\n' +
  'doba = rng.random(dzien.size)                 # …i chwilę w dobie (0–1)\n' +
  'szansa = np.where(dzien + doba < 14 + 14 / 24, 0.10, 0.02)   # zmiana 14. dnia o 14:00\n' +
  'df = pd.DataFrame({"dzien": dzien, "szansa": szansa})\n' +
  'df = df[rng.random(len(df)) < df["szansa"]]   # zostają tylko zapisane\n\n' +
  'zapisane = df.groupby("dzien").size()\n' +
  'odtworzone = df.assign(w=1 / df["szansa"]).groupby("dzien")["w"].sum()\n' +
  'print(zapisane.loc[[13, 14, 15]].tolist())\n' +
  'print(odtworzone.loc[[13, 14, 15]].round().astype(int).tolist())\n' +
  'print(round(odtworzone.mean()))';

const SQL_DAILY =
  '-- zapisane wiersze i przycięcia odtworzone z szansy zapisanej przy rekordzie\n' +
  'SELECT\n' +
  '  DATE(czas) AS dzien,\n' +
  '  COUNT(*) AS zapisane,\n' +
  '  SUM(1 / szansa) AS odtworzone\n' +
  'FROM `projekt.stacja.zdarzenia_proba`\n' +
  "WHERE typ = 'przyciecie'\n" +
  'GROUP BY dzien\n' +
  'ORDER BY dzien;';

const SQL_CHECK =
  '-- kontrola zmian samplera: jakie szanse zapisu występowały w kolejnych dniach\n' +
  'SELECT\n' +
  '  DATE(czas) AS dzien,\n' +
  '  APPROX_TOP_COUNT(szansa, 3) AS szanse\n' +
  'FROM `projekt.stacja.zdarzenia_proba`\n' +
  "WHERE typ = 'przyciecie'\n" +
  'GROUP BY dzien\n' +
  'ORDER BY dzien;';

const SQL_HOURS =
  '-- godziny z limitem zapisu: szansa godziny = zapisane / przyszłe\n' +
  'SELECT\n' +
  '  TIMESTAMP_TRUNC(czas, HOUR) AS godzina,\n' +
  '  COUNT(*) AS zapisane,\n' +
  '  MAX(zdarzenia_w_oknie) AS przyszle,\n' +
  '  COUNT(*) / MAX(zdarzenia_w_oknie) AS szansa_godziny,\n' +
  '  SUM(1 / szansa) AS odtworzone\n' +
  'FROM `projekt.stacja.zdarzenia_proba`\n' +
  "WHERE typ = 'przyciecie'\n" +
  '  AND DATE(czas) = DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY)\n' +
  'GROUP BY godzina\n' +
  'ORDER BY godzina;';

export const sheet: Sheet = {
  words: [
    { name: 'liczba w całości', formula: 'suma po rekordach (1 / szansa zapisana przy rekordzie)', note: 'szansa musi być zapisana przy każdym rekordzie, nie w osobnej tabeli ustawień' },
    { name: 'waga rekordu', formula: '1 / szansa zapisana przy rekordzie' },
    { name: 'szansa w oknie przy limicie zapisu', formula: 'zapisane w oknie / przyszłe w oknie', note: 'znana dopiero po zamknięciu okna' },
    { name: 'rozrzut odtworzonej liczby', formula: 'rozrzut liczby zapisanych / szansa', note: `przy jednej stałej szansie; po zmianie częstości dzień jest ${krotnie(NOISE_RATIO)} bardziej poszarpany` },
  ],
  symbols: [
    { tex: '\\pi_i(t)', words: 'pi z indeksem i w chwili t: szansa wylosowania rekordu i, zależna od chwili t (to nie liczba 3,14)' },
    { tex: '\\hat{Y} = \\sum_i 1 / \\pi_i(t)', words: 'odtworzona liczba wszystkich przycięć: suma po zapisanych rekordach z jedynki podzielonej przez ich szansę w chwili zapisu' },
  ],
  english: [
    { pl: 'próbkowanie adaptacyjne', en: 'adaptive sampling' },
    { pl: 'limit zapisu', en: 'rate limiting' },
    { pl: 'ślad', en: 'trace' },
    { pl: 'decyzja na początku śladu', en: 'head-based sampling' },
    { pl: 'decyzja na końcu śladu', en: 'tail-based sampling' },
    { pl: 'szansa wylosowania', en: 'inclusion probability' },
    { pl: 'waga próbkowa', en: 'sampling (design) weight' },
  ],
  python: [{
    title: 'Zapisane i odtworzone przycięcia dziennie po zmianie częstości', code: PY,
    note: 'Wydruk w trzech wierszach: zapisane w dniach 13, 14 i 15: 4 859, 3 197 i 899; odtworzone: 48 590, 48 090 i 44 950; średnia odtworzonych 47 514 dziennie. Dzień 14 ma dwie szanse, więc nie wolno go mnożyć jedną wagą. Dzień 15 wyszedł o ok. dwa typowe rozrzuty niżej od prawdy 48 000: po zmianie szum dnia jest większy.',
  }],
  sql: [
    { title: 'Zapisane i odtworzone przycięcia na dzień', code: SQL_DAILY, note: 'COUNT(*) to liczba wierszy tabeli, a nie liczba przycięć.' },
    { title: 'Kontrola zmian samplera', code: SQL_CHECK, note: 'Dzień, w którym pojawia się nowa szansa, to chwila zmiany częstości.' },
    { title: 'Godziny z limitem zapisu', code: SQL_HOURS },
  ],
  links: [
    { label: 'Losowanie bez zwracania i ze strumienia', lessonId: '4.15' },
    { label: 'Próbkowanie procentowe i przez skrót', lessonId: '5.5' },
    { label: 'Nierówne szanse i wagi', lessonId: '5.9' },
    { label: 'Próbkowanie rzadkich zdarzeń', lessonId: '5.10' },
    { label: 'Obciążenia doboru', lessonId: '5.12' },
    { label: 'Składniki szeregu', lessonId: '10.1' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
  ],
};
