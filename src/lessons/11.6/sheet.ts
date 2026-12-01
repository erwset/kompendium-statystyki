import type { Sheet } from '../../engine/types';

const PY_AA = `import numpy as np
from scipy import stats

rng = np.random.default_rng(3)
dni, sesji = 56, 40
rytm = np.array([-0.4, -0.4, -0.4, -0.4, 0, 0.8, 0.8])  # pn…nd
szum = np.zeros(dni)
for t in range(dni):  # szum dnia pamięta wczorajszy (pamięć 0,5, rozrzut 0,5 ms)
    szum[t] = 0.5 * rng.normal() if t == 0 else 0.5 * szum[t - 1] + np.sqrt(1 - 0.5**2) * 0.5 * rng.normal()
poziom = 20 + rytm[np.arange(dni) % 7] + szum
czas = poziom[:, None] + rng.normal(0, 2, (dni, sesji))  # wiersz = dzień, kolumna = sesja
d = czas.mean(axis=1)                                    # średnie dzienne

daty = range(7, dni - 7 + 1)                             # fałszywe daty: dni 7…49
p_dni = [stats.ttest_ind(d[t:], d[:t], equal_var=False).pvalue for t in daty]
p_sesje = [stats.ttest_ind(czas[t:].ravel(), czas[:t].ravel(), equal_var=False).pvalue for t in daty]
print('dni:', np.mean(np.array(p_dni) < 0.05).round(2), 'sesje:', np.mean(np.array(p_sesje) < 0.05).round(2))`;

const PY_NW = `# ciąg dalszy poprzedniego fragmentu (te same d i daty)
# jak statsmodels: OLS(d, add_constant(po)).fit(cov_type='HAC', cov_kwds={'maxlags': 3, 'use_correction': True}, use_t=True)
def p_newey_west(d, t, L=3):
    n = len(d)
    e = np.concatenate([d[:t] - d[:t].mean(), d[t:] - d[t:].mean()])
    w = np.where(np.arange(n) >= t, 1 / (n - t), -1 / t)  # wkład dnia do różnicy średnich
    g = w * e
    v = g @ g + 2 * sum((1 - l / (L + 1)) * (g[l:] @ g[:-l]) for l in range(1, L + 1))
    v *= n / (n - 2)                                      # poprawka małej próby
    z = (d[t:].mean() - d[:t].mean()) / np.sqrt(v)
    return 2 * stats.t.sf(abs(z), n - 2)

p_nw = [p_newey_west(d, t) for t in daty]
print('dni, Newey–West:', np.mean(np.array(p_nw) < 0.05).round(2))`;

const SQL_DAYS = `SELECT
  dzien,
  AVG(sredni_czas_klatki_ms) AS czas_ms,
  COUNT(DISTINCT sesja_id) AS sesje
FROM \`projekt.stacja.sesje\`
WHERE strefa = 'arena'
  AND dzien BETWEEN '2026-01-05' AND '2026-03-01'   -- 8 pełnych tygodni bez wdrożeń
GROUP BY dzien
ORDER BY dzien;`;

const SQL_ALL_DATES = `WITH dni AS (
  SELECT dzien, AVG(sredni_czas_klatki_ms) AS czas_ms
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'arena'
    AND dzien BETWEEN '2026-01-05' AND '2026-03-01'
  GROUP BY dzien
)
SELECT
  data_falszywa,
  AVG(IF(dzien >= data_falszywa, czas_ms, NULL))
    - AVG(IF(dzien < data_falszywa, czas_ms, NULL)) AS roznica_ms,
  COUNTIF(dzien < data_falszywa) AS dni_przed,
  COUNTIF(dzien >= data_falszywa) AS dni_po
FROM dni
CROSS JOIN UNNEST(GENERATE_DATE_ARRAY('2026-01-12', '2026-02-23')) AS data_falszywa   -- dni 7…49
GROUP BY data_falszywa
ORDER BY data_falszywa;`;

export const sheet: Sheet = {
  words: [
    { name: 'odsetek fałszywych alarmów', formula: 'liczba fałszywych dat z p < próg / liczba fałszywych dat', note: 'test A/A w czasie: daty z okresu, w którym nic nie wdrożono' },
    { name: 'krotność', formula: 'odsetek fałszywych alarmów / próg', note: 'np. 42 / 120 = 0,35, a 0,35 / 0,05 = 7' },
    { name: 'błąd standardowy różnicy (na sesjach)', formula: '√(rozrzut sesji przed² / sesje przed + rozrzut sesji po² / sesje po)', note: 'zakłada niezależne sesje; przy wspólnym szumie dnia jest wyraźnie za mały' },
    { name: 'efektywna liczba dni', formula: 'liczba dni × (1 − pamięć) / (1 + pamięć)', note: 'w przybliżeniu, wzór z lekcji 10.2; np. 56 × (1 − 0,8) / (1 + 0,8) ≈ 6,2' },
  ],
  symbols: [{ tex: '\\hat\\alpha = \\frac{1}{K}\\sum_k \\mathbf{1}[p_k < 0{,}05]', words: 'odsetek fałszywych dat z p < 0,05: K to liczba fałszywych dat, 1[…] to 1, gdy warunek jest spełniony, inaczej 0' }],
  english: [
    { pl: 'test A/A', en: 'A/A test' },
    { pl: 'fałszywa data', en: 'placebo date (fake intervention date)' },
    { pl: 'fałszywy alarm', en: 'false positive (type I error)' },
    { pl: 'kalibracja metody', en: 'method calibration' },
    { pl: 'błędy Neweya–Westa', en: 'Newey–West (HAC) standard errors' },
  ],
  python: [
    { title: 'Test A/A w czasie: wszystkie fałszywe daty jednej historii', code: PY_AA, note: 'Wydruk: `dni: 0.0 sesje: 0.44`. W tej historii test na sesjach alarmuje w 44% dat, test na średnich dziennych w żadnej. Inne ziarno to inna historia: przy ziarnie 7 wydruk to `dni: 0.63 sesje: 0.77`.' },
    { title: 'Test na dniach z błędami Neweya–Westa (lekcja 11.7)', code: PY_NW, note: 'Wydruk: `dni, Newey–West: 0.07`. statsmodels domyślnie nie mnoży wariancji przez n / (n − 2) i liczy p z rozkładu normalnego, więc jego p są nieco mniejsze.' },
  ],
  sql: [
    { title: 'Średnie dzienne — jednostka testu', code: SQL_DAYS },
    { title: 'Różnica przed/po dla wszystkich fałszywych dat naraz', code: SQL_ALL_DATES, note: 'Wartości p policz w Pythonie (fragment wyżej) na średnich dziennych.' },
  ],
  links: [
    { label: 'Test permutacyjny przed/po', lessonId: '7.1' },
    { label: 'Wartość p — czym jest, a czym nie', lessonId: '7.2' },
    { label: 'Bootstrap dla danych zależnych', lessonId: '6.9' },
    { label: 'Autokorelacja', lessonId: '10.2' },
    { label: 'Lista zagrożeń porównania przed/po', lessonId: '11.4' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
    { label: 'Różnica w różnicach', lessonId: '11.8' },
    { label: 'Sprawdziany wiarygodności', lessonId: '11.14' },
    { label: 'Jak wdrażać, żeby dało się wnioskować', lessonId: '11.15' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
  ],
};
