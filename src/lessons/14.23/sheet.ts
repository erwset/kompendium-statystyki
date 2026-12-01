/**
 * Ściąga 14.23: miary oceny prognoz, kroczące okno, porównanie z naiwną, pokrycie pasa. Python i SQL (BigQuery).
 */
import type { Sheet } from '../../engine/types';

const PY_MEASURES = `import numpy as np

prawda = np.array([3, 8, 35, 55, 95, 120])
prognozy = {
    'A': np.array([6, 5, 41, 48, 104, 109]),
    'B': np.array([5, 10, 33, 57, 98, 117]),
    'C': np.array([3, 8, 34, 64, 82, 104]),
}
mae_a = np.mean(np.abs(prawda - prognozy['A']))
for nazwa, prog in prognozy.items():
    blad = np.abs(prawda - prog)
    mae = blad.mean()
    mape = (blad / prawda).mean() * 100      # dzieli przez prawdę: przy 0 nie istnieje
    print(nazwa, f'MAE {mae:.2f}', f'MAPE {mape:.1f}%', f'względem naiwnej {mae / mae_a:.2f}')`;

const PY_ROLLING = `import numpy as np
from scipy import stats

rng = np.random.default_rng(1)
godzina = np.arange(56 * 24) % 24
tempo = 50 * (1 + 0.9 * np.sin((godzina - 9) / 24 * 2 * np.pi))   # rytm doby
y = rng.poisson(tempo)

start0, okres = 28 * 24, 24
bledy_a, bledy_b, w_pasie = [], [], []
for start in range(start0, len(y), 24):                 # kroczące okno: krok = doba
    historia, prawda = y[:start], y[start:start + 24]
    naiwna = historia[-okres:]                           # A: ta sama godzina wczoraj
    srednia_godzin = historia.reshape(-1, 24).mean(axis=0)   # B: średnia każdej godziny z historii
    # tu można wstawić np. statsmodels ExponentialSmoothing(historia, seasonal='add', seasonal_periods=24).fit().forecast(24)
    reszty = historia[24:] - historia[:-24]
    pol = 1.96 * reszty.std(ddof=1)
    bledy_a.append(np.abs(prawda - naiwna).mean())
    bledy_b.append(np.abs(prawda - srednia_godzin).mean())
    w_pasie.append(((prawda >= naiwna - pol) & (prawda <= naiwna + pol)).mean())

d = np.array(bledy_a) - np.array(bledy_b)                # różnica dziennego MAE A − B
t = stats.ttest_1samp(d, 0)
print(f'MAE A {np.mean(bledy_a):.2f}, MAE B {np.mean(bledy_b):.2f}')
print(f'średnia różnica {d.mean():.2f}, t = {t.statistic:.1f}, p = {t.pvalue:.2g}')
print(f'pokrycie pasa A: {np.mean(w_pasie):.1%}')`;

const SQL_MEASURES = `-- wiersz = doba oceny × godzina × metoda
SELECT
  metoda,
  AVG(ABS(prawda - prognoza)) AS mae,
  AVG(SAFE_DIVIDE(ABS(prawda - prognoza), prawda)) * 100 AS mape,   -- SAFE_DIVIDE: NULL przy prawda = 0
  COUNTIF(prawda = 0) AS godziny_z_zerem,                            -- tyle godzin AVG pominął w MAPE
  AVG(IF(prawda BETWEEN dol AND gora, 1, 0)) AS pokrycie
FROM \`projekt.stacja.prognozy_ocena\`
WHERE serwer = 4
GROUP BY metoda
ORDER BY mae;`;

const SQL_DAILY = `-- dzienne MAE dwóch metod obok siebie: wejście do porównania dzień po dniu
SELECT
  dzien,
  AVG(IF(metoda = 'A', ABS(prawda - prognoza), NULL))
    - AVG(IF(metoda = 'B', ABS(prawda - prognoza), NULL)) AS roznica_mae
FROM \`projekt.stacja.prognozy_ocena\`
WHERE serwer = 4
GROUP BY dzien
ORDER BY dzien;`;

