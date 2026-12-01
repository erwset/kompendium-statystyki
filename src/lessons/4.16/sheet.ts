/**
 * Lekcja 4.16 — ściąga. Fragmenty Pythona uruchomiono w tej postaci (Python 3, numpy 2, scipy); wydruki w `note` są prawdziwe
 * (ziarno 1, 100 000 losowań). SQL sprawdzony pod składnię BigQuery; strefy małymi literami, jak w tabelach kompendium.
 */
import type { Sheet } from '../../engine/types';

const PY_EXP = [
  'import numpy as np',
  '',
  'rng = np.random.default_rng(1)',
  'u = rng.random(100_000)                  # ułamki z [0, 1)',
  'przerwa = -30 * np.log1p(-u)             # −30 × ln(1 − u); log1p(−u) to ln(1 − u)',
  'print(round(przerwa.mean(), 2), round(np.median(przerwa), 2))',
  'print(round(rng.exponential(30, 100_000).mean(), 2))   # gotowa funkcja',
].join('\n');

const PY_ZONES = [
  'import numpy as np',
  '',
  "strefy = np.array(['hol', 'galeria', 'warsztat', 'taras', 'tunel', 'arena'])",
  'udzialy = [0.30, 0.20, 0.15, 0.10, 0.05, 0.20]',
  'rng = np.random.default_rng(1)',
  'u = rng.random(100_000)',
  "numer = np.searchsorted(np.cumsum(udzialy), u, side='right')   # odcinek osi 0–1, w którym leży u",
  'print(np.bincount(numer, minlength=6) / 100_000)',
  'print(strefy[numer[:3]])',
  'print(rng.choice(strefy, size=3, p=udzialy))                    # gotowa funkcja',
].join('\n');

const PY_BELL = [
  'import numpy as np',
  'from scipy import stats',
  '',
  'rng = np.random.default_rng(1)',
  'n = 100_000',
  'u1, u2 = 1 - rng.random(n), rng.random(n)             # u1 z (0, 1]: logarytm zera nie istnieje',
  'z1 = np.sqrt(-2 * np.log(u1)) * np.cos(2 * np.pi * u2)',
  'czas = 12 + 1.5 * z1',
  'print(round(czas.mean(), 2), round(czas.std(), 2))',
  'print(round(rng.normal(12, 1.5, n).mean(), 2))         # gotowa funkcja',
  'ln = stats.lognorm(s=0.9, scale=12).ppf(rng.random(n)) # dowolny rozkład z scipy przez odwracanie',
  'print(round(np.median(ln), 2))',
].join('\n');

const PY_REJECT = [
  'import numpy as np',
  '',
  'rng = np.random.default_rng(1)',
  'n = 100_000',
  'x = rng.uniform(10, 30, n)                 # punkt w prostokącie: czas [ms] ...',
  'y = rng.uniform(0, 0.075, n)               # ... i wysokość [na ms]',
  's = (x - 10) / 20',
  'gestosc = 0.3 * s * (1 - s)',
  'przyjete = x[y < gestosc]                  # przyjmij x, gdy punkt leży pod krzywą',
  'print(round(len(przyjete) / n, 3), round(przyjete.mean(), 2))',
].join('\n');

