/**
 * Lekcja 5.2 — ściąga: wzory słowne, symbole, terminy PL–EN, Python (numpy), SQL (BigQuery), odnośniki.
 *
 * Kod Python uruchomiono w tej postaci (numpy, ziarno 5); wyniki z uruchomienia stoją w PY_RUN.
 * SQL sprawdzony pod składnię BigQuery, nieuruchamiany; tabela `projekt.stacja.sesje` z kolumnami jak
 * w karcie autora §7 (`strefa`, `klasa_sprzetu`, `sredni_czas_klatki_ms`, `awaria`) oraz `kanal` (kanał wydania).
 * Bez C#. Liczby w kodzie wstawiane ze stałych lekcji.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BETA, CLASS_CRASH, CLASS_MS, CLASS_SD, DAILY, SHARES_ALL, SHARES_BETA, TRUTH, seProp } from './model';
import { ms, pct, sesjach } from './scene';

/** Liczba w kodzie: „25.0”, „0.45”. */
const code = (x: number): string => (Number.isInteger(x) ? x.toFixed(1) : String(x));
const arr = (xs: readonly number[]): string => `[${xs.map(code).join(', ')}]`;

/** Wynik uruchomienia (numpy, ziarno 5): [źródło, n, obciążenie, typowy błąd losowy (odchylenie oszacowań), średnia odległość]. */
const PY_RUN: Array<[string, number, number, number, number]> = [
  ['cała Stacja', 100, 0.01, 0.56, 0.44],
  ['cała Stacja', 1000, 0.0, 0.18, 0.14],
  ['kanał beta', 100, -1.96, 0.43, 1.96],
  ['kanał beta', 1000, -1.96, 0.14, 1.96],
];

const PY_COMPOSITION =
  'import numpy as np\n\n' +
  `czas_klasy = np.array(${arr(CLASS_MS)})     # ms: słaby, średni, mocny\n` +
  `awaria_klasy = np.array(${arr(CLASS_CRASH)})\n` +
  `sklad = {"cała Stacja": ${arr(SHARES_ALL)}, "kanał beta": ${arr(SHARES_BETA)}}\n\n` +
  'for zrodlo, udzialy in sklad.items():\n' +
  '    print(f"{zrodlo}: środek {np.dot(udzialy, czas_klasy):.2f} ms, "\n' +
  '          f"awarie {100 * np.dot(udzialy, awaria_klasy):.2f}%")';

const PY_SIM =
  'import numpy as np\n\n' +
  'rng = np.random.default_rng(5)\n' +
  `czas_klasy = np.array(${arr(CLASS_MS)})   # ms: słaby, średni, mocny\n` +
  `odch_klasy = np.array(${arr(CLASS_SD)})\n` +
  `sklad = {"cała Stacja": ${arr(SHARES_ALL)}, "kanał beta": ${arr(SHARES_BETA)}}\n` +
  `prawda = np.dot(sklad["cała Stacja"], czas_klasy)        # ${fmtFixed(TRUTH.ms, 2).replace(',', '.')} ms\n\n` +
  'def oszacowanie(udzialy, n):\n' +
  '    klasa = rng.choice(3, size=n, p=udzialy)             # sprzęt n sesji\n' +
  '    czas = rng.normal(czas_klasy[klasa], odch_klasy[klasa])\n' +
  '    return czas.mean()\n\n' +
  'for zrodlo, udzialy in sklad.items():\n' +
  '    for n in [100, 1000]:\n' +
  '        est = np.array([oszacowanie(udzialy, n) for _ in range(1000)])\n' +
  '        print(f"{zrodlo}, n = {n}: obciążenie {est.mean() - prawda:+.2f} ms, "\n' +
  '              f"typowy błąd losowy {est.std():.2f} ms, "\n' +
  '              f"średnia odległość {np.abs(est - prawda).mean():.2f} ms")';

const SQL_COMPOSITION =
  '-- Skład sprzętu: kanał beta obok wszystkich sesji w Arenie\n' +
  'SELECT\n' +
  '  klasa_sprzetu,  -- 0 słaby, 1 średni, 2 mocny\n' +
  "  COUNTIF(kanal = 'beta') / SUM(COUNTIF(kanal = 'beta')) OVER () AS udzial_w_becie,\n" +
  '  COUNT(*) / SUM(COUNT(*)) OVER () AS udzial_we_wszystkich\n' +
  'FROM `projekt.stacja.sesje`\n' +
  "WHERE strefa = 'arena'\n" +
  'GROUP BY klasa_sprzetu\n' +
  'ORDER BY klasa_sprzetu;';

const SQL_BY_CHANNEL =
  '-- Średni czas klatki i odsetek awarii według kanału, z błędem standardowym\n' +
  'SELECT\n' +
  '  kanal,\n' +
  '  COUNT(*) AS sesje,\n' +
  '  AVG(sredni_czas_klatki_ms) AS sredni_czas_klatki_ms,\n' +
  '  STDDEV_SAMP(sredni_czas_klatki_ms) / SQRT(COUNT(*)) AS blad_standardowy_ms,\n' +
  '  COUNTIF(awaria) / COUNT(*) AS odsetek_awarii\n' +
  'FROM `projekt.stacja.sesje`\n' +
  "WHERE strefa = 'arena'\n" +
  'GROUP BY kanal\n' +
  'ORDER BY kanal;';

