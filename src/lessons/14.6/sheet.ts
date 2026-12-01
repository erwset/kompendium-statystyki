import type { Sheet } from '../../engine/types';

const PY_DECOMP = `import numpy as np
from scipy import stats

rng = np.random.default_rng(146)

def zakupy(n, odsetek, srednia, sigma=1.2):
    placi = rng.random(n) < odsetek
    kwota = np.exp(np.log(srednia) - sigma**2 / 2 + sigma * rng.standard_normal(n))
    return np.where(placi, kwota, 0.0)

xa = zakupy(10_000, 0.04, 30)  # przed
xb = zakupy(10_000, 0.05, 24)  # po
for x in (xa, xb):
    placi = x > 0
    p, arppu, arpu = placi.mean(), x[placi].mean(), x.mean()
    print(f'{p:.4f} × {arppu:.2f} = {arpu:.3f} zł')

# część 1: test dwóch odsetków (wspólny odsetek)
ka, kb = (xa > 0).sum(), (xb > 0).sum()
wspolny = (ka + kb) / (xa.size + xb.size)
z = (kb / xb.size - ka / xa.size) / np.sqrt(wspolny * (1 - wspolny) * (1 / xa.size + 1 / xb.size))
print(f'odsetki: z = {z:.2f}, p = {2 * stats.norm.sf(abs(z)):.4f}')
# część 2: test t Welcha na logarytmach kwot płacących
t_log = stats.ttest_ind(np.log(xb[xb > 0]), np.log(xa[xa > 0]), equal_var=False)
print(f'kwoty (log): t = {t_log.statistic:.2f}, p = {t_log.pvalue:.4f}')`;

const PY_BOOT = `import numpy as np
from scipy import stats

rng = np.random.default_rng(146)

def zakupy(n, odsetek, srednia, sigma=1.2):
    placi = rng.random(n) < odsetek
    kwota = np.exp(np.log(srednia) - sigma**2 / 2 + sigma * rng.standard_normal(n))
    return np.where(placi, kwota, 0.0)

xa = zakupy(10_000, 0.04, 30)  # przed
xb = zakupy(10_000, 0.05, 24)  # po

boot = stats.bootstrap((xa, xb), lambda a, b: b.mean() - a.mean(), vectorized=False,
                       n_resamples=2000, method='percentile', random_state=rng)
lo, hi = boot.confidence_interval
print(f'różnica: {xb.mean() - xa.mean():+.3f} zł, przedział od {lo:+.2f} do {hi:+.2f} zł')

prog = np.percentile(np.concatenate([xa[xa > 0], xb[xb > 0]]), 99)  # jeden próg dla obu grup
xa_c, xb_c = np.minimum(xa, prog), np.minimum(xb, prog)
print(f'próg: {prog:.1f} zł')
print(f'test t surowy: p = {stats.ttest_ind(xb, xa, equal_var=False).pvalue:.3f}')
print(f'test t po ucięciu: p = {stats.ttest_ind(xb_c, xa_c, equal_var=False).pvalue:.3f}')`;

const SQL_DECOMP = `WITH przychod AS (
  SELECT
    g.uzytkownik,
    g.grupa,
    COALESCE(SUM(z.kwota), 0) AS przychod  -- zero dla graczy bez zakupów
  FROM \`projekt.stacja.gracze\` AS g
  LEFT JOIN \`projekt.stacja.zakupy\` AS z USING (uzytkownik)
  GROUP BY g.uzytkownik, g.grupa
)
SELECT
  grupa,
  COUNT(*) AS gracze,
  COUNTIF(przychod > 0) / COUNT(*) AS odsetek_placacych,
  SAFE_DIVIDE(SUM(przychod), COUNTIF(przychod > 0)) AS srednia_na_placacego,
  AVG(przychod) AS przychod_na_gracza
FROM przychod
GROUP BY grupa;`;

const SQL_CAP = `WITH przychod AS (
  SELECT g.uzytkownik, g.grupa, COALESCE(SUM(z.kwota), 0) AS przychod
  FROM \`projekt.stacja.gracze\` AS g
  LEFT JOIN \`projekt.stacja.zakupy\` AS z USING (uzytkownik)
  GROUP BY g.uzytkownik, g.grupa
),
prog AS (
  SELECT APPROX_QUANTILES(przychod, 100)[OFFSET(99)] AS prog_99  -- 99. percentyl wśród płacących
  FROM przychod
  WHERE przychod > 0
)
SELECT
  grupa,
  AVG(przychod) AS przychod_na_gracza,
  AVG(LEAST(przychod, prog_99)) AS przychod_na_gracza_po_ucieciu
FROM przychod
CROSS JOIN prog
GROUP BY grupa;`;

