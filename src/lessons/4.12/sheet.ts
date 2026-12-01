/**
 * Lekcja 4.12 — ściąga. Fragmenty Pythona uruchomiono w tej postaci (Python 3, numpy 2, pandas 2);
 * wydruki pierwszego fragmentu pochodzą z funkcji model.ts. SQL sprawdzony pod składnię BigQuery.
 */
import { fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { MOD_BASE, N_PLAYERS, PCT, SALT_A, SALT_B, TRACE_1, countOf, expectedOverlap, experiment, overlap, telemetry } from './model';

const LESSON_PY = [
  'M = 0xFFFFFFFF',
  '',
  'def wymieszaj(h):            # fmix32 z MurmurHash3',
  '    h ^= h >> 16',
  '    h = (h * 0x85EBCA6B) & M',
  '    h ^= h >> 13',
  '    h = (h * 0xC2B2AE35) & M',
  '    h ^= h >> 16',
  '    return h',
  '',
  'def skrot(klucz, sol):',
  '    return wymieszaj(wymieszaj(klucz) ^ sol)',
  '',
  'h = skrot(1, 1)',
  'print(h, round(h / 2**32, 4), h % 100)',
  'proba = {g for g in range(1, 10_001) if skrot(g, 1) % 100 < 5}',
  'eksp = {g for g in range(1, 10_001) if skrot(g, 2) % 100 < 5}',
  'print(len(proba), len(eksp), len(proba & eksp))',
].join('\n');

const SHA_PY = [
  'import hashlib',
  '',
  'def w_probie(gracz, sol, procent):',
  "    napis = f'{sol}:{gracz}'.encode()",
  "    h = int.from_bytes(hashlib.sha256(napis).digest()[:8], 'big')",
  '    return h % 100 < procent',
  '',
  "tele = {g for g in range(1, 10_001) if w_probie(g, 'telemetria-2026', 5)}",
  "samo = {g for g in range(1, 10_001) if w_probie(g, 'samouczek-2026', 5)}",
  'print(len(tele), len(samo), len(tele & samo))',
].join('\n');

const PHILOX_PY = [
  'import numpy as np',
  '',
  'gen = np.random.Generator(np.random.Philox(key=42))',
  'print(gen.integers(0, 100, size=3))',
  'bit = np.random.Philox(key=42)',
  'bit.advance(1_000_000)          # skok bez liczenia poprzednich',
  'print(np.random.Generator(bit).integers(0, 100, size=3))',
].join('\n');

const PANDAS_PY = [
  'import numpy as np',
  'import pandas as pd',
  '',
  "df = pd.DataFrame({'gracz': np.arange(1, 10_001)})",
  "df['w_probie'] = pd.util.hash_pandas_object(df['gracz'], index=False) % 100 < 5",
  "print(df['w_probie'].sum())",
].join('\n');

const SAMPLE_SQL = "MOD(ABS(FARM_FINGERPRINT(CONCAT('telemetria-2026:', CAST(uzytkownik AS STRING)))), 100) < 5";

export const sheet: Sheet = {
  words: [
    { name: 'skrót', formula: 'wymieszaj(wymieszaj(klucz) XOR sól)', note: `Lekcja: gracz ${TRACE_1.key}, sól ${TRACE_1.salt} → ${fmtInt(TRACE_1.hash)}.` },
    { name: 'ułamek', formula: 'skrót / 2^32', note: 'Liczba od 0 do 1 (nigdy dokładnie 1).' },
    { name: 'gracz w próbie', formula: 'skrót modulo 100 < procent', note: `Lekcja: ${fmtInt(TRACE_1.hash)} modulo ${MOD_BASE} daje ${TRACE_1.rem}, więc gracz ${TRACE_1.key} jest poza próbą ${PCT}%.` },
    { name: 'liczba numer n', formula: 'skrót(klucz, n)', note: 'Generator licznikowy: każdą liczbę liczy się wprost, bez poprzednich.' },
    {
      name: 'spodziewana część wspólna dwóch prób z różnymi solami', formula: 'liczba graczy × szansa A × szansa B',
      note: `Lekcja: ${fmtInt(N_PLAYERS)} × ${fmtNum(PCT / MOD_BASE, 2)} × ${fmtNum(PCT / MOD_BASE, 2)} = ${fmtNum(expectedOverlap(N_PLAYERS, PCT, PCT), 1)} (na siatce ${fmtInt(overlap(telemetry(), experiment()))}). Przy tej samej soli część wspólna to cała mniejsza próba.`,
    },
  ],
  symbols: [
    { tex: 'h(k, s)', words: 'skrót klucza k z solą s' },
    { tex: 'h(k, s) \\bmod 100 < p', words: 'gracz w próbie p%' },
    { tex: 'u_n = h(k, n) / 2^{32}', words: 'liczba numer n z generatora licznikowego (jako ułamek)' },
  ],
  english: [
    { pl: 'skrót, funkcja skrótu', en: 'hash, hash function' },
    { pl: 'sól', en: 'salt' },
    { pl: 'generator licznikowy', en: 'counter-based generator (Philox, Threefry)' },
    { pl: 'próbkowanie spójne (deterministyczne)', en: 'consistent / deterministic sampling' },
    { pl: 'odcisk', en: 'fingerprint' },
    { pl: 'kolizja', en: 'collision' },
  ],
  python: [
    {
      title: 'Skrót z lekcji: gracz 1 i dwie grupy z różnymi solami', code: LESSON_PY,
      note: `Wydruk: skrót ${fmtInt(TRACE_1.hash)}, ułamek ${fmtNum(TRACE_1.unit, 4)}, reszta ${TRACE_1.rem}; potem liczebności ${countOf(telemetry())}, ${countOf(experiment())} i część wspólna ${overlap(telemetry(), experiment())} (sole ${SALT_A} i ${SALT_B}).`,
    },
    {
      title: 'Stała próba ze skrótu SHA-256 z solą-napisem', code: SHA_PY,
      note: 'Wydruk: 528, 474 i 27 — inna funkcja skrótu, więc inni gracze, ale też ok. 500 w każdej grupie i ok. 25 wspólnych.',
    },
    {
      title: 'Generator licznikowy w numpy: Philox', code: PHILOX_PY,
      note: 'Wydruk w numpy 2: trzy liczby 30, 82, 36, potem 72, 43, 64. `advance` przeskakuje milion kroków od razu, bo stanem Philoxa jest licznik.',
    },
    {
      title: 'Szybko na kolumnie w pandas', code: PANDAS_PY,
      note: 'Wydruk: 485. Skrót pandas jest stały między uruchomieniami; wbudowane `hash()` Pythona nie — losuje sól napisów przy każdym starcie.',
    },
  ],
  sql: [
    {
      title: 'Stała próba 5% graczy',
      code: ['SELECT DISTINCT uzytkownik', 'FROM `projekt.stacja.sesje`', `WHERE ${SAMPLE_SQL};`].join('\n'),
      note: 'Osobny napis-sól dla każdego losowania (np. samouczek-2026: dla eksperymentu).',
    },
    {
      title: 'Bez ABS: reszta zawsze 0–99',
      code: ['SELECT DISTINCT uzytkownik', 'FROM `projekt.stacja.sesje`', "WHERE MOD(MOD(FARM_FINGERPRINT(CONCAT('telemetria-2026:', CAST(uzytkownik AS STRING))), 100) + 100, 100) < 5;"].join('\n'),
      note: 'Dodanie 100 przesuwa reszty ujemne (−99…−1) na 1…99.',
    },
    {
      title: 'Ułamek 0–1 ze skrótu',
      code: ['SELECT uzytkownik,', "  FARM_FINGERPRINT(CONCAT('telemetria-2026:', CAST(uzytkownik AS STRING))) / POW(2, 64) + 0.5 AS ulamek", 'FROM (SELECT DISTINCT uzytkownik FROM `projekt.stacja.sesje`);'].join('\n'),
      note: 'Skrót ze znakiem leży od −2^63 do 2^63; po podzieleniu przez 2^64 i dodaniu 0,5 — od 0 do 1.',
    },
    {
      title: 'Kontrola liczebności i części wspólnej',
      code: [
        'WITH gracze AS (SELECT DISTINCT uzytkownik FROM `projekt.stacja.sesje`)',
        'SELECT',
        `  COUNTIF(${SAMPLE_SQL}) / COUNT(*) AS odsetek_telemetria,`,
        `  COUNTIF(${SAMPLE_SQL}`,
        "    AND MOD(ABS(FARM_FINGERPRINT(CONCAT('samouczek-2026:', CAST(uzytkownik AS STRING)))), 100) < 5) AS w_obu",
        'FROM gracze;',
      ].join('\n'),
      note: 'Odsetek ok. 0,05; w obu ok. liczba graczy × 0,05 × 0,05.',
    },
  ],
  links: [
    { label: 'Kolizje i paradoks urodzin', lessonId: '2.15' },
    { label: 'Generator liczb pseudolosowych i stan', lessonId: '4.1' },
    { label: 'Reszta z dzielenia, także z liczby ujemnej', lessonId: '4.3' },
    { label: 'Lampki, XOR, zapis szesnastkowy', lessonId: '4.7' },
    { label: 'Lawina', lessonId: '4.8' },
    { label: 'PCG i SplitMix', lessonId: '4.11' },
    { label: 'Z bitów na liczbę z zakresu', lessonId: '4.13' },
    { label: 'Który generator do czego', lessonId: '4.20' },
    { label: 'Próbkowanie procentowe i przez skrót', lessonId: '5.5' },
    { label: 'Podpróbka z dużej bazy', lessonId: '5.21' },
  ],
};
