/**
 * Lekcja 5.22 — ściąga. Python uruchomiony w tej postaci (numpy 2); wydruki w `note`.
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany. Tabele według ustaleń spójności (nie `events_sub` ze specyfikacji):
 * `projekt.stacja.zdarzenia_proba` (podpróbka 2% zdarzeń), `projekt.stacja.zdarzenia_proba_sesji` (2% sesji ze wszystkimi
 * zdarzeniami), `projekt.stacja.zdarzenia` (`sesja_id`, `czas`, `typ`), `projekt.stacja.sesje` (`sesja_id`, `uzytkownik`),
 * `projekt.stacja.klatki` (`czas_klatki_ms`).
 */
import type { Sheet } from '../../engine/types';

const PY_SCALE = [
  'import numpy as np',
  '',
  'k, p = 184, 0.02                       # błędy w podpróbce, szansa wylosowania',
  'est = k / p                            # oszacowanie liczby',
  'se = np.sqrt(k * (1 - p)) / p          # błąd standardowy (próba zdarzeń)',
  'print(est, round(se, 1), round(est - 2 * se), round(est + 2 * se))',
  '',
  '# próba sesji: liczba błędów w każdej wylosowanej sesji z błędem',
  'per_session = np.repeat([1, 2, 4, 6], [80, 25, 9, 3])',
  'se_s = np.sqrt((1 - p) / p**2 * (per_session**2).sum())',
  'print(per_session.sum(), round(se_s, 1), round(se_s / se, 2))',
  '',
  '# zero w próbie: reguła trzech i wynik dokładny',
  'print(3 / p, int(np.log(0.05) / np.log(1 - p)))',
].join('\n');

const PY_SIM = [
  'rng = np.random.default_rng(1)',
  'sims = rng.binomial(9000, p, size=1000) / p   # 1 000 podpróbek z bazy z 9 000 błędów',
  'print(np.percentile(sims, [2.5, 97.5]), round(sims.std(), 1))',
].join('\n');

const SQL_EVENTS = [
  '-- podpróbka 2% zdarzeń (skrót event_id): każdy wiersz ma szansę 0.02',
  'SELECT',
  '  COUNT(*) / 0.02 AS oszacowanie,',
  '  SQRT(COUNT(*) * 0.98) / 0.02 AS blad_standardowy',
  'FROM `projekt.stacja.zdarzenia_proba`',
  "WHERE typ = 'render_error';",
].join('\n');

const SQL_SESSIONS = [
  '-- podpróbka 2% sesji ze wszystkimi zdarzeniami: błąd z sum po sesjach',
  'WITH s AS (',
  "  SELECT sesja_id, COUNTIF(typ = 'render_error') AS y",
  '  FROM `projekt.stacja.zdarzenia_proba_sesji`',
  '  GROUP BY sesja_id',
  ')',
  'SELECT',
  '  SUM(y) / 0.02 AS oszacowanie,',
  '  SQRT(0.98 / POW(0.02, 2) * SUM(y * y)) AS blad_standardowy',
  'FROM s;',
].join('\n');

const SQL_SKETCH = [
  '-- szkic na PEŁNEJ tabeli: unikalni gracze z błędem (HyperLogLog)',
  'SELECT APPROX_COUNT_DISTINCT(s.uzytkownik) AS gracze_z_bledem',
  'FROM `projekt.stacja.zdarzenia` AS z',
  'JOIN `projekt.stacja.sesje` AS s USING (sesja_id)',
  "WHERE z.typ = 'render_error';",
  '',
  '-- przybliżone p99 czasu klatki na pełnej tabeli',
  'SELECT APPROX_QUANTILES(czas_klatki_ms, 100)[OFFSET(99)] AS p99_ms',
  'FROM `projekt.stacja.klatki`;',
].join('\n');

