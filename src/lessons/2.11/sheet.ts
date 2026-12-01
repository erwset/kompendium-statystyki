/**
 * Lekcja 2.11 — ściąga: wzory słowne, symbole, terminy PL–EN, kod Python i SQL (BigQuery), odnośniki.
 *
 * Kod Pythona uruchomiono w tej postaci (numpy, scipy, matplotlib); stałe rozkładu są wstawiane z model.ts,
 * przy obecnych stałych tekst kodu jest dokładnie taki, jaki uruchomiono. Wyniki w uwagach to wydruk
 * z ziarnem 7. SQL jest sprawdzony pod składnię BigQuery, ale nie był uruchamiany.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { EVENT, HALF_WINDOWS, LOG_SD, MEDIAN_MS, MS_PER_S, N_FRAMES, POINT, area, height } from './model';
import { f3, f4, ms, rangeMs } from './scene';

/** Okno „zapisu z dokładnością 0,1 ms” z kroku 6. */
const NARROW = 2 * HALF_WINDOWS[1];

const py = (x: number): string => String(x);
/** Wydruk kodu z ziarnem 7 (tego nie da się policzyć w TypeScripcie — generator numpy). */
const PY_RUN = { seed: 7, bin: [20, 20.5], densData: 0.0786, eventData: 0.3782 };
/** Szerokość koszyka w kodzie SQL. */
const SQL_W = 0.5;

