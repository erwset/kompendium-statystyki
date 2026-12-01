/**
 * Lekcja 4.20 — ściąga. Fragmenty Pythona uruchomiono w tej postaci (Python 3, numpy 2); wydruki w `note`.
 * SQL sprawdzony pod składnię BigQuery. Bez C# — .NET i Unity tylko jako nazwy w tekście lekcji.
 */
import { fmtCount, fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CRYPTO_SEED_BITS, N_STEP, SAMPLE_PCT, SEC_DAY, collisionChance, entropyBits, procsFor50, roundThousands } from './model';
import { fmtBits, fmtChance } from './scene';

const TOKENS_PY = [
  'import secrets',
  '',
  'token = secrets.token_urlsafe(32)   # 32 bajty z systemowego źródła entropii',
  'klucz = secrets.randbits(128)       # liczba 128-bitowa',
  'print(len(token), klucz.bit_length() <= 128)',
].join('\n');

const SPAWN_PY = [
  'import numpy as np',
  '',
  'ss = np.random.SeedSequence(20261123)        # w produkcji: SeedSequence() i zapis ss.entropy do logu',
  'rngs = [np.random.default_rng(s) for s in ss.spawn(1000)]',
  'print(rngs[0].integers(0, 100, 5))',
  'print(rngs[1].integers(0, 100, 5))',
  'odtworzone = np.random.default_rng(np.random.SeedSequence(20261123).spawn(1000)[1])',
  'print(odtworzone.integers(0, 100, 5))',
].join('\n');

const MATH_PY = [
  'import math',
  '',
  'print(round(math.log2(86_400), 1), round(math.log2(3_600 * 1_000), 1))  # 16.4 21.8',
  '',
  'def szansa_kolizji(procesy, bity):',
  '    return -math.expm1(-procesy * (procesy - 1) / (2 * 2**bity))',
  '',
  'for n in [1_000, 10_000, 50_000, 100_000]:',
  '    print(n, round(100 * szansa_kolizji(n, 32), 3))  # 0.012, 1.157, 25.251, 68.781 (%)',
  'print(round(math.sqrt(2 * math.log(2) * 2**32)))     # 77163',
].join('\n');

const ATTACK_PY = [
  'import random',
  '',
  'def tokeny(sekunda):',
  '    g = random.Random(sekunda)',
  '    return [g.getrandbits(32) for _ in range(4)]',
  '',
  'serwer = tokeny(41_233)        # ziarno = sekunda startu w dobie',
  'widziane = serwer[:3]',
  'for s in range(86_400):',
  '    if tokeny(s)[:3] == widziane:',
  '        print(s, tokeny(s)[3] == serwer[3])',
  '        break',
].join('\n');

