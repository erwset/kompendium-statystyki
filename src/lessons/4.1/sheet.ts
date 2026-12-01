/**
 * Lekcja 4.1 — ściąga: wzory słowne, symbole, terminy PL–EN, kod Python i SQL (BigQuery), odnośniki.
 *
 * Fragmenty Pythona uruchomiono w tej postaci (numpy); liczby przepisu i ziarna wstawiane są z tych samych
 * stałych co lekcja, więc przy obecnych stałych tekst kodu jest dokładnie taki, jaki uruchomiono.
 * SQL sprawdzony pod składnię BigQuery (lokalnie nie da się go uruchomić).
 */
import { fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { INC, MULT, PERIOD, PER_POINT, SEED, STATES, TAPE, pointOf, run } from './model';

/** Wynik `np.random.default_rng(42).integers(0, 10, size=5)` po uruchomieniu (numpy w wersji 2) — stała zapisana po uruchomieniu. */
const PY_RUN = { seed: 42, draws: [0, 7, 6, 4, 4] };
const TAPE_POINTS = run(SEED, TAPE).map(pointOf);

export const sheet: Sheet = {
  words: [
    { name: 'nowy stan', formula: 'przepis(stary stan)', note: `W lekcji: dwie ostatnie cyfry (${fmtInt(MULT)} × stan + ${fmtInt(INC)}). Z ${fmtInt(SEED)}: ${fmtInt(MULT)} × ${fmtInt(SEED)} + ${fmtInt(INC)} = ${fmtInt(MULT * SEED + INC)} → ${fmtInt(run(SEED, 1)[0])}.` },
    { name: 'liczba na wyjściu', formula: 'wyjście(stan)', note: `W lekcji: punkt odrodzenia = cyfra dziesiątek stanu; liczba 0–1 = stan / ${fmtInt(STATES)}.` },
    { name: 'pierwszy stan', formula: 'ziarno', note: 'To samo ziarno → ten sam ciąg. Inne ziarno w każdym przebiegu i ziarno w logu przebiegu.' },
    { name: 'najdłuższy możliwy okres', formula: 'liczba możliwych stanów', note: `W lekcji stanów jest ${fmtInt(STATES)}, a przepis z ziarna ${fmtInt(SEED)} przechodzi przez wszystkie: okres ${fmtInt(PERIOD)}.` },
  ],
  symbols: [
    { tex: 'x_0', words: 'stan numer zero, czyli ziarno' },
    { tex: 'x_{n+1} = f(x_n)', words: 'następny stan to przepis f zastosowany do bieżącego stanu' },
    { tex: 'u_n = g(x_n)', words: 'liczba numer n to wyjście g policzone ze stanu numer n' },
  ],
  english: [
    { pl: 'generator liczb pseudolosowych', en: 'pseudorandom number generator (PRNG)' },
    { pl: 'stan generatora', en: 'state' },
    { pl: 'przepis przejścia', en: 'transition function' },
    { pl: 'wyjście generatora', en: 'output function' },
    { pl: 'ziarno', en: 'seed' },
    { pl: 'okres', en: 'period' },
  ],
  python: [
    {
      title: 'To samo ziarno → te same punkty',
      code: `import numpy as np

rng = np.random.default_rng(${fmtInt(PY_RUN.seed)})
print(rng.integers(0, 10, size=5))
rng = np.random.default_rng(${fmtInt(PY_RUN.seed)})
print(rng.integers(0, 10, size=5))  # identycznie`,
      note: `Oba wiersze wypisują [${PY_RUN.draws.join(' ')}] (numpy w wersji 2). Generator numpy to inna maszyna niż zabawka z lekcji, ale zasada ta sama: ziarno wyznacza cały ciąg.`,
    },
    {
      title: 'Generator-zabawka z lekcji i jego okres',
      code: `def krok(stan):
    return (${fmtInt(MULT)} * stan + ${fmtInt(INC)}) % ${fmtInt(STATES)}  # dwie ostatnie cyfry

stan = ${fmtInt(SEED)}
punkty = []
for bot in range(${fmtInt(TAPE)}):
    stan = krok(stan)
    punkty.append(stan // ${fmtInt(PER_POINT)})  # cyfra dziesiątek
print(punkty)

# po ilu krokach wraca ziarno
stan, kroki = krok(${fmtInt(SEED)}), 1
while stan != ${fmtInt(SEED)}:
    stan, kroki = krok(stan), kroki + 1
print(kroki)`,
      note: `Wypisuje [${TAPE_POINTS.join(', ')}] i ${fmtInt(PERIOD)}. W kodzie „dwie ostatnie cyfry” to \`% ${fmtInt(STATES)}\` — reszta z dzielenia (lekcja 4.3).`,
    },
    {
      title: 'Nowe ziarno w każdym przebiegu, zapisane w logu',
      code: `import numpy as np

seed = np.random.SeedSequence().entropy  # nowe przy każdym uruchomieniu
print(f"przebieg: ziarno={seed}")          # ta linia trafia do logu
rng = np.random.default_rng(seed)
punkty = rng.integers(0, 10, size=1000)
print(np.bincount(punkty, minlength=10))`,
      note: 'Ziarno bierze się z entropii systemu, więc każdy przebieg jest inny. Żeby odtworzyć przebieg, wpisz zapisane ziarno zamiast `SeedSequence().entropy`.',
    },
  ],
  sql: [
    {
      title: 'RAND() bez ziarna: każde zapytanie inne',
      code: `SELECT
  sesja_id,
  CAST(FLOOR(RAND() * 10) AS INT64) AS punkt
FROM \`projekt.stacja.sesje\`
LIMIT 10;`,
      note: 'W BigQuery `RAND()` nie przyjmuje ziarna: dwa uruchomienia tego zapytania dają inne punkty i nie da się ich odtworzyć.',
    },
    {
      title: 'Powtarzalny „los” na wierszu ze skrótu',
      code: `SELECT
  sesja_id,
  MOD(ABS(FARM_FINGERPRINT(CONCAT('przebieg-7:', CAST(sesja_id AS STRING)))), 10) AS punkt
FROM \`projekt.stacja.sesje\`
LIMIT 10;`,
      note: 'Ten sam napis `przebieg-7:` (rola ziarna) i ten sam identyfikator dają zawsze ten sam punkt. Zmiana napisu przebiegu daje nowe przypisanie. Jak działa skrót, wyjaśnia lekcja 4.12.',
    },
  ],
  links: [
    { label: 'Środek kwadratu: okres zależy od przepisu', lessonId: '4.2' },
    { label: 'Arytmetyka zegarowa: „dwie ostatnie cyfry” jako reszta z dzielenia', lessonId: '4.3' },
    { label: 'LCG: jak dobrać mnożnik i przyrost', lessonId: '4.4' },
    { label: 'Mersenne Twister: odtworzenie stanu z wyników', lessonId: '4.10' },
    { label: 'PCG: wyjście, które miesza stan', lessonId: '4.11' },
    { label: 'Losowość bez stanu: skróty', lessonId: '4.12' },
    { label: 'Jak się bada generator', lessonId: '4.19' },
    { label: 'Który generator do czego', lessonId: '4.20' },
  ],
};
