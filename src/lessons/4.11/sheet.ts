/**
 * Lekcja 4.11 — ściąga. Fragmenty Pythona uruchomiono w tej postaci (Python 3, numpy); wydruki w notatkach
 * pochodzą z funkcji model.ts (te same stałe co lekcja). SQL sprawdzony pod składnię BigQuery.
 */
import { fmtInt, fmtList } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { DROP, INC, MUL, N_RUNS, ROT_BITS, SEED, STATE_W, SM_DIFF, START, STREAM, TRACE, XSH, firstOutputs, lowBits } from './model';
import { fmtBig, hex } from './scene';

/** Zapis szesnastkowy tak, jak wypisuje go Python: małe litery, bez spacji i bez zer z przodu (0x185706b82c2e03f8). */
const lowerHex = (x: number | bigint): string => `0x${BigInt(x).toString(16)}`;

const PCG_PY = [
  'MUL = 6364136223846793005',
  'M64 = 2**64',
  '',
  'def pcg32_start(seed, stream):',
  '    inc = 2 * stream + 1',
  '    s = inc % M64                      # stan 0, jeden krok',
  '    s = (s + seed) % M64',
  '    s = (s * MUL + inc) % M64',
  '    return s, inc',
  '',
  'def pcg32_step(s, inc):',
  '    x = (((s >> 18) ^ s) >> 27) & 0xFFFFFFFF   # XOR z przesunięciem, 32 lampki od 27.',
  '    r = s >> 59                                   # 5 najwyższych lampek starego stanu',
  '    wynik = ((x >> r) | (x << (-r & 31))) & 0xFFFFFFFF',
  '    return wynik, (s * MUL + inc) % M64          # silnik: nowy stan',
  '',
  `s, inc = pcg32_start(${SEED}, ${STREAM})`,
  'print(hex(s))',
  'bity = []',
  'for i in range(10_000):',
  '    wynik, s = pcg32_step(s, inc)',
  '    if i < 3:',
  '        print(hex(wynik))',
  '    bity.append(wynik & 1)',
  'print(1 + sum(a != b for a, b in zip(bity, bity[1:])))',
].join('\n');

const SM_PY = [
  'M64 = 2**64',
  '',
  'def splitmix64(stan):',
  '    stan = (stan + 0x9E3779B97F4A7C15) % M64',
  '    z = stan',
  '    z = ((z ^ (z >> 30)) * 0xBF58476D1CE4E5B9) % M64',
  '    z = ((z ^ (z >> 27)) * 0x94D049BB133111EB) % M64',
  '    return stan, z ^ (z >> 31)',
  '',
  'wyniki = [splitmix64(k)[1] for k in range(4)]',
  'print([hex(w) for w in wyniki])',
  'print([bin(a ^ b).count("1") for a, b in zip(wyniki, wyniki[1:])])',
].join('\n');

const NP_PY = [
  'import numpy as np',
  '',
  'rng = np.random.default_rng(42)',
  'print(type(rng.bit_generator).__name__)',
  'dzieci = np.random.SeedSequence(42).spawn(3)',
  'boty = [np.random.default_rng(d) for d in dzieci]',
  'print([round(b.random(), 4) for b in boty])',
].join('\n');

const outs = firstOutputs(3);