export const sheet: Sheet = {
  words: [
    { name: 'MAE', formula: 'suma |prawda − prognoza| / liczba punktów', note: 'W jednostkach metryki (tu: sesje na godzinę).' },
    { name: 'MAPE', formula: 'średnia z (|prawda − prognoza| / prawda) × 100%', note: 'Nie istnieje, gdy prawda = 0; przy małych wartościach wybucha.' },
    { name: 'błąd względem naiwnej', formula: 'MAE prognozy / MAE prognozy naiwnej na tych samych punktach', note: 'Poniżej 1 prognoza coś wnosi. MASE: w mianowniku błąd naiwnej na danych uczących.' },
    { name: 'pokrycie', formula: 'punkty w pasie / wszystkie punkty', note: 'Dla pasa 95% powinno wyjść ok. 95%.' },
    { name: 'porównanie dwóch prognoz', formula: 'średnia różnic strat / błąd tej średniej', note: 'Test Diebolda–Mariano: błąd średniej z poprawką na autokorelację różnic.' },
  ],
  symbols: [
    { tex: 'MAE = \\frac{1}{n}\\sum |y_t - \\hat y_t|', words: 'y — prawda, ŷ („y z daszkiem”) — prognoza, n — liczba punktów' },
    { tex: 'MAPE = \\frac{100}{n}\\sum \\frac{|y_t - \\hat y_t|}{|y_t|}', words: 'średnia pomyłka bez znaku w procentach prawdy' },
    { tex: 'MASE = \\frac{MAE}{\\frac{1}{T-m}\\sum_{t=m+1}^{T} |y_t - y_{t-m}|}', words: 'm — okres rytmu (24 godziny), T — długość danych uczących; mianownik to błąd prognozy naiwnej sezonowej' },
    { tex: 'DM = \\bar d / \\widehat{SE}(\\bar d)', words: 'd_t — różnica strat dwóch prognoz w chwili t, d z kreską — ich średnia, SE — błąd tej średniej' },
  ],
  english: [
    { pl: 'ocena kroczącym oknem', en: 'rolling-origin evaluation (time series cross-validation, backtest)' },
    { pl: 'średni błąd bezwzględny', en: 'mean absolute error (MAE)' },
    { pl: 'średni bezwzględny błąd procentowy', en: 'mean absolute percentage error (MAPE)' },
    { pl: 'błąd względem prognozy naiwnej', en: 'relative MAE / mean absolute scaled error (MASE)' },
    { pl: 'pokrycie pasa', en: 'interval coverage' },
    { pl: 'test Diebolda–Mariano', en: 'Diebold–Mariano test' },
  ],
  python: [
    { title: 'MAE, MAPE i błąd względem naiwnej', code: PY_MEASURES, note: 'Wydruk: `A MAE 6.50 MAPE 31.0% względem naiwnej 1.00`, `B MAE 2.33 MAPE 17.8% względem naiwnej 0.36`, `C MAE 6.50 MAPE 7.7% względem naiwnej 1.00`. Gotowe funkcje: sklearn.metrics.mean_absolute_error i mean_absolute_percentage_error (ta zwraca ułamek, nie procent).' },
    { title: 'Kroczące okno, porównanie dzień po dniu i pokrycie', code: PY_ROLLING, note: 'Wydruk: `MAE A 7.86, MAE B 5.53`, `średnia różnica 2.34, t = 12.9, p = 4.7e-13`, `pokrycie pasa A: 90.8%`. Test t na dobowych średnich zakłada prawie niezależne doby; wersji Diebolda–Mariano z poprawką Neweya–Westa statsmodels nie ma gotowej.' },
  ],
  sql: [
    { title: 'Miary i pokrycie dla każdej metody', code: SQL_MEASURES, note: 'AVG pomija NULL z SAFE_DIVIDE, więc godziny z zerem znikają z MAPE po cichu: zgłoś ich liczbę w raporcie.' },
    { title: 'Różnica dziennego MAE A − B', code: SQL_DAILY, note: 'Średnia i odchylenie tej kolumny dają błąd średniej i z dla porównania dzień po dniu.' },
  ],
  links: [
    { label: 'Prognozowanie metryk', lessonId: '14.22' },
    { label: 'Prognoza z pasem', lessonId: '10.5' },
    { label: 'Przeuczenie i walidacja krzyżowa', lessonId: '9.13' },
    { label: 'Przeciek danych i uczciwa ocena modelu', lessonId: '14.16' },
    { label: 'Przedział predykcji', lessonId: '6.14' },
    { label: 'Autokorelacja', lessonId: '10.2' },
    { label: 'Co uśredniać: czasy klatek, nie FPS', lessonId: '12.8' },
    { label: 'Planowanie obciążenia serwerów', lessonId: '14.24' },
  ],
};
