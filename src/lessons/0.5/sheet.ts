/**
 * Lekcja 0.5 — ściąga: wzory słowne, symbole, terminy PL–EN, kod Python i SQL (BigQuery), odnośniki.
 *
 * Python uruchomiony w tej postaci (część z numpy; zapis wykresu matplotlib to dwie linie bez wpływu na wynik).
 * SQL sprawdzony pod składnię BigQuery, nie uruchamiany. Liczby w uwagach liczone z tych samych stałych co lekcja;
 * wynik losowania numpy (ziarno 3) to stała zapisana po uruchomieniu.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { LOG, MEDIAN, N, SIGMA, SPAN, EXAMPLE_FRACTION, geoMid, reading, roundTo } from './model';

/** Wynik uruchomienia pierwszego fragmentu (numpy, ziarno 3). */
const PY_RUN = { seed: 3, lo: 10.0, hi: 12.6, count: 215 };
const EX = reading(SPAN.lo * 10 ** EXAMPLE_FRACTION);
const MID = geoMid(SPAN.lo, SPAN.hi);
const RATIO3 = roundTo(10 ** LOG.width, 3);
/** Liczba w kodzie: kropka dziesiętna. */
const code = (x: number): string => String(x);
/** Zakres osi przykładu: 10^−0,3 ≈ 0,5 do 10^2,7 ≈ 500 min, 30 koszyków. */
const BINS = Math.round((LOG.hi - LOG.lo) / LOG.width);

