/**
 * Lekcja 8.E4 — ściąga (część „ręczna” karty testu; założenia, świat bez efektu i symulację dokłada szablon).
 * Fragmenty Pythona uruchomione (scipy 1.18, numpy); wydruki w uwagach to prawdziwe wyniki. SQL: BigQuery. Bez C#.
 */
import { fmtFixed } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { LILLIEFORS_TABLE_25, N_A, ksCritical } from './model';

const DATA = `x = np.array([14.3, 14.7, 15.2, 15.2, 15.3, 15.4, 16.0, 16.1, 16.3, 16.3, 16.4, 16.5, 16.7,
              16.8, 16.9, 17.3, 17.4, 17.5, 17.6, 17.8, 19.5, 20.3, 20.4, 20.8, 20.8])`;

export const sheet: CardSheetSpec = {
  words: [
    { name: 'położenie i-tej wartości w idealnym dzwonie', formula: 'kwantyl rozkładu normalnego na poziomie (i − 0,375) / (liczba wartości + 0,25)' },
    { name: 'punkt wykresu kwantyl–kwantyl', formula: '(położenie i-tej wartości w idealnym dzwonie, i-ta najmniejsza wartość); prosta odniesienia: średnia + odchylenie standardowe × położenie' },
    { name: 'W (Shapiro–Wilk)', formula: '(suma ważona różnic par skrajnych)² / suma kwadratów odchyleń od średniej; w przybliżeniu kwadrat korelacji punktów wykresu kwantyl–kwantyl; W = 1 to idealna prosta' },
    {
      name: 'D (Lilliefors)',
      formula: `największy odstęp schodków od krzywej normalnej o średniej i odchyleniu z danych; granica 5% z symulacji z takim samym dopasowaniem (dla ${N_A} wartości ${fmtFixed(LILLIEFORS_TABLE_25, 3)}, w zwykłym KS ${fmtFixed(ksCritical(N_A), 3)})`,
    },
    { name: 'jak czytać wynik', formula: 'p mówi „czy dane odbiegają od dzwonu”; W, skośność i wykres mówią „jak bardzo”; przy dużej próbie p jest małe prawie zawsze' },
  ],
  symbols: [
    {
      tex: 'W = \\dfrac{\\left(\\sum_i a_i\\, x_{(i)}\\right)^2}{\\sum_i (x_i - \\bar{x})^2}',
      words: 'W: kwadrat sumy ważonej podzielony przez sumę kwadratów odchyleń od średniej; x_(i) to i-ta najmniejsza wartość, a_i to wagi z idealnego dzwonu (największe dla wartości skrajnych), x̄ to średnia',
    },
    {
      tex: 'D = \\max_x \\left| F_n(x) - \\Phi\\!\\left(\\dfrac{x - \\bar{x}}{s}\\right) \\right|',
      words: 'D: największy odstęp schodków F_n od dystrybuanty dzwonu Φ, w której średnia x̄ i odchylenie s pochodzą z tych samych danych',
    },
  ],
  english: [
    { pl: 'test Shapiro–Wilka', en: 'Shapiro–Wilk test' },
    { pl: 'test Lillieforsa', en: 'Lilliefors test' },
    { pl: 'wykres kwantyl–kwantyl', en: 'Q–Q plot (quantile–quantile plot)' },
    { pl: 'skośność', en: 'skewness' },
    { pl: 'rozkład normalny (dzwon)', en: 'normal distribution' },
    { pl: 'dystrybuanta empiryczna (schodki)', en: 'empirical cumulative distribution function (ECDF)' },
  ],
  python: [
    {
      title: 'Shapiro–Wilk i skośność',
      code: `import numpy as np
from scipy import stats

${DATA}

w, p = stats.shapiro(x)
print(round(w, 3), round(p, 3))       # 0.903 0.021
print(round(stats.skew(x), 2))        # 0.74`,
      note: 'Wynik: W = 0,903, p = 0,021, skośność 0,74. scipy.stats.skew liczy odchylenie przez liczbę wartości (jak opis zebranych danych).',
    },
    {
      title: 'Wykres kwantyl–kwantyl i kwadrat korelacji punktów',
      code: `import matplotlib.pyplot as plt
import numpy as np
from scipy import stats

${DATA}

# wykres z prostą odniesienia
stats.probplot(x, dist='norm', plot=plt)
plt.show()

# kwadrat korelacji z położeniami (i - 0,375) / (n + 0,25), jak w lekcji
n = len(x)
polozenie = stats.norm.ppf((np.arange(1, n + 1) - 0.375) / (n + 0.25))
r = np.corrcoef(polozenie, np.sort(x))[0, 1]
print(round(r ** 2, 3))               # 0.912`,
      note: 'Wynik: 0,912. Sam probplot liczy położenia nieco inaczej (Filliben), więc jego r² wychodzi 0,913.',
    },
    {
      title: 'Lilliefors: D ręcznie, z symulacją i zwykłe KS (za łagodne)',
      code: `import numpy as np
from scipy import stats

${DATA}

# D ręcznie: krzywa normalna o średniej i odchyleniu (przez n - 1) z tych samych danych
n = len(x)
s = np.sort(x)
F = stats.norm.cdf((s - s.mean()) / s.std(ddof=1))
D = max((np.arange(1, n + 1) / n - F).max(), (F - np.arange(n) / n).max())
print(round(D, 3))                    # 0.156

# p z symulacji z dopasowaniem (jak Lilliefors); wynik zależy od ziarna
wynik = stats.goodness_of_fit(stats.norm, x, statistic='ks', n_mc_samples=9999,
                              rng=np.random.default_rng(1))
print(round(wynik.statistic, 3), round(wynik.pvalue, 2))   # 0.156 0.11

# zwykłe KS z dopasowaną krzywą: p za duże
zwykly = stats.kstest(x, stats.norm(x.mean(), x.std(ddof=1)).cdf)
print(round(zwykly.pvalue, 2))        # 0.52`,
      note: 'Wynik: D = 0,156, p z symulacji ok. 0,11, zwykłe KS 0,52. Alternatywa: statsmodels.stats.diagnostic.lilliefors(x, dist="norm") (nie uruchamiano, pakiet nie był zainstalowany).',
    },
  ],
  sql: [
    {
      title: 'Średni czas klatki każdej sesji w Galerii (dane do testów w Pythonie)',
      code: `SELECT
  sesja_id,
  AVG(czas_klatki_ms) AS x
FROM \`projekt.stacja.klatki\`
WHERE strefa = 'galeria'
GROUP BY sesja_id;`,
      note: 'Jedna wartość na sesję: sesja to jednostka analizy. Same testy normalności liczy się w Pythonie.',
    },
    {
      title: 'Opis kształtu: liczba sesji, średnia, odchylenie i skośność',
      code: `WITH dane AS (
  SELECT sesja_id, AVG(czas_klatki_ms) AS x
  FROM \`projekt.stacja.klatki\`
  WHERE strefa = 'galeria'
  GROUP BY sesja_id
),
z_miarami AS (
  SELECT
    x,
    AVG(x) OVER () AS m,
    STDDEV_POP(x) OVER () AS s
  FROM dane
)
SELECT
  COUNT(*) AS liczba_sesji,
  AVG(x) AS srednia_ms,
  STDDEV_SAMP(x) AS odchylenie_ms,
  AVG(POW((x - m) / s, 3)) AS skosnosc
FROM z_miarami;`,
      note: 'Skośność liczy odchylenie przez liczbę wartości (STDDEV_POP), jak scipy.stats.skew; odchylenie w trzeciej kolumnie jest przez (liczba sesji − 1).',
    },
  ],
  links: [
    { label: 'Dystrybuanta empiryczna i wykres kwantyl–kwantyl', lessonId: '1.8' },
    { label: 'Rozkład normalny', lessonId: '3.9' },
    { label: 'Kształt rozkładu i skośność', lessonId: '1.7' },
    { label: 'Centralne twierdzenie graniczne', lessonId: '6.3' },
    { label: 'Założenia i ich sprawdzanie', lessonId: '7.11' },
    { label: 'Drzewo wyboru testu', lessonId: '7.14' },
    { label: 'Test Kołmogorowa–Smirnowa (1 próba)', lessonId: '8.E2' },
    { label: 'Test Andersona–Darlinga', lessonId: '8.E3' },
    { label: 'Test t dla par', lessonId: '8.C1' },
    { label: 'Paradoks Simpsona i rozdzielanie sprzętu', lessonId: '1.14' },
  ],
};
