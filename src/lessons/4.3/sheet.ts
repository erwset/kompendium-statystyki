/**
 * Lekcja 4.3 — ściąga: wzory słowne, symbole, terminy PL–EN, kod Python i SQL (BigQuery), odnośniki.
 *
 * Fragmenty Pythona uruchomiono w tej postaci (Python 3, numpy 2.2); wypisane wyniki są w uwagach i liczone
 * z tych samych stałych co lekcja. SQL sprawdzony pod składnię BigQuery (lokalnie nie da się go uruchomić);
 * tabela odczytów licznika `projekt.stacja.odczyty_licznika` (sesja_id, czas, licznik_klatek). Bez C#.
 */
import { fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ADD, BIG_SAMPLE, CLOCK, COUNTER, COUNTER_SECONDS, DAY, OVERFLOW, SUB, TZ, WORD, clockDiff, gcd, lapsOf, mod, safeMod, truncMod, visitedCount } from './model';

const n = fmtInt;
const c = (v: number): string => String(v);
const STRIDES = [3, 4, 6, 10];
const FRAMES = clockDiff(COUNTER.start, COUNTER.end, WORD);
/** Przykładowe odczyty do numpy: co 8 000 klatek, z przekręceniem w środku. */
const READS = [COUNTER.start, COUNTER.start + 8000, mod(COUNTER.start + 20000, WORD), COUNTER.end];
const READ_DIFFS = READS.slice(1).map((v, i) => clockDiff(READS[i], v, WORD));
const RAW_TZ = TZ.utcMin - TZ.offset;