export const sheet: Sheet = {
  words: [
    { name: 'wartość', formula: 'odwrotność dystrybuanty(u)', note: 'u to liczba z generatora, od 0 do 1. To rzut z osi pionowej wykresu dystrybuanty na oś poziomą.' },
    { name: 'przerwa wykładnicza', formula: '−średnia × ln(1 − u)', note: 'Nie średnia × u (to rozkład jednostajny) i nie −średnia × ln(u) (u może wynieść 0, a ln(0) nie istnieje).' },
    { name: 'kategoria', formula: 'ta, w której odcinku osi 0–1 leży u', note: 'Długości odcinków to udziały kategorii, w stałej kolejności.' },
    { name: 'kolumna aliasów', formula: 'część całkowita z (u₁ × liczba kategorii)', note: 'Numerujemy od zera.' },
    { name: 'wynik aliasów', formula: 'kolumna, jeśli u₂ < próg kolumny, inaczej alias kolumny', note: 'Dwa losowania i jedno porównanie, niezależnie od liczby kategorii.' },
    { name: 'odsetek przyjętych', formula: 'pole pod krzywą / pole prostokąta', note: 'Odrzucanie: rzuć punkt w prostokąt i przyjmij x, gdy punkt leży pod krzywą. Sufit prostokąta nie niżej niż najwyższy punkt krzywej.' },
    { name: 'z₁', formula: '√(−2 × ln u₁) × cosinus(2π × u₂)', note: 'Box–Muller; u₁ musi być większe od 0.' },
    { name: 'z₂', formula: '√(−2 × ln u₁) × sinus(2π × u₂)' },
    { name: 'czas klatki', formula: 'średnia + odchylenie × z', note: 'z₁ i z₂ to niezależne liczby z dzwonu o średniej 0 i odchyleniu 1.' },
  ],
  symbols: [
    { tex: 'X = F^{-1}(U)', words: 'wartość X to odwrotność dystrybuanty F w punkcie U' },
    { tex: 'X = -\\mu \\ln(1 - U)', words: 'wartość to minus średnia razy logarytm naturalny z (1 − U); μ to średnia' },
    { tex: 'U \\sim U(0, 1)', words: 'U ma rozkład jednostajny od 0 do 1' },
  ],
  english: [
    { pl: 'odwracanie dystrybuanty', en: 'inverse transform sampling' },
    { pl: 'dystrybuanta odwrotna (funkcja kwantylowa)', en: 'quantile function / inverse CDF' },
    { pl: 'metoda aliasów', en: 'alias method (Walker, Vose)' },
    { pl: 'metoda odrzucania', en: 'rejection sampling (rejection method)' },
    { pl: 'Box–Muller', en: 'Box–Muller transform' },
  ],
  python: [
    { title: 'Przerwy wykładnicze z liczb 0–1', code: PY_EXP, note: 'Wydruk: `29.98 20.76`, potem `29.86`. Średnia ok. 30 s, mediana ok. 20,79 s; gotowa funkcja daje ten sam rozkład, ale inne liczby.' },
    { title: 'Strefy z odcinków osi', code: PY_ZONES, note: 'Wydruk: `[0.30028 0.20022 0.14893 0.09915 0.05053 0.20089]`, `[\'warsztat\' \'arena\' \'hol\']`, `[\'galeria\' \'taras\' \'galeria\']`. Odcinki i `rng.choice` robią to samo, ale z różnych liczb.' },
    { title: 'Czas klatki: Box–Muller i dowolny rozkład z scipy', code: PY_BELL, note: 'Wydruk: `12.0 1.5`, `11.99`, `12.05`. Ostatnia liczba to mediana rozkładu logarytmiczno-normalnego z odwracania dystrybuanty (`ppf`).' },
    { title: 'Odrzucanie pod krzywą', code: PY_REJECT, note: 'Wydruk: `0.668 20.0`: przyjęto ok. 66,7% punktów, a średni czas przyjętych to ok. 20 ms (środek garbu).' },
  ],
  sql: [
    { title: 'Przerwa wykładnicza', code: 'SELECT\n  -30 * LN(1 - RAND()) AS przerwa_s    -- nie LN(RAND()): RAND() może zwrócić 0\nFROM UNNEST(GENERATE_ARRAY(1, 1000)) AS i;',
      note: '`RAND()` daje ułamek z [0, 1), więc 1 − RAND() leży w (0, 1] i logarytm jest zawsze skończony. Wynik zmienia się przy każdym uruchomieniu.' },
    { title: 'Strefa startowa z odcinków osi', code: "WITH los AS (\n  SELECT sesja_id, RAND() AS u            -- u liczone raz na wiersz\n  FROM `projekt.stacja.sesje`\n)\nSELECT\n  sesja_id,\n  CASE\n    WHEN u < 0.30 THEN 'hol'\n    WHEN u < 0.50 THEN 'galeria'\n    WHEN u < 0.65 THEN 'warsztat'\n    WHEN u < 0.75 THEN 'taras'\n    WHEN u < 0.80 THEN 'tunel'\n    ELSE 'arena'\n  END AS strefa_startowa\nFROM los;",
      note: 'Gdyby `RAND()` wpisać w każdej gałęzi `CASE`, każda gałąź dostałaby inną liczbę. Dlatego u liczymy raz, w podzapytaniu.' },
    { title: 'Czas klatki z Box–Mullera', code: 'SELECT\n  12 + 1.5 * SQRT(-2 * LN(1 - RAND())) * COS(2 * ACOS(-1) * RAND()) AS czas_klatki_ms\nFROM UNNEST(GENERATE_ARRAY(1, 1000)) AS i;',
      note: '`ACOS(-1)` to π. Dwa wywołania `RAND()` w jednym wierszu dają dwie różne liczby: jedną na promień, drugą na kąt.' },
  ],
  links: [
    { label: 'Dystrybuanta empiryczna i wykres kwantyl–kwantyl', lessonId: '1.8' },
    { label: 'Rozkład jednostajny', lessonId: '3.8' },
    { label: 'Rozkład normalny', lessonId: '3.9' },
    { label: 'Rozkład wykładniczy', lessonId: '3.10' },
    { label: 'Rozkład logarytmiczno-normalny', lessonId: '3.12' },
    { label: 'Z bitów na liczbę z zakresu', lessonId: '4.13' },
    { label: 'Losowe punkty i kierunki w 3D', lessonId: '4.17' },
    { label: 'Monte Carlo', lessonId: '5.24' },
    { label: 'Centralne twierdzenie graniczne', lessonId: '6.3' },
  ],
};
