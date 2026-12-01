import type { Sheet } from '../../engine/types';
import { DAYS, N_FIRST } from './model';

/** Dane lekcji jako tablica numpy, po 10 dni w wierszu. */
const arr = (xs: readonly number[]): string =>
  Array.from({ length: Math.ceil(xs.length / 10) }, (_, i) => xs.slice(i * 10, i * 10 + 10).map((v) => v.toFixed(1)).join(', ')).join(',\n');

const PY_SCAN = `import numpy as np

x = np.array([${arr(DAYS.slice(0, N_FIRST))}])
n = len(x)
c, c2 = np.cumsum(x), np.cumsum(x**2)
t = np.arange(2, n - 1)                 # dzień podziału = pierwszy dzień „po”
koszt = (c2[t-1] - c[t-1]**2 / t) + ((c2[-1] - c2[t-1]) - (c[-1] - c[t-1])**2 / (n - t))
s2 = koszt.min() / (n - 2)              # wariancja szumu
w = np.exp(-(koszt - koszt.min()) / (2 * s2))
szansa = w / w.sum()
kolejnosc = np.argsort(-szansa)
ile = np.searchsorted(np.cumsum(szansa[kolejnosc]), 0.95) + 1
dni = t[kolejnosc[:ile]]
print(t[np.argmin(koszt)], round(koszt.min(), 2), round(s2, 3), dni.min(), dni.max())`;

const PY_BINSEG = `import numpy as np

def koszt_odcinka(y):
    return ((y - y.mean())**2).sum()

def najlepszy_podzial(y, m):
    koszty = [koszt_odcinka(y[:k]) + koszt_odcinka(y[k:]) for k in range(m, len(y) - m + 1)]
    i = int(np.argmin(koszty))
    return i + m, koszt_odcinka(y) - koszty[i]   # dzień podziału, zysk

def podzial_binarny(y, kara, m=3, start=0):
    if len(y) < 2 * m + 1:
        return []
    k, zysk = najlepszy_podzial(y, m)
    if zysk <= kara:
        return []
    return podzial_binarny(y[:k], kara, m, start) + [start + k] + podzial_binarny(y[k:], kara, m, start + k)

y = np.array([${arr(DAYS)}])
roznice = np.diff(y)
mad = np.median(np.abs(roznice - np.median(roznice)))
s2 = (1.4826 * mad)**2 / 2              # wariancja szumu z różnic
kara = 3 * s2 * np.log(len(y))
print(round(kara, 2), podzial_binarny(y, kara), podzial_binarny(y, 0.2))`;

const SQL_SCAN = `WITH dni AS (
  SELECT dzien, AVG(sredni_czas_klatki_ms) AS y
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'arena'
  GROUP BY dzien
),
narastajace AS (
  SELECT dzien,
    LEAD(dzien) OVER (ORDER BY dzien) AS pierwszy_dzien_po,
    ROW_NUMBER() OVER (ORDER BY dzien) AS k,                    -- dni „przed” (do tego dnia włącznie)
    SUM(y) OVER (ORDER BY dzien ROWS UNBOUNDED PRECEDING) AS s,
    SUM(y * y) OVER (ORDER BY dzien ROWS UNBOUNDED PRECEDING) AS s2,
    COUNT(*) OVER () AS n,
    SUM(y) OVER () AS s_cal,
    SUM(y * y) OVER () AS s2_cal
  FROM dni
)
SELECT pierwszy_dzien_po,
  (s2 - s * s / k) + ((s2_cal - s2) - POW(s_cal - s, 2) / (n - k)) AS koszt
FROM narastajace
WHERE k BETWEEN 2 AND n - 2
ORDER BY koszt
LIMIT 1;`;

