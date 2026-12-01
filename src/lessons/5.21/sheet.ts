/**
 * Lekcja 5.21 — ściąga. Python uruchomiony w tej postaci (numpy 2, pandas); wyniki w PY_RUN.
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany. Tabele według ustaleń spójności (nie `events` / `sessions`
 * ze specyfikacji): `projekt.stacja.sesje` (`sesja_id` STRING, `uzytkownik`, `dlugosc_min`), `projekt.stacja.zdarzenia`
 * (`sesja_id`, `czas`, `typ`), `projekt.stacja.klatki` (`sesja_id`, `czas`, `czas_klatki_ms`).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BLOCK_RATE, EVENTS_PER_SESSION, N_EVENTS, N_USERS, RATE, SD_SESSION, USER_GROUPS, blockError, blockSessionsTaken, expectedJoin, shareSpread, visibleChance } from './model';

/** Wydruk kodu Python (ziarna 1, 2, 3; sól 'm11'). */
const ev = (n: number): string => fmtCount(n, 'zdarzenie', 'zdarzenia', 'zdarzeń');
const PY_RUN = { rows: 6300, users100: 150_300, joined: 74, perSession: 0.74, keptUsers: 19, perSessionHash: 63 };

const PY_SAMPLE = [
  'import numpy as np',
  'import pandas as pd',
  '',
  'rng = np.random.default_rng(1)',
  `# dzień Stacji: 2 000 graczy, 10 000 sesji, ${EVENTS_PER_SESSION} zdarzenia na sesję`,
  `sesji_gracza = np.repeat([${USER_GROUPS.map((g) => g.sessions).join(', ')}], [${USER_GROUPS.map((g) => g.users).join(', ')}])`,
  "sesje = pd.DataFrame({'sesja_id': np.arange(10_000),",
  "                      'uzytkownik': rng.permutation(np.repeat(np.arange(2_000), sesji_gracza))})",
  `zdarzenia = sesje.loc[sesje.index.repeat(${EVENTS_PER_SESSION})].reset_index(drop=True)`,
  '',
  'proba = zdarzenia.sample(frac=0.01, random_state=1)  # powtarzalne z ziarnem',
  'print(len(proba), proba.uzytkownik.nunique() * 100)',
  '',
  's = sesje.sample(frac=0.01, random_state=2)          # dwa osobne losowania',
  'z = zdarzenia.sample(frac=0.01, random_state=3)',
  'po_zlaczeniu = z.sesja_id.isin(s.sesja_id).sum()',
  'print(po_zlaczeniu, round(po_zlaczeniu / len(s), 2))',
].join('\n');

const PY_HASH = [
  'import hashlib',
  '',
  'def hash_unit(klucz, sol):',
  "    h = hashlib.sha256(f'{sol}:{klucz}'.encode()).digest()",
  "    return int.from_bytes(h[:8], 'big') / 2**64",
  '',
  'gracze = pd.Series(sesje.uzytkownik.unique())',
  "keep = gracze[gracze.map(lambda u: hash_unit(u, 'm11')) < 0.01]",
  'sesje_p = sesje[sesje.uzytkownik.isin(keep)]          # to samo wyrażenie w każdej tabeli',
  'zdarzenia_p = zdarzenia[zdarzenia.uzytkownik.isin(keep)]',
  'print(len(keep), len(keep) * 100, len(zdarzenia_p) / len(sesje_p))',
].join('\n');

const SQL_TABLESAMPLE = [
  '-- szybka średnia: losowe bloki danych, czytane są tylko one (wynik niepowtarzalny)',
  'SELECT AVG(czas_klatki_ms) AS sredni_czas_klatki_ms',
  'FROM `projekt.stacja.klatki` TABLESAMPLE SYSTEM (1 PERCENT);',
].join('\n');

const SQL_RAND = [
  '-- 1% wierszy: każde uruchomienie bierze inne wiersze',
  "SELECT COUNTIF(typ = 'blad') / COUNT(*) AS odsetek_bledow",
  'FROM `projekt.stacja.zdarzenia`',
  'WHERE RAND() < 0.01;',
].join('\n');

const SQL_LIMIT = [
  '-- dokładnie 300 sesji; czyta i sortuje całą tabelę',
  'SELECT sesja_id',
  'FROM `projekt.stacja.sesje`',
  'ORDER BY RAND()',
  'LIMIT 300;',
].join('\n');

const SQL_HASH = [
  '-- 1% graczy, ci sami w każdej tabeli i każdego dnia: to samo wyrażenie ze skrótem wszędzie',
  'WITH proba_sesji AS (',
  '  SELECT sesja_id, uzytkownik',
  '  FROM `projekt.stacja.sesje`',
  "  WHERE ABS(MOD(FARM_FINGERPRINT(CONCAT('m11:', CAST(uzytkownik AS STRING))), 100)) = 0",
  ')',
  'SELECT',
  '  COUNT(DISTINCT p.uzytkownik) * 100 AS gracze_oszacowanie,',
  '  COUNT(z.czas) / COUNT(DISTINCT p.sesja_id) AS zdarzen_na_sesje',
  'FROM proba_sesji AS p',
  'LEFT JOIN `projekt.stacja.zdarzenia` AS z ON z.sesja_id = p.sesja_id;',
].join('\n');