export const sheet: Sheet = {
  words: [
    { name: 'przychód na gracza', formula: 'odsetek płacących × średnia na płacącego', note: 'Bo suma / gracze = (płacący / gracze) × (suma / płacący).' },
    { name: 'średnia na płacącego', formula: 'suma wpłat / liczba płacących', note: 'Dzieli tylko przez płacących, nie przez wszystkich graczy.' },
    { name: 'iloraz przychodów (po / przed)', formula: 'iloraz odsetków płacących × iloraz średnich na płacącego' },
    { name: 'kwota po ucięciu', formula: 'mniejsza z (kwota, próg ucięcia)', note: 'Próg = wybrany percentyl kwot płacących, ustalony przed spojrzeniem w wynik.' },
    { name: 'werdykt modelu dwuczęściowego', formula: 'zmiana, gdy test odsetków albo test logarytmów kwot daje p mniejsze niż poziom istotności / 2', note: 'Dwa testy, więc poprawka Bonferroniego.' },
  ],
  symbols: [
    { tex: 'E[Y] = P(Y > 0) \\cdot E[Y \\mid Y > 0]', words: 'średnia na gracza = szansa zakupu × średnia kwota zakupu (wśród płacących)' },
    { tex: '\\ln\\frac{E[Y_B]}{E[Y_A]} = \\ln\\frac{p_B}{p_A} + \\ln\\frac{m_B}{m_A}', words: 'logarytm ilorazu przychodów = logarytm ilorazu odsetków płacących (p) + logarytm ilorazu średnich na płacącego (m)' },
  ],
  english: [
    { pl: 'metryka z mnóstwem zer', en: 'zero-inflated metric' },
    { pl: 'odsetek płacących', en: 'conversion rate (paying share)' },
    { pl: 'średnia na płacącego', en: 'ARPPU (average revenue per paying user)' },
    { pl: 'przychód na gracza', en: 'ARPU (average revenue per user)' },
    { pl: 'model dwuczęściowy', en: 'two-part (hurdle) model' },
    { pl: 'wieloryb', en: 'whale' },
    { pl: 'ucinanie (winsoryzacja)', en: 'winsorization (capping)' },
    { pl: 'do poszukania dalej', en: 'Tweedie regression, zero-inflated negative binomial' },
  ],
  python: [
    { title: 'Rozbicie i model dwuczęściowy', code: PY_DECOMP, note: 'Wydruk (przecinki zamiast kropek): 0,0389 × 29,08 = 1,131 zł; 0,0501 × 26,78 = 1,342 zł; odsetki: z = 3,84, p = 0,0001; kwoty (log): t = −1,52, p = 0,1301. W tym losowaniu kwoty nie różnią się istotnie: przy 400–500 płacących zmiana o jedną piątą bywa niewykrywalna. Ten sam test odsetków daje statsmodels.stats.proportion.proportions_ztest.' },
    { title: 'Bootstrap średniej i ucinanie', code: PY_BOOT, note: 'Wydruk (przecinki zamiast kropek): różnica +0,210 zł, przedział od −0,09 do +0,54 zł; próg 200,8 zł; test t surowy p = 0,193, po ucięciu p = 0,139.' },
  ],
  sql: [
    { title: 'Rozbicie przychodu w grupach', code: SQL_DECOMP, note: 'Bez COALESCE gracze bez zakupów dostają NULL, a AVG je pomija: znikają z mianownika i przychód na gracza wychodzi za duży.' },
    { title: 'Przychód po ucięciu na 99. percentylu płacących', code: SQL_CAP, note: 'APPROX_QUANTILES daje percentyl przybliżony; jeden próg dla obu grup.' },
  ],
  links: [
    { label: 'Średnia, mediana i średnia ucinana', lessonId: '1.3' },
    { label: 'Paradoks Simpsona', lessonId: '1.14' },
    { label: 'Rozkład logarytmiczno-normalny', lessonId: '3.12' },
    { label: 'Prawo potęgowe (Pareto)', lessonId: '3.13' },
    { label: 'Bootstrap', lessonId: '6.8' },
    { label: 'Test t Welcha', lessonId: '8.B3' },
    { label: 'Test dwóch odsetków', lessonId: '8.B10' },
    { label: 'Rozkład zmiany metryki na części', lessonId: '11.12' },
  ],
};
