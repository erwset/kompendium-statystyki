/** Lekcja 13.4 — ściąga. */
import type { Sheet } from '../../engine/types';
import { getEntry } from '../registry';
import { CATALOG, FAMILIES } from './model';

const PY = [
  'import numpy as np',
  'import pandas as pd',
  '',
  'rng = np.random.default_rng(7)',
  'n = 1000',
  'df = pd.DataFrame({',
  "    'sesja_id': np.arange(n),",
  "    'czas_klatki_ms': rng.normal(20, 3, n).round(1),",
  '})',
  "df.loc[1::2, 'czas_klatki_ms'] /= 1000          # usterka: połowa sesji w sekundach",
  "print(df['czas_klatki_ms'].describe().round(2))",
  '',
  "licznosci, krawedzie = np.histogram(df['czas_klatki_ms'], bins=35, range=(0, 35))",
  "print('sesje poniżej 1 ms:', licznosci[0])      # słupek przy zerze",
  '',
  '# czy jednostką na pewno jest sesja? wiersze na sesję i duplikaty zdarzeń',
  "zdarzenia = pd.DataFrame({'zdarzenie_id': np.arange(3000), 'sesja_id': rng.integers(0, 40, 3000)})",
  'zdarzenia = pd.concat([zdarzenia, zdarzenia.head(50)])  # 50 wierszy wysłanych dwa razy',
  "print(zdarzenia.groupby('sesja_id').size().describe().round(1))",
  "print('duplikaty:', zdarzenia.duplicated('zdarzenie_id').sum())",
  '',
  '# szansa co najmniej jednego fałszywego alarmu przy 60 porównaniach',
  'print(round(1 - 0.95 ** 60, 3))',
].join('\n');

const SQL_UNIT = [
  '-- co jest wierszem i ile jest niezależnych jednostek',
  'SELECT',
  '  COUNT(*) AS wiersze,',
  '  COUNT(DISTINCT z.sesja_id) AS sesje,',
  '  COUNT(DISTINCT s.uzytkownik) AS gracze',
  'FROM `projekt.stacja.zdarzenia` AS z',
  'JOIN `projekt.stacja.sesje` AS s USING (sesja_id)',
  'WHERE s.dzien BETWEEN @start AND @koniec;',
].join('\n');

const SQL_DUP = [
  '-- zdarzenia wysłane więcej niż raz',
  'SELECT sesja_id, czas, typ, COUNT(*) AS kopie',
  'FROM `projekt.stacja.zdarzenia`',
  'GROUP BY sesja_id, czas, typ',
  'HAVING COUNT(*) > 1',
  'ORDER BY kopie DESC',
  'LIMIT 20;',
].join('\n');

const SQL_SCALE = [
  '-- rząd wielkości: decyle czasu klatki w każdej strefie',
  'SELECT strefa, APPROX_QUANTILES(czas_klatki_ms, 10) AS decyle_ms',
  'FROM `projekt.stacja.klatki`',
  'GROUP BY strefa',
  'ORDER BY strefa;',
].join('\n');

const LINK_IDS = [...new Set([...CATALOG.map((p) => p.owner), '2.6', '13.2', '13.S1'])];

export const sheet: Sheet = {
  words: [
    ...FAMILIES.map((f) => ({ name: `pytanie ${f.id}`, formula: f.short, note: f.name })),
    { name: 'efektywna liczebność', formula: 'liczba próbek / efekt schematu', note: 'lekcja 5.8' },
    { name: 'tempo', formula: 'liczba zdarzeń / czas obserwacji', note: 'lekcja 1.12; błędy na godzinę zamiast na sesję' },
    { name: 'błędy na godzinę', formula: 'błędy na sesję × 60 / minuty sesji', note: 'notatka z tej lekcji' },
    { name: 'średni FPS', formula: 'liczba klatek / czas', note: 'lekcja 12.8; nie średnia z kolumny FPS' },
    { name: 'szansa co najmniej jednego fałszywego alarmu', formula: '1 − (1 − poziom istotności) do potęgi liczba porównań', note: 'lekcje 2.6 i 7.8' },
    { name: 'oczekiwany wynik najgorszych w kolejnym pomiarze', formula: 'środek + rzetelność × (wynik − środek)', note: 'lekcja 9.7' },
  ],
  symbols: [{ tex: '1 - (1-\\alpha)^m', words: 'jeden minus szansa braku fałszywego alarmu w m porównaniach na poziomie alfa' }],
  english: [
    { pl: 'pytanie diagnostyczne', en: 'diagnostic question' },
    { pl: 'katalog błędów', en: 'catalogue of pitfalls / common errors' },
    { pl: 'lista kontrolna', en: 'checklist' },
    { pl: 'sprawdzenie rzędu wielkości', en: 'sanity check (order-of-magnitude check)' },
  ],
  python: [{
    title: 'Szybki przegląd przed analizą',
    code: PY,
    note: 'Wydruk: średnia 9,99 przy medianie 5,11 (połowa sesji w sekundach), 500 sesji poniżej 1 ms; 40 sesji po średnio 76,2 wiersza; 50 duplikatów; szansa fałszywego alarmu 0,954.',
  }],
  sql: [
    { title: 'Kontrola jednostki: wiersze, sesje, gracze', code: SQL_UNIT, note: 'Wierszy dużo więcej niż sesji? Test na wierszach to pseudoreplikacja.' },
    { title: 'Duplikaty zdarzeń', code: SQL_DUP },
    { title: 'Rząd wielkości', code: SQL_SCALE, note: 'Decyle przy zerze obok decyli w okolicy 20 ms zdradzają pomieszane jednostki.' },
  ],
  links: LINK_IDS.map((id) => ({ label: getEntry(id)?.title ?? id, lessonId: id })),
};