export const sheet: Sheet = {
  words: [
    { name: 'entropia ziarna', formula: 'log₂(liczba równie możliwych ziaren)', note: `sekunda startu w dobie: log₂ ${fmtInt(SEC_DAY)} ≈ ${fmtBits(entropyBits(SEC_DAY))}` },
    { name: 'liczba możliwych ziaren z zegara', formula: 'sekundy w oknie znanym atakującemu × odczyty zegara na sekundę' },
    { name: 'szansa co najmniej jednej kolizji ziaren', formula: 'w przybliżeniu 1 − e^(−procesy × (procesy − 1) / (2 × liczba możliwych ziaren))',
      note: `e ≈ 2,718; ${fmtInt(N_STEP)} procesów z ziarnami 32-bitowymi: ${fmtChance(collisionChance(N_STEP, 32))}` },
    { name: 'liczba procesów przy 50% kolizji', formula: `pierwiastek z (2 × ln 2 × liczba ziaren), czyli ok. ${fmtFixed(Math.sqrt(2 * Math.LN2), 2)} × pierwiastek z liczby ziaren`,
      note: `ziarna 32-bitowe: ok. ${fmtInt(roundThousands(procsFor50(32)))} procesów` },
    { name: 'wybór generatora', formula: 'kto zyska na zgadnięciu? → kryptograficzny; trzeba odtworzyć? → zapisane ziarno + spawn; stały dla identyfikatora? → skrót z solą' },
  ],
  symbols: [
    { tex: 'H = \\log_2 N', words: 'entropia N równie możliwych wartości' },
    { tex: 'P(\\text{kolizja}) \\approx 1 - e^{-n^2/(2N)}', words: 'szansa kolizji: n procesów, N możliwych ziaren' },
  ],
  english: [
    { pl: 'generator kryptograficzny', en: 'cryptographically secure PRNG (CSPRNG)' },
    { pl: 'entropia', en: 'entropy' },
    { pl: 'pula entropii', en: 'entropy pool' },
    { pl: 'ziarno', en: 'seed' },
    { pl: 'kolizja ziaren', en: 'seed collision' },
    { pl: 'drzewo ziaren / potomkowie', en: 'seed sequence / spawning' },
    { pl: 'skok', en: 'jump' },
    { pl: 'UUID', en: 'universally unique identifier' },
  ],
  python: [
    { title: 'Tokeny i klucze: tylko secrets', code: TOKENS_PY, note: `Wydruk: 43 True (token ma 43 znaki). Nigdy random.seed(time.time()) do niczego tajnego; ${fmtCount(CRYPTO_SEED_BITS, 'bit', 'bity', 'bitów')} z secrets wystarczy.` },
    { title: 'Symulacja równoległa: jedno ziarno, spawn', code: SPAWN_PY, note: 'Wydruk: [27 61 25 70 24], [21 75 64 42 14], [21 75 64 42 14] — potomek odtworzony z zapisanego ziarna daje te same liczby.' },
    { title: 'Entropia i kolizje ziaren', code: MATH_PY, note: `Wydruk (w komentarzach kodu): entropia ${fmtFixed(entropyBits(SEC_DAY), 1)} i ${fmtFixed(entropyBits(3_600_000), 1)} bitu; szansa kolizji przy ${[1000, 10_000, 50_000, 100_000].map((n) => `${fmtInt(n)} procesach: ${fmtFixed(100 * collisionChance(n, 32), 3)}%`).join(', ')}; 50% przy ok. ${fmtInt(Math.round(procsFor50(32)))} procesach.` },
    { title: 'Atak na ziarno z zegara', code: ATTACK_PY, note: 'Program wypisuje ziarno 41233 i True — atakujący znalazł sekundę startu i przewidział czwarty token.' },
  ],
  sql: [
    { title: 'Szybka, niepowtarzalna podpróba', code: 'SELECT *\nFROM `projekt.stacja.zdarzenia`\nWHERE RAND() < 0.01;  -- każde uruchomienie: inna próba, zapisz wynik', note: 'Powtarzalnej próby nie da się uzyskać z RAND().' },
    { title: `Stała próba ${SAMPLE_PCT}% graczy`, code: `SELECT DISTINCT uzytkownik\nFROM \`projekt.stacja.sesje\`\nWHERE MOD(ABS(FARM_FINGERPRINT(CONCAT('sól-2026:', uzytkownik))), 100) < ${SAMPLE_PCT};`, note: 'Ten sam gracz zawsze trafia tak samo; inna sól daje inną, niezależną próbę.' },
    { title: 'Losowe identyfikatory', code: 'SELECT GENERATE_UUID() AS sesja_testowa_id\nFROM UNNEST(GENERATE_ARRAY(1, 5));' },
    { title: 'Kontrola kolizji identyfikatorów', code: 'SELECT sesja_id, COUNT(*) AS ile\nFROM `projekt.stacja.sesje`\nGROUP BY sesja_id\nHAVING COUNT(*) > 1;', note: 'Pusty wynik: żaden identyfikator sesji się nie powtórzył.' },
  ],
  links: [
    { label: 'Paradoks urodzin', lessonId: '2.15' },
    { label: 'Czym jest generator liczb pseudolosowych', lessonId: '4.1' },
    { label: 'Xorshift i lawina', lessonId: '4.8' },
    { label: 'Xoshiro i nakładanie się strumieni', lessonId: '4.9' },
    { label: 'Mersenne Twister i przewidywalność', lessonId: '4.10' },
    { label: 'PCG, strumienie i SplitMix', lessonId: '4.11' },
    { label: 'Skrót, sól i generator licznikowy', lessonId: '4.12' },
    { label: 'Testy generatorów', lessonId: '4.19' },
    { label: 'Próba stała dla gracza', lessonId: '5.5' },
    { label: 'Powtarzalność losowań w zapytaniach', lessonId: '5.21' },
  ],
};