export const sheet: Sheet = {
  words: [
    { name: 'liczba modulo zegar', formula: 'liczba − zegar × (liczba pełnych obiegów)', note: `${n(BIG_SAMPLE)} modulo ${n(CLOCK)} = ${n(BIG_SAMPLE)} − ${n(CLOCK)} × ${n(lapsOf(BIG_SAMPLE, CLOCK))} = ${n(mod(BIG_SAMPLE, CLOCK))}.` },
    { name: '(a + b) modulo zegar', formula: 'dodaj zwyczajnie, potem zawiń', note: `${n(ADD.from)} + ${n(ADD.by)} = ${n(ADD.from + ADD.by)}, a ${n(ADD.from + ADD.by)} − ${n(CLOCK)} = ${n(mod(ADD.from + ADD.by, CLOCK))}.` },
    { name: 'różnica na zegarze', formula: '(koniec − początek) modulo zegar', note: `Z miejsca ${n(SUB.from)} do ${n(SUB.to)}: ${n(SUB.to - SUB.from)} + ${n(CLOCK)} = ${n(clockDiff(SUB.from, SUB.to, CLOCK))}. Licznik klatek: ${n(COUNTER.end)} − ${n(COUNTER.start)} + ${n(WORD)} = ${n(FRAMES)}.` },
    { name: 'liczba odwiedzonych miejsc przy stałym kroku', formula: 'zegar / NWD(krok, zegar)', note: `Krok ${n(STRIDES[1])}: ${n(CLOCK)} / ${n(gcd(STRIDES[1], CLOCK))} = ${n(visitedCount(STRIDES[1], CLOCK))}. Krok ${n(STRIDES[0])}: NWD = 1, więc wszystkie ${n(CLOCK)}.` },
    { name: '(pierwsza × druga) modulo zegar', formula: '((pierwsza modulo zegar) × (druga modulo zegar)) modulo zegar', note: 'Wolno zawijać po drodze — wynik ten sam, a liczby nie rosną.' },
  ],
  symbols: [
    { tex: 'a \\bmod m', words: 'reszta z dzielenia a przez m' },
    { tex: 'a \\equiv b \\pmod{m}', words: 'a i b wskazują to samo miejsce na zegarze m' },
    { tex: '\\gcd(a, m)', words: 'największy wspólny dzielnik a i m (po polsku NWD)' },
    { tex: '2^{32}', words: 'zegar liczby 32-bitowej: tyle różnych wartości ma taka liczba' },
  ],
  english: [
    { pl: 'reszta z dzielenia', en: 'remainder / modulo' },
    { pl: 'arytmetyka zegarowa', en: 'modular arithmetic' },
    { pl: 'największy wspólny dzielnik (NWD)', en: 'greatest common divisor (gcd)' },
    { pl: 'przepełnienie', en: 'overflow' },
    { pl: 'bufor kołowy', en: 'ring buffer' },
    { pl: 'zawinięcie licznika', en: 'counter wraparound' },
  ],
  python: [
    {
      title: 'Reszta, obiegi, dodawanie i odejmowanie',
      code: `print(${c(BIG_SAMPLE)} % ${c(CLOCK)}, divmod(${c(BIG_SAMPLE)}, ${c(CLOCK)}))
print((${c(ADD.from)} + ${c(ADD.by)}) % ${c(CLOCK)}, (${c(DAY.start)} + ${c(DAY.duration)}) % ${c(DAY.minutes)})
print((${c(SUB.to)} - ${c(SUB.from)}) % ${c(CLOCK)})`,
      note: `Wypisuje \`${c(mod(BIG_SAMPLE, CLOCK))} (${c(lapsOf(BIG_SAMPLE, CLOCK))}, ${c(mod(BIG_SAMPLE, CLOCK))})\`, potem \`${c(mod(ADD.from + ADD.by, CLOCK))} ${c(mod(DAY.start + DAY.duration, DAY.minutes))}\` i \`${c(clockDiff(SUB.from, SUB.to, CLOCK))}\`. \`divmod\` daje naraz liczbę pełnych obiegów i resztę. W Pythonie \`%\` z liczby ujemnej daje wynik od 0 do zegar − 1.`,
    },
    {
      title: 'Różnica licznika klatek i średni FPS',
      code: `start, koniec = ${c(COUNTER.start)}, ${c(COUNTER.end)}
klatki = (koniec - start) % 2**32
print(klatki, klatki / ${c(COUNTER_SECONDS)})`,
      note: `Wypisuje \`${c(FRAMES)} ${c(FRAMES / COUNTER_SECONDS)}.0\`: ${n(FRAMES)} klatek i ${n(FRAMES / COUNTER_SECONDS)} klatek na sekundę.`,
    },
    {
      title: 'Ile miejsc obejdzie stały krok',
      code: `import math

for krok in (${STRIDES.map(c).join(', ')}):
    print(krok, ${c(CLOCK)} // math.gcd(krok, ${c(CLOCK)}))`,
      note: `Wypisuje pary: ${STRIDES.map((k) => `${n(k)} → ${n(visitedCount(k, CLOCK))}`).join(', ')}.`,
    },
    {
      title: 'numpy: liczby 32-bitowe zawijają same',
      code: `import numpy as np

a = np.array([${c(OVERFLOW.a)}], dtype=np.uint32)
print(a + np.uint32(${c(OVERFLOW.b)}))

licznik = np.array([${READS.map(c).join(', ')}], dtype=np.uint32)
print(np.diff(licznik.astype(np.int64)) % 2**32)`,
      note: `Pierwszy wiersz wypisuje \`[${c(mod(OVERFLOW.a + OVERFLOW.b, WORD))}]\`: przepełnienie bez błędu (na pojedynczych liczbach \`np.uint32\` numpy dorzuca ostrzeżenie). Drugi — różnice kolejnych odczytów \`[${READ_DIFFS.map(c).join(' ')}]\`; zamiana na \`int64\` przed \`np.diff\` pozwala różnicy być ujemną, a \`% 2**32\` ją zawija.`,
    },
  ],
  sql: [
    {
      title: 'Reszta w BigQuery i bezpieczny wzór',
      code: `SELECT
  MOD(${c(BIG_SAMPLE)}, ${c(CLOCK)}) AS miejsce,
  DIV(${c(BIG_SAMPLE)}, ${c(CLOCK)}) AS pelne_obiegi,
  MOD(${c(RAW_TZ)}, ${c(DAY.minutes)}) AS zwykla_reszta,
  MOD(MOD(${c(RAW_TZ)}, ${c(DAY.minutes)}) + ${c(DAY.minutes)}, ${c(DAY.minutes)}) AS bezpieczna_reszta;`,
      note: `Wynik: ${n(mod(BIG_SAMPLE, CLOCK))}, ${n(lapsOf(BIG_SAMPLE, CLOCK))}, ${n(truncMod(RAW_TZ, DAY.minutes))} i ${n(safeMod(RAW_TZ, DAY.minutes))}. \`MOD\` zachowuje znak dzielonej liczby, więc przy liczbach, które mogą być ujemne, używaj bezpiecznego wzoru.`,
    },
    {
      title: 'Klatki między kolejnymi odczytami licznika',
      code: `SELECT
  sesja_id,
  czas,
  licznik_klatek,
  MOD(
    licznik_klatek - LAG(licznik_klatek) OVER (PARTITION BY sesja_id ORDER BY czas) + ${c(WORD)},
    ${c(WORD)}
  ) AS klatki,
  TIMESTAMP_DIFF(czas, LAG(czas) OVER (PARTITION BY sesja_id ORDER BY czas), SECOND) AS sekundy
FROM \`projekt.stacja.odczyty_licznika\`
WHERE DATE(czas) = DATE '2026-11-10'
ORDER BY sesja_id, czas;`,
      note: `Dodanie ${n(WORD)} przed \`MOD\` robi z różnicy liczbę nieujemną, więc przekręcenie daje zwykłą liczbę klatek zamiast spadku. Średni FPS to \`klatki / sekundy\` (pierwszy wiersz sesji ma NULL). Zakłada, że między odczytami licznik nie obiegł całego zegara. \`licznik_klatek\` typu INT64.`,
    },
  ],
  links: [
    { label: 'Losowość z maszyny: przepis i stan', lessonId: '4.1' },
    { label: 'LCG: jak dobrać mnożnik i przyrost, żeby obiec cały zegar', lessonId: '4.4' },
    { label: 'PCG: generator liczy modulo 2^64 przez zawinięcie', lessonId: '4.11' },
    { label: 'Skrót i sól: reszta z ujemnego skrótu w BigQuery', lessonId: '4.12' },
    { label: 'Próba sesji po skrócie identyfikatora', lessonId: '5.5' },
  ],
};
