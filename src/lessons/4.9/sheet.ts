/**
 * Lekcja 4.9 — ściąga: wzory słowne, symbole, PL–EN, Python (uruchomiony: numpy 2.2) i SQL (BigQuery).
 */
import type { Sheet } from '../../engine/types';
import { fmtNum } from '../../engine/format';
import { DAY_S, GENS, MACHINES, MUL_A, MUL_B, PIECE, RATE, ROT_A, YEAR_S, log10Period } from './model';
import { pow10, pow2, sci } from './scene';

const k128 = GENS.xor128.log2;
const e9 = Math.round(Math.log10(RATE));
const e12 = Math.round(Math.log10(MACHINES * RATE));
const k64 = GENS.xs64.log2;
const productExp = Math.floor(Math.log10(MACHINES * (MACHINES - 1) * PIECE));
const int64Max = sci(Math.log10(2 ** 63), 1);

export const sheet: Sheet = {
  words: [
    { name: 'czas wyczerpania okresu', formula: 'okres / tempo losowania', note: `Wynik jest w sekundach; żeby dostać lata, podziel jeszcze przez liczbę sekund w roku (około ${fmtNum(YEAR_S / 1e6, 1)} miliona).` },
    { name: 'długość kawałka na maszynę', formula: 'tempo losowania × czas pracy w sekundach' },
    { name: 'spodziewana liczba nakładających się par', formula: 'maszyny × (maszyny − 1) × długość kawałka / okres', note: 'Przybliżenie dla małych wartości. Gdy wynik jest co najmniej 1, czytaj: „spodziewana liczba par; prawie na pewno któraś się nakłada”, a nie „szansa”.' },
    { name: 'wyjście xoshiro256**', formula: `obróć(s1 × ${MUL_A}, ${ROT_A}) × ${MUL_B}`, note: 'Potem słowa stanu mieszają się przesunięciami, XOR i obrotem. Mnożenia na wyjściu to mieszanie wyjścia.' },
    { name: 'wyjście xoroshiro128+', formula: 's0 + s1', note: 'Najniższa lampka sumy to XOR najniższych lampek s0 i s1, więc jest słaba: bierz górne lampki.' },
  ],
  symbols: [
    { tex: `2^{${k128}} - 1`, words: `dwa do potęgi ${k128} minus jeden, czyli około ${sci(log10Period(k128), 2)}` },
    { tex: 'n(n-1)\\,L / P', words: 'maszyny razy maszyny minus jeden razy długość kawałka przez okres' },
  ],
  english: [
    { pl: 'xoshiro / xoroshiro', en: 'xor-shift-rotate generators' },
    { pl: 'mieszanie wyjścia', en: 'output scrambler (** — star-star, + — plus)' },
    { pl: 'skok', en: 'jump function' },
    { pl: 'nakładanie się strumieni', en: 'stream overlap' },
    { pl: 'strumienie równoległe', en: 'parallel streams' },
    { pl: 'okres', en: 'period' },
  ],
  python: [
    {
      title: 'Czas wyczerpania okresu całej farmy',
      code: `okres = 2**${k128} - 1\ntempo = 10**${e12}  # cała farma: ${MACHINES} maszyn x 10**${e9} liczb na sekundę\nrok = 365.25 * 86400\nprint(f"{okres / tempo / rok:.2e} lat")`,
      note: 'Wynik: `1.08e+19 lat`.',
    },
    {
      title: 'Ryzyko nakładania się strumieni',
      code: `n = ${MACHINES}\nL = 10**${e9} * ${DAY_S}  # kawałek na maszynę: doba pracy\nfor k in (64, 128, 256):\n    print(k, f"{n * (n - 1) * L / 2**k:.2e}")`,
      note: 'Wynik: `64 4.68e+00`, `128 2.54e-19`, `256 7.45e-58`. Liczba całkowita Pythona nie ma ograniczenia, więc \`2**256\` się mieści.',
    },
    {
      title: 'Niezależne strumienie z jednego ziarna',
      code: `import numpy as np\n\nss = np.random.SeedSequence(20261115)\ngeneratory = [np.random.default_rng(s) for s in ss.spawn(${MACHINES})]\nprint(len(generatory), generatory[0].random(), generatory[1].random())`,
      note: `Wynik z numpy 2: \`1000 0.8240152775958877 0.5421144258146299\`. \`default_rng()\` używa PCG64 (okres ${pow2(k128)}).`,
    },
    {
      title: 'Skoki w PCG64: kolejne kawałki obok siebie',
      code: `import numpy as np\n\nstrumienie = [np.random.Generator(np.random.PCG64(1).jumped(i)) for i in range(${MACHINES})]\nprint(strumienie[0].random(), strumienie[1].random())`,
      note: 'Wynik z numpy 2: `0.5118216247002567 0.3382901384830873`. Każdy skok przesuwa stan o ogromną, stałą liczbę kroków.',
    },
  ],
  sql: [
    {
      title: 'Spodziewana liczba nakładających się par w przebiegach dnia',
      code: '-- przebiegi: wiersz = jedna maszyna testu obciążenia\nSELECT\n  CAST(COUNT(*) AS FLOAT64) * (COUNT(*) - 1) * MAX(liczb_na_przebieg) / POW(2, 64) AS spodziewane_pary\nFROM `projekt.stacja.przebiegi`\nWHERE dzien = CURRENT_DATE();',
      note: `BigQuery nie ma generatora xoshiro; liczymy ryzyko z tabeli przebiegów. \`CAST(... AS FLOAT64)\` chroni przed przepełnieniem INT64: iloczyn jest rzędu ${pow10(productExp)}, a INT64 sięga około ${int64Max}.`,
    },
    {
      title: `Ile lat starcza okres ${pow2(k64)}`,
      code: `SELECT POW(2, ${k64}) / 1e${e9} / (365.25 * 86400) AS lata_do_wyczerpania_okresu;`,
      note: `Wynik: około ${fmtNum(2 ** k64 / RATE / YEAR_S, 1)} roku przy ${pow10(e9)} liczb na sekundę.`,
    },
  ],
  links: [
    { label: 'Paradoks urodzin', lessonId: '2.15' },
    { label: 'Płaszczyzny RANDU', lessonId: '4.5' },
    { label: 'Słabe niskie bity', lessonId: '4.6' },
    { label: 'Rejestr przesuwny i xorshift', lessonId: '4.8' },
    { label: 'Mersenne Twister', lessonId: '4.10' },
    { label: 'PCG i SplitMix', lessonId: '4.11' },
    { label: 'Jak się bada generator', lessonId: '4.19' },
    { label: 'Losowość w praktyce', lessonId: '4.20' },
  ],
};