export const sheet: Sheet = {
  words: [
    { name: 'koszt podziału', formula: 'suma kwadratów odchyleń „przed” od ich średniej + suma kwadratów odchyleń „po” od ich średniej' },
    { name: 'najlepsza data', formula: 'dzień podziału o najmniejszym koszcie' },
    { name: 'wariancja szumu', formula: 'najmniejszy koszt / (liczba punktów − 2)' },
    { name: 'waga daty', formula: 'e do potęgi (−(koszt − najmniejszy koszt) / (2 × wariancja szumu))', note: 'e ≈ 2,718.' },
    { name: 'szansa daty', formula: 'waga daty / suma wag wszystkich dat' },
    { name: 'przedział daty zmiany (95%)', formula: 'najmniejszy zbiór najbardziej prawdopodobnych dat o łącznej szansie co najmniej 95%' },
    { name: 'zysk podziału', formula: 'koszt bez podziału − koszt z podziałem' },
    { name: 'podział binarny', formula: 'dziel w najlepszym miejscu, dopóki zysk > kara, osobno w każdym kawałku' },
    { name: 'kara domyślna', formula: '3 × wariancja szumu z różnic × ln(liczba punktów)', note: 'ln — logarytm naturalny.' },
    { name: 'wariancja szumu z różnic', formula: '(1,4826 × MAD różnic dzień do dnia)² / 2' },
  ],
  symbols: [
    { tex: 'C(\\tau) = \\sum_{t<\\tau}(y_t-\\bar y_{<\\tau})^2 + \\sum_{t\\ge\\tau}(y_t-\\bar y_{\\ge\\tau})^2', words: 'koszt podziału w dniu τ (pierwszy dzień „po”): suma kwadratów odchyleń „przed” od ich średniej plus to samo dla „po”' },
    { tex: 'p(\\tau) \\propto e^{-(C(\\tau)-C_{\\min})/(2\\hat\\sigma^2)}', words: 'szansa daty τ jest proporcjonalna do wagi: e do potęgi minus różnica kosztu przez dwie wariancje szumu' },
    { tex: '\\beta = 3\\hat\\sigma^2\\ln n', words: 'kara: 3 razy wariancja szumu razy logarytm naturalny liczby punktów' },
  ],
  english: [
    { pl: 'koszt podziału', en: 'segmentation cost' },
    { pl: 'przedział daty zmiany', en: 'change-point interval' },
    { pl: 'podział binarny', en: 'binary segmentation' },
    { pl: 'kara', en: 'penalty' },
    { pl: 'wiele punktów zmiany', en: 'multiple change points' },
    { pl: 'dokładniejszy algorytm z karą', en: 'PELT (pruned exact linear time)' },
  ],
  python: [
    { title: 'Skan kosztu, szanse dat i przedział 95%', code: PY_SCAN, note: 'Wydruk: `22 10.63 0.273 20 27` (najlepszy dzień, najmniejszy koszt, wariancja szumu, przedział dat).' },
    { title: 'Podział binarny z karą domyślną', code: PY_BINSEG, note: 'Wydruk: `2.16 [22, 41] [10, 14, 17, 22, 26, 29, 35, 41, 52, 55]` (kara domyślna, zmiany przy niej, zmiany przy karze 0,2). Gotowe narzędzie: pakiet ruptures (poza standardową instalacją), `ruptures.Binseg(model="l2", min_size=3, jump=1).fit(y).predict(pen=2.16)` albo `ruptures.Pelt(model="l2", min_size=3, jump=1)` (bez `jump=1` ruptures sprawdza tylko co piąty dzień jako kandydata na zmianę); karę podaje się w tych samych jednostkach co koszt, a wynik to dni „po” zmianie plus koniec szeregu.' },
  ],
  sql: [
    { title: 'Najlepszy dzień podziału z sum narastających', code: SQL_SCAN, note: 'Koszt każdego podziału liczony z sum narastających i sum całości w jednym zapytaniu. Szanse dat i podział binarny (pętla) — w Pythonie.' },
  ],
  links: [
    { label: 'Rozrzut: wariancja i MAD', lessonId: '1.4' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Test Manna–Kendalla', lessonId: '8.G4' },
    { label: 'Testy punktu zmiany: CUSUM i Pettitta', lessonId: '8.G6' },
    { label: 'Test Chowa', lessonId: '8.G7' },
    { label: 'Składniki szeregu', lessonId: '10.1' },
    { label: 'Autokorelacja', lessonId: '10.2' },
    { label: 'Wykrywanie anomalii', lessonId: '10.6' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
    { label: 'Sprawdziany wiarygodności', lessonId: '11.14' },
  ],
};
