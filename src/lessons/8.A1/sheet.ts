/**
 * Lekcja 8.A1 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich (norma, odchylenie, nazwy tabel) to dane przykładu.
 * Wydruki w notach pochodzą z uruchomienia kodu (Python 3, numpy, scipy).
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'błąd standardowy', formula: 'znane odchylenie / pierwiastek z liczby sesji', note: 'Szerokość dzwonu średnich. Znane odchylenie pochodzi z zewnątrz (historia, specyfikacja), nie z badanych sesji.' },
    { name: 'z', formula: '(średnia − wartość odniesienia) / błąd standardowy', note: 'Ile szerokości dzwonu średnich dzieli średnią od normy.' },
    { name: 'p dwustronne', formula: '2 × szansa dzwonu powyżej |z|', note: 'Jednostronnie: sama szansa dzwonu powyżej z (strona wybrana przed danymi).' },
    { name: 'przedział 95%', formula: 'średnia ± 1,96 × błąd standardowy', note: 'Zapis „±” znaczy: od średnia − margines do średnia + margines.' },
    { name: 'd Cohena', formula: '(średnia − wartość odniesienia) / znane odchylenie', note: 'Różnica w skali rozrzutu pojedynczych sesji.' },
  ],
  symbols: [
    { tex: 'z = \\dfrac{\\bar x - \\mu_0}{\\sigma / \\sqrt{n}}', words: 'z = (średnia − wartość odniesienia) / (znane odchylenie / pierwiastek z liczby sesji); x̄ — średnia z próby, μ₀ — wartość odniesienia, σ — znane odchylenie, n — liczba sesji' },
    { tex: 'p = 2 \\cdot (1 - \\Phi(|z|))', words: 'p = 2 × szansa dzwonu powyżej |z|; Φ — część dzwonu standardowego na lewo od danej liczby' },
  ],
  english: [
    { pl: 'test z', en: 'z-test' },
    { pl: 'wartość odniesienia', en: 'reference value (null value)' },
    { pl: 'rozkład zerowy', en: 'null distribution' },
    { pl: 'znany rozrzut', en: 'known variance' },
    { pl: 'błąd standardowy', en: 'standard error' },
  ],
  python: [
    {
      title: 'Test z dla jednej średniej (znane odchylenie)',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'czas_ms = np.array([11.2, 12.1, 12.8, 13.1, 13.3, 13.5, 14.1, 15.6, 15.8])',
        'odniesienie, sigma = 12.5, 1.5',
        'blad = sigma / np.sqrt(len(czas_ms))',
        'z = (czas_ms.mean() - odniesienie) / blad',
        'p = 2 * stats.norm.sf(abs(z))',
        'print(round(blad, 2), round(z, 2), round(p, 4))  # 0.5 2.0 0.0455',
        'print(np.round(stats.norm.interval(0.95, loc=czas_ms.mean(), scale=blad), 2))  # [12.52 14.48]',
      ].join('\n'),
      note: 'Wydruk (w komentarzach): błąd standardowy 0,5 ms, z = 2, p = 0,0455, przedział 12,52 … 14,48 ms. `statsmodels.stats.weightstats.ztest` liczy odchylenie z próby, więc to już nie „znany rozrzut”.',
    },
    {
      title: 'Odpowiednik symulacyjny: 100 000 światów bez efektu',
      code: [
        'rng = np.random.default_rng(1)',
        'srednie = rng.normal(12.5, 1.5, (100_000, 9)).mean(axis=1)',
        'print(np.mean(abs(srednie - 12.5) >= abs(czas_ms.mean() - 12.5)))  # 0.04646',
      ].join('\n'),
      note: 'Wydruk przy ziarnie 1 (w komentarzu): odsetek 0,04646, obok rachunku 0,0455. Inne ziarno daje wynik o kilka tysięcznych inny.',
    },
  ],
  sql: [
    {
      title: 'Liczba sesji, średnia i z dla Holu (p policz w Pythonie: scipy.stats.norm.sf)',
      code: [
        'SELECT',
        '  COUNT(sredni_czas_klatki_ms) AS n,',
        '  AVG(sredni_czas_klatki_ms) AS srednia_ms,',
        '  (AVG(sredni_czas_klatki_ms) - 12.5) / (1.5 / SQRT(COUNT(sredni_czas_klatki_ms))) AS z',
        'FROM `projekt.stacja.sesje`',
        "WHERE strefa = 'hol'",
        '  AND klasa_sprzetu = 1  -- 0 słaby, 1 średni, 2 mocny',
        "  AND build = '1.5'",
      ].join('\n'),
      note: 'Jednostką jest wiersz tabeli `sesje` (jedna sesja), nie wiersz tabeli `klatki`. BigQuery nie ma dystrybuanty dzwonu, więc wartość p liczymy z z w Pythonie.',
    },
  ],
  links: [
    { label: 'Wynik z', lessonId: '1.9' },
    { label: 'Rozkład normalny', lessonId: '3.9' },
    { label: 'Błąd standardowy', lessonId: '6.2' },
    { label: 'Dzwon średnich', lessonId: '6.3' },
    { label: 'Wartość p', lessonId: '7.2' },
    { label: 'Miara testowa i granica odrzucenia', lessonId: '7.3' },
    { label: 'Jedna czy dwie strony', lessonId: '7.4' },
    { label: 'Test a przedział', lessonId: '7.6' },
    { label: 'Rozrzut z próby (test t dla jednej próby)', lessonId: '8.A2' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
  ],
};