const run = (r: [string, number, number, number, number]): string =>
  `${r[0]}, ${fmtInt(r[1])} sesji: obciążenie ${r[2] < 0 ? '−' : '+'}${fmtFixed(Math.abs(r[2]), 2)}, typowy błąd losowy ${fmtFixed(r[3], 2)}, średnia odległość ${fmtFixed(r[4], 2)} ms`;

export const sheet: Sheet = {
  words: [
    { name: 'błąd oszacowania', formula: 'oszacowanie − prawda = przesunięcie (obciążenie) + błąd losowy', note: 'Przesunięcie jest takie samo w każdej próbie z tego źródła; błąd losowy zmienia się z próby na próbę.' },
    { name: 'obciążenie', formula: 'średnia oszacowań z wielu prób − prawda', note: `Kanał beta: ${ms(BETA.ms)} − ${ms(TRUTH.ms)} = ${ms(BETA.ms - TRUTH.ms)}. Obciążenie ze źródła (sposobu doboru) nie zależy od liczebności próby. Są też przepisy, których obciążenie maleje z liczebnością: wariancja liczona przez liczbę wartości zamiast przez (liczba − 1) jest zaniżona o wariancja / liczba wartości (lekcje 6.4 i 6.10).` },
    { name: 'środek wyników ze źródła', formula: 'suma (udział klasy w źródle × wartość klasy)', note: 'Średnia ważona składem źródła — stąd bierze się obciążenie, gdy skład źródła różni się od składu całości.' },
    { name: 'błąd standardowy średniej', formula: 'odchylenie standardowe / pierwiastek z liczebności', note: 'Mierzy typową wielkość błędu losowego: rozrzut wokół środka wyników, nie odległość od prawdy.' },
    { name: 'błąd standardowy odsetka', formula: 'pierwiastek z (odsetek × (1 − odsetek) / liczebność)', note: `Np. ${pct(TRUTH.crash, 2)} awarii przy ${sesjach(DAILY)}: ok. ${fmtFixed(seProp(TRUTH.crash, DAILY) * 100, 1)} punktu procentowego.` },
  ],
  symbols: [
    { tex: '\\theta', words: '„theta” — prawdziwa wartość dla całości (np. średni czas klatki całej Stacji)' },
    { tex: '\\hat{\\theta}', words: '„theta z daszkiem” — oszacowanie z jednej próby' },
    { tex: 'E(\\hat{\\theta})', words: 'średnia oszacowań z bardzo wielu prób (środek wyników)' },
    { tex: 'E(\\hat{\\theta}) - \\theta', words: 'obciążenie = środek wyników minus prawda' },
    { tex: 'SE = \\frac{s}{\\sqrt{n}}', words: 'błąd standardowy (standard error) = odchylenie standardowe przez pierwiastek z liczebności' },
  ],
  english: [
    { pl: 'oszacowanie', en: 'estimate' },
    { pl: 'błąd losowy', en: 'random (sampling) error' },
    { pl: 'obciążenie', en: 'bias' },
    { pl: 'błąd standardowy', en: 'standard error (SE)' },
    { pl: 'liczebność próby', en: 'sample size' },
  ],
  python: [
    {
      title: 'Środek wyników z obu źródeł (bez losowania)',
      code: PY_COMPOSITION,
      note: `Wynik: cała Stacja — środek ${ms(TRUTH.ms)}, awarie ${pct(TRUTH.crash, 2)}; kanał beta — ${ms(BETA.ms)}, ${pct(BETA.crash, 2)}. Różnica to obciążenie beta. numpy pisze liczby z kropką.`,
    },
    {
      title: `Symulacja: obciążenie i błąd losowy przy ${fmtInt(PY_RUN[0][1])} i ${sesjach(PY_RUN[1][1])}`,
      code: PY_SIM,
      note: `Wynik: ${PY_RUN.map(run).join('; ')}. Obciążenie beta nie zmienia się z liczebnością, typowy błąd losowy maleje. Liczby różnią się od lekcji o setne, bo numpy losuje inne sesje.`,
    },
  ],
  sql: [
    {
      title: 'Skład sprzętu: beta obok całości',
      code: SQL_COMPOSITION,
      note: '`SUM(COUNTIF(…)) OVER ()` to suma po wszystkich wierszach wyniku, więc każda kolumna sumuje się do 1. Różne udziały w obu kolumnach to pierwsza wskazówka obciążenia.',
    },
    {
      title: 'Wynik według kanału z błędem standardowym',
      code: SQL_BY_CHANNEL,
      note: 'Mały błąd standardowy beta nie znaczy, że wynik beta jest bliski prawdy dla całej Stacji: błąd standardowy mierzy tylko typową wielkość błędu losowego.',
    },
  ],
  links: [
    { label: 'Populacja, próba, operat', lessonId: '5.1' },
    { label: 'Lejek pierwiastka i błąd standardowy', lessonId: '2.1' },
    { label: 'Prosta próba losowa', lessonId: '5.3' },
    { label: 'Obciążenia doboru', lessonId: '5.12' },
    { label: 'Błąd standardowy jako obiekt', lessonId: '6.2' },
    { label: 'Dobry estymator: błąd łączny', lessonId: '6.4' },
  ],
};
