/**
 * Lekcja 6.5 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki. Bez C#.
 * Python uruchomiony w tej postaci (numpy, scipy): przedział z jednego tygodnia i 95 ze 100 trafień.
 * SQL przejrzany pod składnię BigQuery (tabela części 6 `projekt.stacja.sesje`, wiersz = sesja), lokalnie nieuruchamialny.
 */
import { fmtCount, fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { COUNT, LEVEL, LEVELS, N_REPORT, POP_N, SESSION_SD, T4, TYPICAL_HITS, roundTo, zOf } from './model';

const Z = zOf(LEVEL);
const SE = T4.sd / Math.sqrt(T4.n);
const HALF = roundTo(Z * SE, 2);
/** Tygodnie w zapytaniu SQL. */
const WEEKS = 52;

export const sheet: Sheet = {
  words: [
    { name: 'przedział ufności', formula: 'oszacowanie ± mnożnik przedziału × błąd standardowy', note: `Dla średniej: średnia ± mnożnik × odchylenie w próbie / pierwiastek z liczebności. Przykład: ${fmtCount(T4.n, 'sesja', 'sesje', 'sesji')}, średnia ${fmtFixed(T4.mean, 1)} ms, odchylenie ${fmtFixed(T4.sd, 1)} ms: błąd standardowy ${fmtFixed(T4.sd, 1)} / ${fmtInt(Math.sqrt(T4.n))} = ${fmtFixed(SE, 1)} ms, połowa szerokości ${fmtFixed(Z, 2)} × ${fmtFixed(SE, 1)} = ${fmtFixed(HALF, 2)} ms, przedział ${fmtFixed(T4.mean, 1)} ± ${fmtFixed(HALF, 2)} ms.` },
    { name: 'mnożnik przedziału', formula: LEVELS.map((l) => `${fmtInt(l)}% → ${fmtFixed(zOf(l), 2)}`).join('; '), note: 'Tyle błędów standardowych w każdą stronę obejmuje środkowy odsetek dzwonu średnich.' },
    { name: 'połowa szerokości', formula: 'mnożnik przedziału × błąd standardowy', note: 'Maleje jak 1 / pierwiastek z liczebności: cztery razy więcej sesji — dwa razy węższy przedział.' },
    { name: 'pokrycie', formula: 'przedziały obejmujące prawdę / wszystkie przedziały', note: 'Sprawdzalne tylko w symulacji, gdzie prawda jest znana. Dobra metoda daje pokrycie bliskie poziomowi ufności.' },
  ],
  symbols: [
    { tex: '\\bar{x} \\pm z_{\\alpha/2} \\cdot \\frac{s}{\\sqrt{n}}', words: 'średnia z próby plus minus mnożnik razy błąd standardowy (odchylenie w próbie / pierwiastek z liczebności)' },
    { tex: '\\alpha = 1 - \\text{poziom ufności}', words: `„alfa”: jak często metoda może chybiać; dla ${fmtInt(LEVEL)}%: ${fmtFixed(1 - LEVEL / 100, 2)}` },
    { tex: 'z_{\\alpha/2}', words: `mnożnik przedziału: zostawia po α/2 w każdym ogonie dzwonu (dla ${fmtInt(LEVEL)}%: ${fmtFixed(Z, 2)})` },
  ],
  english: [
    { pl: 'przedział ufności', en: 'confidence interval (CI)' },
    { pl: 'poziom ufności', en: 'confidence level' },
    { pl: 'pokrycie', en: 'coverage' },
    { pl: 'mnożnik przedziału (wartość krytyczna)', en: 'critical value' },
    { pl: 'połowa szerokości', en: 'margin of error' },
  ],
  python: [
    {
      title: 'Przedział z jednego tygodnia i sto tygodni w symulacji',
      code:
        'import numpy as np\n' +
        'from scipy import stats\n\n' +
        'rng = np.random.default_rng(1)\n' +
        'klasa_ms = rng.permutation(np.repeat([25.0, 20.0, 16.0], [500, 900, 600]))\n' +
        `arena = np.round(klasa_ms + rng.normal(0, ${fmtInt(SESSION_SD)}, ${POP_N}), 1)    # ${POP_N} sesji Areny (ms)\n\n` +
        `def przedzial(x, poziom=${LEVEL / 100}):\n` +
        '    m, se = x.mean(), x.std(ddof=1) / np.sqrt(len(x))\n' +
        `    z = stats.norm.ppf(1 - (1 - poziom) / 2)                # ${Z.toFixed(2)} dla ${LEVEL}%\n` +
        '    return m - z * se, m + z * se\n\n' +
        `proba = rng.choice(arena, ${N_REPORT}, replace=False)               # jeden tydzień\n` +
        'print(przedzial(proba))\n\n' +
        'prawda = arena.mean()                                      # znana tylko w symulacji\n' +
        'trafienia = 0\n' +
        `for _ in range(${COUNT}):                                       # sto tygodni\n` +
        `    lo, hi = przedzial(rng.choice(arena, ${N_REPORT}, replace=False))\n` +
        '    trafienia += lo <= prawda <= hi\n' +
        `print(trafienia, 'ze ${COUNT} obejmuje prawdę')`,
      note: `\`x.std(ddof=1)\` dzieli przez liczbę − 1, jak odchylenie w próbie z lekcji. Przy tym ziarnie: przedział ok. (18,97; 21,05) i 95 ze ${fmtInt(COUNT)} trafień; inne ziarno da inne liczby, zwykle od ${fmtInt(TYPICAL_HITS[0])} do ${fmtInt(TYPICAL_HITS[1])} trafień.`,
    },
  ],
  sql: [
    {
      title: `Przedział ${fmtInt(LEVEL)}% dla każdego tygodnia (${fmtCount(WEEKS, 'przedział', 'przedziały', 'przedziałów')} na wykres)`,
      code:
        'SELECT\n' +
        '  DATE_TRUNC(dzien, WEEK(MONDAY)) AS tydzien,\n' +
        '  COUNT(*) AS liczba_sesji,\n' +
        '  AVG(sredni_czas_klatki_ms) AS srednia_ms,\n' +
        `  AVG(sredni_czas_klatki_ms) - ${Z.toFixed(2)} * STDDEV_SAMP(sredni_czas_klatki_ms) / SQRT(COUNT(*)) AS dolna,\n` +
        `  AVG(sredni_czas_klatki_ms) + ${Z.toFixed(2)} * STDDEV_SAMP(sredni_czas_klatki_ms) / SQRT(COUNT(*)) AS gorna\n` +
        'FROM `projekt.stacja.sesje`\n' +
        "WHERE strefa = 'Arena'\n" +
        `  AND dzien >= DATE_SUB(CURRENT_DATE(), INTERVAL ${WEEKS} WEEK)\n` +
        'GROUP BY tydzien\n' +
        'ORDER BY tydzien;',
      note: `\`STDDEV_SAMP\` dzieli przez liczbę − 1. Wiersz = sesja (\`dzien\` typu DATE). Dla innego poziomu podmień mnożnik (ściąga wyżej). Nawet gdy nic się nie zmienia, przedziały ${fmtInt(LEVEL)}% chybiają średnio w ${fmtFixed(((100 - LEVEL) / 100) * WEEKS, 1)} z ${fmtInt(WEEKS)} tygodni.`,
    },
  ],
  links: [
    { label: 'Błąd standardowy', lessonId: '6.2' },
    { label: 'Centralne twierdzenie graniczne: skąd dzwon średnich', lessonId: '6.3' },
    { label: 'Przedziały dla średniej, odsetka, różnicy i tempa (rozkład t)', lessonId: '6.6' },
    { label: 'Podejście bayesowskie: przedział wiarygodności', lessonId: '6.12' },
    { label: 'Przedział ufności, predykcji i tolerancji', lessonId: '6.14' },
    { label: 'Test i przedział to to samo', lessonId: '7.6' },
  ],
};
