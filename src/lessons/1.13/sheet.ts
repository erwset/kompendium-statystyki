/**
 * Lekcja 1.13 — ściąga: wzory słowne, symbole, terminy PL–EN, Python (numpy, pandas) i SQL (BigQuery), odnośniki.
 * Dane w Pythonie to sześć sesji z lekcji (wstawiane ze stałych model.ts); kod uruchomiony w tej postaci, wyniki
 * w uwagach liczone tymi samymi stałymi. SQL przejrzany pod składnię BigQuery, nieuruchamiany: próbki co sekundę
 * w `projekt.stacja.probki_pozycji` (kolumny `uzytkownik`, `sesja` jak w lekcji 0.3, plus `czas_klatki_ms`, `strefa`,
 * `czas`), sesje w `projekt.stacja.sesje` (`czas_klatki_ms`, `strefa`, `czas_startu` jak w lekcjach 0.1 i 1.12). Bez C#.
 */
import { fmtFixed, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { PLAYERS, SESSIONS, modeMean } from './model';

const P = modeMean(SESSIONS, 'probki');
const S = modeMean(SESSIONS, 'sesje');
const U = modeMean(SESSIONS, 'uzytkownicy');
const list = (xs: readonly (string | number)[]): string => `[${xs.map((x) => (typeof x === 'string' ? `"${x}"` : String(x))).join(', ')}]`;

const pyData =
  'sesje = pd.DataFrame({\n' +
  `    "sesja": ${list(SESSIONS.map((x) => x.id))},\n` +
  `    "uzytkownik": ${list(SESSIONS.map((x) => PLAYERS[x.player]))},\n` +
  `    "probek": ${list(SESSIONS.map((x) => x.n))},\n` +
  `    "srednia_ms": ${list(SESSIONS.map((x) => x.mean))},\n` +
  '})\n';

export const sheet: Sheet = {
  words: [
    { name: 'średnia ważona', formula: 'suma (waga × wartość) / suma wag', note: 'Każda wartość liczy się tyle razy, ile wynosi jej waga.' },
    { name: 'zwykła średnia', formula: 'średnia ważona z równymi wagami', note: 'Wagi same jedynki: suma wartości / liczba wartości.' },
    { name: 'średnia po próbkach', formula: 'suma czasów wszystkich próbek / liczba próbek', note: `Wagi sesji = liczby próbek. W lekcji ${fmtNum(P, 1)} ms: przeciętna sekunda gry (przy próbce co sekundę).` },
    { name: 'średnia po sesjach', formula: 'suma średnich sesji / liczba sesji', note: `Wagi sesji = 1. W lekcji ${fmtNum(S, 1)} ms: przeciętna sesja.` },
    {
      name: 'średnia po użytkownikach',
      formula: 'suma średnich graczy / liczba graczy',
      note: `Średnia gracza z jego próbek, potem każdy gracz waży tyle samo. Gdy sesje gracza mają po tyle samo próbek, to średnia ważona sesji z wagą 1 / liczba sesji gracza. W lekcji ${fmtFixed(U, 1)} ms: przeciętny gracz.`,
    },
    { name: 'średnia całości z grup', formula: 'suma (udział grupy × średnia grupy)', note: 'Udział grupy = jej liczba wierszy / wszystkie wiersze. Zwykła średnia średnich grup na pewno równa się średniej całości przy grupach równej wielkości; przy różnych zwykle się różni.' },
  ],
  symbols: [
    { tex: '\\bar{x}_w = \\frac{\\sum_i w_i x_i}{\\sum_i w_i}', words: 'średnia ważona: x_i — wartość numer i, w_i — jej waga; licznik to suma iloczynów, mianownik suma wag' },
    { tex: '\\bar{x} = \\sum_g \\frac{n_g}{n} \\, \\bar{x}_g', words: 'średnia całości z grup g: n_g — liczba wierszy grupy, n — wszystkie wiersze, x̄_g — średnia grupy' },
  ],
  english: [
    { pl: 'średnia ważona', en: 'weighted mean, weighted average' },
    { pl: 'waga', en: 'weight' },
    { pl: 'średnia ze średnich', en: 'mean of means, unweighted average of group means' },
    { pl: 'średnia po próbkach / sesjach / użytkownikach', en: 'sample-level / session-level / user-level mean' },
  ],
  python: [
    {
      title: 'Średnia ważona z gotowych średnich sesji (numpy)',
      code:
        'import numpy as np\nimport pandas as pd\n\n' +
        pyData +
        '\n' +
        'po_probkach = np.average(sesje.srednia_ms, weights=sesje.probek)\n' +
        'po_sesjach = sesje.srednia_ms.mean()\n' +
        'srednia_gracza = sesje.groupby("uzytkownik").apply(lambda g: np.average(g.srednia_ms, weights=g.probek))\n' +
        'po_uzytkownikach = srednia_gracza.mean()\n' +
        'print(po_probkach, po_sesjach, po_uzytkownikach)',
      note: `Wynik: ${fmtFixed(P, 1)}, ${fmtFixed(S, 1)} i ${fmtFixed(U, 1)} (pandas pisze liczby z kropką). Średnią gracza liczymy z jego próbek, więc też z wagami.`,
    },
    {
      title: 'Trzy średnie z tabeli próbek (pandas)',
      code:
        'import numpy as np\nimport pandas as pd\n\n' +
        pyData +
        '\n' +
        '# jeden wiersz na próbkę (co sekundę); tu każda próbka ma czas równy średniej sesji\n' +
        'df = sesje.loc[sesje.index.repeat(sesje.probek), ["sesja", "uzytkownik", "srednia_ms"]]\n' +
        'df = df.rename(columns={"srednia_ms": "czas_klatki_ms"})\n\n' +
        'print(df.czas_klatki_ms.mean())                                  # po próbkach\n' +
        'print(df.groupby("sesja").czas_klatki_ms.mean().mean())          # po sesjach\n' +
        'print(df.groupby("uzytkownik").czas_klatki_ms.mean().mean())     # po użytkownikach',
      note: `To samo bez jawnych wag: wagi wynikają z tego, co jest wierszem przed \`mean()\`. Wynik: ${fmtFixed(P, 1)}, ${fmtFixed(S, 1)}, ${fmtFixed(U, 1)}.`,
    },
  ],
  sql: [
    {
      title: 'Trzy średnie z tabeli próbek',
      code:
        'WITH na_sesje AS (\n' +
        '  SELECT uzytkownik, sesja,\n' +
        '         AVG(czas_klatki_ms) AS sr,\n' +
        '         COUNT(*) AS n\n' +
        '  FROM `projekt.stacja.probki_pozycji`\n' +
        "  WHERE strefa = 'arena'\n" +
        "    AND DATE(czas) = DATE '2026-11-10'\n" +
        '  GROUP BY uzytkownik, sesja\n' +
        '),\n' +
        'na_graczy AS (\n' +
        '  SELECT uzytkownik, SUM(sr * n) / SUM(n) AS sr\n' +
        '  FROM na_sesje\n' +
        '  GROUP BY uzytkownik\n' +
        ')\n' +
        'SELECT\n' +
        '  (SELECT SUM(sr * n) / SUM(n) FROM na_sesje) AS po_probkach,\n' +
        '  (SELECT AVG(sr) FROM na_sesje) AS po_sesjach,\n' +
        '  (SELECT AVG(sr) FROM na_graczy) AS po_uzytkownikach;',
      note: 'Założenia: jeden wiersz na próbkę zapisaną co sekundę, `czas_klatki_ms` typu FLOAT64, `czas` typu TIMESTAMP. `po_probkach` daje to samo co `AVG(czas_klatki_ms)` na całej tabeli próbek: suma (średnia sesji × próbki) / suma próbek.',
    },
    {
      title: 'Średnia tygodnia z gotowych średnich dziennych',
      code:
        'WITH dni AS (\n' +
        '  SELECT DATE(czas_startu) AS dzien,\n' +
        '         AVG(czas_klatki_ms) AS sr,\n' +
        '         COUNT(czas_klatki_ms) AS n\n' +
        '  FROM `projekt.stacja.sesje`\n' +
        "  WHERE strefa = 'arena'\n" +
        "    AND DATE(czas_startu) BETWEEN DATE '2026-11-09' AND DATE '2026-11-15'\n" +
        '  GROUP BY dzien\n' +
        ')\n' +
        'SELECT\n' +
        '  AVG(sr) AS srednia_ze_srednich_dni,\n' +
        '  SAFE_DIVIDE(SUM(sr * n), SUM(n)) AS srednia_wszystkich_sesji\n' +
        'FROM dni;',
      note: 'Gdy masz tylko gotowe średnie (np. z pulpitu), trzymaj obok nich liczbę wierszy `n` — bez niej nie złożysz średniej całości. `SAFE_DIVIDE` daje NULL zamiast błędu, gdy w tygodniu nie ma sesji.',
    },
  ],
  links: [
    { label: 'Poziomy tabeli: co jest jednym wierszem', lessonId: '0.3' },
    { label: 'Średnia jako punkt równowagi', lessonId: '1.1' },
    { label: 'Mieszanka: średnia całości z grup', lessonId: '1.7' },
    { label: 'Odsetek z wiersza i z kolumny', lessonId: '1.12' },
    { label: 'Paradoks Simpsona: gdy zmieniają się wagi', lessonId: '1.14' },
    { label: 'Prawdopodobieństwo całkowite', lessonId: '2.5' },
    { label: 'Wagi jako odwrotność szansy wylosowania', lessonId: '5.9' },
    { label: 'Próbkowanie co klatkę i co sekundę', lessonId: '5.15' },
    { label: 'Średnie z szeregów o zmiennym ruchu', lessonId: '10.8' },
    { label: 'Średni FPS', lessonId: '12.8' },
  ],
};
