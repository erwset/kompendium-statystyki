/**
 * Lekcja 7.12 — ściąga. Fragmenty Pythona uruchomione dokładnie w tej postaci (numpy, scipy); `note` = prawdziwy wydruk.
 * SQL przejrzany pod składnię BigQuery (lokalnie nie da się go uruchomić).
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { MARGIN, N_EQUIV, N_NONINF, SD, Z90, Z_POW80, Z_POW90 } from './model';

const f3 = (v: number): string => fmtFixed(v, 3);
const M = fmtFixed(MARGIN, 2);

export const sheet: Sheet = {
  words: [
    { name: 'margines (czas klatki)', formula: 'dopuszczalny spadek FPS (ułamek) × średni czas klatki', note: 'Dla małych procentów: 1% FPS to prawie dokładnie 1% czasu klatki. Ustalany przed badaniem, z wymagania produktu.' },
    { name: '„nie gorzej niż” wykazane', formula: 'górny koniec 90% przedziału < margines' },
    { name: 'równoważność wykazana', formula: '− margines < dolny koniec 90% przedziału oraz górny koniec 90% przedziału < margines' },
    { name: 'miara testowa („nie gorzej niż”)', formula: '(margines − różnica) / błąd standardowy różnicy', note: 'Różnica liczona jako po − przed. p = szansa dzwonu powyżej tej miary.' },
    { name: 'sesji na grupę („nie gorzej niż”, prawdziwa różnica 0)', formula: `2 × (${f3(Z90)} + ${f3(Z_POW80)})² × odchylenie² / margines²`, note: `Moc 80%. Arena: odchylenie ${fmtFixed(SD, 2)} ms, margines ${M} ms → ${fmtInt(N_NONINF)}.` },
    { name: 'sesji na grupę (równoważność, prawdziwa różnica 0)', formula: `2 × (${f3(Z90)} + ${f3(Z_POW90)})² × odchylenie² / margines²`, note: `Arena → ${fmtInt(N_EQUIV)}.` },
  ],
  symbols: [
    { tex: 'H_0: \\Delta \\ge \\delta \\quad H_1: \\Delta < \\delta', words: 'hipoteza zerowa: pogorszenie co najmniej o margines δ (delta); alternatywa: pogorszenie mniejsze od marginesu' },
    { tex: 'H_0: |\\Delta| \\ge \\delta', words: 'TOST: różnica co najmniej tak duża jak margines w którąkolwiek stronę' },
    { tex: '\\Delta', words: 'prawdziwa różnica czasu klatki, po − przed' },
    { tex: '\\delta', words: 'margines równoważności' },
  ],
  english: [
    { pl: 'margines równoważności', en: 'equivalence margin' },
    { pl: 'test „nie gorzej niż”', en: 'non-inferiority test' },
    { pl: 'test równoważności', en: 'equivalence test' },
    { pl: 'dwa testy jednostronne', en: 'TOST (two one-sided tests)' },
    { pl: 'brak dowodu to nie dowód braku', en: 'absence of evidence is not evidence of absence' },
  ],
  python: [
    {
      title: '90% przedział, oba testy jednostronne i werdykt',
      code: "import numpy as np\nfrom scipy.stats import norm\n\nrng = np.random.default_rng(12)\nprzed = rng.normal(20.05, 3.88, 5000)    # czas klatki sesji [ms], build 1.5\npo = rng.normal(20.10, 3.88, 5000)       # build 1.6\nm = 0.20                                 # margines z wymagania produktu\n\nd = po.mean() - przed.mean()\nse = np.sqrt(przed.var(ddof=1) / len(przed) + po.var(ddof=1) / len(po))\nlo, hi = d - 1.645 * se, d + 1.645 * se\np_gorzej = norm.cdf((d - m) / se)        # sceptyk: pogorszenie >= m\np_lepiej = norm.sf((d + m) / se)         # sceptyk: poprawa >= m\nprint(round(d, 3), round(se, 3), round(lo, 2), round(hi, 2))\nprint(round(p_gorzej, 3), f'{p_lepiej:.1e}')\nprint(hi < m, (-m < lo) and (hi < m))   # nie gorzej, równoważne",
      note: 'Wydruk: `0.118 0.078 -0.01 0.25`, `0.147 2.1e-05`, `False False`. W tym losowaniu wynik jest nierozstrzygnięty: górny koniec 0,25 wystaje ponad margines. Gotowiec: `statsmodels.stats.weightstats.ttost_ind(po, przed, -m, m)` (wersja z testem t).',
    },
    {
      title: 'Ile sesji na grupę',
      code: 'import numpy as np\n\nodchylenie, margines = 3.88, 0.20        # ms\nnie_gorzej = 2 * (1.645 + 0.842)**2 * odchylenie**2 / margines**2\nrownowaznosc = 2 * (1.645 + 1.282)**2 * odchylenie**2 / margines**2\nprint(int(np.ceil(nie_gorzej)), int(np.ceil(rownowaznosc)))',
      note: 'Wydruk: `4656 6449`.',
    },
  ],
  sql: [
    {
      title: '90% przedział i werdykt w jednym zapytaniu',
      code: "WITH b AS (\n  SELECT\n    build,\n    AVG(sredni_czas_klatki_ms) AS srednia,\n    VAR_SAMP(sredni_czas_klatki_ms) / COUNT(DISTINCT sesja_id) AS war_sredniej\n  FROM `projekt.stacja.sesje`\n  WHERE strefa = 'arena' AND build IN ('1.5', '1.6')\n  GROUP BY build\n),\nr AS (\n  SELECT\n    po.srednia - przed.srednia AS d,\n    SQRT(po.war_sredniej + przed.war_sredniej) AS se\n  FROM b AS po, b AS przed\n  WHERE po.build = '1.6' AND przed.build = '1.5'\n)\nSELECT\n  d,\n  d - 1.645 * se AS dolna,\n  d + 1.645 * se AS gorna,\n  d + 1.645 * se < 0.2 AS nie_gorzej,\n  d - 1.645 * se > -0.2 AND d + 1.645 * se < 0.2 AS rownowazne\nFROM r;",
      note: 'Margines 0,20 ms wpisany z planu analizy, nie z wyniku. Wariancja przez (liczba sesji − 1), bo szacujemy całość z próby.',
    },
  ],
  links: [
    { label: 'Przedział ufności, predykcji i tolerancji', lessonId: '6.14' },
    { label: 'Dwa rodzaje błędów i moc', lessonId: '7.3' },
    { label: 'Jednostronnie czy dwustronnie', lessonId: '7.4' },
    { label: 'Wielkość efektu', lessonId: '7.5' },
    { label: 'Test i przedział to to samo', lessonId: '7.6' },
    { label: 'Planowanie: moc, liczebność, najmniejszy wykrywalny efekt', lessonId: '7.7' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Jak wdrażać, żeby dało się wnioskować', lessonId: '11.15' },
    { label: 'Plan analizy przed spojrzeniem w dane', lessonId: '13.2' },
  ],
};
