/**
 * Lekcja 8.E3 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python uruchomiony na danych lekcji (wydruki w `note`); SQL to przykład do skopiowania.
 */
import { fmtFixed, fmtNum, fmtPct } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { AD_LIMIT, ALPHA, weightAt } from './model';

const LOADS_PY = [
  'czasy = np.array([1.7, 1.7, 2.4, 2.4, 2.5, 2.5, 2.5, 2.6, 2.8, 2.9, 2.9, 3.0, 3.1, 3.2, 3.2, 3.2, 3.3, 3.6, 3.8, 3.9,',
  '                  4.0, 4.0, 4.1, 4.3, 4.3, 4.6, 4.6, 4.9, 5.0, 5.2, 5.7, 6.2, 6.2, 6.8, 7.6, 8.6, 9.3, 11.0, 13.1, 13.7])',
];

export const sheet: CardSheetSpec = {
  words: [
    { name: 'poziom dystrybuanty wartości', formula: 'odsetek rozkładu ze specyfikacji, który leży poniżej tej wartości', note: 'Przeliczamy każdy czas na liczbę od 0 do 1; A² liczy się już tylko na tych poziomach.' },
    { name: 'waga', formula: '1 / (poziom dystrybuanty × (1 − poziom dystrybuanty))', note: `W medianie ${fmtNum(weightAt(0.5), 1)}, przy ${fmtPct(0.9)} ${fmtNum(weightAt(0.9), 1)}, przy ${fmtPct(0.99)} ${fmtNum(weightAt(0.99), 1)}.` },
    { name: 'A² (z pola)', formula: 'liczba danych × pole pod (odstęp schodków od krzywej)² × waga', note: 'Pole liczone wzdłuż osi poziomu dystrybuanty, od 0 do 1.' },
    { name: 'A² (wzór roboczy)', formula: '−liczba danych − (1 / liczba danych) × suma po i z (2i − 1) × [ln(poziom i-tego od dołu) + ln(1 − poziom i-tego od góry)]', note: 'ln to logarytm naturalny; poziomy posortowane rosnąco, a „i-ty od góry” to ostatni, przedostatni itd.' },
    { name: 'granica dla rozkładu ustalonego z góry', formula: `ok. ${fmtFixed(AD_LIMIT, 2)} przy poziomie ${fmtPct(ALPHA)} (prawie niezależna od liczby danych)`, note: 'Wartość p z symulacji albo ze wzoru granicznego. Przy parametrach z tych samych danych ta granica jest za łagodna.' },
  ],
  symbols: [
    { tex: 'A^2 = n \\int \\dfrac{(F_n(x) - F(x))^2}{F(x)\\,(1 - F(x))}\\, dF(x)', words: 'A² = liczba danych × pole pod (odstęp schodków od krzywej)² podzielonym przez poziom × (1 − poziom); F — krzywa specyfikacji, Fₙ — schodki danych; ∫ … dF to pole liczone wzdłuż osi poziomu dystrybuanty' },
    { tex: 'u_i = F(x_{(i)})', words: 'poziom dystrybuanty i-tej od dołu wartości (x₍ᵢ₎ to i-ta najmniejsza wartość)' },
    { tex: 'A^2 = -n - \\dfrac{1}{n}\\sum_{i=1}^{n}(2i-1)\\left[\\ln u_i + \\ln(1-u_{n+1-i})\\right]', words: 'wzór roboczy: n — liczba danych, u₍ₙ₊₁₋ᵢ₎ — poziom wartości z drugiego końca listy' },
  ],
  english: [
    { pl: 'test Andersona–Darlinga', en: 'Anderson–Darling test' },
    { pl: 'waga ogonów', en: 'tail weighting' },
    { pl: 'rozkład ustalony z góry', en: 'fully specified distribution' },
    { pl: 'poziom dystrybuanty', en: 'cumulative probability level' },
  ],
  python: [
    {
      title: 'Anderson–Darling dla rozkładu ustalonego z góry (scipy, p z symulacji)',
      code: ['import numpy as np', 'from scipy import stats', '', ...LOADS_PY, '', '# mediana 3,5 s = scale, rozrzut logarytmów 0,4 = s, położenie loc = 0',
        'res = stats.goodness_of_fit(stats.lognorm, czasy, known_params={\'s\': 0.4, \'scale\': 3.5, \'loc\': 0},', "                            statistic='ad', n_mc_samples=10_000, random_state=1)", 'print(round(res.statistic, 3), round(res.pvalue, 3))  # 3.216 0.024'].join('\n'),
      note: 'Statystyka jest dokładna, wartość p pochodzi z symulacji i zmienia się o tysięczne z ziarnem (wydruk w komentarzu). Dla normalności z parametrami z danych służy `stats.anderson(x, \'norm\')` (zob. 8.E4).',
    },
    {
      title: 'A² wzorem roboczym i KS dla porównania',
      code: ['import numpy as np', 'from scipy import stats', '', ...LOADS_PY, '', 'rozklad = stats.lognorm(s=0.4, scale=3.5)', 'u = np.sort(rozklad.cdf(czasy))   # poziomy dystrybuanty, rosnąco', 'n = len(u)', 'i = np.arange(1, n + 1)',
        'a2 = -n - ((2 * i - 1) * (np.log(u) + np.log(1 - u[::-1]))).sum() / n', 'print(round(a2, 3))  # 3.216', 'ks = stats.ks_1samp(czasy, rozklad.cdf)', 'print(round(ks.statistic, 3), round(ks.pvalue, 2))  # 0.149 0.31'].join('\n'),
      note: 'Wydruki w komentarzach. `u[::-1]` to ta sama lista od końca, czyli „i-ty od góry”.',
    },
    {
      title: 'Gdy wiadomo z góry, że chodzi o ogon: test dwumianowy',
      code: ['import numpy as np', 'from scipy import stats', '', ...LOADS_PY, '', 'p99 = stats.lognorm(s=0.4, scale=3.5).ppf(0.99)', 'ponad = int((czasy > p99).sum())', 'print(round(p99, 2), ponad, len(czasy))  # 8.88 4 40',
        "print(round(stats.binomtest(ponad, len(czasy), 0.01, alternative='greater').pvalue, 5))  # 0.00069"].join('\n'),
      note: 'Wąskie pytanie („czy ponad p99 jest więcej niż 1%?”) ma większą moc niż test ogólny (zob. 8.A5).',
    },
  ],
  sql: [
    {
      title: 'Dane do testu: jedno ładowanie na sesję (A² i p licz w Pythonie)',
      code: ['SELECT sesja_id, ANY_VALUE(czas_ladowania_s) AS x', 'FROM `projekt.stacja.ladowania`', "WHERE strefa = 'taras' AND build = '1.6'", 'GROUP BY sesja_id;'].join('\n'),
      note: 'BigQuery nie ma gotowej dystrybuanty rozkładu logarytmiczno-normalnego, więc poziomy dystrybuanty, A² i wartość p policz w Pythonie na wyniku tego zapytania.',
    },
    {
      title: 'Szybki sprawdzian ogona: odsetek ponad p99 kontra 0,01',
      code: [
        'WITH ladowania_sesji AS (',
        '  SELECT sesja_id, ANY_VALUE(czas_ladowania_s) AS x',
        '  FROM `projekt.stacja.ladowania`',
        "  WHERE strefa = 'taras' AND build = '1.6'",
        '  GROUP BY sesja_id',
        ')',
        'SELECT',
        '  COUNT(x) AS n,',
        '  COUNTIF(x > 8.88) AS ponad_p99,',
        '  SAFE_DIVIDE(COUNTIF(x > 8.88), COUNT(x)) AS odsetek   -- do porównania z 0,01',
        'FROM ladowania_sesji;',
      ].join('\n'),
    },
  ],
  links: [
    { label: 'Test Kołmogorowa–Smirnowa (1 próba)', lessonId: '8.E2' },
    { label: 'Testy Shapiro–Wilka i Lillieforsa', lessonId: '8.E4' },
    { label: 'Test dwumianowy dokładny', lessonId: '8.A5' },
    { label: 'Rozkład logarytmiczno-normalny', lessonId: '3.12' },
    { label: 'Dystrybuanta empiryczna i wykres kwantyl–kwantyl', lessonId: '1.8' },
    { label: 'Test dla percentyli', lessonId: '8.B9' },
    { label: 'Miara testowa i moc', lessonId: '7.3' },
    { label: 'Testy równoważności i „nie gorzej niż”', lessonId: '7.12' },
  ],
};
