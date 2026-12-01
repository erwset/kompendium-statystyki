/**
 * Lekcja 6.2 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki. Bez C#.
 * Python uruchomiony w tej postaci (numpy, scipy). SQL przejrzany pod składnię BigQuery (tabele części 6:
 * `projekt.stacja.sesje` — wiersz = sesja, `projekt.stacja.klatki` — wiersz = klatka), lokalnie nieuruchamialny.
 */
import { fmtFixed, fmtInt, krotnie } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CLIP_RATE, N_BASE, N_POP, SESSION_SD, SHRINK, T2, THEORY_VAR, TRIALS, roundTo, seProp } from './model';

const SE2 = seProp(T2.k / T2.n, T2.n);

const SD = roundTo(Math.sqrt(THEORY_VAR), 2);
const SE = SD / Math.sqrt(N_BASE);
const Q = roundTo(1 - CLIP_RATE, 2);
const PQN = (CLIP_RATE * Q) / N_BASE;
const EX_SD = 4;
const EX_TARGET = EX_SD / Math.sqrt(N_BASE) / SHRINK;

export const sheet: Sheet = {
  words: [
    { name: 'błąd standardowy średniej', formula: 'odchylenie standardowe / pierwiastek z liczebności', note: `Arena: ${fmtFixed(SD, 2)} / ${fmtInt(Math.sqrt(N_BASE))} = ${fmtFixed(SE, 3)} ms. Z jednej próby wstaw odchylenie w próbie (dzielenie przez liczbę sesji − 1).` },
    { name: 'błąd standardowy odsetka', formula: 'pierwiastek z (odsetek × (1 − odsetek) / liczebność)', note: `Przycięcia: pierwiastek z (${fmtFixed(CLIP_RATE, 2)} × ${fmtFixed(Q, 2)} / ${fmtInt(N_BASE)}) = pierwiastek z ${fmtFixed(PQN, 4)} = ${fmtFixed(Math.sqrt(PQN), 3)}, czyli ok. ${fmtFixed(Math.sqrt(PQN) * 100, 1)} punktu procentowego.` },
    { name: 'potrzebna liczebność', formula: '(odchylenie / docelowy błąd standardowy)²', note: `Odchylenie ${fmtFixed(EX_SD, 1)} ms, cel ${fmtFixed(EX_TARGET, 2)} ms: (${fmtFixed(EX_SD, 1)} / ${fmtFixed(EX_TARGET, 2)})² = ${fmtInt((EX_SD / EX_TARGET) ** 2)} sesji. ${krotnie(SHRINK)} mniejszy błąd = ${krotnie(SHRINK * SHRINK)} więcej sesji.` },
    { name: 'wariancja sumy niezależnych', formula: 'suma wariancji', note: `${fmtInt(N_BASE)} sesji: ${fmtInt(N_BASE)} × ${fmtFixed(THEORY_VAR, 2)} = ${fmtFixed(N_BASE * THEORY_VAR, 2)} ms²; odchylenie sumy rośnie jak pierwiastek z liczby sesji.` },
  ],
  symbols: [
    { tex: '\\mathrm{SE}', words: 'błąd standardowy (standard error)' },
    { tex: '\\sigma', words: '„sigma”: prawdziwe odchylenie całej populacji' },
    { tex: 's', words: 'odchylenie w próbie (dzielenie przez n − 1)' },
    { tex: '\\mathrm{SE} = \\frac{\\sigma}{\\sqrt{n}} \\approx \\frac{s}{\\sqrt{n}}', words: 'błąd standardowy = odchylenie / pierwiastek z liczebności; w pracy zamiast σ wstawiamy s' },
    { tex: '\\mathrm{SE}(\\hat{p}) = \\sqrt{\\frac{\\hat{p}(1-\\hat{p})}{n}}', words: 'błąd standardowy odsetka; p z daszkiem to odsetek policzony z próby' },
  ],
  english: [
    { pl: 'błąd standardowy', en: 'standard error (SE)' },
    { pl: 'odchylenie standardowe', en: 'standard deviation (SD)' },
    { pl: 'pierwiastek z liczebności', en: 'square root of n' },
    { pl: 'poprawka na skończoną populację', en: 'finite population correction' },
  ],
  python: [
    {
      title: 'Błąd standardowy z jednej próby i z symulacji',
      code:
        'import numpy as np\n' +
        'from scipy import stats\n\n' +
        'rng = np.random.default_rng(1)\n' +
        `klasa_ms = rng.permutation(np.repeat([25.0, 20.0, 16.0], [500, 900, 600]))\n` +
        `arena = klasa_ms + rng.normal(0, ${fmtInt(SESSION_SD)}, ${N_POP})        # ${N_POP} sesji Areny (ms)\n\n` +
        `proba = rng.choice(arena, ${N_BASE}, replace=False)    # jedna próba, bez zwracania\n` +
        'print(proba.mean(), proba.std(ddof=1))\n' +
        'print(stats.sem(proba))                         # odchylenie w próbie / sqrt(n)\n' +
        'print(proba.std(ddof=1) / np.sqrt(len(proba)))\n\n' +
        `srednie = [rng.choice(arena, ${N_BASE}, replace=False).mean() for _ in range(${TRIALS})]\n` +
        `print(np.std(srednie), arena.std() / np.sqrt(${N_BASE}))`,
      note: `\`scipy.stats.sem\` dzieli przez n − 1, tak samo jak \`x.std(ddof=1) / np.sqrt(len(x))\` — oba wiersze dają tę samą liczbę. Ostatni wiersz porównuje odchylenie ${fmtInt(TRIALS)} średnich z wzorem: wychodzą blisko ${fmtFixed(SE, 2)} i różnią się o szum symulacji.`,
    },
    {
      title: 'Błąd standardowy odsetka',
      code: `import numpy as np\n\nk, n = ${T2.k}, ${T2.n}          # awarie, sesje\np = k / n\nprint(np.sqrt(p * (1 - p) / n))`,
      note: `Wynik: \`${SE2.toFixed(4)}\` (Python pisze z kropką), czyli ok. ${fmtFixed(SE2 * 100, 1)} punktu procentowego.`,
    },
  ],
  sql: [
    {
      title: 'Średnia, odsetek i ich błędy standardowe w jednym zapytaniu',
      code:
        'SELECT\n' +
        '  COUNT(*) AS liczba_sesji,\n' +
        '  AVG(sredni_czas_klatki_ms) AS srednia_ms,\n' +
        '  STDDEV_SAMP(sredni_czas_klatki_ms) AS odchylenie_ms,\n' +
        '  STDDEV_SAMP(sredni_czas_klatki_ms) / SQRT(COUNT(*)) AS blad_standardowy_ms,\n' +
        '  AVG(CAST(przyciecie AS INT64)) AS odsetek_przyciec,\n' +
        '  SQRT(AVG(CAST(przyciecie AS INT64)) * (1 - AVG(CAST(przyciecie AS INT64))) / COUNT(*)) AS blad_odsetka\n' +
        'FROM `projekt.stacja.sesje`\n' +
        "WHERE strefa = 'Arena'\n" +
        "  AND dzien BETWEEN DATE '2026-11-02' AND DATE '2026-11-08';",
      note: '`STDDEV_SAMP` dzieli przez (liczba wierszy − 1). Wiersz = sesja. Założenia: `przyciecie` typu BOOL, `dzien` typu DATE.',
    },
    {
      title: 'Najpierw sesje, potem błąd (dane z klatek)',
      code:
        'WITH sesje AS (\n' +
        '  SELECT session_id, AVG(czas_klatki_ms) AS sredni_czas_klatki_ms\n' +
        '  FROM `projekt.stacja.klatki`\n' +
        '  GROUP BY session_id\n' +
        ')\n' +
        'SELECT\n' +
        '  COUNT(*) AS liczba_sesji,\n' +
        '  STDDEV_SAMP(sredni_czas_klatki_ms) / SQRT(COUNT(*)) AS blad_standardowy_ms\n' +
        'FROM sesje;',
      note: 'Licz na wierszach-sesjach, nie na wierszach-klatkach: klatki z jednej sesji nie są niezależne (pułapka „Próbki z jednej sesji”). `STDDEV_SAMP(czas_klatki_ms) / SQRT(COUNT(*))` na tabeli `klatki` dałoby zaniżony błąd.',
    },
  ],
  links: [
    { label: 'Rozkład wyników z prób', lessonId: '6.1' },
    { label: 'Poprawka, gdy losujemy sporą część całości', lessonId: '5.3' },
    { label: 'Efektywna liczebność przy danych w grupach', lessonId: '5.8' },
    { label: 'Ile próbek potrzeba', lessonId: '5.20' },
    { label: 'Przedział ufności', lessonId: '6.5' },
    { label: 'Błąd różnicy i rozkład t', lessonId: '6.6' },
    { label: 'Bootstrap po sesjach', lessonId: '6.9' },
  ],
};
