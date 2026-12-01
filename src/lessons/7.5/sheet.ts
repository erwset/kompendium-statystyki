/**
 * Lekcja 7.5 — ściąga. Python uruchomiony w tej postaci (numpy, scipy); wydruki w `note` są prawdziwe.
 * SQL przejrzany pod składnię BigQuery (nie uruchamiany lokalnie).
 */
import { fmtFixed, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CRASH_AFTER, CRASH_BEFORE, DIFF_A, MEAN_BEFORE, SD, THRESH_MS, THRESH_PP, rateMeasures, round, supBell } from './model';

const RM = rateMeasures(CRASH_BEFORE, CRASH_AFTER);
const D_A = round(Math.abs(DIFF_A) / SD, 3);
const lines = (...xs: string[]): string => xs.join('\n');

export const sheet: Sheet = {
  words: [
    { name: 'różnica', formula: 'średnia po − średnia przed', note: 'W jednostkach metryki (ms). To pierwsza liczba raportu.' },
    { name: 'zmiana względna', formula: 'różnica / średnia przed', note: `Raport A: ${fmtFixed(DIFF_A, 2)} / ${fmtFixed(MEAN_BEFORE, 2)} = ${fmtPct(DIFF_A / MEAN_BEFORE, 1)}.` },
    { name: 'd Cohena', formula: 'różnica / odchylenie sesji', note: 'O ile odchyleń przesunęła się chmura sesji. Odchylenie z porównywanej grupy, nie z całej strefy.' },
    { name: 'szansa przewagi', formula: 'pary, w których sesja po wygrywa / wszystkie pary', note: `Przy dzwonie w przybliżeniu: część dzwonu poniżej d / pierwiastek z 2 (d = ${fmtFixed(D_A, 3)} → ${fmtFixed(supBell(D_A), 2)}).` },
    { name: 'różnica ryzyk', formula: 'odsetek po − odsetek przed', note: `W punktach procentowych: ${fmtPct(CRASH_AFTER)} − ${fmtPct(CRASH_BEFORE)} = ${fmtNum(RM.rd * 100)} punkty procentowe.` },
    { name: 'ryzyko względne', formula: 'odsetek po / odsetek przed', note: `${fmtFixed(CRASH_AFTER, 2)} / ${fmtFixed(CRASH_BEFORE, 2)} = ${fmtFixed(RM.rr, 2)}, czyli o ${fmtPct(1 - RM.rr)} mniej.` },
    { name: 'kurs', formula: 'sesje z cechą / sesje bez cechy', note: `${fmtFixed(CRASH_BEFORE, 2)} / ${fmtFixed(1 - CRASH_BEFORE, 2)} = ${fmtFixed(RM.odds0, 3)}, czyli ok. 1 do ${fmtNum(1 / RM.odds0, 1)}. „Szansa” to w kompendium prawdopodobieństwo, a odds to kurs.` },
    { name: 'iloraz szans', formula: 'kurs po / kurs przed', note: 'Mimo nazwy to iloraz kursów. Przy rzadkich zdarzeniach bliski ryzyku względnemu, przy częstych przesadza.' },
    { name: 'miara testowa', formula: 'w przybliżeniu d × pierwiastek z (sesji na grupę / 2)', note: 'Dlatego p spada z liczbą sesji, choć d stoi.' },
    {
      name: 'werdykt z progu ważności',
      formula: 'cały przedział za progiem → warte uwagi; cały w pasie → pewne, ale za małe; po trochu → wielkość niepewna',
      note: `Próg ustala się przed badaniem, np. ${fmtNum(THRESH_MS)} ms czasu klatki albo ${fmtNum(THRESH_PP * 100)} punkt procentowy awarii.`,
    },
  ],
  symbols: [
    { tex: 'd = \\frac{\\bar{x}_{\\text{po}} - \\bar{x}_{\\text{przed}}}{s}', words: 'd Cohena = (średnia po minus średnia przed) podzielone przez odchylenie sesji s; kreska nad x znaczy „średnia”' },
    { tex: 'RR = \\frac{p_{\\text{po}}}{p_{\\text{przed}}}', words: 'ryzyko względne RR = odsetek po podzielony przez odsetek przed' },
    { tex: 'OR = \\frac{p_{\\text{po}} / (1 - p_{\\text{po}})}{p_{\\text{przed}} / (1 - p_{\\text{przed}})}', words: 'iloraz szans OR = kurs po (odsetek po przez jeden minus odsetek po) podzielony przez kurs przed' },
    { tex: 'P(X_{\\text{po}} < X_{\\text{przed}})', words: 'szansa przewagi: szansa, że losowa sesja po ma mniejszy czas klatki niż losowa sesja przed' },
    { tex: 'P \\approx \\Phi\\left(\\frac{d}{\\sqrt{2}}\\right)', words: 'przy dzwonie szansa przewagi to część dzwonu (Φ) poniżej d podzielonego przez pierwiastek z 2' },
  ],
  english: [
    { pl: 'wielkość efektu', en: 'effect size' },
    { pl: 'd Cohena', en: "Cohen's d (standardized mean difference)" },
    { pl: 'szansa przewagi', en: 'probability of superiority (common-language effect size)' },
    { pl: 'różnica ryzyk', en: 'risk difference' },
    { pl: 'ryzyko względne', en: 'relative risk (risk ratio)' },
    { pl: 'kurs', en: 'odds' },
    { pl: 'iloraz szans', en: 'odds ratio' },
    { pl: 'próg ważności', en: 'smallest effect size of interest' },
    { pl: 'istotność statystyczna', en: 'statistical significance' },
  ],
  python: [
    {
      title: 'Różnica, d Cohena i szansa przewagi',
      code: lines(
        'import numpy as np',
        'from scipy.stats import norm',
        '',
        'rng = np.random.default_rng(seed=7)',
        'przed = rng.normal(20.05, 3.88, size=400)  # czas klatki 400 sesji przed (ms)',
        'po = rng.normal(18.25, 3.88, size=400)     # 400 sesji po',
        '',
        'roznica = po.mean() - przed.mean()',
        'odchylenie = np.sqrt((przed.var(ddof=1) + po.var(ddof=1)) / 2)',
        'd = roznica / odchylenie',
        'print(f"różnica = {roznica:.2f} ms, zmiana względna = {roznica / przed.mean():.1%}")',
        'print(f"d Cohena = {d:.2f}")',
        '',
        '# szansa przewagi wprost: wszystkie pary (przed, po); po szybsza = po < przed',
        'wprost = (po[:, None] < przed[None, :]).mean()',
        'print(f"szansa przewagi z par = {wprost:.3f}, z dzwonu = {norm.cdf(abs(d) / np.sqrt(2)):.3f}")',
      ),
      note: 'Wydruk: `różnica = -1.80 ms, zmiana względna = -9.2%`, `d Cohena = -0.49`, `szansa przewagi z par = 0.640, z dzwonu = 0.636`. Ujemne d znaczy: po szybciej. Odchylenie to pierwiastek ze średniej dwóch wariancji (każda przez liczbę sesji − 1). Para `po[:, None] < przed[None, :]` buduje tablicę 400 × 400.',
    },
    {
      title: 'Trzy miary dla odsetka awarii (tabela 2 × 2)',
      code: lines(
        'import numpy as np',
        '',
        '# tabela 2 × 2: wiersz = grupa, kolumny = [z awarią, bez awarii]',
        'tabela = np.array([[600, 3400],   # przed: 600 z 4000 sesji (15%)',
        '                   [480, 3520]])  # po: 480 z 4000 sesji (12%)',
        'odsetek = tabela[:, 0] / tabela.sum(axis=1)',
        'kurs = tabela[:, 0] / tabela[:, 1]',
        '',
        'print(f"różnica ryzyk = {(odsetek[1] - odsetek[0]) * 100:.1f} pkt proc.")',
        'print(f"ryzyko względne = {odsetek[1] / odsetek[0]:.2f}")',
        'print(f"kurs przed = {kurs[0]:.3f}, kurs po = {kurs[1]:.3f}")',
        'print(f"iloraz szans = {kurs[1] / kurs[0]:.2f}")',
      ),
      note: 'Wydruk: `różnica ryzyk = -3.0 pkt proc.`, `ryzyko względne = 0.80`, `kurs przed = 0.176, kurs po = 0.136`, `iloraz szans = 0.77`. To samo (z przedziałami) daje `statsmodels.stats.contingency_tables.Table2x2` — atrybuty `.riskratio` i `.oddsratio`; uwaga na kolejność wierszy (statsmodels dzieli pierwszy wiersz przez drugi).',
    },
  ],
  sql: [
    {
      title: 'Odsetek awarii i kurs w każdym buildzie',
      code: lines(
        'SELECT',
        '  build,',
        '  COUNT(DISTINCT sesja_id) AS sesje,',
        '  AVG(CAST(awaria AS INT64)) AS odsetek,',
        '  SAFE_DIVIDE(COUNTIF(awaria), COUNTIF(NOT awaria)) AS kurs',
        'FROM `projekt.stacja.sesje`',
        "WHERE build IN ('1.4', '1.5')",
        'GROUP BY build;',
      ),
      note: 'Wiersz tabeli = sesja. `COUNTIF(awaria)` i `AVG` pomijają wiersze z `awaria` równym NULL.',
    },
    {
      title: 'Różnica ryzyk, ryzyko względne i iloraz szans',
      code: lines(
        'WITH b AS (',
        '  SELECT build, AVG(CAST(awaria AS INT64)) AS odsetek,',
        '         SAFE_DIVIDE(COUNTIF(awaria), COUNTIF(NOT awaria)) AS kurs',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE build IN ('1.4', '1.5')",
        '  GROUP BY build',
        ')',
        'SELECT',
        "  MAX(IF(build = '1.5', odsetek, NULL)) - MAX(IF(build = '1.4', odsetek, NULL)) AS roznica_ryzyk,",
        "  MAX(IF(build = '1.5', odsetek, NULL)) / MAX(IF(build = '1.4', odsetek, NULL)) AS ryzyko_wzgledne,",
        "  MAX(IF(build = '1.5', kurs, NULL)) / MAX(IF(build = '1.4', kurs, NULL)) AS iloraz_szans",
        'FROM b;',
      ),
      note: "Build `'1.4'` to „przed”, `'1.5'` — „po”. Różnica ryzyk wychodzi jako ułamek; × 100 daje punkty procentowe.",
    },
    {
      title: 'Szansa przewagi przez CROSS JOIN (tylko na próbce)',
      code: lines(
        'WITH s AS (',
        '  SELECT build, sredni_czas_klatki_ms AS x',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'arena' AND build IN ('1.4', '1.5')",
        '    AND RAND() < 0.01  -- próbka: koszt rośnie jak (liczba sesji)²',
        ')',
        'SELECT AVG(IF(po.x < przed.x, 1, 0)) AS szansa_przewagi',
        "FROM (SELECT x FROM s WHERE build = '1.4') AS przed",
        "CROSS JOIN (SELECT x FROM s WHERE build = '1.5') AS po;",
      ),
      note: 'Każda sesja przed łączy się z każdą sesją po: 10 000 × 10 000 sesji to już 100 milionów wierszy. `RAND()` daje inną próbkę przy każdym uruchomieniu.',
    },
  ],
  links: [
    { label: 'Standaryzacja', lessonId: '1.9' },
    { label: 'Odsetki: punkty procentowe kontra zmiana względna', lessonId: '1.12' },
    { label: 'Przedział dla różnicy i odsetka', lessonId: '6.6' },
    { label: 'Wartość p — czym jest, a czym nie', lessonId: '7.2' },
    { label: 'Test i przedział to to samo', lessonId: '7.6' },
    { label: 'Równoważność i „nie gorzej niż”', lessonId: '7.12' },
    { label: 'Test Manna–Whitneya (liczy szansę przewagi)', lessonId: '8.B5' },
    { label: 'Regresja logistyczna (ilorazy szans)', lessonId: '9.8' },
    { label: 'Raportowanie', lessonId: '13.3' },
  ],
};
