import { fmtFixed, fmtSigned } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { PLACEBO, SHOWN } from './model';

const f2 = (x: number): string => fmtFixed(x, 2);
const { LVL, SE, R, FACT, SEA, TM, LO, HI, LOA, HIA } = SHOWN;
const NP = PLACEBO.dates.length, JUMPS = Array.from(PLACEBO.placeboLevelChanges);
const P_COUNT = JUMPS.filter((j) => Math.abs(j) >= Math.abs(PLACEBO.actual)).length;

const Y = `y = np.array([20.0, 19.4, 20.5, 19.9, 20.2, 21.5, 21.9, 20.6, 20.1, 20.4, 19.8, 20.3, 21.1, 21.7,
              20.2, 19.9, 19.5, 19.4, 20.7, 21.3, 21.5, 20.5, 20.1, 20.0, 19.6, 19.4, 20.5, 20.4,
              19.5, 19.7, 19.6, 19.5, 20.8, 20.5, 20.8, 17.9, 18.0, 17.8, 18.3, 18.6, 19.7, 20.2,
              18.6, 18.3, 18.1, 18.1, 18.0, 19.4, 19.6, 17.9, 18.2, 18.4, 17.6, 17.7, 18.9, 19.0])`;

const PY_ITS = `import numpy as np
from scipy import stats

# dzienny średni czas klatki w Arenie, dni 0–55 (dzień 0 = poniedziałek); build 1.6 od dnia 35
${Y}

def its(y, t0):
    """Przesunięcie, dzień, po wdrożeniu (0/1), dni od wdrożenia, poprawki dni tygodnia."""
    t = np.arange(len(y))
    X = np.column_stack([np.ones(len(y)), t, t >= t0, np.where(t >= t0, t - t0, 0)]
                        + [t % 7 == d for d in range(1, 7)]).astype(float)
    b = np.linalg.lstsq(X, y, rcond=None)[0]
    e = y - X @ b
    df = len(y) - X.shape[1]
    XtXi = np.linalg.inv(X.T @ X)
    se = np.sqrt(e @ e / df * np.diag(XtXi))
    return b, se, e, df, X, XtXi

b, se, e, df, X, XtXi = its(y, 35)
mult = stats.t.ppf(0.975, df)
r = (e[1:] @ e[:-1]) / (e @ e)                  # autokorelacja reszt (przesunięcie 1)
se_r = se[2] * np.sqrt((1 + r) / (1 - r))       # poprawka „z r”
print(f"skok {b[2]:.3f}, zmiana nachylenia {b[3]:.4f}, r = {r:.2f}")
print(f"zwykły:  {b[2] - mult * se[2]:.2f} … {b[2] + mult * se[2]:.2f}")
print(f"z r:     {b[2] - mult * se_r:.2f} … {b[2] + mult * se_r:.2f}")`;

const PY_PLACEBO = `import numpy as np

${Y}

def skok(y, t0):
    t = np.arange(len(y))
    X = np.column_stack([np.ones(len(y)), t, t >= t0, np.where(t >= t0, t - t0, 0)]
                        + [t % 7 == d for d in range(1, 7)]).astype(float)
    return np.linalg.lstsq(X, y, rcond=None)[0][2]

prawdziwy = skok(y, 35)
przed = y[:35]                                   # tylko okres „przed”: nic nie wdrożono
falszywe = np.array([skok(przed, d) for d in range(5, 31)])
p = (1 + (np.abs(falszywe) >= abs(prawdziwy)).sum()) / (1 + len(falszywe))
print(len(falszywe), round(falszywe.min(), 2), round(falszywe.max(), 2), round(p, 3))`;

const SQL_DAYS = `-- dane do przerwanego szeregu: wiersz = dzień Areny; build 1.6 od poniedziałku 2026-03-09
SELECT
  dzien,
  AVG(sredni_czas_klatki_ms) AS czas_ms,
  EXTRACT(DAYOFWEEK FROM dzien) AS dzien_tyg,              -- uwaga: 1 = niedziela … 7 = sobota
  DATE_DIFF(dzien, DATE '2026-02-02', DAY) AS dzien_nr,    -- 0 = pierwszy poniedziałek
  IF(dzien >= DATE '2026-03-09', 1, 0) AS po,
  GREATEST(DATE_DIFF(dzien, DATE '2026-03-09', DAY), 0) AS dni_od
FROM \`projekt.stacja.sesje\`
WHERE strefa = 'arena' AND dzien BETWEEN DATE '2026-02-02' AND DATE '2026-03-29'
GROUP BY dzien
ORDER BY dzien;`;