export const sheet: Sheet = {
  words: [
    { name: 'nowy stan', formula: `(stan × ${fmtBig(MUL)} + przyrost) modulo 2^${STATE_W}`, note: 'Silnik PCG32: zwykły krok LCG na 64 lampkach.' },
    { name: 'przyrost', formula: '2 × numer strumienia + 1', note: `Lekcja: 2 × ${fmtInt(STREAM)} + 1 = ${fmtInt(INC)}.` },
    { name: 'x', formula: `(stan >> ${XSH}) XOR stan`, note: 'Wyjście liczone ze STAREGO stanu, przed krokiem silnika.' },
    { name: 'wzięte lampki', formula: `32 lampki z (x >> ${DROP})`, note: `${fmtInt(DROP)} najniższych lampek odpada.` },
    { name: 'obrót', formula: `stan >> ${STATE_W - ROT_BITS}`, note: `${fmtInt(ROT_BITS)} najwyższych lampek stanu: liczba od 0 do ${fmtInt(2 ** ROT_BITS - 1)}.` },
    { name: 'wynik', formula: 'obróć w prawo (wzięte lampki, obrót)', note: `Lekcja: obróć w prawo (${hex(TRACE.taken, 32)}, ${fmtInt(TRACE.rotation)}) = ${hex(TRACE.output, 32)}.` },
    { name: 'stan SplitMix64', formula: 'stan + 0x9E3779B97F4A7C15', note: 'Zwykły licznik; krok ≈ 2^64 / złota liczba 1,618….' },
    { name: 'wynik SplitMix64', formula: 'wymieszaj(stan)', note: 'Trzy razy XOR z przesunięciem (o 30, 27, 31) i dwa mnożenia przez stałe.' },
  ],
  symbols: [
    { tex: 's_{n+1} = a \\cdot s_n + c \\bmod 2^{64}', words: 'silnik: nowy stan = mnożnik × stan + przyrost, modulo 2 do potęgi 64' },
    { tex: '\\mathrm{out} = \\mathrm{rotr}_{32}\\big((s_n \\oplus (s_n \\gg 18)) \\gg 27,\\ s_n \\gg 59\\big)', words: 'wynik ze starego stanu: XOR z przesunięciem o 18, przesunięcie o 27, obrót w prawo o 5 najwyższych lampek' },
    { tex: '\\oplus', words: 'XOR' },
    { tex: '\\gg', words: 'przesunięcie w prawo' },
  ],
  english: [
    { pl: 'PCG', en: 'permuted congruential generator' },
    { pl: 'silnik (krok stanu)', en: 'state transition' },
    { pl: 'mieszanie wyjścia', en: 'output permutation / scrambler' },
    { pl: 'XSH-RR', en: 'xorshift high, random rotation' },
    { pl: 'obrót zależny od stanu', en: 'random rotation' },
    { pl: 'strumień generatora', en: 'stream (sequence selector)' },
    { pl: 'SplitMix64', en: 'SplitMix64' },
    { pl: 'złota stała', en: 'golden gamma' },
  ],
  python: [
    {
      title: 'Własny PCG32 do sprawdzenia (ziarno i strumień jak w lekcji)', code: PCG_PY,
      note: `Wydruk: \`${lowerHex(START)}\`, potem ${outs.map((o) => `\`${lowerHex(o)}\``).join(', ')} i \`${lowBits().outRuns}\` (serie najniższej lampki na ${fmtInt(N_RUNS)} wynikach).`,
    },
    { title: 'SplitMix64: sąsiednie ziarna', code: SM_PY, note: `Wydruk: cztery pierwsze wyniki dla ziaren 0–3 i liczby różnych lampek ${fmtList(SM_DIFF.map((d) => fmtInt(d)), 'i')}.` },
    {
      title: 'numpy: PCG64 i strumienie przez SeedSequence', code: NP_PY,
      note: 'Wydruk w numpy 2: PCG64, potem `[0.9167, 0.4675, 0.0712]`: trzy liczby z trzech niezależnych generatorów. PCG64 ma stan 128 lampek i wyjście XSL-RR. SeedSequence miesza ziarno podobnie jak SplitMix, więc dzieci jednego ziarna nie są skorelowane.',
    },
  ],
  sql: [
    {
      title: 'Czy wyniki dwóch botów są skorelowane',
      code: [
        '-- losowania_botow: jeden wiersz = jedno losowanie jednego bota w jednym przebiegu',
        '-- przebieg = jeden start symulacji z własnym ziarnem',
        '-- para = ta sama pozycja (nr_losowania) w tym samym przebiegu, korelacja po przebiegach',
        'SELECT a.nr_losowania,',
        '  CORR(a.wynik, b.wynik) AS korelacja,',
        '  COUNT(*) AS przebiegow',
        'FROM `projekt.stacja.losowania_botow` AS a',
        'JOIN `projekt.stacja.losowania_botow` AS b',
        '  ON a.przebieg = b.przebieg AND a.nr_losowania = b.nr_losowania',
        'WHERE a.bot = 1 AND b.bot = 2 AND a.nr_losowania <= 50',
        'GROUP BY a.nr_losowania',
        'ORDER BY ABS(korelacja) DESC',
        'LIMIT 10;',
      ].join('\n'),
      note: 'Każda korelacja jest liczona dla jednej pozycji ciągu po wielu przebiegach (jak na scenie kroku z korelacją strumieni). Gdy przy tysiącach przebiegów któraś pozycja wyraźnie odstaje od 0, strumienie dzielą ziarno bez mieszania. Korelacja kolejnych losowań w jednym przebiegu (pary tylko po nr_losowania) tej wady nie pokazuje: wychodzi blisko 0 także przy wspólnym ziarnie bez mieszania.',
    },
    {
      title: 'Powtarzalny „los” na wierszu bez generatora (lekcja 4.12)',
      code: [
        "SELECT sesja_id,",
        "  ABS(MOD(FARM_FINGERPRINT(CONCAT('proba-1:', CAST(sesja_id AS STRING))), 100)) AS koszyk",
        'FROM `projekt.stacja.sesje`;',
      ].join('\n'),
      note: 'BigQuery nie ma generatora z ziarnem; skrót z solą daje ten sam koszyk 0–99 przy każdym uruchomieniu.',
    },
  ],
  links: [
    { label: 'LCG i pełny okres', lessonId: '4.4' },
    { label: 'Płaszczyzny RANDU', lessonId: '4.5' },
    { label: 'Niskie i wysokie bity', lessonId: '4.6' },
    { label: 'Lampki: XOR, przesunięcie, obrót', lessonId: '4.7' },
    { label: 'Xorshift i lawina', lessonId: '4.8' },
    { label: 'Xoshiro i mieszanie wyjścia', lessonId: '4.9' },
    { label: 'Losowość bez stanu: skrót', lessonId: '4.12' },
    { label: 'Jak się bada generator', lessonId: '4.19' },
    { label: 'Który generator do czego', lessonId: '4.20' },
  ],
};
