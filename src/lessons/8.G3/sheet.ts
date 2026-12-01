/**
 * Lekcja 8.G3 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich (dane minut, nazwy tabel) to dane przykładu.
 */
import { fmtFixed } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { DW_LOWER, DW_UPPER, FRAME_MS, N, PLAYERS, dwTest, fitLine, lessonData } from './model';

const rows = (xs: readonly number[], indent = '    '): string => {
  const lines: string[] = [];
  for (let i = 0; i < xs.length; i += 10) lines.push(`${indent}${xs.slice(i, i + 10).join(', ')},`);
  return lines.join('\n');
};

const data = lessonData();
const dw = dwTest(data).statistic;
const slope = fitLine(data.players, data.ms).slope;

export const sheet: CardSheetSpec = {
  words: [
    { name: 'reszta', formula: 'czas klatki − (przesunięcie + nachylenie × gracze)', note: 'Odległość punktu od prostej, w ms.' },
    { name: 'DW', formula: 'suma kwadratów (reszta w minucie t − reszta w minucie t − 1) / suma kwadratów reszt', note: 'Wiersze muszą iść w kolejności czasu. Liczba od 0 do 4: ok. 2 to brak pamięci, blisko 0 silna pamięć dodatnia, blisko 4 naprzemienność.' },
    { name: 'DW (przybliżenie)', formula: '2 × (1 − autokorelacja reszt przy opóźnieniu 1)', note: 'Dobre przy wielu punktach; przy kilku brzegi szeregu ważą za dużo.' },
    {
      name: 'odczyt z tablicy',
      formula: `poniżej dolnej granicy: pamięć dodatnia; między granicami: brak rozstrzygnięcia; od górnej granicy do (4 − górna): brak dowodu pamięci; powyżej (4 − dolna): naprzemienność (dla ${N} punktów i jednej cechy: ${fmtFixed(DW_LOWER, 2)} i ${fmtFixed(DW_UPPER, 2)})`,
      note: 'Granice zależą od liczby punktów i liczby cech; tablice Savina–White’a.',
    },
    { name: 'przedział nachylenia z pamięcią', formula: 'nachylenie ± mnożnik × margines ze wzoru', note: 'Mnożnik (rozrzut nachylenia między światami / błąd ze wzoru) zna się tylko z symulacji lub z metod odpornych na autokorelację.' },
  ],
  symbols: [
    { tex: 'e_t = y_t - (b_0 + b_1 x_t)', words: 'e_t — reszta w chwili t; y_t — czas klatki; x_t — liczba graczy; b₀ — przesunięcie; b₁ — nachylenie' },
    { tex: 'd = \\dfrac{\\sum_{t=2}^{n} (e_t - e_{t-1})^2}{\\sum_{t=1}^{n} e_t^2}', words: 'd (czyli DW) = suma kwadratów zmian reszt od t = 2 do n / suma kwadratów wszystkich reszt' },
    { tex: 'd_L,\\; d_U', words: 'd_L i d_U — dolna i górna granica z tablicy (lower, upper)' },
  ],
  english: [
    { pl: 'statystyka Durbina–Watsona', en: 'Durbin–Watson statistic' },
    { pl: 'reszty', en: 'residuals' },
    { pl: 'autokorelacja reszt', en: 'residual autocorrelation' },
    { pl: 'dolna i górna granica tablicy', en: 'lower and upper bound (d_L, d_U)' },
    { pl: 'błędy standardowe odporne na autokorelację', en: 'HAC (Newey–West) standard errors' },
  ],
  python: [
    {
      title: 'DW z regresji w scipy i numpy',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'gracze = np.array([',
        rows(PLAYERS),
        '])',
        'czas_klatki = np.array([',
        rows(FRAME_MS),
        '])  # wiersze w kolejności minut!',
        '',
        'res = stats.linregress(gracze, czas_klatki)',
        'e = czas_klatki - (res.intercept + res.slope * gracze)',
        'dw = np.sum(np.diff(e) ** 2) / np.sum(e ** 2)',
        'print(round(res.slope, 3), round(dw, 3))',
      ].join('\n'),
      note: `Wydruk: \`${slope.toFixed(3)} ${dw.toFixed(3)}\` (nachylenie i DW). Gdy dane przychodzą z tabeli, najpierw posortuj je po minucie (sort_values) — DW liczy sąsiadów w czasie.`,
    },
    {
      title: 'DW i błędy odporne na autokorelację w statsmodels',
      code: [
        'import statsmodels.api as sm',
        'from statsmodels.stats.stattools import durbin_watson',
        '',
        'model = sm.OLS(czas_klatki, sm.add_constant(gracze))',
        'zwykly = model.fit()',
        'print(durbin_watson(zwykly.resid))',
        "odporny = model.fit(cov_type='HAC', cov_kwds={'maxlags': 5})",
        'print(odporny.conf_int())',
      ].join('\n'),
      note: 'Pakiet statsmodels nie wchodzi w standardową instalację Pythona. `durbin_watson` daje tę samą liczbę co wzór powyżej; `HAC` to błędy standardowe Newey–Westa, uczciwsze przy pamięci reszt (`maxlags` dobierz do długości pamięci).',
    },
  ],
  sql: [
    {
      title: 'DW reszt prostej: liczba graczy i średni czas klatki w każdej minucie Areny',
      code: [
        'WITH m AS (',
        '  SELECT TIMESTAMP_TRUNC(czas, MINUTE) AS minuta,',
        '         COUNT(DISTINCT sesja_id) AS x,  -- gracze w minucie = aktywne sesje (gracz ma naraz jedną sesję)',
        '         AVG(czas_klatki_ms) AS y',
        '  FROM `projekt.stacja.klatki`',
        "  WHERE strefa = 'arena'",
        "    AND czas >= TIMESTAMP('2026-05-12 18:00:00') AND czas < TIMESTAMP('2026-05-12 18:40:00')",
        '  GROUP BY minuta',
        '), f AS (',
        '  SELECT COVAR_SAMP(x, y) / VAR_SAMP(x) AS b,',
        '         AVG(y) - COVAR_SAMP(x, y) / VAR_SAMP(x) * AVG(x) AS a',
        '  FROM m',
        '), r AS (',
        '  SELECT minuta, y - (a + b * x) AS e FROM m, f',
        '), d AS (',
        '  SELECT e, LAG(e) OVER (ORDER BY minuta) AS poprz FROM r',
        ')',
        'SELECT SUM(POW(e - poprz, 2)) / (SELECT SUM(e * e) FROM r) AS dw',
        'FROM d',
      ].join('\n'),
      note: 'Pierwszy wiersz nie ma poprzednika (`LAG` daje NULL), więc `SUM` go pomija. Minuty bez żadnej klatki wypadają z szeregu; sprawdź, czy w oknie nie ma dziur.',
    },
  ],
  links: [
    { label: 'Test autokorelacji i test Ljunga–Boxa', lessonId: '8.G2' },
    { label: 'Regresja liniowa', lessonId: '9.1' },
    { label: 'Reszty i R²', lessonId: '9.2' },
    { label: 'Niepewność w regresji', lessonId: '9.3' },
    { label: 'Bootstrap dla danych zależnych', lessonId: '6.9' },
    { label: 'Próbkowanie w czasie: częstość i aliasing', lessonId: '5.13' },
    { label: 'Próbkowanie okresowe a zdarzeniowe', lessonId: '5.16' },
    { label: 'Autokorelacja', lessonId: '10.2' },
  ],
};