export const sheet: Sheet = {
  words: [
    { name: 'wartość dnia', formula: 'przesunięcie + nachylenie × dzień + poprawka dnia tygodnia + skok × [po wdrożeniu] + zmiana nachylenia × dni od wdrożenia', note: '[po wdrożeniu] = 1 od dnia wdrożenia, wcześniej 0' },
    { name: 'świat bez zmiany', formula: 'ta sama linia bez dwóch ostatnich składników (skoku i zmiany nachylenia)' },
    { name: 'efekt w dniu', formula: 'skok + zmiana nachylenia × dni od wdrożenia' },
    { name: 'błąd poprawiony', formula: 'błąd zwykły × √((1 + r) / (1 − r)), gdzie r to autokorelacja reszt', note: `Arena: ${fmtFixed(SE, 3)} × ${fmtFixed(FACT, 3)} = ${fmtFixed(SEA, 3)} (r = ${f2(R)}); przybliżenie, dla r ≤ 0 bez poprawki` },
    { name: 'przedział 95%', formula: 'skok ± mnożnik × błąd', note: `Arena: zwykły od ${f2(LO)} do ${f2(HI)}, po poprawce od ${f2(LOA)} do ${f2(HIA)} ms (skok ${f2(LVL)}, mnożnik ${fmtFixed(TM, 3)})` },
    { name: 'p fałszywej daty', formula: '(1 + liczba fałszywych skoków co najmniej tak dużych) / (1 + liczba fałszywych dat)', note: `Arena: (1 + ${P_COUNT}) / (1 + ${NP}), czyli ${fmtFixed(PLACEBO.pValue, 3)}` },
  ],
  symbols: [
    { tex: 'y_t = \\beta_0 + \\beta_1 t + \\beta_2 D_t + \\beta_3 (t - t_0) D_t + s_{d(t)} + \\varepsilon_t', words: 'wartość dnia t; D — zero przed wdrożeniem, jeden po; β₂ — skok poziomu; β₃ — zmiana nachylenia; s — poprawka dnia tygodnia; ε — szum' },
    { tex: 't_0', words: 'dzień wdrożenia' },
    { tex: '\\mathrm{SE}_{\\text{popr}} = \\mathrm{SE} \\sqrt{\\tfrac{1 + r}{1 - r}}', words: 'błąd poprawiony z autokorelacji reszt r' },
  ],
  english: [
    { pl: 'przerwany szereg czasowy', en: 'interrupted time series (segmented regression)' },
    { pl: 'skok poziomu', en: 'level change' },
    { pl: 'zmiana nachylenia', en: 'slope change' },
    { pl: 'poprawka na autokorelację', en: 'autocorrelation adjustment' },
    { pl: 'błędy Neweya–Westa', en: 'Newey–West (HAC) standard errors' },
    { pl: 'test fałszywej daty', en: 'placebo-in-time test' },
  ],
  python: [
    { title: 'Skok z przedziałem i poprawką „z r”', code: PY_ITS, note: 'Wydruk: `skok -1.202, zmiana nachylenia -0.0058, r = 0.32`, potem `zwykły:  -1.63 … -0.77` i `z r:     -1.80 … -0.60`. W statsmodels: `ols(\'czas ~ dzien + po + dni_od + C(dzien_tyg)\', d).fit(cov_type=\'HAC\', cov_kwds={\'maxlags\': 3})` daje błędy Neweya–Westa (bez poprawki na małą próbę, więc nieco mniejsze niż w lekcji); autokorelacja reszt: `fit.resid.autocorr(1)`.' },
    { title: 'Test fałszywej daty', code: PY_PLACEBO, note: `Wydruk: \`26 -0.9 0.3 0.037\` — ${NP} fałszywych dat, skoki od ${f2(Math.min(...JUMPS))} do ${fmtSigned(Math.max(...JUMPS), 2)}, p = ${fmtFixed(PLACEBO.pValue, 3)}.` },
  ],
  sql: [
    { title: 'Dni Areny do modelu', code: SQL_DAYS, note: 'Model licz w Pythonie (zapytanie daje tabelę dni). Regresja liniowa w BigQuery ML policzy ten sam skok, ale bez poprawki na autokorelację.' },
  ],
  links: [
    { label: 'Składniki szeregu', lessonId: '10.1' },
    { label: 'Autokorelacja', lessonId: '10.2' },
    { label: 'Prognoza jako świat bez zmiany', lessonId: '10.5' },
    { label: 'Świat, którego nie widać', lessonId: '11.2' },
    { label: 'Naiwny test przed/po i jego fałszywe alarmy', lessonId: '11.6' },
    { label: 'Różnica w różnicach', lessonId: '11.8' },
    { label: 'Syntetyczna grupa kontrolna', lessonId: '11.9' },
    { label: 'Nieciągłość w czasie', lessonId: '11.10' },
    { label: 'Sprawdziany wiarygodności', lessonId: '11.14' },
  ],
};
