/**
 * Lekcja 4.13 — ściąga. Fragmenty Pythona uruchomiono w tej postaci (Python 3, numpy 2); wydruki w `note`
 * są prawdziwe. SQL sprawdzony pod składnię BigQuery.
 */
import type { Sheet } from '../../engine/types';

const PY_COUNT = [
  'import numpy as np',
  '',
  'x = np.arange(8)                      # wszystkie liczby z 3 lampek',
  'print(np.bincount(x % 3, minlength=3))           # reszta',
  'print(np.bincount(x * 3 // 8, minlength=3))      # mnożenie: część całkowita z (x / 8 * 3)',
  'print(np.bincount(x[x < 6] % 3, minlength=3))    # odrzucanie: granica 6',
].join('\n');

const PY_ROWS = [
  'import numpy as np',
  '',
  'zrodlo, wiersze = 2**31, 1_500_000_000',
  'obiegi, reszta = divmod(zrodlo, wiersze)',
  'print(obiegi, reszta, round(2 * reszta / zrodlo, 3))',
  '',
  'rng = np.random.default_rng(1)',
  'liczba = rng.integers(0, 2**31, size=100_000)',
  'zle = liczba % wiersze                                   # obciążone',
  'dobre = rng.integers(0, wiersze, size=100_000)           # bez obciążenia',
  'print(np.mean(zle < reszta), np.mean(dobre < reszta))',
].join('\n');

const PY_STD = [
  'import random',
  'import numpy as np',
  '',
  'random.seed(1)',
  'print(random.randrange(6), random.randint(0, 5))   # randint: oba końce włączone',
  'u = np.random.default_rng(1).random(60_000)',
  'print(np.bincount(np.round(u * 5).astype(int)))     # skrajne strefy o połowę rzadziej',
  'print(np.bincount((u * 6).astype(int)))             # sześć równych stref',
].join('\n');

export const sheet: Sheet = {
  words: [
    { name: 'ułamek', formula: 'liczba / 2^lampki', note: 'Od 0 do prawie 1: największy to (2^lampki − 1) / 2^lampki.' },
    { name: 'liczba możliwości źródła', formula: 'zakres × pełne obiegi + reszta', note: 'Wartości mniejsze od reszty mają o jedno źródło więcej.' },
    { name: 'iloraz obciążenia', formula: '(pełne obiegi + 1) / pełne obiegi', note: 'Ile razy najczęstsza wartość wypada częściej niż najrzadsza przy reszcie z dzielenia.' },
    { name: 'granica', formula: 'zakres × pełne obiegi', note: 'Metoda odrzucania: liczby od granicy w górę odrzucamy i losujemy znowu; wynik = liczba % zakres.' },
    { name: 'średnio losowań na wynik', formula: 'liczba możliwości / granica' },
  ],
  symbols: [
    { tex: 'u = x / 2^{32}', words: 'ułamek to liczba z 32 lampek podzielona przez 2 do potęgi 32' },
    { tex: '2^k = n \\cdot q + r', words: 'możliwości = zakres razy pełne obiegi plus reszta' },
    { tex: '\\lfloor u \\cdot n \\rfloor', words: 'część całkowita z ułamka razy n' },
    { tex: 'P(v) = \\dfrac{q + [v < r]}{2^k}', words: 'szansa wartości v; nawias kwadratowy to 1, gdy v jest mniejsze od reszty, inaczej 0' },
  ],
  english: [
    { pl: 'obciążenie modulo', en: 'modulo bias' },
    { pl: 'metoda odrzucania', en: 'rejection method / rejection sampling' },
    { pl: 'ułamek z generatora', en: 'uniform float' },
    { pl: 'liczba całkowita z zakresu', en: 'bounded integer' },
    { pl: 'granica odrzucania', en: 'rejection threshold' },
  ],
  python: [
    { title: 'Słupki źródeł: reszta, mnożenie, odrzucanie', code: PY_COUNT, note: 'Wydruk: `[3 3 2]`, `[3 3 2]`, `[2 2 2]`.' },
    { title: 'Tabela 1,5 mld wierszy: reszta kontra gotowa funkcja', code: PY_ROWS, note: 'Wydruk: `1 647483648 0.603`, potem `0.60406 0.43221`: przepis z resztą daje 60% losowań starszym wierszom, `integers` ok. 43%.' },
    { title: 'Moduł random i zaokrąglanie', code: PY_STD, note: 'Wydruk: `1 4`, potem `[ 6030 11938 12032 11957 12010  6033]` i `[10037  9995  9968  9966 10063  9971]`.' },
  ],
  sql: [
    { title: 'Losowa strefa 0–5 dla każdej sesji', code: 'SELECT\n  sesja_id,\n  CAST(FLOOR(RAND() * 6) AS INT64) AS strefa_testowa   -- nie ROUND: skrajne strefy byłyby o połowę rzadsze\nFROM `projekt.stacja.sesje`;',
      note: '`RAND()` daje ułamek z [0, 1), obciążenie jest pomijalne. Wynik zmienia się przy każdym uruchomieniu.' },
    { title: 'Stała strefa 0–5 ze skrótu', code: "SELECT\n  sesja_id,\n  MOD(ABS(FARM_FINGERPRINT(CAST(sesja_id AS STRING))), 6) AS strefa_testowa\nFROM `projekt.stacja.sesje`;",
      note: '`FARM_FINGERPRINT` ma 64 lampki, więc reszta z 6 jest praktycznie uczciwa. Losowanie wierszy dużej tabeli: lekcja 5.21.' },
  ],
  links: [
    { label: 'Rozkład jednostajny', lessonId: '3.8' },
    { label: 'Losowość z maszyny, która nie umie losować', lessonId: '4.1' },
    { label: 'Arytmetyka zegarowa', lessonId: '4.3' },
    { label: 'Słabe niskie bity', lessonId: '4.6' },
    { label: 'Generatory licznikowe i losowość z funkcji skrótu', lessonId: '4.12' },
    { label: 'Tasowanie', lessonId: '4.14' },
    { label: 'Losowanie bez zwracania i ze strumienia', lessonId: '4.15' },
    { label: 'Z jednostajnego na dowolny rozkład', lessonId: '4.16' },
    { label: 'Błąd losowy i obciążenie', lessonId: '5.2' },
    { label: 'Podpróbka z dużej bazy', lessonId: '5.21' },
  ],
};
