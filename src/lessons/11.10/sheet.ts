import { fmtFixed, fmtPct, fmtSigned } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ADJ_FROM_W, COEFS, EFFECT, LEVEL, T0, TREND, W_DEFAULT, W_QUICK, W_REPORT, Y, meanFit, rdFit, S } from './model';

const f2 = (x: number): string => fmtFixed(x, 2);
const SD = S(W_DEFAULT), S3 = S(W_QUICK), S28 = S(W_REPORT);
const SHIFT_D = TREND * W_DEFAULT;

const Y_CODE = `y = np.array([${Y.map((v) => v.toFixed(2)).reduce((rows, v, i) => { const k = Math.floor(i / 14); rows[k] = rows[k] ? `${rows[k]}, ${v}` : v; return rows; }, [] as string[]).join(',\n              ')}])`;

const PY_WINDOW = `import numpy as np
from scipy import stats

# czas ładowania Tarasu: 70 dni, dzień 0 = poniedziałek; nowa kompresja od dnia 42
${Y_CODE}
prog = 42

def okno(y, prog, h):
    """Różnica średnich okien i skok z prostych po obu stronach progu (okno: h dni po każdej stronie)."""
    u = np.arange(-h, h)                           # dni od progu
    d = y[prog - h:prog + h]
    po = (u >= 0).astype(float)
    X = np.column_stack([np.ones(2 * h), u, po, po * u])   # przed: wartość w progu i nachylenie; po: skok i zmiana nachylenia
    b = np.linalg.lstsq(X, d, rcond=None)[0]
    e = d - X @ b
    df = 2 * h - 4
    se = np.sqrt(e @ e / df * np.linalg.inv(X.T @ X)[2, 2])
    r = (e[1:] @ e[:-1]) / (e @ e)                 # autokorelacja reszt
    if h >= 7 and r > 0:
        se *= np.sqrt((1 + r) / (1 - r))           # poprawka z r; przy oknie 3 dni nie da się jej oszacować
    t = stats.t.ppf(0.975, df)
    return d[h:].mean() - d[:h].mean(), b[2], b[2] - t * se, b[2] + t * se

for h in [28, 21, 14, 7, 3]:                       # wynik od szerokości okna
    roznica, skok, dol, gora = okno(y, prog, h)
    print(h, f"{roznica:.3f}", f"{skok:.3f}", f"[{dol:.3f}; {gora:.3f}]")`;

const PY_NOTE = [28, 21, 14, 7, 3].map((h) => {
  const m = meanFit(Y, h), r = rdFit(Y, h), c = (x: number): string => fmtFixed(x, 3);
  return `okno ${h} dni: różnica średnich ${c(m.diff)}, skok ${c(r.jump)}, przedział od ${c(r.lo)} do ${c(r.hi)}`;
});

const SQL_MEANS = `-- wiersz = dzień strefy: dzien (DATE), strefa, czas_ladowania_s; nowa kompresja od poniedziałku 2026-04-13 (dzień 42)
DECLARE prog DATE DEFAULT DATE '2026-04-13';

SELECT
  h AS okno_dni,
  AVG(IF(dzien >= prog, czas_ladowania_s, NULL)) - AVG(IF(dzien < prog, czas_ladowania_s, NULL)) AS roznica_s
FROM \`projekt.stacja.ladowanie_dzienne\`
CROSS JOIN UNNEST([28, 21, 14, 7, 3]) AS h
WHERE strefa = 'taras'
  AND dzien >= DATE_SUB(prog, INTERVAL h DAY)
  AND dzien < DATE_ADD(prog, INTERVAL h DAY)
GROUP BY h
ORDER BY h DESC;`;

const SQL_DATA = `-- dane do prostych po obu stronach progu, okno 14 dni
DECLARE prog DATE DEFAULT DATE '2026-04-13';

SELECT
  dzien,
  czas_ladowania_s,
  DATE_DIFF(dzien, prog, DAY) AS dni_od_progu,
  IF(dzien >= prog, 1, 0) AS po
FROM \`projekt.stacja.ladowanie_dzienne\`
WHERE strefa = 'taras'
  AND dzien >= DATE_SUB(prog, INTERVAL 14 DAY)
  AND dzien < DATE_ADD(prog, INTERVAL 14 DAY)
ORDER BY dzien;`;

