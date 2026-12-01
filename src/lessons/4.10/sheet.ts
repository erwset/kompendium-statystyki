/**
 * Lekcja 4.10 — ściąga. Fragmenty Pythona uruchomione w tej postaci (Python 3.13, numpy 2.2); wydruk ataku liczony tą samą klasą
 * MersenneTwister, którą sieje się tablicą jak `random.seed(liczba)` (init_by_array). SQL przejrzany pod składnię BigQuery.
 */
import { fmtInt, plural, verbFor } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { MersenneTwister } from '../../stats/generators';
import { MEM_BYTES, PCG_BYTES, STATE_LAMPS, TAP, WORDS, WORD_BITS } from './model';
import { PERIOD } from './scene';

const n = fmtInt;
export const PY_SEED = 2026;
export const PY_CHECK = 5;
/** Kolejne wyniki `random.getrandbits(32)` po `random.seed(2026)`: pierwsze 624 to „zebrane identyfikatory”, potem pięć „przyszłych”. */
export function pythonFuture(): number[] {
  const g = new MersenneTwister([PY_SEED]);
  for (let i = 0; i < WORDS; i++) g.nextOutput();
  return Array.from({ length: PY_CHECK }, () => g.nextOutput());
}
/** Pierwsze trzy wyniki `np.random.RandomState(5489).randint(0, 2**32, 3, dtype=np.uint32)` — zgodność z kodem wzorcowym init_genrand(5489). */
export function numpyFirst(): number[] {
  const g = new MersenneTwister(5489);
  return [g.nextOutput(), g.nextOutput(), g.nextOutput()];
}

const FUTURE = pythonFuture().join(', ');

