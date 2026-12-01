/** Lekcja 12.9 — ściąga: wzory słowne, symbole, PL–EN, Python i SQL (BigQuery). Bez C#. */
import type { Sheet } from '../../engine/types';

const PY_TARAS = `import numpy as np
from scipy import stats

odchylenie = np.array([355, 5, 15, 350, 20, 0, 345, 10])   # stopnie, 0° = na widok
kat = np.deg2rad(odchylenie)

sredni = np.rad2deg(stats.circmean(kat, high=np.pi, low=-np.pi))
r_bar = np.hypot(np.cos(kat).mean(), np.sin(kat).mean())   # długość średniej strzałki
print('zwykła średnia:', odchylenie.mean())               # zła
print('średni kierunek:', round(sredni, 1))
print('R_bar:', round(r_bar, 3), '| wariancja kołowa:', round(stats.circvar(kat), 3))
print('odchylenie kołowe:', round(np.rad2deg(stats.circstd(kat)), 1), 'stopnia')
kappa, loc, scale = stats.vonmises.fit(kat, fscale=1)       # skupienie κ
print('kappa:', round(kappa, 1))`;

const PY_PULAPKA = `import numpy as np

odchylenie = np.array([355, 5, 15, 350, 20, 0, 345, 10])
obrocone = (odchylenie + 180) % 360        # ci sami gracze, zero skali po drugiej stronie
print(round(odchylenie.std(), 1), round(obrocone.std(), 1))   # zwykłe odchylenie zależy od numeracji`;

const PY_3D = `import numpy as np
from scipy import stats

odchylenie = np.deg2rad([0, 120, 240])     # trzej gracze wokół hologramu
pochylenie = np.deg2rad(80)                # patrzą 80° nad poziomem
# x w prawo, y w górę, z do widza (do przodu = −z)
V = np.column_stack([np.sin(odchylenie) * np.cos(pochylenie),
                     np.full(3, np.sin(pochylenie)),
                     -np.cos(odchylenie) * np.cos(pochylenie)])
d = stats.directional_stats(V)             # normalizuje wektory i uśrednia je
print(d.mean_direction.round(3), round(float(d.mean_resultant_length), 3))`;

const SQL_2D = `-- średni kierunek, R̄ i odchylenie kołowe w strefach
-- zakładamy kolumnę odchylenie_stopnie (0° = na widok, zgodnie z ruchem wskazówek zegara)
WITH k AS (
  SELECT strefa,
    COS(odchylenie_stopnie * ACOS(-1) / 180) AS c,
    SIN(odchylenie_stopnie * ACOS(-1) / 180) AS s
  FROM \`projekt.stacja.probki_pozycji\`
  WHERE odchylenie_stopnie IS NOT NULL
),
m AS (
  SELECT strefa, COUNT(*) AS liczba_probek,
    AVG(c) AS srednia_cos, AVG(s) AS srednia_sin
  FROM k
  GROUP BY strefa
),
w AS (
  SELECT strefa, liczba_probek,
    ATAN2(srednia_sin, srednia_cos) * 180 / ACOS(-1) AS kat,
    SQRT(srednia_cos * srednia_cos + srednia_sin * srednia_sin) AS r_bar
  FROM m
)
SELECT strefa, liczba_probek,
  IF(kat < 0, kat + 360, kat) AS sredni_kierunek_stopnie,
  r_bar,
  1 - r_bar AS wariancja_kolowa,
  SQRT(-2 * SAFE.LN(r_bar)) * 180 / ACOS(-1) AS odchylenie_kolowe_stopnie
FROM w
ORDER BY strefa;`;

const SQL_3D = `-- średni kierunek w 3D: średnia składowych wektorów jednostkowych, potem normowanie
-- zakładamy kolumny kierunek_x, kierunek_y, kierunek_z (x w prawo, y w górę, z do widza)
WITH m AS (
  SELECT strefa,
    AVG(kierunek_x) AS sx, AVG(kierunek_y) AS sy, AVG(kierunek_z) AS sz
  FROM \`projekt.stacja.probki_pozycji\`
  WHERE kierunek_x IS NOT NULL
  GROUP BY strefa
)
SELECT strefa,
  SQRT(sx * sx + sy * sy + sz * sz) AS r_bar,
  SAFE_DIVIDE(sx, SQRT(sx * sx + sy * sy + sz * sz)) AS kierunek_x,
  SAFE_DIVIDE(sy, SQRT(sx * sx + sy * sy + sz * sz)) AS kierunek_y,
  SAFE_DIVIDE(sz, SQRT(sx * sx + sy * sy + sz * sz)) AS kierunek_z
FROM m
ORDER BY strefa;`;