export const sheet: Sheet = {
  words: [
    { name: 'gęstość z danych', formula: 'część obserwacji w koszyku / szerokość koszyka', note: 'Część obserwacji = liczba w koszyku / liczba wszystkich. Wynik nie zależy od szerokości koszyka.' },
    { name: 'szansa przedziału', formula: 'pole pod krzywą gęstości nad tym przedziałem', note: `W lekcji: od ${fmtNum(EVENT[0])} do ${ms(EVENT[1])} — pole ${f3(area(EVENT[0], EVENT[1]))}.` },
    { name: 'szansa wąskiego przedziału (w przybliżeniu)', formula: 'gęstość × szerokość', note: `W lekcji: ${f4(height(POINT))} × ${fmtNum(NARROW)} ≈ ${f4(height(POINT) * NARROW)} dla okna ${ms(NARROW)} wokół ${ms(POINT)}.` },
    { name: 'pole pod całą krzywą', formula: '1', note: 'Wszystkie obserwacje razem to całość.' },
    { name: 'szansa jednej, dokładnej wartości', formula: '0', note: `Dlatego pytamy zawsze o przedziały, np. o zapis „${fmtFixed(POINT, 1)} ms” w logu (${rangeMs(POINT - NARROW / 2, POINT + NARROW / 2)}).` },
    { name: 'gęstość na sekundę', formula: `gęstość na milisekundę × ${fmtInt(MS_PER_S)}`, note: 'Wysokość zależy od jednostki osi i może przekraczać 1; pole — nie.' },
  ],
  symbols: [
    { tex: 'f(x)', words: '„gęstość w punkcie x” — wysokość krzywej, szansa na jednostkę osi' },
    { tex: 'P(a \\le X \\le b) = \\int_a^b f(x)\\,dx', words: 'szansa, że X leży między a i b = pole pod f od a do b (znak ∫ czytaj „pole pod krzywą od … do …”)' },
    { tex: 'P(X = x) = 0', words: 'szansa jednej, dokładnej wartości jest zero' },
    { tex: '\\int_{-\\infty}^{\\infty} f(x)\\,dx = 1', words: 'całe pole pod krzywą = 1' },
    { tex: 'P(x \\le X \\le x + h) \\approx f(x) \\cdot h', words: 'dla wąskiego przedziału o szerokości h: szansa ≈ wysokość × szerokość' },
  ],
  english: [
    { pl: 'gęstość prawdopodobieństwa', en: 'probability density (PDF, probability density function)' },
    { pl: 'pole pod krzywą', en: 'area under the curve' },
    { pl: 'zmienna ciągła', en: 'continuous random variable' },
    { pl: 'koszyk', en: 'bin' },
    { pl: 'histogram gęstości', en: 'density histogram' },
  ],
  python: [
    {
      title: 'Gęstość z danych, pole pod krzywą, punkt',
      code: `import numpy as np
from scipy import stats

# czas klatki w Arenie, średni sprzęt: mediana ${py(MEDIAN_MS)} ms, rozrzut logarytmów ${py(LOG_SD)}
# (lognorm to nazwa tego kształtu — lekcja 3.12)
rozklad = stats.lognorm(s=${py(LOG_SD)}, scale=${py(MEDIAN_MS)})
czasy = rozklad.rvs(size=${N_FRAMES.toString().replace(/\B(?=(\d{3})+$)/g, '_')}, random_state=np.random.default_rng(${PY_RUN.seed}))

# gęstość z danych = część klatek w koszyku / szerokość koszyka
szer = 0.5
krawedzie = np.arange(5, 45 + szer, szer)
liczby, _ = np.histogram(czasy, bins=krawedzie)
gestosc = liczby / (len(czasy) * szer)
k = np.searchsorted(krawedzie, 20, side="right") - 1   # koszyk, w którym leży 20 ms
print(f"koszyk {krawedzie[k]}–{krawedzie[k + 1]} ms: gęstość z danych {gestosc[k]:.4f} na ms")
print(f"krzywa przy 20 ms: {rozklad.pdf(20):.4f} na ms")
# density=True dzieli przez klatki w zakresie 5–45 ms, nie przez wszystkie — przy długim ogonie wynik minimalnie wyższy
g2, _ = np.histogram(czasy, bins=krawedzie, density=True)
print(f"to samo z density=True: {g2[k]:.4f}")

# szansa przedziału: pole pod krzywą (z dystrybuanty) i część klatek z danych
pole = rozklad.cdf(20) - rozklad.cdf(15)
z_danych = np.mean((czasy >= 15) & (czasy < 20))
print(f"15–20 ms: pole {pole:.4f}, z danych {z_danych:.4f}")
print(f"dokładnie 20 ms: {np.mean(czasy == 20):.4f}")
# wąskie okno: pole ≈ wysokość × szerokość
print(f"19,95–20,05 ms: pole {rozklad.cdf(20.05) - rozklad.cdf(19.95):.5f}, wysokość × szerokość {rozklad.pdf(20) * 0.1:.5f}")`,
      note: `Wydruk z ziarnem ${PY_RUN.seed}: koszyk ${fmtNum(PY_RUN.bin[0])}–${ms(PY_RUN.bin[1])} ma gęstość ${f4(PY_RUN.densData)} na ms (krzywa: ${f4(height(POINT))}); od ${fmtNum(EVENT[0])} do ${ms(EVENT[1])}: pole ${f4(area(EVENT[0], EVENT[1]))}, z danych ${f4(PY_RUN.eventData)}; dokładnie ${ms(POINT)}: 0.`,
    },
    {
      title: 'Histogram gęstości i krzywa na jednym wykresie',
      code: `import matplotlib.pyplot as plt
import numpy as np
from scipy import stats

rozklad = stats.lognorm(s=${py(LOG_SD)}, scale=${py(MEDIAN_MS)})
czasy = rozklad.rvs(size=${N_FRAMES.toString().replace(/\B(?=(\d{3})+$)/g, '_')}, random_state=np.random.default_rng(${PY_RUN.seed}))

x = np.linspace(5, 45, 400)
plt.hist(czasy, bins=np.arange(5, 45.5, 0.5), density=True, alpha=0.6, label="dane: gęstość z koszyków")
plt.plot(x, rozklad.pdf(x), label="krzywa gęstości")
plt.fill_between(x, rozklad.pdf(x), where=(x >= 15) & (x <= 20), alpha=0.3, label="pole 15–20 ms")
plt.xlabel("czas klatki [ms]")
plt.ylabel("część klatek na 1 ms")
plt.legend()
plt.savefig("gestosc.png", dpi=120)`,
      note: '`density=True` dzieli słupki przez szerokość koszyka — oś pionowa to gęstość, więc słupki i krzywa mają tę samą skalę.',
    },
  ],
  sql: [
    {
      title: `Gęstość z danych w koszykach po ${ms(SQL_W)}`,
      code: `-- czasy klatek Areny na średnim sprzęcie; koszyk = lewa krawędź
SELECT
  FLOOR(k.czas_klatki_ms / ${py(SQL_W)}) * ${py(SQL_W)} AS koszyk,
  COUNT(*) AS klatki,
  COUNT(*) / SUM(COUNT(*)) OVER () AS czesc,
  COUNT(*) / SUM(COUNT(*)) OVER () / ${py(SQL_W)} AS gestosc
FROM \`projekt.stacja.klatki\` AS k
JOIN \`projekt.stacja.sesje\` AS s USING (sesja_id)
WHERE k.strefa = 'arena'
  AND s.sprzet = 'średni'
GROUP BY koszyk
ORDER BY koszyk;`,
      note: `\`SUM(COUNT(*)) OVER ()\` to liczba wszystkich klatek z zapytania (funkcja okna po zgrupowaniu). Dzielenie przez ${fmtNum(SQL_W)} zamienia część klatek w gęstość na 1 ms.`,
    },
    {
      title: 'Szansa przedziału z danych',
      code: `SELECT
  COUNTIF(k.czas_klatki_ms >= 15 AND k.czas_klatki_ms < 20) / COUNT(*) AS szansa_15_20,
  COUNTIF(k.czas_klatki_ms BETWEEN 15 AND 20) / COUNT(*) AS szansa_15_20_obustronnie,
  COUNTIF(k.czas_klatki_ms = 20) / COUNT(*) AS szansa_dokladnie_20
FROM \`projekt.stacja.klatki\` AS k
JOIN \`projekt.stacja.sesje\` AS s USING (sesja_id)
WHERE k.strefa = 'arena'
  AND s.sprzet = 'średni';`,
      note: `\`BETWEEN\` jest domknięte z obu stron. Gdy czasy zapisano z dokładnością ${ms(NARROW)}, wartość „${fmtFixed(POINT, 1)}” to wiele klatek naraz (cały przedział ${rangeMs(POINT - NARROW / 2, POINT + NARROW / 2)}), więc \`BETWEEN 15 AND 20\` liczy je dodatkowo, a \`= 20\` nie daje zera. Przy sąsiednich przedziałach używaj \`>= a AND < b\`, żeby żadna klatka nie trafiła do dwóch.`,
    },
  ],
  links: [
    { label: 'Histogram i szerokość koszyka', lessonId: '0.4' },
    { label: 'Dystrybuanta: szanse „poniżej x” bez liczenia pól', lessonId: '1.8' },
    { label: 'Szansa jako objętość (prawdopodobieństwo geometryczne)', lessonId: '2.12' },
    { label: 'Rozkład jednostajny', lessonId: '3.8' },
    { label: 'Rozkład normalny', lessonId: '3.9' },
    { label: 'Rozkład czasów z długim ogonem (logarytmiczno-normalny)', lessonId: '3.12' },
    { label: 'Percentyle i przedziały dla nich', lessonId: '6.7' },
  ],
};