export const sheet: Sheet = {
  words: [
    { name: 'przesunięcie różnicy średnich od trendu', formula: 'tempo zmian × szerokość okna (odstęp środków okien)', note: `Taras: ${f2(TREND)} × ${W_DEFAULT} = ${f2(SHIFT_D)} s przy oknie ${W_DEFAULT} dni; im węższe okno, tym mniejsze przesunięcie od powolnych zjawisk` },
    { name: 'różnica średnich okien', formula: 'prawdziwy efekt + tempo zmian × szerokość okna', note: `Taras przy oknie ${W_DEFAULT} dni: ${f2(EFFECT)} + ${f2(SHIFT_D)} = ${f2(EFFECT + SHIFT_D)} s (na danych ${f2(SD.diff)} s)` },
    { name: 'skok w progu', formula: 'wartość prostej „po” w dniu progu − wartość prostej „przed” w dniu progu', note: `Taras przy oknie ${W_DEFAULT} dni: ${fmtFixed(SD.post42, 3)} − ${fmtFixed(SD.pre42, 3)} = ${f2(SD.jump)} s` },
    { name: `przedział ${fmtPct(LEVEL)} skoku`, formula: 'skok ± mnożnik × błąd', note: `od okna ${ADJ_FROM_W} dni błąd poprawiony o autokorelację reszt (× √((1 + r) / (1 − r))); okno ${W_QUICK} dni: zwykły przedział, mnożnik ${fmtFixed(S3.tm, 3)} przy ${2 * W_QUICK - COEFS} stopniach swobody` },
    { name: 'skutek zwężenia okna', formula: 'mniej obciążenia od powolnych zjawisk, ale szerszy przedział', note: `Taras: przedział skoku ma szerokość ${f2(S28.hi - S28.lo)} s przy oknie ${W_REPORT} dni i ${f2(S3.hi - S3.lo)} s przy oknie ${W_QUICK} dni` },
  ],
  symbols: [
    { tex: '\\hat\\tau(h) = \\lim_{t \\downarrow t_0} \\hat m(t) - \\lim_{t \\uparrow t_0} \\hat m(t)', words: 'skok między prostymi w progu, liczony na danych z okna |t − t₀| < h' },
    { tex: 't_0', words: `dzień progu (tu dzień ${T0})` },
    { tex: 'h', words: 'szerokość okna: liczba dni po każdej stronie progu' },
  ],
  english: [
    { pl: 'nieciągłość w czasie', en: 'regression discontinuity in time (RDiT)' },
    { pl: 'szerokość okna', en: 'bandwidth' },
    { pl: 'zjawisko przejściowe', en: 'transient effect' },
    { pl: 'zdarzenie współbieżne', en: 'concurrent event' },
    { pl: 'kompromis obciążenia i rozrzutu', en: 'bias–variance trade-off' },
  ],
  python: [
    {
      title: 'Wynik od szerokości okna: średnie i proste', code: PY_WINDOW,
      note: `Wydruk liczy to samo co lekcja (Python drukuje kropki zamiast przecinków), na trzech miejscach: ${PY_NOTE.join('; ')}. W lekcji działania liczone są z liczb zaokrąglonych, więc ostatnia cyfra granic przedziału może się różnić o jednostkę ostatniego miejsca.`,
    },
  ],
  sql: [
    { title: 'Różnice średnich dla pięciu szerokości okna', code: SQL_MEANS, note: 'Tabela wynikowa ma pięć wierszy; okno liczy dni od progu − h do progu + h − 1.' },
    { title: 'Dane do prostych po obu stronach progu', code: SQL_DATA, note: `Skok z prostych licz w Pythonie albo w BigQuery ML: regresja liniowa na kolumnach po, dni_od_progu i po × dni_od_progu; współczynnik przy po to skok. Wzorzec: ${fmtSigned(SD.jump, 2)} s przy oknie ${W_DEFAULT} dni na danych Tarasu.` },
  ],
  links: [
    { label: 'Dobry estymator', lessonId: '6.4' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Higiena okien czasowych', lessonId: '10.8' },
    { label: 'Lista zagrożeń porównania przed/po', lessonId: '11.4' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
    { label: 'Różnica w różnicach', lessonId: '11.8' },
    { label: 'Efekt nowości i skutki długoterminowe', lessonId: '14.19' },
  ],
};
