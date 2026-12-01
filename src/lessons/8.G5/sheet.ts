/**
 * Lekcja 8.G5 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python (numpy, scipy) uruchomiony; liczby to dane z kroków (szereg B: liczba aktywnych graczy, 60 dni).
 */
import { fmtFixed, fmtPct } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { ALPHA, KPSS_CRITICAL_TREND, KPSS_LEVELS, SERIES_A, SERIES_B, analyse } from './model';
import { levelText } from './scene';

const b = analyse(SERIES_B);
const crit5 = fmtFixed(b.critical[1], 2);
const a = analyse(SERIES_A);
const kc = (v: number): string => fmtFixed(v, 3);

export const sheet: CardSheetSpec = {
  words: [
    { name: 'zmiana dziś (ADF)', formula: 'γ × (poziom wczoraj) + stała (+ kilka ostatnich zmian)', note: 'Regresja, z której bierze się γ; szereg błądzący ma γ = 0.' },
    { name: 'γ', formula: 'suma (odchylenie poziomu wczoraj od średniej × zmiana dziś) / suma kwadratów tych odchyleń', note: `Ile wychylenia wraca następnego dnia: −γ (np. γ = ${fmtFixed(a.gamma, 3)} → ${fmtPct(-a.gamma)}).` },
    { name: 'tau', formula: 'γ / błąd γ', note: `Porównaj z tablicą Dickeya–Fullera, nie z rozkładem t. Świat bez efektu: γ = 0 (szereg błądzi). Tau mniejsze od granicy (przy ${b.n} dniach ${fmtPct(ALPHA)}: ${crit5}) odrzuca błądzenie.` },
    { name: 'narastające sumy', formula: 'narastająca suma po dniach z (wartość − średnia całego szeregu)', note: 'Dla szeregu ze stałym poziomem kręcą się przy zerze, dla błądzącego robią wielki łuk.' },
    { name: 'η', formula: 'suma kwadratów narastających sum / (liczba dni × liczba dni × wariancja długookresowa)', note: `Świat bez efektu: szereg ma stały poziom. Duże η odrzuca stały poziom (granica ${fmtPct(ALPHA)}: ${kc(b.kpssCritical[1])} ze stałą, ${kc(KPSS_CRITICAL_TREND[1])} ze stałą i trendem).` },
    { name: 'wariancja długookresowa', formula: 'zwykła wariancja + ważone iloczyny odchyleń oddalonych o 1 … L dni', note: `Poprawka na pamięć szeregu (zob. 8.G2); wagi malejące liniowo, L = ${b.kpssLags} przy ${b.n} dniach.` },
    { name: 'dwa testy razem', formula: 'ADF odrzuca i KPSS nie → stały poziom; ADF nie i KPSS odrzuca → brak stałego poziomu (błądzenie, trend albo skok); oba odrzucają → sprzeczne sygnały, obejrzyj wykres; żaden → za mało danych', note: 'Tabela 2 × 2: czytaj oba testy razem, nigdy jeden.' },
  ],
  symbols: [
    { tex: '\\Delta y_t = y_t - y_{t-1}', words: 'zmiana dziś = wartość dziś − wartość wczoraj' },
    { tex: '\\Delta y_t = \\alpha + \\gamma\\, y_{t-1} + \\sum_i \\delta_i\\, \\Delta y_{t-i} + \\varepsilon_t', words: 'regresja ADF: alfa — stała, gamma — reakcja zmiany na poziom wczoraj, delta — wpływ ostatnich zmian, epsilon — reszta' },
    { tex: 'H_0:\\ \\gamma = 0', words: 'hipoteza zerowa ADF: szereg błądzi (pierwiastek jednostkowy)' },
    { tex: '\\eta = \\dfrac{\\sum_t S_t^2}{n^2\\,\\hat{\\sigma}^2_{LR}},\\quad S_t = \\sum_{i \\le t} (y_i - \\bar{y})', words: 'KPSS: S_t — narastająca suma odchyleń od średniej, n — liczba dni, sigma²_LR — wariancja długookresowa' },
  ],
  english: [
    { pl: 'szereg stacjonarny', en: 'stationary series' },
    { pl: 'szereg błądzący', en: 'unit-root (non-stationary, random-walk) series' },
    { pl: 'test ADF', en: 'augmented Dickey–Fuller test' },
    { pl: 'test KPSS', en: 'Kwiatkowski–Phillips–Schmidt–Shin test' },
    { pl: 'wariancja długookresowa', en: 'long-run variance' },
    { pl: 'suma skumulowana (narastająca suma odchyleń)', en: 'cumulative sum' },
  ],
  python: [
    {
      title: 'Prosty Dickey–Fuller w numpy i scipy: γ i tau',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'gracze = np.array([393, 371, 397, 398, 386, 384, 378, 377, 391, 379,',
        '                   377, 367, 373, 365, 371, 360, 335, 344, 359, 343,',
        '                   353, 342, 335, 336, 332, 317, 323, 313, 317, 302,',
        '                   281, 287, 283, 278, 288, 283, 283, 290, 308, 299,',
        '                   305, 303, 304, 296, 301, 275, 273, 276, 263, 257,',
        '                   267, 271, 265, 250, 256, 241, 236, 254, 271, 244])',
        '',
        'wczoraj = gracze[:-1]',
        'zmiana = np.diff(gracze)',
        'fit = stats.linregress(wczoraj, zmiana)',
        'tau = fit.slope / fit.stderr',
        'print(round(fit.slope, 3), round(fit.stderr, 4), round(tau, 2))',
      ].join('\n'),
      note: 'Wydruk: `-0.033 0.0327 -1.01` (γ, błąd γ, tau). Wartość p bierz z tablicy Dickeya–Fullera albo z symulacji (następny fragment), nie z rozkładu t.',
    },
    {
      title: 'Wartość p z symulacji błądzeń losowych (ciąg dalszy)',
      code: [
        'rng = np.random.default_rng(1)',
        '',
        '',
        'def tau_bladzenia(n):',
        '    y = np.cumsum(rng.standard_normal(n))',
        '    f = stats.linregress(y[:-1], np.diff(y))',
        '    return f.slope / f.stderr',
        '',
        '',
        'taus = np.array([tau_bladzenia(len(gracze)) for _ in range(5000)])',
        'print(round((taus <= tau).mean(), 2))',
      ].join('\n'),
      note: `Wydruk: \`0.75\`. Szansa, że szereg błądzący da tau nie większe niż nasze; przy innym ziarnie wynik waha się o ok. 0,01 wokół wartości z tablicy z karty (${fmtFixed(b.adfP, 2)}).`,
    },
    {
      title: 'KPSS ręcznie: η z narastających sum (ciąg dalszy)',
      code: [
        'def kpss_eta(x, lags):',
        '    e = x - x.mean()',
        '    S = np.cumsum(e)',
        '    n = len(x)',
        '    lr = (e @ e + 2 * sum((1 - l / (lags + 1)) * (e[l:] @ e[:-l]) for l in range(1, lags + 1))) / n',
        '    return (S @ S) / (n**2 * lr)',
        '',
        '',
        'print(round(kpss_eta(gracze.astype(float), 11), 3))',
      ].join('\n'),
      note: `Wydruk: \`0.598\`. ${b.kpssLags} opóźnień to ⌈12 × (${b.n} / 100)^(1/4)⌉; wartość p z tablicy KPSS (granice ${KPSS_LEVELS.map(levelText).join(', ')} dla stałej: ${b.kpssCritical.map(kc).join('; ')}).`,
    },
    {
      title: 'Gotowe testy w statsmodels (pakiet poza standardową instalacją)',
      code: [
        'from statsmodels.tsa.stattools import adfuller, kpss',
        '',
        "tau, p, *_ = adfuller(gracze, maxlag=3, regression='c', autolag=None)",
        "eta, p_kpss, *_ = kpss(gracze, regression='c', nlags='legacy')",
        "# regression='ct' — wersja ze stałą i trendem (dla obu testów)",
      ].join('\n'),
      note: 'Nie uruchamiano tu (brak pakietu w środowisku). `autolag=None` i `maxlag=3` dają wersję rozszerzoną jak w karcie; bez nich statsmodels sam wybiera liczbę opóźnionych zmian.',
    },
  ],
  sql: [
    {
      title: 'γ z zapytania: liczba aktywnych graczy dziennie (test policz w Pythonie)',
      code: [
        'WITH dzienne AS (',
        '  SELECT dzien, COUNT(DISTINCT uzytkownik) AS aktywni',
        '  FROM `projekt.stacja.sesje`',
        '  GROUP BY dzien',
        '), d AS (',
        '  SELECT dzien,',
        '         aktywni - LAG(aktywni) OVER (ORDER BY dzien) AS zmiana,',
        '         LAG(aktywni) OVER (ORDER BY dzien) AS wczoraj',
        '  FROM dzienne',
        ')',
        'SELECT COVAR_SAMP(wczoraj, zmiana) / VAR_SAMP(wczoraj) AS gamma',
        'FROM d',
        'WHERE zmiana IS NOT NULL;',
      ].join('\n'),
      note: 'To samo γ co w karcie: kowariancja poziomu wczoraj ze zmianą dziś podzielona przez wariancję poziomu wczoraj. Dni bez żadnej sesji trzeba najpierw dopisać (zero graczy), inaczej `LAG` zestawi niesąsiednie dni. Tablicę Dickeya–Fullera i KPSS policz w Pythonie.',
    },
  ],
  links: [
    { label: 'Błądzenie losowe i łańcuchy Markowa', lessonId: '2.16' },
    { label: 'Test autokorelacji i test Ljunga–Boxa', lessonId: '8.G2' },
    { label: 'Testy punktu zmiany: CUSUM i Pettitta', lessonId: '8.G6' },
    { label: 'Dwa rodzaje błędów i moc', lessonId: '7.3' },
    { label: 'Testy równoważności i „nie gorzej niż”', lessonId: '7.12' },
    { label: 'Stacjonarność i różnicowanie', lessonId: '10.4' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
    { label: 'Różnica w różnicach', lessonId: '11.8' },
  ],
};