export const sheet: Sheet = {
  words: [
    { name: 'logarytm dziesiętny z wartości', formula: 'ile razy trzeba pomnożyć 1 przez 10, żeby dostać tę wartość', note: 'log₁₀(100) = 2, log₁₀(1 000) = 3; dla liczb pomiędzy wychodzi ułamek, np. log₁₀(12) ≈ 1,08.' },
    { name: 'położenie na osi logarytmicznej', formula: 'logarytm wartości', note: 'Krok o jedną dekadę na osi to mnożenie przez 10, a nie dodanie 10.' },
    {
      name: 'wartość pod znacznikiem',
      formula: 'dolna kreska × 10 do potęgi (ułamek drogi do następnej kreski)',
      note: `Przykład: znacznik w ${fmtFixed(EX.frac, 2)} drogi od ${fmtInt(EX.lower)} do ${fmtInt(EX.upper)}: ${fmtInt(EX.lower)} × ${fmtFixed(EX.factor, 2)} = ${fmtFixed(EX.shown, EX.digits)}.`,
    },
    { name: 'środek osi między a i b', formula: 'pierwiastek z (a × b)', note: `√(${fmtInt(SPAN.lo)} × ${fmtInt(SPAN.hi)}) ≈ ${fmtNum(MID, 1)} — tyle samo razy od obu końców. To średnia geometryczna, nie średnia z końców (${fmtInt((SPAN.lo + SPAN.hi) / 2)}).` },
    {
      name: 'krawędź następnego koszyka logarytmicznego',
      formula: 'krawędź poprzedniego × 10 do potęgi (szerokość koszyka w dekadach)',
      note: `Przy szerokości ${fmtNum(LOG.width)} dekady: ${fmtInt(SPAN.lo)} × ${fmtFixed(RATIO3, 3)} = ${fmtFixed(SPAN.lo * RATIO3, 2)}.`,
    },
  ],
  symbols: [
    { tex: '\\log_{10} x', words: 'logarytm dziesiętny z x — ile razy trzeba pomnożyć 1 przez dziesięć, żeby dostać x' },
    { tex: 'x = a \\cdot 10^{f}', words: 'wartość x = dolna kreska a razy dziesięć do potęgi f, gdzie f to ułamek drogi od kreski a do następnej' },
    { tex: '\\sqrt{a\\,b}', words: 'pierwiastek z iloczynu a i b — środek osi logarytmicznej między a i b' },
  ],
  english: [
    { pl: 'skala liniowa', en: 'linear scale' },
    { pl: 'skala logarytmiczna', en: 'logarithmic (log) scale' },
    { pl: 'logarytm dziesiętny', en: 'base-10 logarithm, log10' },
    { pl: 'rząd wielkości', en: 'order of magnitude' },
    { pl: 'dekada (odcinek „× 10”)', en: 'decade' },
    { pl: 'długi ogon', en: 'long tail' },
    { pl: 'średnia geometryczna', en: 'geometric mean' },
  ],
  python: [
    {
      title: 'Histogram długości sesji na osi logarytmicznej',
      code:
        'import numpy as np\nimport matplotlib\nmatplotlib.use("Agg")                      # bez okna: wykres trafia do pliku\nimport matplotlib.pyplot as plt\n\nrng = np.random.default_rng(seed=' +
        code(PY_RUN.seed) +
        ')\ndlugosc_min = ' +
        code(MEDIAN) +
        ' * np.exp(' +
        code(SIGMA) +
        ' * rng.standard_normal(' +
        code(N) +
        '))   # długości sesji z długim ogonem\n\nkrawedzie = np.logspace(np.log10(0.5), np.log10(500), ' +
        code(BINS + 1) +
        ')    # ' +
        code(BINS) +
        ' koszyków co ' +
        fmtNum(LOG.width) +
        ' dekady\nliczby, _ = np.histogram(dlugosc_min, bins=krawedzie)\nfor k in np.flatnonzero(liczby == liczby.max()):             # przy remisie — wszystkie\n    print(f"najwyższy słupek: {krawedzie[k]:.1f}–{krawedzie[k + 1]:.1f} min, {liczby[k]} sesji")\nprint("poza osią:", (dlugosc_min < 0.5).sum() + (dlugosc_min > 500).sum())\n\nplt.hist(dlugosc_min, bins=krawedzie)\nplt.xscale("log")\nplt.xlabel("długość sesji (min)")\nplt.savefig("sesje_log.png")',
      note: `Wynik: najwyższy słupek ${fmtNum(PY_RUN.lo, 1)}–${fmtNum(PY_RUN.hi, 1)} min, ${fmtInt(PY_RUN.count)} sesji; poza osią: 0. Koszyki z \`np.logspace\` rosną razy ${fmtFixed(RATIO3, 3)}. Bez \`plt.xscale("log")\` te same koszyki narysowałyby się na zwykłej osi — wąskie z lewej, szerokie z prawej.`,
    },
    {
      title: 'Odczyt z osi, środek osi i zera',
      code:
        'import numpy as np\n\ndef odczyt(dolna_kreska, ulamek_drogi):\n    return dolna_kreska * 10 ** ulamek_drogi\n\nprint(round(odczyt(' +
        code(EX.lower) +
        ', ' +
        code(EXAMPLE_FRACTION) +
        '), 1))                  # znacznik w ' +
        fmtNum(EXAMPLE_FRACTION) +
        ' drogi od ' +
        fmtInt(EX.lower) +
        ' do ' +
        fmtInt(EX.upper) +
        '\nprint(round(10 ** (np.log10(' +
        code(EX.lower) +
        ') + ' +
        code(EXAMPLE_FRACTION) +
        '), 1))       # to samo: położenie = logarytm\nprint(round(np.sqrt(' +
        code(SPAN.lo) +
        ' * ' +
        code(SPAN.hi) +
        '), 1))                # środek osi między ' +
        fmtInt(SPAN.lo) +
        ' a ' +
        fmtInt(SPAN.hi) +
        '\n\nprzyciecia = np.array([0, 0, 3, 1, 0, 7])\nwith np.errstate(divide="ignore"):                # bez tego numpy ostrzega\n    print(np.log10(przyciecia))                   # zera dają -inf\nprint(np.round(np.log10(przyciecia + 1), 2))      # przesunięcie o 1\nprint((przyciecia == 0).sum(), "sesje bez przycięć")',
      note: `Wynik: ${fmtNum(roundTo(EX.value, 1))}, ${fmtNum(roundTo(EX.value, 1))}, ${fmtNum(roundTo(MID, 1))}; potem \`-inf\` w miejscu każdego zera. \`np.log10(0)\` nie zgłasza błędu, tylko daje \`-inf\` z ostrzeżeniem — wykres po cichu pomija takie wiersze. Filtruj zera albo licz \`np.log10(x + 1)\` i pamiętaj, że oś mówi wtedy o „x + 1”.`,
    },
  ],
  sql: [
    {
      title: 'Koszyki logarytmiczne co 0,1 dekady',
      code:
        'SELECT\n  POW(10, FLOOR(LOG10(dlugosc_min) * ' +
        code(Math.round(1 / LOG.width)) +
        ') / ' +
        code(Math.round(1 / LOG.width)) +
        ') AS lewa_krawedz,\n  COUNT(*) AS sesje\nFROM `projekt.stacja.sesje`\nWHERE dlugosc_min > 0\nGROUP BY lewa_krawedz\nORDER BY lewa_krawedz;',
      note: 'Założenia: jeden wiersz na sesję, `dlugosc_min` typu FLOAT64. `FLOOR(LOG10(x) * 10) / 10` to numer koszyka w dziesiątych częściach dekady; `POW(10, …)` zamienia go z powrotem na minuty. `WHERE dlugosc_min > 0` jest konieczne: `LOG10(0)` przerywa zapytanie błędem.',
    },
    {
      title: 'Zera i przesunięcie o 1',
      code:
        'SELECT\n  COUNT(*) AS wszystkie_sesje,\n  COUNTIF(liczba_przyciec = 0) AS sesje_bez_przyciec,\n  COUNT(SAFE.LOG10(liczba_przyciec)) AS sesje_z_logarytmem,\n  ROUND(AVG(LOG10(liczba_przyciec + 1)), 3) AS sredni_log_z_przesunieciem\nFROM `projekt.stacja.sesje`;',
      note: `\`SAFE.LOG10(0)\` zwraca NULL zamiast błędu, a \`COUNT\` pomija NULL — różnica między \`wszystkie_sesje\` a \`sesje_z_logarytmem\` to sesje, które zniknęłyby z osi logarytmicznej. Liczbę zer licz zawsze osobno (\`COUNTIF\`) i podawaj obok wykresu.`,
    },
    {
      title: 'Odczyt i środek osi w jednym zapytaniu',
      code: 'SELECT\n  ROUND(' + code(EX.lower) + ' * POW(10, ' + code(EXAMPLE_FRACTION) + '), 1) AS odczyt_znacznika,\n  ROUND(SQRT(' + code(SPAN.lo) + ' * ' + code(SPAN.hi) + '), 1) AS srodek_osi;',
      note: `Wynik: ${fmtNum(roundTo(EX.value, 1))} i ${fmtNum(roundTo(MID, 1))}.`,
    },
  ],
  links: [
    { label: 'Histogram: koszyki i szerokość koszyka', lessonId: '0.4' },
    { label: 'Średnia kontra wartość środkowa przy długim ogonie', lessonId: '1.3' },
    { label: 'Rozkład wielkości, które zmieniają się „razy”', lessonId: '3.12' },
    { label: 'Prawa potęgowe: ogony jeszcze dłuższe', lessonId: '3.13' },
    { label: 'Przekształcenia danych: logarytm, log z (x + 1)', lessonId: '3.20' },
  ],
};
