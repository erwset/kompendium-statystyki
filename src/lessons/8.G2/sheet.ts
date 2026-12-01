/**
 * Lekcja 8.G2 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Pythona uruchomiony na szeregu kroków; wydruk w `note` liczony tu z tych samych liczb.
 */
import type { CardSheetSpec } from '../../engine/testCard';
import { chi2Sf } from '../../stats/dist';
import { H, MINUTES, N, Z95, acfList, bandOf, effectiveN, quickLB, sdOf } from './model';

const rows: string[] = [];
for (let i = 0; i < MINUTES.length; i += 10) rows.push(MINUTES.slice(i, i + 10).map((v) => v.toFixed(1)).join(', '));
const ACF = acfList(MINUTES, H);
const Q = quickLB(MINUTES, H).q;
const NEFF = effectiveN(N, ACF[0]);
const SD = sdOf(MINUTES);
const pSci = chi2Sf(Q, H).toExponential(1).replace(/e-(\d)$/, 'e-0$1');

export const sheet: CardSheetSpec = {
  words: [
    { name: 'autokorelacja(k)', formula: 'suma (odchylenie w chwili t × odchylenie w chwili t + k) / suma kwadratów odchyleń', note: 'Odchylenia od średniej CAŁEGO szeregu; k to opóźnienie.' },
    { name: 'pas korelogramu', formula: '± 1,96 / pierwiastek z liczby punktów', note: 'Tak szeroko rozrzucają się autokorelacje szeregu bez pamięci; każdy słupek osobno ma 5% fałszywych alarmów.' },
    { name: 'Q Ljunga–Boxa', formula: 'liczba × (liczba + 2) × suma po k = 1…h (autokorelacja(k) do kwadratu / (liczba − k))', note: 'Porównaj z rozkładem chi-kwadrat o h stopniach swobody (na resztach modelu: minus liczba dopasowanych parametrów).' },
    { name: 'efektywna liczebność', formula: 'liczba × (1 − autokorelacja(1)) / (1 + autokorelacja(1))', note: 'Przybliżenie dla szeregu, którego pamięć gaśnie jak potęgi autokorelacji(1). Przedział: średnia ± 1,96 × odchylenie / pierwiastek z efektywnej liczebności.' },
  ],
  symbols: [
    { tex: '\\hat\\rho(k) = r_k = \\dfrac{\\sum_t (x_t - \\bar x)(x_{t+k} - \\bar x)}{\\sum_t (x_t - \\bar x)^2}', words: 'ρ̂(k) albo r_k (ro z daszkiem) — autokorelacja przy opóźnieniu k' },
    { tex: 'Q_{LB} = n(n + 2) \\sum_{k=1}^{h} \\dfrac{r_k^2}{n - k}', words: 'Q Ljunga–Boxa; n — liczba punktów, h — liczba opóźnień' },
    { tex: '\\chi^2_h', words: 'rozkład chi-kwadrat o h stopniach swobody' },
    { tex: 'n_{\\mathrm{eff}} \\approx n \\dfrac{1 - r_1}{1 + r_1}', words: '„n efektywne” — efektywna liczebność' },
  ],
  english: [
    { pl: 'autokorelacja', en: 'autocorrelation' },
    { pl: 'opóźnienie', en: 'lag' },
    { pl: 'korelogram', en: 'correlogram (ACF plot)' },
    { pl: 'test Ljunga–Boxa', en: 'Ljung–Box test (portmanteau test)' },
    { pl: 'efektywna liczebność', en: 'effective sample size' },
  ],
  python: [
    {
      title: 'Autokorelacje, pas, Q Ljunga–Boxa i efektywna liczebność w numpy',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        `x = np.array([${rows.join(',\n              ')}])`,
        `n, h = len(x), ${H}`,
        'd = x - x.mean()',
        'r = np.array([np.sum(d[:-k] * d[k:]) / np.sum(d * d) for k in range(1, h + 1)])',
        'pas = 1.96 / np.sqrt(n)',
        'Q = n * (n + 2) * np.sum(r**2 / (n - np.arange(1, h + 1)))',
        'p = stats.chi2.sf(Q, h)',
        'print(np.round(r[:3], 3), round(pas, 3))',
        'print(round(Q, 2), f"{p:.1e}")',
        '',
        'n_eff = n * (1 - r[0]) / (1 + r[0])',
        'sd = x.std(ddof=1)',
        'print(round(n_eff, 1), round(1.96 * sd / np.sqrt(n), 3), round(1.96 * sd / np.sqrt(n_eff), 2))',
      ].join('\n'),
      note: `Wydruk: \`[${ACF.slice(0, 3).map((r) => r.toFixed(3)).join(' ')}] ${bandOf(N).toFixed(3)}\`, \`${Q.toFixed(2)} ${pSci}\` i \`${NEFF.toFixed(1)} ${((Z95 * SD) / Math.sqrt(N)).toFixed(3)} ${((Z95 * SD) / Math.sqrt(NEFF)).toFixed(2)}\`. Gotowe funkcje: \`statsmodels.tsa.stattools.acf\` i \`statsmodels.stats.diagnostic.acorr_ljungbox(x, lags=[10])\` (pakiet poza standardową instalacją).`,
    },
  ],
  sql: [
    {
      title: 'Autokorelacja(1) minutowego czasu klatki przez LAG',
      code: [
        'WITH m AS (',
        '  SELECT TIMESTAMP_TRUNC(czas, MINUTE) AS minuta, AVG(czas_klatki_ms) AS y',
        '  FROM `projekt.stacja.klatki`',
        "  WHERE strefa = 'arena'",
        "    AND czas >= TIMESTAMP('2026-05-12 18:00:00') AND czas < TIMESTAMP('2026-05-12 19:00:00')",
        '  GROUP BY minuta',
        '), d AS (',
        '  SELECT minuta, y - AVG(y) OVER () AS o FROM m',
        ')',
        'SELECT SUM(o * poprz) / (SELECT SUM(o * o) FROM d) AS autokorelacja_1',
        'FROM (SELECT o, LAG(o) OVER (ORDER BY minuta) AS poprz FROM d)',
      ].join('\n'),
      note: 'Pierwszy wiersz ma `poprz = NULL` i `SUM` go pomija. Kolejne opóźnienia: `LAG(o, k)`. Minuta bez klatek wypada z szeregu i psuje przesunięcie — najpierw uzupełnij siatkę minut.',
    },
    {
      title: 'Q Ljunga–Boxa dla h = 10 (p policz w Pythonie: scipy.stats.chi2.sf(q, 10))',
      code: [
        'WITH m AS (',
        '  SELECT TIMESTAMP_TRUNC(czas, MINUTE) AS minuta, AVG(czas_klatki_ms) AS y',
        '  FROM `projekt.stacja.klatki`',
        "  WHERE strefa = 'arena'",
        "    AND czas >= TIMESTAMP('2026-05-12 18:00:00') AND czas < TIMESTAMP('2026-05-12 19:00:00')",
        '  GROUP BY minuta',
        '), d AS (',
        '  SELECT ROW_NUMBER() OVER (ORDER BY minuta) AS t, y - AVG(y) OVER () AS o FROM m',
        '), tot AS (',
        '  SELECT COUNT(*) AS n, SUM(o * o) AS ss FROM d',
        '), r AS (',
        '  SELECT k, SUM(a.o * b.o) AS s',
        '  FROM UNNEST(GENERATE_ARRAY(1, 10)) AS k',
        '  CROSS JOIN d AS a',
        '  JOIN d AS b ON b.t = a.t + k',
        '  GROUP BY k',
        ')',
        'SELECT n * (n + 2) * SUM(POW(s / ss, 2) / (n - k)) AS q',
        'FROM r CROSS JOIN tot',
        'GROUP BY n, ss',
      ].join('\n'),
    },
  ],
  links: [
    { label: 'Korelacja kolejnych wyników', lessonId: '4.19' },
    { label: 'Efektywna liczebność', lessonId: '5.8' },
    { label: 'Bootstrap blokowy', lessonId: '6.9' },
    { label: 'Założenia testów: niezależność', lessonId: '7.11' },
    { label: 'Test Durbina–Watsona (reszty regresji)', lessonId: '8.G3' },
    { label: 'Kiedy zmienił się poziom', lessonId: '8.G6' },
    { label: 'Autokorelacja w szeregach czasowych', lessonId: '10.2' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
  ],
};
