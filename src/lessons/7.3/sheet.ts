/**
 * Lekcja 7.3 — ściąga. Fragmenty Pythona uruchomione dokładnie w tej postaci (numpy, scipy); `note` = prawdziwy wydruk.
 * SQL sprawdzony pod składnię BigQuery (lokalnie nie da się go uruchomić).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ALPHA, EFFECT, N, SD, critOf, fieldsOf, powerOf, seDiff, sessionsFor, shown } from './model';

/** Liczba tak, jak drukuje ją Python po round(x, d). */
const py = (x: number, d: number): string => String(Math.round(x * 10 ** d) / 10 ** d);
const S = shown(N, SD, ALPHA);
const SE = seDiff(SD, N);
const PY1 = `${py(SE, 3)} ${py(critOf(ALPHA) * SE, 2)} ${py(powerOf(EFFECT, N, SD, ALPHA), 3)}`;
const P = fieldsOf(-EFFECT, N, SD, ALPHA);
const N80 = sessionsFor(EFFECT, SD, ALPHA);
/** Wynik symulacji z trzeciego fragmentu (ziarno 7, 1000 eksperymentów, 500 tasowań) — sprawdzony w Pythonie. */
const SIM_SHARE = 0.527;
const SIM_RUNS = 1000;

export const sheet: Sheet = {
  words: [
    { name: 'błąd standardowy różnicy', formula: 'odchylenie sesji × √(1/sesje przed + 1/sesje po)', note: `Przykład: ${fmtFixed(SD, 2)} × √(1/${N} + 1/${N}) = ${fmtFixed(S.se, 3)} ms.` },
    { name: 'miara testowa', formula: 'różnica / błąd standardowy różnicy', note: 'Ile szerokości dzwonu dzieli wynik od zera.' },
    { name: 'granica odrzucenia', formula: `${fmtNum(S.crit, 3)} × błąd standardowy różnicy`, note: `Przy poziomie istotności ${fmtNum(ALPHA)} dwustronnie. To samo ${fmtNum(S.crit, 3)} co mnożnik przedziału 95%.` },
    { name: 'moc', formula: `szansa, że dzwon o środku (efekt / błąd standardowy różnicy) wyjdzie poza ±${fmtNum(S.crit, 3)}`, note: `Przykład: efekt ${fmtNum(EFFECT, 1)} ms, ${fmtInt(N)} + ${fmtInt(N)} sesji → ${fmtFixed(P.power, 1)}%. Liczą się obie strony; przy dużym efekcie druga jest pomijalna.` },
    { name: 'szansa przeoczenia', formula: '1 − moc', note: 'Błąd drugiego rodzaju.' },
    { name: 'szansa fałszywego alarmu', formula: 'poziom istotności', note: 'Błąd pierwszego rodzaju; wybierany z góry razem z granicą.' },
  ],
  symbols: [
    { tex: '\\alpha', words: 'poziom istotności: szansa błędu pierwszego rodzaju (fałszywego alarmu)' },
    { tex: '\\beta', words: 'szansa błędu drugiego rodzaju (przeoczenia)' },
    { tex: '1-\\beta', words: 'moc testu' },
    { tex: 'z_{1-\\alpha/2}', words: `mnożnik granicy: ${fmtNum(S.crit, 3)} przy α = ${fmtNum(ALPHA)}` },
    { tex: '\\Phi(x)', words: 'dystrybuanta dzwonu: jaka część dzwonu leży na lewo od punktu x' },
    { tex: '1-\\beta \\approx \\Phi\\left(\\frac{\\Delta}{SE} - z_{1-\\alpha/2}\\right)', words: 'moc ≈ część dzwonu na lewo od (efekt / błąd standardowy różnicy − mnożnik granicy)' },
  ],
  english: [
    { pl: 'błąd pierwszego rodzaju', en: 'type I error (false positive)' },
    { pl: 'błąd drugiego rodzaju', en: 'type II error (false negative)' },
    { pl: 'moc testu', en: 'statistical power' },
    { pl: 'hipoteza alternatywna', en: 'alternative hypothesis' },
    { pl: 'miara testowa', en: 'test statistic' },
    { pl: 'granica odrzucenia', en: 'rejection threshold' },
    { pl: 'poziom istotności', en: 'significance level (α)' },
  ],
  python: [
    {
      title: 'Moc z dzwonu, ręcznie',
      code: 'import numpy as np\nfrom scipy.stats import norm\n\nodchylenie = 3.88   # ms, rozrzut sesji z historii\nn = 40              # sesji w każdej grupie\nefekt = 1.8         # ms, efekt, który chcemy wykrywać\nalfa = 0.05\n\nse = odchylenie * np.sqrt(1 / n + 1 / n)\nz = norm.ppf(1 - alfa / 2)  # 1.96\ngranica = z * se\nmoc = norm.cdf(efekt / se - z) + norm.cdf(-efekt / se - z)\nprint(round(se, 3), round(granica, 2), round(moc, 3))',
      note: `Wydruk: \`${PY1}\`. To samo daje \`NormalIndPower().power(...)\` z pakietu statsmodels (efekt podany jako efekt / odchylenie).`,
    },
    {
      title: 'Ile sesji na grupę dla mocy 80%',
      code: 'import numpy as np\nfrom scipy.stats import norm\n\ndef moc(efekt, odchylenie, n, alfa=0.05):\n    se = odchylenie * np.sqrt(2 / n)\n    z = norm.ppf(1 - alfa / 2)\n    return norm.cdf(efekt / se - z) + norm.cdf(-efekt / se - z)\n\nn = 2\nwhile moc(1.8, 3.88, n) < 0.8:\n    n += 1\nprint(n, round(moc(1.8, 3.88, n), 3))',
      note: `Wydruk: \`${N80} ${py(powerOf(EFFECT, N80, SD, ALPHA), 3)}\`. Wzory do liczenia tego od razu — lekcja 7.7.`,
    },
    {
      title: 'Moc z symulacji: 1000 eksperymentów z testem permutacyjnym',
      code: 'import numpy as np\nfrom scipy.stats import permutation_test\n\nrng = np.random.default_rng(7)\nn, alarmy = 40, 0\nfor _ in range(1000):\n    przed = rng.normal(20.05, 3.88, n)\n    po = rng.normal(20.05 - 1.8, 3.88, n)\n    wynik = permutation_test(\n        (po, przed), lambda a, b, axis: a.mean(axis=axis) - b.mean(axis=axis),\n        vectorized=True, n_resamples=500, rng=rng)\n    alarmy += wynik.pvalue < 0.05\nprint(alarmy / 1000)',
      note: `Wydruk: \`${py(SIM_SHARE, 3)}\` — blisko rachunku z dzwonu (${fmtNum(P.power, 1)}%); różnica to szum ${fmtInt(SIM_RUNS)} eksperymentów. Trwa kilka sekund.`,
    },
  ],
  sql: [
    {
      title: 'Odchylenie sesji z historii (potrzebne do mocy)',
      code: "SELECT\n  STDDEV_SAMP(sredni_czas_klatki_ms) AS odchylenie_ms,\n  COUNT(DISTINCT sesja_id) AS sesje\nFROM `projekt.stacja.sesje`\nWHERE strefa = 'arena' AND build = '1.4';",
      note: 'Odchylenie przez (liczba sesji − 1), bo szacujemy rozrzut całej Areny z próby.',
    },
    {
      title: 'Miara testowa i granica dla porównania dwóch buildów',
      code: "WITH grupy AS (\n  SELECT\n    build,\n    AVG(sredni_czas_klatki_ms) AS srednia,\n    STDDEV_SAMP(sredni_czas_klatki_ms) AS odchylenie,\n    COUNT(DISTINCT sesja_id) AS sesje\n  FROM `projekt.stacja.sesje`\n  WHERE strefa = 'arena' AND build IN ('1.4', '1.5')\n  GROUP BY build\n),\npara AS (\n  SELECT\n    po.srednia - przed.srednia AS roznica_ms,\n    SQRT(POW(przed.odchylenie, 2) / przed.sesje + POW(po.odchylenie, 2) / po.sesje) AS blad_roznicy_ms\n  FROM grupy AS przed CROSS JOIN grupy AS po\n  WHERE przed.build = '1.4' AND po.build = '1.5'\n)\nSELECT\n  roznica_ms,\n  blad_roznicy_ms,\n  roznica_ms / blad_roznicy_ms AS miara_testowa,\n  1.96 * blad_roznicy_ms AS granica_ms\nFROM para;",
      note: 'Alarm, gdy |miara_testowa| > 1,96. Moc liczy się z tych samych liczb w Pythonie — BigQuery nie ma dystrybuanty dzwonu.',
    },
  ],
  links: [
    { label: 'Czułość i fałszywe alarmy', lessonId: '2.7' },
    { label: 'Błąd standardowy różnicy', lessonId: '6.6' },
    { label: 'Wartość p i poziom istotności', lessonId: '7.2' },
    { label: 'Planowanie: ile sesji zebrać', lessonId: '7.7' },
    { label: 'Równoważność i „nie gorzej niż”', lessonId: '7.12' },
    { label: 'Wyrównywanie składu (mniejszy rozrzut)', lessonId: '11.11' },
    { label: 'Pary i korekta pomiarem sprzed zmiany', lessonId: '11.13' },
  ],
};
