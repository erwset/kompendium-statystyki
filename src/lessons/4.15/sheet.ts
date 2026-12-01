/**
 * Lekcja 4.15 — ściąga. Fragmenty Pythona uruchomiono w tej postaci (Python 3, numpy 2); wydruki w `note`.
 * SQL przejrzany pod składnię BigQuery.
 */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { K, N_HOUR, POP_K, POP_N, subsets } from './model';

const KNOWN_PY = [
  'import numpy as np',
  'import random',
  '',
  'rng = np.random.default_rng(7)',
  'print(rng.choice(40, size=5, replace=False) + 1)   # numery sesji od 1',
  'print(random.Random(7).sample(range(1, 41), 5))',
].join('\n');

const RESERVOIR_PY = [
  'import numpy as np',
  '',
  'def zbiornik(strumien, k, rng):',
  '    zb = []',
  '    for i, x in enumerate(strumien):      # i od 0',
  '        if i < k:',
  '            zb.append(x)                  # wolne miejsce',
  '        else:',
  '            j = rng.integers(0, i + 1)    # od 0 do i włącznie',
  '            if j < k:',
  '                zb[j] = x                 # stare wypada',
  '    return zb',
  '',
  'rng = np.random.default_rng(1)',
  'print(zbiornik(range(1, 1001), 10, rng))',
].join('\n');

const CHECK_PY = [
  'import numpy as np',
  '',
  'godziny, n, k = 10_000, 1000, 10',
  'rng = np.random.default_rng(1)',
  'zb = np.tile(np.arange(1, k + 1), (godziny, 1))   # wiersz = godzina',
  'for i in range(k, n):                              # zgłoszenie numer i + 1',
  '    j = rng.integers(0, i + 1, size=godziny)',
  '    wchodzi = j < k',
  '    zb[wchodzi, j[wchodzi]] = i + 1',
  'ile = np.bincount(zb.ravel(), minlength=n + 1)[1:]',
  'print(ile.mean(), ile.min(), ile.max())',
].join('\n');

export const sheet: Sheet = {
  words: [
    { name: 'k z n przy znanym n', formula: 'k kroków Fishera–Yatesa od przodu: na miejsce 1 losowy z n, na miejsce 2 losowy z pozostałych n − 1, …', note: `Np. ${POP_K} z ${POP_N}: losowania z ${POP_N}, ${POP_N - 1}, ${POP_N - 2}, ${POP_N - 3}, ${POP_N - 4}; różnych prób ${fmtInt(subsets(POP_N, POP_K))}.` },
    { name: 'szansa elementu (k z n)', formula: 'k / n', note: `${POP_K} / ${POP_N} = ${fmtNum(POP_K / POP_N, 3)}.` },
    { name: 'szansa wejścia elementu numer i do zbiornika', formula: 'mniejsza z liczb 1 i k / i', note: `Zgłoszenie ${fmtInt(N_HOUR)} przy k = ${K}: ${K} / ${fmtInt(N_HOUR)} = ${fmtPct(K / N_HOUR)}.` },
    { name: 'szansa przetrwania następnego elementu j', formula: '1 − (k / j) × (1 / k), czyli (j − 1) / j' },
    { name: 'szansa na końcu (każdy element)', formula: 'k / n', note: 'Iloczyn szans przetrwania skraca się — tak samo dla pierwszego i ostatniego elementu.' },
    { name: 'waga zachowanego elementu', formula: 'n / k', note: 'n — liczba elementów, które naprawdę przeszły; zapisz ją razem z próbą.' },
  ],
  symbols: [
    { tex: 'P(\\text{wejście } i) = \\min(1, k/i)', words: 'szansa wejścia elementu numer i: k / i, ale nie więcej niż 1' },
    { tex: '\\prod_{j=i+1}^{n} \\frac{j-1}{j} = \\frac{i}{n}', words: 'iloczyn ułamków od i + 1 do n skraca się do i / n' },
    { tex: '\\binom{n}{k}', words: 'liczba podzbiorów k-elementowych z n elementów' },
  ],
  english: [
    { pl: 'losowanie bez zwracania', en: 'sampling without replacement' },
    { pl: 'strumień danych', en: 'data stream' },
    { pl: 'próbkowanie zbiornikowe', en: 'reservoir sampling (Algorithm R)' },
    { pl: 'zbiornik', en: 'reservoir' },
    { pl: 'przerwany Fisher–Yates', en: 'partial Fisher–Yates shuffle' },
  ],
  python: [
    { title: 'k z n, gdy n jest znane', code: KNOWN_PY, note: 'Wydruk: `[24 26 35 40 39]`, potem `[21, 10, 26, 4, 5]`.' },
    { title: 'Zbiornik (algorytm R)', code: RESERVOIR_PY, note: 'Wydruk: `[134, 928, 29, 335, 39, 209, 453, 467, 74, 122]`.' },
    { title: 'Sprawdzian: 10 000 godzin naraz', code: CHECK_PY, note: 'Wydruk: `100.0 67 137` — średnio 100 zachowań na numer, skrajne numery 67 i 137 (typowy rozrzut losowania).' },
  ],
  sql: [
    {
      title: 'Znane n: 10 losowych zgłoszeń z godziny',
      code: ['SELECT *', 'FROM `projekt.stacja.zdarzenia`', "WHERE typ = 'blad'", "  AND TIMESTAMP_TRUNC(czas, HOUR) = TIMESTAMP '2026-11-20 14:00:00'", 'ORDER BY RAND()', 'LIMIT 10;'].join('\n'),
      note: 'Za każdym uruchomieniem inna próba.',
    },
    {
      title: 'Powtarzalnie: ta sama próba przy każdym uruchomieniu',
      code: ['SELECT *', 'FROM `projekt.stacja.zdarzenia`', "WHERE typ = 'blad'", "  AND TIMESTAMP_TRUNC(czas, HOUR) = TIMESTAMP '2026-11-20 14:00:00'", "ORDER BY FARM_FINGERPRINT(CONCAT('zrzuty:', CAST(sesja_id AS STRING), ':', CAST(czas AS STRING)))", 'LIMIT 10;'].join('\n'),
      note: 'Strumień w locie (Dataflow, Pub/Sub) to miejsce na zbiornik — SQL działa dopiero na zapisanej tabeli.',
    },
    {
      title: 'Po fakcie: liczba zgłoszeń godziny do wagi',
      code: ['SELECT', '  sesja_id,', '  czas,', '  COUNT(*) OVER (PARTITION BY TIMESTAMP_TRUNC(czas, HOUR)) AS zgloszen_w_godzinie', 'FROM `projekt.stacja.zdarzenia`', "WHERE typ = 'blad';"].join('\n'),
      note: 'Waga zachowanego zrzutu = zgloszen_w_godzinie / 10.',
    },
  ],
  links: [
    { label: 'Losowanie bez zwracania: rozkład hipergeometryczny', lessonId: '3.4' },
    { label: 'Liczba z zakresu bez obciążenia', lessonId: '4.13' },
    { label: 'Tasowanie', lessonId: '4.14' },
    { label: 'Prosta próba losowa', lessonId: '5.3' },
    { label: 'Próbkowanie procentowe i przez skrót', lessonId: '5.5' },
    { label: 'Nierówne szanse i wagi', lessonId: '5.9' },
    { label: 'Próbkowanie adaptacyjne', lessonId: '5.11' },
    { label: 'Obciążenia doboru', lessonId: '5.12' },
    { label: 'Wygładzanie wykładnicze (opis danych w czasie)', lessonId: '1.16' },
  ],
};