export const sheet: Sheet = {
  words: [
    { name: 'pamięć stanu', formula: `liczba słów stanu × bajty w słowie = ${n(WORDS)} × ${n(WORD_BITS / 8)} B = ${n(MEM_BYTES)} B`, note: `PCG32 zajmuje ${n(PCG_BYTES)} B, czyli ${n(MEM_BYTES / PCG_BYTES)} razy mniej.` },
    { name: 'lampek stanu', formula: `liczba słów × lampek w słowie − lampki pierwszego słowa poza stanem = ${n(WORDS)} × ${n(WORD_BITS)} − ${n(WORD_BITS - 1)} = ${n(STATE_LAMPS)}`, note: 'Z pierwszego słowa liczy się tylko najwyższa lampka.' },
    { name: 'okres', formula: `2 do potęgi liczby lampek stanu − 1 = ${PERIOD}`, note: 'To liczba pierwsza Mersenne’a, stąd nazwa generatora.' },
    { name: 'przekręcenie, nowe słowo i', formula: `słowo (i + ${TAP}) XOR sklejka (górna lampka słowa i, dolne lampki słowa i + 1) przesunięta o jedną lampkę w prawo XOR stała, jeśli najniższa lampka sklejki świeci`, note: 'Same przesunięcia i XOR. Odnawia wszystkie słowa stanu naraz.' },
    { name: 'wygładzanie wyjścia', formula: 'cztery razy: słowo XOR przesunięte słowo (w kroku 2 i 3 zamaskowane)', note: 'Każdy krok da się cofnąć, więc wygładzanie nie ukrywa stanu.' },
    { name: 'wyników potrzebnych do odtworzenia stanu', formula: `liczba słów stanu = ${n(WORDS)}`, note: 'Muszą być kolejne. Potem przekręcenie i wygładzanie dają wszystkie następne wyniki.' },
  ],
  symbols: [
    { tex: 'x_{k+n} = x_{k+m} \\oplus \\left( (x_k^{u} \\mid x_{k+1}^{l})\\, A \\right)', words: 'nowe słowo powstaje z trzech starych: u to górna lampka, l to dolne lampki, A to mnożenie przez stałą macierz, czyli przesunięcie i XOR' },
    { tex: 'n = 624,\\; m = 397', words: `liczba słów stanu (${n(WORDS)}) i odległość trzeciego słowa (${n(TAP)})` },
  ],
  english: [
    { pl: 'Mersenne Twister', en: 'Mersenne Twister (MT19937)' },
    { pl: 'przekręcenie', en: 'twist' },
    { pl: 'wygładzanie wyjścia', en: 'tempering' },
    { pl: 'odwrócenie wygładzania', en: 'untempering' },
    { pl: 'przewidywalność', en: 'predictability' },
    { pl: 'liczba pierwsza Mersenne’a (2^19 937 − 1)', en: 'Mersenne prime' },
  ],
  python: [
    {
      title: 'Atak: 624 identyfikatory wystarczą do przewidzenia następnych',
      code: `import random

def cofnij_wygladzanie(y):
    y ^= y >> 18
    y ^= (y << 15) & 0xEFC60000
    x = y
    for _ in range(4):
        x = y ^ ((x << 7) & 0x9D2C5680)
    y = x & 0xFFFFFFFF
    x = y
    for _ in range(3):
        x = y ^ (x >> 11)
    return x & 0xFFFFFFFF

random.seed(${PY_SEED})
ids = [random.getrandbits(32) for _ in range(${WORDS})]
stan = [cofnij_wygladzanie(y) for y in ids]

kopia = random.Random()
kopia.setstate((3, tuple(stan + [${WORDS}]), None))
przewidziane = [kopia.getrandbits(32) for _ in range(${PY_CHECK})]
prawdziwe = [random.getrandbits(32) for _ in range(${PY_CHECK})]
print(przewidziane)  # [${FUTURE}]
print(przewidziane == prawdziwe)  # True`,
      note: `Wydruk jak w komentarzach: wszystkie ${PY_CHECK} ${plural(PY_CHECK, 'przewidziana liczba', 'przewidziane liczby', 'przewidzianych liczb')} ${verbFor(PY_CHECK, 'zgadza', 'zgadzają', 'zgadza')} się z tym, co \`random\` daje dalej. Krotka stanu to (wersja 3, ${n(WORDS)} słowa i pozycja, None).`,
    },
    {
      title: 'Stan generatora w Pythonie',
      code: `import random\n\nrandom.seed(${PY_SEED})\nwersja, stan, _ = random.getstate()\nprint(len(stan))  # ${WORDS + 1}: ${n(WORDS)} słowa stanu i pozycja\nprint(stan[-1])  # ${WORDS}: pozycja, po zasianiu czeka przekręcenie`,
      note: 'Zapisany stan (`getstate`) i wczytany z powrotem (`setstate`) odtwarza generator co do liczby; tak samo robi atak powyżej.',
    },
    {
      title: 'Starszy i nowszy generator w numpy; identyfikatory bez Mersenne Twistera',
      code: `import numpy as np\nimport secrets\n\nprint(np.random.RandomState(5489).randint(0, 2**32, 3, dtype=np.uint32))  # [${numpyFirst().join(' ')}]; Mersenne Twister\nrng = np.random.default_rng(1)  # PCG64, domyślny w nowym numpy\nprint(secrets.token_hex(8))  # 16 znaków szesnastkowych, za każdym razem inne`,
      note: `Trzy liczby z RandomState(5489) to kontrola zgodności z kodem wzorcowym (ziarno ${n(5489)}). Do identyfikatorów i tokenów służy \`secrets\`.`,
    },
  ],
  sql: [
    {
      title: 'Identyfikatory sesji generowane po stronie bazy',
      code: 'SELECT GENERATE_UUID() AS sesja_id\nFROM UNNEST(GENERATE_ARRAY(1, 3));',
      note: 'BigQuery nie ma generatora Mersenne Twister. GENERATE_UUID() zwraca losowy identyfikator (UUID wersji 4), za każdym razem inny; nie zależy od skryptu w Pythonie.',
    },
    {
      title: 'Kontrola duplikatów identyfikatorów sesji',
      code: 'SELECT sesja_id, COUNT(*) AS powtorzenia\nFROM `projekt.stacja.sesje`\nGROUP BY sesja_id\nHAVING COUNT(*) > 1;',
      note: 'Pusty wynik oznacza, że identyfikatory są unikalne. Wiersz tabeli `sesje` to jedna sesja.',
    },
  ],
  links: [
    { label: 'Bity od zera', lessonId: '4.7' },
    { label: 'Rejestr przesuwny i xorshift', lessonId: '4.8' },
    { label: 'Rodzina xoshiro/xoroshiro', lessonId: '4.9' },
    { label: 'PCG i SplitMix', lessonId: '4.11' },
    { label: 'Jak się bada generator', lessonId: '4.19' },
    { label: 'Losowość w praktyce', lessonId: '4.20' },
  ],
};
