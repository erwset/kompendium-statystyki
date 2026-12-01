/**
 * Lekcja 0.1 — ściąga: wzory słowne, te same wzory w symbolach, terminy PL–EN, kod Python i SQL (BigQuery), odnośniki.
 *
 * Dane w kodzie to stały zestaw 10 sesji z zadania 3 (Z3 w model.ts), wstawiany z tych samych stałych co lekcja.
 * Python uruchomiony w tej postaci; wyniki w uwagach liczone z tych samych stałych. SQL sprawdzony pod składnię
 * BigQuery, lokalnie nieuruchamialny. Kodu C# lekcja nie ma.
 */
import { fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { sum } from '../../stats/describe';
import { SYM, Z3, round1, total } from './model';

const X = Z3.x;
const N = X.length;
const T = total(X);
const LIST = X.map((v) => v.toFixed(1)).join(', ');
/** Przykład w pandas: strefy, czasy i brak pomiaru (null) — co liczy COUNT/count i AVG/mean. */
const PD = { zones: ['arena', 'arena', 'hol', 'arena', 'arena'], ms: [X[0], X[1], 12.3, null, X[2]] as Array<number | null> };
const PD_ARENA = PD.ms.filter((v, k): v is number => v !== null && PD.zones[k] === 'arena');
const PD_SUM = round1(sum(PD_ARENA));

export const sheet: Sheet = {
  words: [
    { name: 'średnia', formula: 'suma wszystkich / liczba wszystkich', note: `Na przykład ${fmtNum(T, 1)} / ${fmtInt(N)} = ${fmtNum(T / N, 2)} ms.` },
    {
      name: 'zmiana średniej po zmianie jednej wartości',
      formula: 'zmiana tej wartości / liczba wartości',
      note: 'Jedna wartość to tylko jedna z n części sumy.',
    },
    {
      name: 'nowa średnia po dołożeniu wartości',
      formula: '(stara suma + nowa wartość) / (stara liczba + 1)',
      note: `Na przykład (${fmtNum(T, 1)} + ${fmtNum(Z3.add, 1)}) / ${fmtInt(N + 1)} = ${fmtNum((T + Z3.add) / (N + 1), 2)} — a nie średnia ze starej średniej i nowej wartości.`,
    },
  ],
  symbols: [
    { tex: '\\bar{x} = \\frac{1}{n}\\sum_{i=1}^{n} x_i', words: 'średnia z x = jedna n-ta sumy x od pierwszego do n-tego, czyli suma wszystkich x podzielona przez n' },
    { tex: 'x_i', words: 'wartość numer i (numer w kolejności zapisu)' },
    { tex: 'n', words: 'liczba wartości (liczebność)' },
    { tex: '\\sum', words: 'dodaj wszystkie (z zakresu pod znakiem i nad nim)' },
    { tex: '\\hat{\\mu} = \\bar{x}', words: 'oszacowanie średniej całości z naszych danych = średnia z naszych wartości' },
    { tex: '\\hat{p} = k / n', words: 'oszacowanie szansy z naszych danych = liczba trafień k / liczba wszystkich n' },
    { tex: '\\mu', words: 'prawdziwa średnia całości (grecka litera „mi”), zwykle nieznana' },
    { tex: 'x_{(i)}', words: 'i-ta najmniejsza wartość (miejsce w szeregu po posortowaniu; lekcja 1.2)' },
  ],
  english: [
    { pl: 'wzór słowny', en: 'word formula' },
    { pl: 'suma', en: 'sum' },
    { pl: 'średnia (arytmetyczna)', en: '(arithmetic) mean' },
    { pl: 'indeks', en: 'index, subscript' },
    { pl: 'liczebność', en: 'sample size, n' },
    { pl: 'oszacowanie', en: 'estimate' },
    { pl: 'daszek (nad literą)', en: 'hat' },
    { pl: 'kreska nad literą', en: 'bar' },
    { pl: 'ziarno', en: 'seed' },
  ],
  python: [
    {
      title: 'Σ jako pętla i średnia (numpy)',
      code:
        'import numpy as np\n\n' +
        `x = np.array([${LIST}])  # czas klatki ${N} sesji, ms\n\n` +
        '# Σ jako pętla. Python numeruje od 0 do n − 1, więc x[0] to x₁ ze wzoru\n' +
        'suma = 0.0\n' +
        'for i in range(len(x)):\n' +
        '    suma += x[i]\n\n' +
        'n = len(x)\n' +
        'print("pętla:", round(suma, 1), "| x.sum():", round(x.sum(), 1))\n' +
        'print("średnia:", round(suma / n, 2), "| x.sum() / len(x):", round(x.sum() / n, 2), "| x.mean():", round(x.mean(), 2))\n' +
        'print("błąd range(1, n):", round(sum(x[i] for i in range(1, n)), 1))  # gubi x[0], czyli x₁',
      note: `Liczby przykładowe, inne niż w logu z lekcji, więc wynik błędnej pętli nie musi się zgadzać z tym z pułapki 3. Wynik: suma ${fmtNum(T, 1)}, średnia ${fmtNum(T / N, 2)} trzema sposobami. Pętla \`range(1, n)\` daje ${fmtNum(round1(T - X[0]), 1)} — bez pierwszej sesji.`,
    },
    {
      title: 'Średnia jednej strefy (pandas)',
      code:
        'import pandas as pd\n\n' +
        'sesje = pd.DataFrame({\n' +
        `    "strefa": [${PD.zones.map((z) => `"${z}"`).join(', ')}],\n` +
        `    "czas_klatki_ms": [${PD.ms.map((v) => (v === null ? 'None' : v.toFixed(1))).join(', ')}],\n` +
        '})\n' +
        'arena = sesje.loc[sesje.strefa == "arena", "czas_klatki_ms"]\n' +
        'print("n =", arena.count(), "| suma =", round(arena.sum(), 1), "| średnia =", round(arena.mean(), 2))',
      note: `Wynik: n = ${fmtInt(PD_ARENA.length)}, suma ${fmtNum(PD_SUM, 1)}, średnia ${fmtNum(PD_SUM / PD_ARENA.length, 2)}. Sesja bez pomiaru (\`None\`) nie wchodzi ani do sumy, ani do n — \`count()\` i \`mean()\` ją pomijają.`,
    },
  ],
  sql: [
    {
      title: `Σ, n i ${SYM.xbar} dla Areny z jednego dnia`,
      code:
        'SELECT\n' +
        '  COUNT(czas_klatki_ms) AS n,\n' +
        '  SUM(czas_klatki_ms) AS suma,\n' +
        '  SAFE_DIVIDE(SUM(czas_klatki_ms), COUNT(czas_klatki_ms)) AS srednia,\n' +
        '  AVG(czas_klatki_ms) AS avg\n' +
        'FROM `projekt.stacja.sesje`\n' +
        "WHERE strefa = 'arena'\n" +
        "  AND DATE(czas_startu) = DATE '2026-11-10';",
      note: 'Założenia: jeden wiersz na sesję, `czas_klatki_ms` typu FLOAT64, `czas_startu` typu TIMESTAMP. `AVG` i `COUNT(kolumna)` pomijają NULL, a `COUNT(*)` nie — dlatego n bierzemy z `COUNT(kolumna)`: wtedy `srednia` i `avg` są równe. `SAFE_DIVIDE` daje NULL zamiast błędu, gdy nie ma żadnej sesji.',
    },
  ],
  links: [
    { label: 'Średnia jako punkt podparcia', lessonId: '1.1' },
    { label: 'Mediana i percentyle: x₍ᵢ₎, miejsce w szeregu', lessonId: '1.2' },
    { label: 'Rozrzut: dlaczego różnice podnosimy do kwadratu', lessonId: '1.4' },
    { label: `Częstość jako ${SYM.phat}`, lessonId: '2.1' },
    { label: 'Jak rozkładają się średnie z wielu zestawów danych', lessonId: '6.1' },
  ],
};
