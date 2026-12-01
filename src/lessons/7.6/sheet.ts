/**
 * Lekcja 7.6 — ściąga. Python uruchomiony w tej postaci (numpy, scipy 1.18); wydruki w `note`.
 * SQL przejrzany pod składnię BigQuery.
 */
import { fmtFixed, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { DIFF, SE, halfWidth, interval, zOf } from './model';

const ci = interval(0.95);

export const sheet: Sheet = {
  words: [
    { name: 'przedział', formula: 'różnica ± mnożnik przedziału × błąd standardowy różnicy', note: `Przykład: połowa szerokości = ${fmtNum(zOf(0.95))} × ${fmtNum(SE, 3)} = ${fmtFixed(halfWidth(0.95), 2)}, więc przedział biegnie od ${fmtNum(DIFF)} − ${fmtFixed(halfWidth(0.95), 2)} = ${fmtFixed(ci.lo, 2)} do ${fmtNum(DIFF)} + ${fmtFixed(halfWidth(0.95), 2)} = ${fmtFixed(ci.hi, 2)} ms.` },
    { name: 'miara testowa dla wartości h', formula: '(różnica − h) / błąd standardowy różnicy', note: 'Przy h = 0 to zwykły test „brak zmiany”.' },
    { name: 'przedział na poziomie (1 − próg)', formula: 'wszystkie h, dla których p(h) ≥ próg', note: 'Kawałek krzywej wartości p nad linią progu.' },
    { name: 'zero poza 95% przedziałem', formula: 'p dwustronne < 0,05', note: 'Działa w obie strony; zero w przedziale ⇔ p ≥ 0,05.' },
    { name: 'zero poza 90% przedziałem', formula: 'p jednostronne < 0,05 w stronę wyniku', note: 'Każdy koniec 90% przedziału zostawia 5% dzwonu.' },
    { name: 'zero poza 99% przedziałem', formula: 'p dwustronne < 0,01' },
  ],
  symbols: [
    { tex: 'CI_{1-\\alpha} = \\{h : p(h) \\ge \\alpha\\}', words: 'przedział o poziomie 1 − α to zbiór takich h, dla których wartość p jest co najmniej α' },
    { tex: '\\hat{\\Delta} \\pm z_{1-\\alpha/2} \\cdot SE', words: 'oszacowana różnica plus minus mnożnik przedziału razy błąd standardowy różnicy' },
    { tex: '\\alpha', words: 'poziom istotności (próg wartości p), np. 0,05' },
  ],
  english: [
    { pl: 'krzywa wartości p', en: 'p-value function (confidence curve)' },
    { pl: 'dualność testu i przedziału', en: 'test–interval duality' },
    { pl: 'sprawdzana wartość (h)', en: 'hypothesized value' },
    { pl: 'przedział ufności', en: 'confidence interval' },
  ],
  python: [
    {
      title: 'Przedział, p dla zera i krzywa wartości p z dzwonu',
      code: "import numpy as np\nfrom scipy import stats\n\nrng = np.random.default_rng(76)\nprzed = rng.normal(20.05, 3.88, 40)\npo = rng.normal(18.25, 3.88, 40)\n\nd = po.mean() - przed.mean()\nse = np.sqrt(przed.var(ddof=1) / len(przed) + po.var(ddof=1) / len(po))\nz = stats.norm.ppf(0.975)\nprint(round(d, 2), round(se, 3))\nprint(round(d - z * se, 2), round(d + z * se, 2))   # 95% przedział\nprint(round(2 * stats.norm.sf(abs(d) / se), 3))    # p dla zera\n\nh = np.linspace(-5, 1.5, 300)\np = 2 * stats.norm.sf(np.abs(d - h) / se)           # krzywa wartości p\nnad = h[p >= 0.05]\nprint(round(nad.min(), 2), round(nad.max(), 2))     # kawałek nad progiem",
      note: 'Wydruk (po polsku): różnica −2,77 i błąd standardowy 0,855; przedział −4,44 … −1,09; p = 0,001; kawałek krzywej nad progiem −4,43 … −1,11 (siatka 300 punktów, więc końce o setną inne). Zero poza przedziałem i p < 0,05 — zgodnie.',
    },
    {
      title: 'Bootstrap kontra tasowanie (dwie różne metody)',
      code: "import numpy as np\nfrom scipy import stats\n\nrng = np.random.default_rng(76)\nprzed = rng.normal(20.05, 3.88, 40)\npo = rng.normal(18.25, 3.88, 40)\n\ndef roznica(a, b, axis=-1):\n    return np.mean(b, axis=axis) - np.mean(a, axis=axis)\n\nboot = stats.bootstrap((przed, po), roznica, method='percentile',\n                       n_resamples=2000, rng=1)\nperm = stats.permutation_test((przed, po), roznica, n_resamples=9999, rng=1)\nprint(np.round(boot.confidence_interval, 2), round(perm.pvalue, 3))",
      note: 'Wydruk (po polsku): przedział z bootstrapu −4,42 … −1,12, p z tasowania 0,003. Tu obie metody się zgadzają; przy p bliskim 0,05 mogą się rozjechać.',
    },
  ],
  sql: [
    {
      title: 'Przedział i miara testowa w jednym zapytaniu',
      code: "WITH grupy AS (\n  SELECT\n    build,\n    AVG(sredni_czas_klatki_ms) AS srednia,\n    VAR_SAMP(sredni_czas_klatki_ms) AS wariancja,\n    COUNT(DISTINCT sesja_id) AS sesje\n  FROM `projekt.stacja.sesje`\n  WHERE strefa = 'arena' AND build IN ('1.4', '1.5')\n  GROUP BY build\n),\nroznica AS (\n  SELECT\n    MAX(IF(build = '1.5', srednia, NULL)) - MAX(IF(build = '1.4', srednia, NULL)) AS roznica,\n    SQRT(SUM(wariancja / sesje)) AS blad\n  FROM grupy\n)\nSELECT\n  roznica,\n  roznica - 1.96 * blad AS dolna,\n  roznica + 1.96 * blad AS gorna,\n  roznica / blad AS miara,\n  (roznica - 1.96 * blad <= 0 AND roznica + 1.96 * blad >= 0) AS zero_w_przedziale\nFROM roznica;",
      note: 'Wiersz tabeli = sesja. zero_w_przedziale = FALSE ⇔ |miara| > 1,96 ⇔ p < 0,05 (p policz w Pythonie: 2 * norm.sf(abs(miara))).',
    },
  ],
  links: [
    { label: 'Przedział ufności', lessonId: '6.5' },
    { label: 'Błąd standardowy różnicy', lessonId: '6.6' },
    { label: 'Bootstrap', lessonId: '6.8' },
    { label: 'Test jednostronny', lessonId: '7.4' },
    { label: 'Wielkość efektu i próg ważności', lessonId: '7.5' },
    { label: 'Równoważność i „nie gorzej niż”', lessonId: '7.12' },
    { label: 'Test bootstrapowy', lessonId: '8.B2' },
  ],
};