export const sheet: Sheet = {
  words: [
    { name: 'oszacowanie liczby', formula: 'liczba w próbie / szansa wylosowania' },
    { name: 'błąd standardowy (próba elementów)', formula: '√(liczba w próbie × (1 − szansa)) / szansa' },
    { name: 'błąd standardowy (próba grup, np. sesji)', formula: '√((1 − szansa) / szansa² × suma kwadratów liczb w wylosowanych grupach)' },
    { name: 'dokładność', formula: '2 × błąd standardowy' },
    { name: 'zakres oszacowania', formula: 'oszacowanie ± dokładność', note: 'obejmuje prawdę w ok. 95% podpróbek; pełny sens takiego zakresu — lekcja 6.5' },
    { name: 'zero w próbie: górna granica w całości', formula: '3 / szansa', note: 'w całości najpewniej mniej zdarzeń niż ta liczba (reguła trzech)' },
  ],
  symbols: [
    { tex: '\\hat{Y} = \\sum_i y_i / \\pi', words: 'oszacowanie sumy: wartości y z próby dzielone przez szansę wylosowania π (pi) i dodane' },
    { tex: '\\hat{V}(\\hat{Y}) = \\sum_i \\frac{1 - \\pi}{\\pi^2} y_i^2', words: 'oszacowana wariancja: suma po wylosowanych jednostkach z (1 − szansa) / szansa² × wartość²' },
    { tex: 'SE = \\sqrt{\\hat{V}}', words: 'błąd standardowy to pierwiastek z wariancji' },
  ],
  english: [
    { pl: 'skalowanie', en: 'expansion (scaling up)' },
    { pl: 'oszacowanie Horvitza–Thompsona', en: 'Horvitz–Thompson estimator' },
    { pl: 'szkic przybliżony', en: 'sketch' },
    { pl: 'HyperLogLog', en: 'HyperLogLog (approximate distinct count)' },
    { pl: 't-digest', en: 't-digest (approximate quantiles)' },
    { pl: 'dokładność oszacowania', en: 'margin of error' },
  ],
  python: [
    { title: 'Oszacowanie, błąd standardowy i zakres', code: PY_SCALE,
      note: 'Wynik: oszacowanie 9 200, błąd standardowy 671,4, zakres 7 857 – 10 543; przy próbie sesji suma 184, błąd 1 028,8, czyli 1,53 raza więcej; reguła trzech 150, dokładnie 148. Szkice w Pythonie: pakiet datasketches (hll_sketch, kll_floats_sketch) albo tdigest — nieuruchamiane tutaj.' },
    { title: 'Sprawdzenie symulacją (po pierwszym fragmencie)', code: PY_SIM, note: 'Wynik: środkowe 95% oszacowań od 7 800 do 10 301,25, ich rozrzut 639,8.' },
  ],
  sql: [
    { title: 'Oszacowanie i błąd standardowy (próba zdarzeń)', code: SQL_EVENTS },
    { title: 'To samo przy próbie sesji', code: SQL_SESSIONS, note: 'Sesje bez błędu dają y = 0 i nic nie dokładają do sum.' },
    { title: 'Szkice na pełnej tabeli', code: SQL_SKETCH, note: 'Wyniku szkicu z podpróbki nie mnożymy przez wagę.' },
  ],
  links: [
    { label: 'Próbkowanie procentowe i przez skrót', lessonId: '5.5' },
    { label: 'Próbkowanie grupowe i efekt schematu', lessonId: '5.8' },
    { label: 'Nierówne szanse i wagi', lessonId: '5.9' },
    { label: 'Rzadkie zdarzenia i reguła trzech', lessonId: '5.10' },
    { label: 'Ile danych potrzeba', lessonId: '5.20' },
    { label: 'Podpróbka z dużej bazy', lessonId: '5.21' },
    { label: 'Przedział ufności', lessonId: '6.5' },
    { label: 'Bootstrap grupowy', lessonId: '6.9' },
  ],
};
