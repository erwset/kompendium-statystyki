/**
 * Lekcja 7.4 — ściąga. Python uruchomiony w tej postaci (numpy, scipy 1.18); wydruki w `note`.
 * SQL przejrzany pod składnię BigQuery (miara testowa w zapytaniu, p w Pythonie).
 */
import { fmtFixed, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ALPHA, zShown } from './model';
import { Z_P2 } from './tasks';

const Z1 = fmtNum(zShown(ALPHA, false), 3);
const Z2 = fmtNum(zShown(ALPHA, true), 3);

export const sheet: Sheet = {
  words: [
    { name: 'p jednostronne (wynik w przewidzianą stronę)', formula: 'p dwustronne / 2', note: `Przy symetrycznym histogramie tasowań. Przykład: ${fmtNum(Z_P2)} / 2 = ${fmtNum(Z_P2 / 2, 3)}.` },
    { name: 'p jednostronne (wynik w przeciwną stronę)', formula: '1 − p dwustronne / 2', note: `Przykład: 1 − ${fmtNum(Z_P2 / 2, 3)} = ${fmtNum(1 - Z_P2 / 2, 3)}. Test jest ślepy na tę stronę.` },
    { name: 'granica jednostronna', formula: `${Z1} × błąd standardowy różnicy`, note: `Przy poziomie istotności ${fmtNum(ALPHA)}; całe ${fmtPct(ALPHA)} w jednym ogonie.` },
    { name: 'granica dwustronna', formula: `${Z2} × błąd standardowy różnicy`, note: `Po ${fmtPct(ALPHA / 2, 1)} w każdym ogonie.` },
    { name: 'fałszywe alarmy przy stronie wybranej po danych', formula: '2 × poziom istotności', note: `${fmtPct(ALPHA)} + ${fmtPct(ALPHA)} = ${fmtPct(2 * ALPHA)}: po cichu test dwustronny z progiem ${fmtFixed(2 * ALPHA, 2)}.` },
    { name: 'wolno jednostronnie', formula: 'kierunek zapisany przed danymi i wynik w drugą stronę daje tę samą decyzję co brak efektu', note: 'Brak któregokolwiek warunku → test dwustronny.' },
  ],
  symbols: [
    { tex: 'z_{1-\\alpha}', words: `mnożnik granicy jednostronnej: ${Z1} przy poziomie istotności ${fmtNum(ALPHA)}` },
    { tex: 'z_{1-\\alpha/2}', words: `mnożnik granicy dwustronnej: ${Z2} przy poziomie istotności ${fmtNum(ALPHA)}` },
    { tex: 'H_1: \\Delta < 0', words: 'hipoteza alternatywna: różnica mniejsza od zera (test jednostronny „czy szybciej”)' },
    { tex: 'H_1: \\Delta \\neq 0', words: 'hipoteza alternatywna: różnica różna od zera (test dwustronny)' },
  ],
  english: [
    { pl: 'test jednostronny', en: 'one-sided (one-tailed) test' },
    { pl: 'test dwustronny', en: 'two-sided test' },
    { pl: 'obszar odrzucenia', en: 'rejection region' },
    { pl: 'ogon (histogramu)', en: 'tail' },
  ],
  python: [
    {
      title: 'p w trzech wariantach i granice z dzwonu',
      code: "from scipy.stats import norm\nimport numpy as np\n\nsd_sesji, n = 3.88, 40\nblad = sd_sesji * np.sqrt(2 / n)            # błąd standardowy różnicy\nmiara = -1.5 / blad                         # wynik −1,5 ms\nprint(round(blad, 3), round(miara, 2))\nprint(round(2 * norm.sf(abs(miara)), 3))    # dwustronnie\nprint(round(norm.cdf(miara), 3))            # „czy szybciej” (wynik w przewidzianą stronę)\nprint(round(norm.sf(miara), 3))             # „czy wolniej”\nprint(round(norm.ppf(0.975) * blad, 2), round(norm.ppf(0.95) * blad, 2))",
      note: 'Wydruk (po polsku): błąd 0,868 i miara −1,73; p dwustronne 0,084, „czy szybciej” 0,042, „czy wolniej” 0,958; granice 1,7 i 1,43 ms. Jednostronnie z dzwonu: norm.cdf (lewy ogon) albo norm.sf (prawy ogon).',
    },
    {
      title: 'Test permutacyjny w trzech wariantach',
      code: "import numpy as np\nfrom scipy import stats\n\nrng = np.random.default_rng(26)\nprzed = rng.normal(20.05, 3.88, 40)\npo = rng.normal(18.55, 3.88, 40)\n\ndef roznica(po, przed, axis):\n    return np.mean(po, axis=axis) - np.mean(przed, axis=axis)\n\nfor strona in ['two-sided', 'less', 'greater']:\n    wynik = stats.permutation_test((po, przed), roznica, alternative=strona,\n                                   n_resamples=9999, rng=1)\n    print(strona, round(wynik.statistic, 2), round(wynik.pvalue, 3))",
      note: "Wydruk (po polsku): różnica −1,45 ms; p dwustronne 0,155, „less” 0,078, „greater” 0,922. Uwaga: scipy liczy p dwustronne jako 2 × mniejsza strona; przy równych grupach to praktycznie to samo co liczenie |różnicy| w 7.1.",
    },
    {
      title: 'Strona wybrana po danych: 1 000 eksperymentów bez efektu',
      code: "import numpy as np\nfrom scipy.stats import norm\n\nrng = np.random.default_rng(3)\nn, eksperymenty = 40, 1000\nz_gory = po_danych = 0\nfor _ in range(eksperymenty):\n    przed = rng.normal(20.05, 3.88, n)\n    po = rng.normal(20.05, 3.88, n)          # build nic nie zmienia\n    blad = np.sqrt(przed.var(ddof=1) / n + po.var(ddof=1) / n)\n    miara = (po.mean() - przed.mean()) / blad\n    z_gory += norm.cdf(miara) < 0.05         # strona z góry: „czy szybciej”\n    po_danych += norm.sf(abs(miara)) < 0.05  # strona w kierunku znaku wyniku\nprint(z_gory, po_danych)",
      note: 'Wydruk: 55 113 — ok. 5% kontra ok. 10% (w tym losowaniu).',
    },
  ],
  sql: [
    {
      title: 'Miara testowa w zapytaniu (p policz w Pythonie)',
      code: "SELECT\n  (AVG(IF(build = '1.5b', sredni_czas_klatki_ms, NULL))\n   - AVG(IF(build = '1.4', sredni_czas_klatki_ms, NULL)))\n  / SQRT(VAR_SAMP(IF(build = '1.5b', sredni_czas_klatki_ms, NULL)) / COUNTIF(build = '1.5b')\n       + VAR_SAMP(IF(build = '1.4', sredni_czas_klatki_ms, NULL)) / COUNTIF(build = '1.4')) AS miara\nFROM `projekt.stacja.sesje`\nWHERE strefa = 'arena';",
      note: 'Wiersz = sesja. Jednostronnie „czy szybciej”: p = norm.cdf(miara); dwustronnie: 2 × norm.sf(abs(miara)).',
    },
  ],
  links: [
    { label: 'Przedział jednostronny', lessonId: '6.14' },
    { label: 'Test permutacyjny przed/po', lessonId: '7.1' },
    { label: 'Dwa rodzaje błędów i moc', lessonId: '7.3' },
    { label: 'Test i przedział to to samo', lessonId: '7.6' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Równoważność i „nie gorzej niż”', lessonId: '7.12' },
  ],
};