export const sheet: Sheet = {
  words: [
    { name: 'suma w całej tabeli', formula: 'suma w próbie / szansa', note: 'Tak skalujemy sumy po wierszach (zliczenia zdarzeń, sumy czasu): waga = 1 / szansa. Średnia i odsetek z próby zostają bez zmian.' },
    { name: 'nieskalowalne', formula: 'liczba unikalnych, maksimum i minimum, skrajne percentyle, obecność rzadkiej kategorii' },
    {
      name: 'szansa widoczności gracza',
      formula: '1 − (1 − szansa) do potęgi liczba jego wierszy',
      note: `W lekcji: gracz z jedną sesją ma ${ev(EVENTS_PER_SESSION)}, szansa ${fmtFixed(visibleChance(1), 3)}; dlatego liczba unikalnych × ${fmtInt(1 / RATE)} wychodzi kilkadziesiąt razy za duża.`,
    },
    {
      name: 'zdarzenia po złączeniu osobno losowanych tabel',
      formula: 'zdarzenia × szansa₁ × szansa₂',
      note: `W lekcji: ${fmtInt(N_EVENTS)} × ${fmtNum(RATE, 2)} × ${fmtNum(RATE, 2)} = ${fmtInt(expectedJoin())}. Wspólny skrót klucza w obu tabelach: zostaje szansa, nie jej kwadrat.`,
    },
    {
      name: 'błąd średniej przy TABLESAMPLE',
      formula: 'odchylenie między sesjami / pierwiastek z liczby sesji × pierwiastek z (1 − frakcja)',
      note: `Liczony z bloków albo sesji (lekcja 5.8), nie z wierszy. W lekcji: ${fmtFixed(SD_SESSION, 2)} / ${fmtFixed(Math.sqrt(blockSessionsTaken()), 2)} × ${fmtFixed(Math.sqrt(1 - BLOCK_RATE), 3)} = ${fmtFixed(blockError(), 2)} ms.`,
    },
  ],
  symbols: [
    { tex: 'P(\\text{para}) = p_1 \\cdot p_2', words: 'para wierszy przetrwa złączenie dwóch osobnych losowań z szansą p₁ razy p₂' },
    { tex: 'P(\\text{para}) = p', words: 'przy wspólnym skrócie klucza w obu tabelach para przetrwa z szansą p' },
  ],
  english: [
    { pl: 'podpróbka', en: 'subsample' },
    { pl: 'próbkowanie bloków', en: 'block (system) sampling' },
    { pl: 'skrót', en: 'hash (FARM_FINGERPRINT)' },
    { pl: 'liczba unikalnych', en: 'distinct count' },
    { pl: 'złączenie', en: 'join' },
  ],
  python: [
    {
      title: 'Podpróbka w pandas: liczba unikalnych i złączenie dwóch losowań',
      code: PY_SAMPLE,
      note: `Wynik: ${fmtInt(PY_RUN.rows)} wierszy i ${fmtInt(PY_RUN.users100)} „graczy” (jest ich ${fmtInt(N_USERS)}); po złączeniu ${verbFor(PY_RUN.joined, 'zostało', 'zostały', 'zostało')} ${ev(PY_RUN.joined)}, ${fmtNum(PY_RUN.perSession, 2)} na sesję zamiast ${EVENTS_PER_SESSION}.`,
    },
    {
      title: 'Spójna próba graczy przez skrót',
      code: PY_HASH,
      note: `Dopisz pod poprzednim kodem. Wynik: ${PY_RUN.keptUsers} graczy, × 100 = ${fmtInt(PY_RUN.keptUsers * 100)}; ${ev(PY_RUN.perSessionHash)} na sesję — całe sesje przeżyły.`,
    },
  ],
  sql: [
    { title: 'TABLESAMPLE: szybka średnia', code: SQL_TABLESAMPLE, note: 'Jednostką losowania jest blok danych: błąd licz z bloków (sesji), nie z wierszy.' },
    { title: 'RAND(): procent wierszy', code: SQL_RAND, note: `Niepowtarzalne. Odsetek przeżywa (typowy rozrzut ${fmtFixed(shareSpread() * 100, 3)} punktu procentowego przy ${fmtPct(RATE)}), liczby unikalnych i maksima — nie.` },
    { title: 'ORDER BY RAND() LIMIT: dokładna liczba', code: SQL_LIMIT, note: 'Pełny odczyt i sortowanie. Wersja powtarzalna: ORDER BY FARM_FINGERPRINT(CAST(sesja_id AS STRING)) LIMIT 300.' },
    {
      title: 'Spójna próba graczy przez skrót',
      code: SQL_HASH,
      note: '`ABS(MOD(…))` zamiast `MOD(ABS(…))`: `ABS` na najmniejszej liczbie INT64 rzuca błąd. W tabeli zdarzeń nie ma gracza, więc bierze ona próbę przez złączenie z próbą sesji — to wciąż ten sam skrót.',
    },
  ],
  links: [
    { label: 'Skrót i sól', lessonId: '4.12' },
    { label: 'RAND() w BigQuery', lessonId: '4.20' },
    { label: 'Prosta próba losowa', lessonId: '5.3' },
    { label: 'Próbkowanie procentowe i przez skrót', lessonId: '5.5' },
    { label: 'Na jakim poziomie losować', lessonId: '5.6' },
    { label: 'Próbkowanie grupowe i efekt schematu', lessonId: '5.8' },
    { label: 'Wagi i szansa wylosowania', lessonId: '5.9' },
    { label: 'Rzadkie zdarzenia i reguła trzech', lessonId: '5.10' },
    { label: 'Ile próbek potrzeba', lessonId: '5.20' },
    { label: 'Skalowanie do całości', lessonId: '5.22' },
  ],
};
