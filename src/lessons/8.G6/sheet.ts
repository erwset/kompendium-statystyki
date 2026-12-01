/**
 * Lekcja 8.G6 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich to dane z kroków (40 dni Areny). Wydruki sprawdzone w Pythonie.
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'suma skumulowana po dniu t', formula: 'suma (wartość − średnia całego okresu) od dnia 1 do dnia t', note: 'Po ostatnim dniu zawsze wraca do zera.' },
    { name: 'punkt zmiany (kandydat)', formula: 'dzień z największą |sumą skumulowaną|', note: 'Ostatni dzień „przed”; wierzchołek jest w każdym szeregu, także bez zmiany.' },
    { name: 'miara CUSUM', formula: 'największa |suma skumulowana| / (odchylenie standardowe dni × pierwiastek z liczby dni)', note: 'Odchylenie liczone przez (liczba dni − 1). Wartość p z tasowania kolejności dni albo z rozkładu Kołmogorowa.' },
    { name: 'U Pettitta dla podziału po dniu t', formula: 'pary (dzień przed, dzień po), w których przed jest większe − pary, w których przed jest mniejsze', note: 'To test Manna–Whitneya dla jednego podziału; remisy nie liczą się w żadną stronę.' },
    { name: 'K Pettitta', formula: 'największe |U| po wszystkich podziałach' },
    { name: 'wartość p Pettitta', formula: '2 × e do potęgi (−6 × K² / (liczba dni³ + liczba dni²))', note: 'e ≈ 2,718 (liczba Eulera); przybliżenie ostrożne, obcięte do 1.' },
    { name: 'wielkość zmiany', formula: 'średnia po − średnia przed', note: 'Obok: odsetek par (przed, po), w których dzień przed był wolniejszy, i zakres dni dla daty.' },
  ],
  symbols: [
    { tex: 'S_t = \\sum_{i \\le t} (x_i - \\bar{x})', words: 'S z indeksem t — suma skumulowana po dniu t; x z kreską — średnia całego okresu' },
    { tex: '\\hat{\\tau} = \\operatorname{argmax}_t |S_t|', words: 'tau z daszkiem — oszacowany punkt zmiany; argmax — „miejsce największej wartości”' },
    { tex: 'U_t = \\sum_{i \\le t} \\sum_{j > t} \\operatorname{sgn}(x_i - x_j)', words: 'U Pettitta: suma znaków po parach (i przed podziałem, j po nim); sgn — „znak”: +1, 0 albo −1' },
    { tex: 'K = \\max_t |U_t|', words: 'K — największe |U| po wszystkich podziałach' },
  ],
  english: [
    { pl: 'suma skumulowana', en: 'cumulative sum (CUSUM)' },
    { pl: 'punkt zmiany', en: 'change point' },
    { pl: 'test CUSUM', en: 'CUSUM test (retrospective)' },
    { pl: 'test Pettitta', en: 'Pettitt test' },
  ],
  python: [
    {
      title: 'Suma skumulowana, wierzchołek, miara i p z tasowania kolejności dni',
      code: [
        'import numpy as np',
        '',
        'czas_ms = np.array([19.7, 20.3, 20.5, 20.5, 20.9, 19.8, 20.3, 19.8, 19.3, 19.6,',
        '                    20.1, 19.5, 19.9, 20.6, 20.3, 20.3, 20.2, 19.9, 19.1, 20.5,',
        '                    19.2, 20.1, 19.9, 20.1, 20.1, 19.8, 19.5, 18.4, 19.4, 18.2,',
        '                    19.6, 18.7, 19.2, 19.8, 17.9, 18.8, 19.3, 19.4, 19.7, 19.3])',
        'S = np.cumsum(czas_ms - czas_ms.mean())',
        't = np.argmax(np.abs(S))',
        'miara = np.abs(S[t]) / (czas_ms.std(ddof=1) * np.sqrt(len(czas_ms)))',
        'print(t + 1, round(S[t], 3), round(miara, 2))',
        '',
        'rng = np.random.default_rng(1)',
        'skrajne = sum(np.max(np.abs(np.cumsum(p - p.mean()))) >= np.abs(S[t]) - 1e-9',
        '              for p in (rng.permutation(czas_ms) for _ in range(9999)))',
        'print((skrajne + 1) / (9999 + 1))',
      ].join('\n'),
      note: 'Wydruk: `26 8.425 2.0` oraz `0.0002` (przy innym ziarnie generatora p z tasowań wyjdzie trochę inne). Wiele punktów zmiany: pakiet `ruptures` (poza standardem).',
    },
    {
      title: 'Test Pettitta i wielkość zmiany',
      code: [
        'n = len(czas_ms)',
        'U = np.array([np.sum(np.sign(czas_ms[:t + 1, None] - czas_ms[None, t + 1:])) for t in range(n - 1)])',
        't = np.argmax(np.abs(U))',
        'K = np.abs(U[t])',
        'p = min(1, 2 * np.exp(-6 * K**2 / (n**3 + n**2)))',
        'roznica = czas_ms[t + 1:].mean() - czas_ms[:t + 1].mean()',
        'print(t + 1, int(K), round(p, 5), round(roznica, 3))',
      ].join('\n'),
      note: 'Wydruk: `26 297 0.00063 -0.926` — ostatni dzień „przed”, K, wartość p i różnica średnich (ms).',
    },
  ],
  sql: [
    {
      title: 'Suma skumulowana dziennych średnich w Arenie i jej wierzchołek (p policz w Pythonie)',
      code: [
        'WITH dni AS (',
        '  SELECT DATE(czas) AS dzien, AVG(czas_klatki_ms) AS y',
        '  FROM `projekt.stacja.klatki`',
        "  WHERE strefa = 'arena'",
        '  GROUP BY dzien',
        '),',
        'odchylenia AS (',
        '  SELECT dzien, y - AVG(y) OVER () AS o',
        '  FROM dni',
        '),',
        'sumy AS (',
        '  SELECT dzien, SUM(o) OVER (ORDER BY dzien) AS suma_skum',
        '  FROM odchylenia',
        ')',
        'SELECT dzien, suma_skum',
        'FROM sumy',
        'ORDER BY ABS(suma_skum) DESC',
        'LIMIT 1;',
      ].join('\n'),
      note: 'Okien nie da się zagnieździć w jednym wyrażeniu, dlatego dwa poziomy: najpierw odchylenie od średniej, potem suma narastająca. Wynik to dzień wierzchołka, czyli ostatni dzień „przed”.',
    },
  ],
  links: [
    { label: 'Opis danych w czasie', lessonId: '1.16' },
    { label: 'Czy próba jest reprezentatywna (linia sumy)', lessonId: '5.23' },
    { label: 'Test permutacyjny przed/po', lessonId: '7.1' },
    { label: 'Test Manna–Whitneya', lessonId: '8.B5' },
    { label: 'Autokorelacja i test Ljunga–Boxa', lessonId: '8.G2' },
    { label: 'Test Manna–Kendalla', lessonId: '8.G4' },
    { label: 'Test Chowa (znana data)', lessonId: '8.G7' },
    { label: 'Wykrywanie anomalii i karta CUSUM', lessonId: '10.6' },
    { label: 'Wykrywanie punktu zmiany', lessonId: '10.7' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
    { label: 'Sprawdziany wiarygodności', lessonId: '11.14' },
  ],
};