export const sheet: Sheet = {
  words: [
    { name: 'średni kierunek', formula: 'kąt strzałki o składowych (średnia z cosinusów; średnia z sinusów)', note: 'cosinus kąta = w przód (na widok), sinus kąta = w prawo' },
    { name: 'średnia długość wypadkowej R̄', formula: 'długość wypadkowej / liczba strzałek', note: 'to długość średniej strzałki: 1, gdy wszyscy patrzą tak samo, 0, gdy strzałki się znoszą' },
    { name: 'wariancja kołowa', formula: '1 − R̄' },
    { name: 'odchylenie kołowe (w radianach)', formula: 'pierwiastek z (−2 × logarytm naturalny z R̄)', note: 'razy 57,3 daje stopnie' },
    { name: 'odchylenie kołowe (dla dużego κ)', formula: '1 / pierwiastek z κ', note: 'w radianach; przybliżenie działa dla dużego skupienia κ' },
    { name: 'kierunek patrzenia w 3D (w bok; w górę; w przód)', formula: '(cosinus pochylenia × sinus odchylenia; sinus pochylenia; cosinus pochylenia × cosinus odchylenia)' },
    { name: 'średni kierunek w 3D', formula: 'suma wektorów jednostkowych / jej długość', note: 'R̄ w 3D = długość sumy / liczba wektorów' },
  ],
  symbols: [
    { tex: '\\bar\\theta = \\operatorname{atan2}(\\bar S, \\bar C)', words: 'średni kierunek: kąt strzałki o składowych (C̄ w przód; S̄ w prawo), we właściwej ćwiartce. Funkcja atan2 przyjmuje je w odwrotnej kolejności: najpierw S̄, potem C̄.' },
    { tex: '\\bar C = \\frac1n\\sum\\cos\\theta_i,\\quad \\bar S = \\frac1n\\sum\\sin\\theta_i', words: 'średnia z cosinusów (w przód) i średnia z sinusów (w prawo)' },
    { tex: '\\bar R = \\sqrt{\\bar C^2 + \\bar S^2}', words: 'średnia długość wypadkowej: długość strzałki o składowych (C̄, S̄)' },
    { tex: 'V = 1 - \\bar R', words: 'wariancja kołowa' },
    { tex: '\\sigma_{kol} = \\sqrt{-2\\ln\\bar R}', words: 'odchylenie kołowe w radianach (ln — logarytm naturalny)' },
    { tex: 'f(\\theta) \\propto e^{\\kappa\\cos(\\theta - \\mu)}', words: 'gęstość von Misesa: μ (mi) — średni kierunek, κ (kappa) — skupienie, e — podstawa logarytmu naturalnego (ok. 2,718)' },
  ],
  english: [
    { pl: 'średni kierunek', en: 'mean direction' },
    { pl: 'wypadkowa', en: 'resultant' },
    { pl: 'średnia długość wypadkowej', en: 'mean resultant length' },
    { pl: 'wariancja kołowa', en: 'circular variance' },
    { pl: 'odchylenie kołowe', en: 'circular standard deviation' },
    { pl: 'rozkład von Misesa', en: 'von Mises distribution' },
    { pl: 'rozkład von Misesa–Fishera (na sferze)', en: 'von Mises–Fisher distribution' },
    { pl: 'parametr skupienia (κ)', en: 'concentration parameter' },
    { pl: 'dane kołowe', en: 'circular data' },
  ],
  python: [
    { title: 'Średni kierunek, R̄, odchylenie kołowe i κ', code: PY_TARAS, note: 'Wydruk (z kropką dziesiętną): zwykła średnia 137,5, średni kierunek 2,5, R_bar 0,98, wariancja kołowa 0,02, odchylenie kołowe 11,5 stopnia, kappa 25,4. Wariancja kołowa jako 1 − R̄ jest w scipy od wersji 1.9.' },
    { title: 'Pułapka: zwykłe odchylenie kątów zależy od numeracji', code: PY_PULAPKA, note: 'Wydruk: 164,7 i 11,5 dla tych samych graczy; odchylenie kołowe ma 11,5 przy każdej numeracji.' },
    { title: 'Średni kierunek w 3D (Arena)', code: PY_3D, note: 'Wydruk: wektor (0, 1, 0) i 0,985, czyli pionowo w górę i R̄ w 3D równe 0,985. Potrzebny scipy od wersji 1.10.' },
  ],
  sql: [
    { title: 'Średni kierunek i rozrzut kołowy w strefach', code: SQL_2D, note: 'Średnia składowych liczona po wierszach (próbkach), nie po graczach: do raportu najpierw uśrednij w obrębie sesji. SAFE.LN zwraca NULL zamiast błędu, gdy R̄ = 0.' },
    { title: 'Średni kierunek w 3D', code: SQL_3D, note: 'Wynik to wektor jednostkowy; przy r_bar bliskim 0 kierunek nie ma sensu.' },
  ],
  links: [
    { label: 'Rodzaje danych', lessonId: '0.2' },
    { label: 'Losowe punkty i kierunki w 3D', lessonId: '4.17' },
    { label: 'Test Rayleigha (kierunki)', lessonId: '8.H8' },
    { label: 'Rozkład normalny', lessonId: '3.9' },
    { label: 'Trajektorie', lessonId: '12.5' },
  ],
};
