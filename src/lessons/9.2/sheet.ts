/**
 * Ściąga 9.2: wzory słowne, symbole, PL–EN, Python (numpy uruchomiony; statsmodels — ta sama analiza), BigQuery.
 */
import type { Sheet } from '../../engine/types';

export const sheet: Sheet = {
  words: [
    { name: 'reszta', formula: 'czas klatki − przewidywanie modelu', note: 'Dodatnia: model zaniżył. Ujemna: zawyżył. Reszty prostej sumują się do zera.' },
    { name: 'całkowita suma kwadratów', formula: 'suma (y − średnia y)²', note: 'Ile rozrzutu jest na starcie, w modelu „bez x” (sama średnia).' },
    { name: 'suma kwadratów reszt', formula: 'suma reszt²', note: 'Ile rozrzutu zostało po dopasowaniu.' },
    { name: 'R²', formula: '1 − suma kwadratów reszt / całkowita suma kwadratów', note: 'Część rozrzutu wokół średniej, która zniknęła. Od 0 do 1 na danych, na których dopasowano prostą z przesunięciem; na nowych danych (np. `r2_score` z części odłożonej w BQML) może być ujemne — model przewiduje wtedy gorzej niż sama średnia, to nie błąd obliczeń. Pięć sesji: 1 − 5,55 / 20 = 0,7225.' },
    { name: 'R² przy jednej kolumnie x', formula: 'korelacja²', note: '0,85 × 0,85 = 0,7225.' },
    { name: 'odchylenie reszt', formula: 'odchylenie y × √(1 − R²)', note: 'To samo co √(suma kwadratów reszt / liczba). Przy R² = 0,49 typowy błąd maleje tylko o ok. 29%.' },
  ],
  symbols: [
    { tex: 'e_i = y_i - \\hat y_i', words: 'reszta: wartość minus przewidywanie' },
    { tex: 'R^2 = 1 - \\frac{\\sum e_i^2}{\\sum (y_i-\\bar y)^2}', words: 'R² = 1 − suma kwadratów reszt / suma kwadratów odstępów od średniej' },
    { tex: 'R^2 = r^2', words: 'dla jednej zmiennej: kwadrat korelacji' },
  ],
  english: [
    { pl: 'reszta', en: 'residual' },
    { pl: 'suma kwadratów reszt', en: 'residual sum of squares (RSS, SSR)' },
    { pl: 'całkowita suma kwadratów', en: 'total sum of squares (TSS)' },
    { pl: 'R²', en: 'coefficient of determination' },
    { pl: 'wykres reszt', en: 'residual plot' },
    { pl: 'odchylenie reszt', en: 'residual standard deviation (residual standard error)' },
  ],
  python: [
    {
      title: 'Reszty, sumy kwadratów i R² ręcznie (Arena)',
      code:
        'import numpy as np\n\n' +
        'awatary = np.arange(5, 63, 3)\n' +
        'czas_ms = np.array([9.4, 10.3, 11.2, 11.3, 11.0, 11.7, 12.3, 13.3, 13.7, 13.5,\n' +
        '                    14.4, 15.4, 16.4, 17.7, 17.9, 20.0, 21.5, 22.8, 23.7, 26.4])\n\n' +
        'nachylenie, przesuniecie = np.polyfit(awatary, czas_ms, 1)\n' +
        'reszty = czas_ms - (przesuniecie + nachylenie * awatary)\n' +
        'calkowita = ((czas_ms - czas_ms.mean()) ** 2).sum()\n' +
        'zostalo = (reszty ** 2).sum()\n' +
        'r2 = 1 - zostalo / calkowita\n' +
        'print(round(calkowita, 1), round(zostalo, 1), round(r2, 3))\n' +
        'print("".join("+" if r > 0 else "-" for r in reszty))\n' +
        'print(round(np.sqrt(zostalo / len(reszty)), 2))   # odchylenie reszt (przez liczbę)',
      note: 'Wydruk: `464.8 33.2 0.929`, potem `++++------------++++` (łuk), potem `1.29`.',
    },
    {
      title: 'To samo w statsmodels, z wykresem reszt i krzywizną',
      code:
        'import numpy as np\n' +
        'import matplotlib.pyplot as plt\n' +
        'import statsmodels.formula.api as smf\n\n' +
        '# df: kolumny awatary, czas_klatki_ms (jeden wiersz na sesję)\n' +
        'fit = smf.ols("czas_klatki_ms ~ awatary", df).fit()\n' +
        'print(fit.rsquared)               # R²\n' +
        'print(np.sqrt(fit.mse_resid))     # odchylenie reszt przez (liczba - 2)\n' +
        'plt.scatter(df.awatary, fit.resid)\n' +
        'plt.axhline(0)\n' +
        'plt.show()                        # wykres reszt\n\n' +
        'krzywa = smf.ols("czas_klatki_ms ~ awatary + I(awatary**2)", df).fit()\n' +
        'print(krzywa.rsquared)',
      note: 'Na danych Areny: R² 0,929, odchylenie reszt 1,36 ms (przez liczbę − 2; lekcja dzieli przez liczbę i dostaje 1,29 — przy kilkuset sesjach różnicy nie widać), krzywa 0,991. `fit.resid` to reszty, `fit.fittedvalues` — przewidywania.',
    },
  ],
  sql: [
    {
      title: 'Model w BigQuery ML: R² i reszty',
      code:
        'CREATE OR REPLACE MODEL `projekt.stacja.model_obiekty`\n' +
        "OPTIONS (model_type = 'linear_reg', input_label_cols = ['sredni_czas_klatki_ms']) AS\n" +
        'SELECT obiekty, sredni_czas_klatki_ms\n' +
        'FROM `projekt.stacja.sesje`\n' +
        "WHERE strefa = 'galeria';\n\n" +
        '-- R² i średni kwadrat reszty\n' +
        'SELECT r2_score, mean_squared_error\n' +
        'FROM ML.EVALUATE(MODEL `projekt.stacja.model_obiekty`);\n\n' +
        '-- reszty do wykresu reszt\n' +
        'SELECT obiekty, sredni_czas_klatki_ms - predicted_sredni_czas_klatki_ms AS reszta\n' +
        'FROM ML.PREDICT(MODEL `projekt.stacja.model_obiekty`,\n' +
        "  (SELECT obiekty, sredni_czas_klatki_ms FROM `projekt.stacja.sesje` WHERE strefa = 'galeria'));",
      note: 'Zakładamy kolumnę `obiekty` (średnia liczba obiektów w kadrze w sesji). `ML.EVALUATE` bez danych liczy miary na części odłożonej przy uczeniu, więc R² może się różnić od R² na wszystkich sesjach, a nawet wyjść ujemne, gdy na odłożonych sesjach prosta przewiduje gorzej niż średnia.',
    },
    {
      title: 'R² prostej bez BQML',
      code:
        'SELECT\n' +
        '  COUNT(DISTINCT sesja_id) AS liczba_sesji,\n' +
        '  POW(CORR(obiekty, sredni_czas_klatki_ms), 2) AS r2\n' +
        'FROM `projekt.stacja.sesje`\n' +
        "WHERE strefa = 'galeria'\n" +
        '  AND obiekty IS NOT NULL AND sredni_czas_klatki_ms IS NOT NULL;',
      note: 'Przy jednej kolumnie x R² to kwadrat korelacji. `CORR` pomija wiersze z NULL w którejkolwiek kolumnie; warunek w `WHERE` sprawia, że liczba sesji dotyczy tych samych wierszy, z których policzono R².',
    },
  ],
  links: [
    { label: 'Regresja liniowa', lessonId: '9.1' },
    { label: 'Niepewność w regresji', lessonId: '9.3' },
    { label: 'Diagnostyka: lejek i punkty wpływowe', lessonId: '9.5' },
    { label: 'Wygładzanie', lessonId: '9.12' },
    { label: 'Przeuczenie i walidacja krzyżowa', lessonId: '9.13' },
    { label: 'Suma kwadratów i analiza wariancji', lessonId: '8.D1' },
    { label: 'Reszty w czasie', lessonId: '8.G3' },
    { label: 'Wielkość efektu', lessonId: '7.5' },
  ],
};
