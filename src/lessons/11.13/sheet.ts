import { fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { formulaTruth } from './model';

// korelacja ze wzoru (0,925), jej kwadrat zaokrąglony do pokazanych 3 miejsc, pierwiastek z pokazanego
const R = Math.round(formulaTruth().r * 1000) / 1000, R2 = Math.round(R * R * 1000) / 1000, KEEP = Math.sqrt(1 - R2);

const PY_CUPED = `import numpy as np
import pandas as pd
from scipy import stats

rng = np.random.default_rng(13)
n = 400
poziom = rng.normal(20, 3.5, n)                  # stały poziom gracza (sprzęt, ustawienia)
d = pd.DataFrame({'build': rng.permutation(n) < n // 2})
d['tydz1'] = poziom + rng.normal(0, 1, n)
d['tydz2'] = poziom + rng.normal(0, 1, n) - 0.3 - 0.5 * d.build   # sterowniki −0,3, build −0,5

x, y = d.tydz1, d.tydz2
theta = np.cov(y, x)[0, 1] / np.var(x, ddof=1)
d['y_adj'] = y - theta * (x - x.mean())

surowy = stats.ttest_ind(y[d.build], y[~d.build], equal_var=False)
skor = stats.ttest_ind(d.y_adj[d.build], d.y_adj[~d.build], equal_var=False)
print(round(theta, 3))
print(np.round(surowy.confidence_interval(), 2))
print(np.round(skor.confidence_interval(), 2))

# to samo regresją: tydz2 ~ build + tydz1 (współczynnik przy build)
X = np.column_stack([np.ones(n), d.build, x])
print(round(np.linalg.lstsq(X, y, rcond=None)[0][1], 2))`;

const PY_PAIRS = `import numpy as np
from scipy import stats

rng = np.random.default_rng(2)
poziom = rng.normal(20, 3.5, 200)                # 200 graczy z buildem
przed = poziom + rng.normal(0, 1, 200)
po = poziom + rng.normal(0, 1, 200) - 0.3 - 0.5  # sterowniki i build naraz

pary = stats.ttest_rel(po, przed)
grupy = stats.ttest_ind(po, przed, equal_var=False)
print(np.round(pary.confidence_interval(), 2))   # wąsko, ale wokół −0,8 (build + sterowniki)
print(np.round(grupy.confidence_interval(), 2))
print(round(np.corrcoef(przed, po)[0, 1], 3))`;

const SQL_CUPED = `-- jeden wiersz na gracza: x = tydzień 1 (przed), y = tydzień 2 (po wdrożeniu 9 marca)
WITH gracze AS (
  SELECT
    uzytkownik,
    AVG(IF(dzien < DATE '2026-03-09', sredni_czas_klatki_ms, NULL)) AS x,
    AVG(IF(dzien >= DATE '2026-03-09', sredni_czas_klatki_ms, NULL)) AS y,
    LOGICAL_OR(build = '1.6') AS z_buildem
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'arena'
    AND dzien BETWEEN DATE '2026-03-02' AND DATE '2026-03-15'
  GROUP BY uzytkownik
  HAVING x IS NOT NULL AND y IS NOT NULL
),
wsp AS (
  -- θ z obu grup razem
  SELECT COVAR_SAMP(y, x) / VAR_SAMP(x) AS theta, AVG(x) AS srednia_x
  FROM gracze
)
SELECT
  z_buildem,
  COUNT(*) AS liczba_graczy,
  AVG(y) AS srednia_y,
  AVG(y - theta * (x - srednia_x)) AS srednia_skorygowana,
  STDDEV_SAMP(y) AS odchylenie_y,
  STDDEV_SAMP(y - theta * (x - srednia_x)) AS odchylenie_skorygowane
FROM gracze CROSS JOIN wsp
GROUP BY z_buildem;`;

const SQL_PAIRS = `-- pary przed/po tych samych graczy z buildem: średnia różnica i jej błąd
WITH gracze AS (
  SELECT
    uzytkownik,
    AVG(IF(dzien < DATE '2026-03-09', sredni_czas_klatki_ms, NULL)) AS x,
    AVG(IF(dzien >= DATE '2026-03-09', sredni_czas_klatki_ms, NULL)) AS y
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'arena'
    AND dzien BETWEEN DATE '2026-03-02' AND DATE '2026-03-15'
  GROUP BY uzytkownik
  HAVING x IS NOT NULL AND y IS NOT NULL AND LOGICAL_OR(build = '1.6')
)
SELECT
  COUNT(*) AS liczba_par,
  AVG(y - x) AS srednia_roznica,
  STDDEV_SAMP(y - x) / SQRT(COUNT(*)) AS blad_z_par,
  CORR(x, y) AS korelacja
FROM gracze;`;

export const sheet: Sheet = {
  words: [
    { name: 'różnica w parze', formula: 'wynik po − wynik przed (ta sama jednostka)' },
    { name: 'błąd z par', formula: 'odchylenie różnic / √liczba par' },
    { name: 'szerokość z par / szerokość jak dla dwóch grup', formula: '√(1 − korelacja)', note: 'Przy równych rozrzutach przed i po. Pary zmniejszają szum, nie obciążenie.' },
    { name: 'θ (współczynnik korekty)', formula: 'kowariancja(wynik, pomiar sprzed) / wariancja pomiaru sprzed', note: 'Liczone z obu grup razem.' },
    { name: 'wynik skorygowany', formula: 'wynik − θ × (pomiar sprzed − średnia pomiaru sprzed)' },
    { name: 'szerokość po korekcie / szerokość przed', formula: '√(1 − korelacja²)', note: `Przy korelacji ${fmtNum(R, 3)}: √(1 − ${fmtNum(R2, 3)}) = ${fmtNum(KEEP, 2)}, czyli o ${fmtPct(1 - KEEP, 0)} węższy przedział.` },
  ],
  symbols: [
    { tex: '\\mathrm{Var}(Y - X) = \\sigma_Y^2 + \\sigma_X^2 - 2\\,\\mathrm{Cov}(X, Y)', words: 'wariancja różnicy = wariancja po + wariancja przed − 2 × kowariancja' },
    { tex: 'Y^{cuped} = Y - \\theta (X - \\bar X)', words: 'wynik skorygowany = wynik − θ × (pomiar sprzed − jego średnia)' },
    { tex: '\\theta = \\mathrm{Cov}(X, Y) / \\mathrm{Var}(X)', words: 'θ = kowariancja / wariancja pomiaru sprzed' },
    { tex: '\\mathrm{Var}(Y^{cuped}) = \\mathrm{Var}(Y)(1 - \\rho^2)', words: 'po korekcie zostaje (1 − korelacja²) wariancji' },
  ],
  english: [
    { pl: 'korekta pomiarem sprzed zmiany', en: 'CUPED (Controlled-experiment Using Pre-Experiment Data), regression adjustment' },
    { pl: 'współczynnik korekty', en: 'theta, adjustment coefficient' },
    { pl: 'pomiar sprzed zmiany', en: 'pre-period covariate' },
    { pl: 'zmniejszenie wariancji', en: 'variance reduction' },
    { pl: 'dane sparowane', en: 'paired data' },
  ],
  python: [
    { title: 'Korekta pomiarem sprzed zmiany (CUPED)', code: PY_CUPED, note: 'Wydruk: θ = 0,956; przedział surowy od −1,44 do 0,06; po korekcie od −0,80 do −0,30; współczynnik regresji przy build −0,55. Surowy przedział obejmuje 0, po korekcie jest ok. 3 razy węższy; regresja daje ten sam wynik co korekta (środek przedziału po korekcie).' },
    { title: 'Pary przed/po: wąsko, ale wokół złej liczby', code: PY_PAIRS, note: 'Wydruk: przedział z par od −1,08 do −0,68; jak dla dwóch grup od −1,57 do −0,18; korelacja 0,918. Przedział z par jest wąski i nie obejmuje prawdziwego efektu buildu (−0,5), bo jego środek zawiera też sterowniki (−0,3).' },
  ],
  sql: [
    { title: 'Korekta w BigQuery: θ i średnie skorygowane', code: SQL_CUPED, note: 'Przedział liczymy z odchyleń skorygowanych i liczebności grup, jak w teście Welcha.' },
    { title: 'Pary przed/po tych samych graczy', code: SQL_PAIRS },
  ],
  links: [
    { label: 'Wariancja sumy i różnicy', lessonId: '2.10' },
    { label: 'Błąd standardowy', lessonId: '6.2' },
    { label: 'Pary kontra grupy', lessonId: '8.C0' },
    { label: 'Test t dla par', lessonId: '8.C1' },
    { label: 'Dlaczego losowanie działa', lessonId: '11.3' },
    { label: 'Lista zagrożeń porównania przed/po', lessonId: '11.4' },
    { label: 'Diagramy przyczynowe', lessonId: '11.5' },
    { label: 'Różnica w różnicach', lessonId: '11.8' },
    { label: 'Jak wdrażać, żeby dało się wnioskować', lessonId: '11.15' },
    { label: 'Eksperyment A/B od początku do końca', lessonId: '14.18' },
  ],
};
